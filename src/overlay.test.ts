import type { PoeItem } from '@scalpelpoe/plugin-sdk'
import type { Mood } from './content.ts'
import { BLUR, FOCUS, HIDEOUT, LAUNCH, MAP, area, fakeContext, logLine, slain } from './fake-context.ts'
import activate from './index.ts'

const SCRIPT = `
# Settings
gap: 1m
balloon: 6s
death buttons: 10s

# Triggers
## Death: any other
when: death
mood: laugh
always: yes
comebacks: yes
- You died.
  button: It was lag
  reply: Sure it was.

## Entered a map
when: enter area
where: map
always: yes
- A map.

## Traded
when: trade accepted
mood: smug
always: yes
- Nice trade.

## Mirror
when: item checked
item: Mirror of Kalandra
always: yes
- A mirror!

## Pricey
when: item checked
price: over 1 div
always: yes
- Worth {price}.

## White
when: item checked
rarity: normal
always: yes
- White.

## Filter
when: filter changed
always: yes
- New filter.

## Somebody else
when: somebody else died
always: yes
- Not you.

## Tips
when: idle in town
idle: 5m
mood: tip
cooldown: 30m
again: Another tip
- Tip one.
  button: Stand still
  on death: He did not get tired.
- Tip two.

## Poked
when: poke
mood: cross
always: yes
- Careful.
`

const script = vi.hoisted(() => ({ text: '' }))
vi.mock('../scalpy.md?raw', () => ({ get default() { return script.text } }))
vi.mock('../bosses.txt?raw', () => ({ default: 'BossRoom: the Boss' }))

// Real channels answer in their own time, which fake timers can't wait for.
const relayed = vi.hoisted(() => new Set<(item: unknown) => void>())
vi.mock('./relay.ts', () => ({
  openItemRelay: () => ({ send() {}, close() {} }),
  onRelayedItem(handler: (item: unknown) => void) {
    relayed.add(handler)
    return () => relayed.delete(handler)
  },
}))
vi.mock('@scalpelpoe/plugin-sdk', () => ({
  deriveItemVariant: () => undefined,
  compareVersions: (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }),
}))

const setMood = vi.hoisted(() => vi.fn<(mood: Mood) => void>())
vi.mock('./draw.ts', async (original) => ({
  ...(await original<typeof import('./draw.ts')>()),
  createPuppet: () => ({ setMood, start() {}, stop() {} }),
}))

type Host = ReturnType<typeof fakeContext>
const TRADE = logLine(': Trade accepted.')
let cleanups: (() => void)[] = []

beforeEach(() => {
  script.text = SCRIPT
  vi.useFakeTimers({ now: 1_800_000_000_000 })
  vi.spyOn(Math, 'random').mockReturnValue(0)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1600)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(900)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return parseFloat(this.style.width)
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
})
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  setMood.mockClear()
})

const CHAT = logLine('#Someone: hello')
/** A hide is only stored once the log shows that the game is still running. */
async function hiddenIsStored(send: Host['send']) {
  await wait(5000)
  send(CHAT)
  await wait()
}
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

/** Renders him, but leaves him loading. */
function render(host: Host) {
  activate(host.ctx)
  const container = document.createElement('div')
  document.body.append(container)
  const cleanup = host.renders.at(-1)!(container) as () => void
  cleanups.push(cleanup)
  return cleanup
}
async function setup(o: {
  stored?: Record<string, unknown>; recent?: string[]; visible?: boolean; zone?: string
  /** Null for a Scalpel from before it told plugins about itself. */
  scalpel?: string | null
} = {}) {
  const host = fakeContext({ names: ['Testchar'], ...o.stored })
  if (o.scalpel) Object.assign(host.ctx, { scalpelVersion: o.scalpel })
  if (o.scalpel === null) Object.assign(host.ctx, { scalpelVersion: undefined, onAppEvent: undefined })
  host.mocks.getRecentLogLines.mockResolvedValue(o.recent ?? [])
  host.mocks.isOverlayVisible.mockResolvedValue(o.visible ?? true)
  if (o.zone) host.mocks.getCurrentZone.mockReturnValue({ areaLevel: 80, areaCode: o.zone })
  const cleanup = render(host)
  await wait()
  return { ...host, cleanup, region: () => host.regions.at(-1) }
}

const him = () => document.querySelector<HTMLButtonElement>('.scalpy-him')!
const balloon = () => document.querySelector<HTMLElement>('.scalpy-balloon')
const said = () => document.querySelector('.scalpy-text')?.textContent ?? null
const labels = () => [...document.querySelectorAll('.scalpy-option')].map((button) => button.textContent)
const press = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('.scalpy-option')].find((b) => b.textContent === label)!.click()
const openSettings = () => him().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
const balloonBox = () => {
  const { left, top, width } = balloon()!.style
  return { x: parseFloat(left), y: parseFloat(top), width: parseFloat(width), height: 120 }
}
/** Everything drawn that would take a click. */
const targets = () => [...document.querySelectorAll('.scalpy *')]
  .filter((element) => element.localName !== 'style' && getComputedStyle(element).pointerEvents !== 'none')

function expectNothingClickable(host: { region(): unknown }) {
  expect(host.region()).toBeNull()
  expect(targets()).toEqual([])
  expect(him().disabled).toBe(true)
}

describe('talking', () => {
  it('jokes about a death', async () => {
    const { send, data } = await setup({ recent: [MAP] })
    send(slain())
    expect(said()).toBe('You died.')
    expect(labels()).toEqual(['It was lag', 'Go away'])
    expect(setMood).toHaveBeenLastCalledWith('laugh')
    await wait()
    expect(data.get('used')).toEqual({ 'Death: any other': ['You died.'] })
  })

  it('saves what he used only when it changed', async () => {
    const { send, mocks } = await setup({ recent: [HIDEOUT] })
    send(slain(), slain(), slain())
    expect(mocks.set.mock.calls.filter(([key]) => key === 'used')).toHaveLength(1)
  })

  it('learns a name and then makes the joke', async () => {
    const { send, data } = await setup({ recent: [MAP], stored: { names: ['Oldchar'] } })
    send(slain('Newchar'))
    expect(said()).toBe('Somebody called Newchar just died. Was that you?')
    press('That was me')
    expect(said()).toBe('You died.')
    await wait()
    expect(data.get('names')).toEqual(['Oldchar', 'Newchar'])
  })

  it('drops the joke and stores nothing for someone else', async () => {
    const { send, data } = await setup({ recent: [MAP] })
    send(slain('Newchar'))
    press('Someone else')
    expect(said()).toBeNull()
    send(slain('Newchar'))
    expect(said()).toBe('Not you.')
    expect(data.get('names')).toEqual(['Testchar'])
  })

  it('replies to a button with the mood of its line', async () => {
    const { send } = await setup({ recent: [HIDEOUT] })
    send(slain())
    press('It was lag')
    expect(said()).toBe('Sure it was.')
    expect(setMood).toHaveBeenLastCalledWith('laugh')
  })

  it('gives a tip in a quiet town, another one, and keeps its comeback', async () => {
    const { send } = await setup({ recent: [HIDEOUT] })
    await wait(299_000)
    expect(said()).toBeNull()
    await wait(1000)
    expect(said()).toBe('Tip one.')
    press('Stand still')
    send(slain())
    expect(said()).toBe('He did not get tired.')
  })

  it('has another tip', async () => {
    await setup({ recent: [HIDEOUT] })
    await wait(300_000)
    press('Another tip')
    expect(said()).toBe('Tip two.')
  })

  describe('at random', () => {
    const RANDOM = `${SCRIPT}
## In a map
when: randomly
every: 10m to 10m
where: map
- Boo.`

    it('speaks up in a map, without taking clicks', async () => {
      script.text = RANDOM
      const host = await setup({ recent: [MAP] })
      await wait(9 * 60_000)
      expect(said()).toBeNull()
      await wait(62_000)
      expect(said()).toBe('Boo.')
      expectNothingClickable(host)
    })

    it('waits while the balloon of a death can be clicked', async () => {
      script.text = RANDOM.replace('- Boo.', 'always: yes\n- Boo.')
      const { send } = await setup({ recent: [MAP] })
      await wait(9 * 60_000 + 55_000)
      send(slain())
      await wait(9000)
      expect(said()).toBe('You died.')
      await wait(3000)
      expect(said()).toBe('Boo.')
    })

    it('says nothing while he is hidden', async () => {
      script.text = RANDOM
      await setup({ recent: [MAP], visible: false, stored: { hidden: true } })
      await wait(60 * 60_000)
      expect(said()).toBeNull()
    })
  })

  describe('time in a map', () => {
    const NICE = `${SCRIPT}
## Nice
when: time in map
after: 69s
always: yes
- Nice.`

    it('speaks up on the second, without taking clicks', async () => {
      script.text = NICE
      const host = await setup({ recent: [HIDEOUT] })
      const { send } = host
      send(MAP)
      await wait(68_000)
      expect(said()).toBeNull()
      await wait(1000)
      expect(said()).toBe('Nice.')
      expectNothingClickable(host)
    })

    it('misses it while he is hidden or the game is in the background', async () => {
      script.text = NICE
      const { send, report } = await setup({ recent: [HIDEOUT] })
      send(MAP)
      await wait(60_000)
      report(false)
      await wait(12_000)
      report(true)
      // Not longer: his balloon would be gone again.
      await wait(3000)
      expect(said()).toBeNull()
      send(MAP, BLUR)
      await wait(72_000)
      send(FOCUS)
      await wait(3000)
      expect(said()).toBeNull()
    })

    it('does the same in a hideout, with buttons', async () => {
      script.text = NICE.replace('time in map', 'time in hideout').replace('- Nice.', '- Nice.\n  button: Oh\n  reply: No.')
      const { send } = await setup({ recent: [MAP] })
      send(HIDEOUT)
      await wait(69_000)
      expect(said()).toBe('Nice.')
      press('Oh')
      expect(said()).toBe('No.')
    })

    it("doesn't use the balloon of a death that can be clicked", async () => {
      script.text = NICE.replace('69s', '8s')
      const { send } = await setup({ recent: [MAP] })
      send(slain())
      await wait(9000)
      expect(said()).toBe('You died.')
    })

    it("doesn't use it in a hideout either", async () => {
      script.text = NICE.replace('69s', '8s').replace('time in map', 'time in hideout')
      const { send } = await setup({ recent: [HIDEOUT] })
      send(slain())
      await wait(9000)
      expect(said()).toBe('You died.')
    })
  })

  it('answers a poke', async () => {
    await setup({ recent: [HIDEOUT] })
    him().click()
    expect(said()).toBe('Careful.')
  })

  it('says nothing in the background', async () => {
    const { send, data } = await setup({ recent: [HIDEOUT] })
    send(BLUR, slain(), slain('Newchar'), TRADE)
    await wait(600_000)
    expect(said()).toBeNull()
    expect(data.has('used')).toBe(false)
    send(FOCUS, slain())
    expect(said()).toBe('You died.')
  })

  it('talks again after a launch, but not about the launch', async () => {
    script.text = SCRIPT.replace('## Traded', '## Launch\nlog: LOG FILE OPENING\nalways: yes\n- Hello.\n\n## Traded')
    const { send } = await setup({ recent: [HIDEOUT] })
    send(BLUR, LAUNCH)
    expect(said()).toBeNull()
    send(slain())
    expect(said()).toBe('You died.')
  })

  it('still answers clicks after they took the focus', async () => {
    const { send } = await setup({ recent: [MAP] })
    send(slain('Newchar'), BLUR)
    press('That was me')
    expect(said()).toBe('You died.')
    send(HIDEOUT)
    him().click()
    expect(said()).toBe('Careful.')
  })
})

describe('items and the filter', () => {
  const item = (more: Partial<PoeItem> = {}) => ({
    name: 'Headhunter', baseType: 'Leather Belt', rarity: 'Unique', identified: true, itemLevel: 80, stackSize: 1, ...more,
  }) as PoeItem
  const PRICES = [{ name: 'Headhunter', category: 'x', chaosValue: 4000, divineValue: 20 }]
  async function look(...items: PoeItem[]) {
    for (const each of items) for (const handler of relayed) handler(each)
    await wait()
  }
  async function town() {
    const host = await setup({ recent: [HIDEOUT] })
    host.mocks.getPrices.mockResolvedValue({ prices: PRICES, updatedAt: 0 })
    return host
  }

  it('talks about what an item is worth', async () => {
    await town()
    await look(item())
    expect(said()).toBe('Worth 20 div.')
  })

  it('knows an item by name, also without a price', async () => {
    const { mocks } = await town()
    mocks.getPrices.mockRejectedValue(new Error('no'))
    await look(item({ name: 'Mirror of Kalandra', baseType: 'Mirror of Kalandra', rarity: 'Currency' }))
    expect(said()).toBe('A mirror!')
  })

  it('takes gear for white, but no scarab', async () => {
    await town()
    await look(item({ name: 'A Scarab', baseType: 'A Scarab', rarity: 'Normal', itemLevel: 0 }))
    await look(item({ name: 'A Crown', baseType: 'A Crown', rarity: 'Normal', itemClass: 'Viscera' }))
    expect(said()).toBeNull()
    await look(item({ name: 'Vaal Regalia', baseType: 'Vaal Regalia', rarity: 'Normal' }))
    expect(said()).toBe('White.')
  })

  it('takes the same item for a new check after a minute without it', async () => {
    const { send } = await town()
    await look(item())
    await wait(40_000)
    await look(item())
    send(TRADE)
    await wait(59_000)
    await look(item())
    expect(said()).not.toBe('Worth 20 div.')
    await wait(60_000)
    await look(item())
    expect(said()).toBe('Worth 20 div.')
  })

  it('drops an item whose price comes after you looked at another one', async () => {
    const { mocks } = await town()
    let finish!: () => void
    mocks.getPrices.mockReturnValue(new Promise((resolve) => { finish = () => resolve({ prices: PRICES, updatedAt: 0 }) }))
    await look(item(), item({ name: 'Vaal Regalia', baseType: 'Vaal Regalia', rarity: 'Normal' }))
    finish()
    await wait()
    expect(said()).toBe('White.')
  })

  it('looks at the same item once, and at none that Scalpel made up', async () => {
    const { send } = await town()
    await look(item({ isSynthetic: true }))
    expect(said()).toBeNull()
    await look(item())
    send(TRADE)
    await look(item())
    expect(said()).toBe('Nice trade.')
    await look(item({ itemLevel: 81 }))
    expect(said()).toBe('Worth 20 div.')
  })

  it('talks about both while you are in Scalpel, with the game behind it', async () => {
    const { send, changeFilter } = await town()
    send(BLUR)
    changeFilter()
    expect(said()).toBe('New filter.')
    await look(item())
    expect(said()).toBe('Worth 20 div.')
  })

  it('says nothing about them while hidden', async () => {
    const { report, changeFilter, mocks } = await town()
    report(false)
    changeFilter()
    await look(item())
    expect(said()).toBeNull()
    expect(mocks.getPrices).not.toHaveBeenCalled()
  })

  it('hears of neither once he is gone', async () => {
    const { cleanup, filterHandlers, priceHandlers, mocks } = await town()
    let finish!: () => void
    mocks.getPrices.mockReturnValue(new Promise((resolve) => { finish = () => resolve({ prices: PRICES, updatedAt: 0 }) }))
    await look(item())
    cleanup()
    finish()
    await wait()
    expect(said()).toBeNull()
    expect(filterHandlers.size).toBe(0)
    expect(priceHandlers.size).toBe(0)
    expect(relayed.size).toBe(0)
  })
})

describe('things that happen in Scalpel', () => {
  beforeEach(() => {
    script.text = SCRIPT.replace('## Traded', `## Down
when: tier changed
moved: down
- Down it goes.
## Nothing
when: no item found
times: 3 in 30s
always: yes
- Dry fire.
## Wait
when: trade rate limit
always: yes
- Wait.
## Hit
when: live search hit
always: yes
- Found one.

## Traded`)
  })

  it('says each of them, also with the game behind Scalpel', async () => {
    const { send, happen } = await setup({ recent: [HIDEOUT] })
    happen({ type: 'live-search-hit' })
    expect(said()).toBe('Found one.')
    send(BLUR)
    happen({ type: 'trade-rate-limited', until: Date.now() + 60_000 })
    expect(said()).toBe('Wait.')
    happen({ type: 'no-item-found' })
    happen({ type: 'no-item-found' })
    expect(said()).toBe('Wait.')
    happen({ type: 'no-item-found' })
    expect(said()).toBe('Dry fire.')
  })

  it('keeps a live search hit for when you can see him', async () => {
    const { send, happen } = await setup({ recent: [HIDEOUT] })
    send(BLUR)
    happen({ type: 'live-search-hit' })
    expect(said()).toBeNull()
  })

  it('prefers the move over the filter change that comes with it', async () => {
    const { happen, changeFilter } = await setup({ recent: [HIDEOUT] })
    happen({ type: 'tier-changed', baseTypes: ['Chaos Orb'], direction: 'down' })
    expect(said()).toBe('Down it goes.')
    await wait(150)
    changeFilter()
    expect(said()).toBe('Down it goes.')
    await wait(1000)
    changeFilter()
    expect(said()).toBe('New filter.')
  })

  it.each(['up', undefined] as const)('leaves a move %s to the filter change', async (direction) => {
    const { happen, changeFilter } = await setup({ recent: [HIDEOUT] })
    happen({ type: 'tier-changed', baseTypes: ['Chaos Orb'], direction })
    expect(said()).toBeNull()
    changeFilter()
    expect(said()).toBe('New filter.')
  })

  it('leaves a live search hit out right after your death, when the balloon takes clicks', async () => {
    const { send, happen } = await setup({ recent: [MAP] })
    send(slain())
    happen({ type: 'live-search-hit' })
    expect(said()).toBe('You died.')
    await wait(10_000)
    happen({ type: 'live-search-hit' })
    expect(said()).toBe('Found one.')
  })

  it('ignores what it does not know, and says nothing while hidden or gone', async () => {
    const { happen, report, cleanup, appHandlers } = await setup({ recent: [HIDEOUT] })
    happen({ type: 'something new' } as never)
    report(false)
    happen({ type: 'live-search-hit' })
    expect(said()).toBeNull()
    cleanup()
    expect(appHandlers.size).toBe(0)
  })

  it('works on a Scalpel without any of it', async () => {
    const { send, data, cleanup } = await setup({ recent: [HIDEOUT], scalpel: null })
    send(TRADE)
    expect(said()).toBe('Nice trade.')
    await wait(1000)
    expect(data.has('scalpel')).toBe(false)
    expect(cleanup).not.toThrow()
  })
})

describe('an update of Scalpel', () => {
  beforeEach(() => {
    script.text = SCRIPT.replace('## Traded', '## News\nwhen: scalpel updated\nalways: yes\n- An update.\n\n'
      + '## Hello\nwhen: game started\nalways: yes\n- Hi.\n\n## Traded')
  })

  it('is news once, in place of his greeting', async () => {
    const first = await setup({ recent: [LAUNCH], stored: { scalpel: '1.1.0' }, scalpel: '1.1.1' })
    await wait(5000)
    expect(said()).toBeNull()
    expect(first.data.get('scalpel')).toBe('1.1.0')
    first.send(HIDEOUT)
    expect(said()).toBe('An update.')
    await wait(1000)
    expect(said()).toBe('An update.')
    expect(first.data.get('scalpel')).toBe('1.1.1')
    first.send(LAUNCH, HIDEOUT)
    expect(said()).toBe('Hi.')
  })

  it.each([
    ['the first time he runs', undefined, '1.1.1'],
    ['with the same version', '1.1.1', '1.1.1'],
    ['after going back to an older one', '1.2.0', '1.1.1'],
    ['with something else in the storage', 7, '1.1.1'],
  ])('is no news %s', async (_, last, version) => {
    const { data } = await setup({ recent: [HIDEOUT], stored: last === undefined ? {} : { scalpel: last }, scalpel: version })
    await wait(1000)
    expect(said()).toBe('Hi.')
    expect(data.get('scalpel')).toBe(version)
  })

  it('greets you when he only makes a face about it, or has no line', async () => {
    script.text = script.text.replace('- An update.', '- {boss} is new.')
    await setup({ recent: [HIDEOUT], stored: { scalpel: '1.1.0' }, scalpel: '1.1.1' })
    await wait(1000)
    expect(said()).toBe('Hi.')
  })
})

describe('the start of the game', () => {
  const greet = () => {
    script.text = SCRIPT.replace('## Traded', '## Hello\nwhen: game started\nalways: yes\n- Hi.\n\n## Traded')
  }

  it('is when he first sees you in an area', async () => {
    greet()
    await setup({ recent: [HIDEOUT] })
    expect(said()).toBeNull()
    await wait(1000)
    expect(said()).toBe('Hi.')
  })

  it('comes before anything about the area itself', async () => {
    greet()
    script.text = script.text.replace('where: map\nalways: yes', 'where: map')
    const { send } = await setup()
    send(MAP)
    expect(said()).toBe('Hi.')
  })

  it('waits for an area after a launch, whatever the last game left behind', async () => {
    greet()
    const host = await setup({ recent: [HIDEOUT, LAUNCH], zone: 'HideoutCanal' })
    await wait(60_000)
    expect(said()).toBeNull()
    expectNothingClickable(host)
    host.send(HIDEOUT)
    await wait(1000)
    expect(said()).toBe('Hi.')
  })

  it('waits until he is shown', async () => {
    greet()
    const { report } = await setup({ recent: [HIDEOUT], stored: { hidden: true }, visible: false })
    await wait(5000)
    expect(said()).toBeNull()
    report(true)
    await wait(1000)
    expect(said()).toBe('Hi.')
  })
})

describe('the mouse', () => {
  it('takes clicks in town', async () => {
    const host = await setup({ recent: [HIDEOUT] })
    expect(host.region()).toEqual({ x: 1336, y: 503, width: 240, height: 217 })
    expect(him().disabled).toBe(false)
  })

  it('lets go when a map starts, before he says anything', async () => {
    const host = await setup({ recent: [HIDEOUT] })
    host.send(slain())
    expect(host.region()).not.toBeNull()
    const from = host.regions.length
    host.send(MAP)
    expect(said()).toBe('A map.')
    expect(host.regions.slice(from).every((rect) => rect === null)).toBe(true)
    expectNothingClickable(host)
    await wait(5000)
    expectNothingClickable(host)
  })

  it('takes clicks on the balloon only after a death in a map, until death buttons is over', async () => {
    const host = await setup({ recent: [MAP] })
    expectNothingClickable(host)
    await wait(300)
    host.send(slain())
    expect(host.region()).toEqual(balloonBox())
    expect(him().disabled).toBe(true)
    await wait(5000)
    press('It was lag')
    expect(host.region()).toEqual(balloonBox())
    await wait(4999)
    expect(host.region()).toEqual(balloonBox())
    await wait(1)
    expectNothingClickable(host)
    expect(said()).toBeNull()
  })

  it('starts the time again with each death', async () => {
    const host = await setup({ recent: [MAP] })
    host.send(slain())
    await wait(8000)
    host.send(slain())
    await wait(8000)
    expect(host.region()).toEqual(balloonBox())
    await wait(2000)
    expectNothingClickable(host)
  })

  it.each([['a joke', 'Testchar'], ['a question', 'Newchar']])(
    'lets go in the next map right after a death, with %s open', async (_, name) => {
      const host = await setup({ recent: [MAP] })
      host.send(slain(name))
      expect(host.region()).not.toBeNull()
      host.send(area('MapBeach', 777))
      expectNothingClickable(host)
      await wait(3000)
      expectNothingClickable(host)
    })

  it("leaves the mouse alone after a party member's death", async () => {
    const host = await setup({ recent: [MAP] })
    host.send(logLine(': Friendo has joined the area.'), TRADE)
    host.send(slain('Friendo'))
    expect(said()).toBe('Not you.')
    expectNothingClickable(host)
  })

  it("keeps his question when somebody else dies, and gives no other line its clicks", async () => {
    const host = await setup({ recent: [MAP] })
    host.send(logLine(': Friendo has joined the area.'), slain('Newchar'), slain('Friendo'), TRADE)
    host.changeFilter()
    host.happen({ type: 'no-item-found' })
    expect(said()).toBe('Somebody called Newchar just died. Was that you?')
    press('Someone else')
    expectNothingClickable(host)
    host.send(slain('Newchar'))
    expect(said()).toBe('Not you.')
    expectNothingClickable(host)
  })

  it("leaves your own death's balloon alone when somebody else dies", async () => {
    const host = await setup({ recent: [MAP] })
    host.send(logLine(': Friendo has joined the area.'), slain(), slain('Friendo'))
    expect(said()).toBe('You died.')
    await wait(10_000)
    host.send(slain('Friendo'))
    expect(said()).toBe('Not you.')
    expectNothingClickable(host)
  })

  it('sends the same region again every second', async () => {
    const host = await setup({ recent: [HIDEOUT] })
    const before = host.regions.length
    await wait(3000)
    expect(host.regions.slice(before)).toEqual(Array(3).fill(host.region()))
  })
})

describe('starting up', () => {
  it('says the lines from GitHub', async () => {
    const host = fakeContext({ names: ['Testchar'] })
    host.mocks.getRecentLogLines.mockResolvedValue([HIDEOUT])
    host.mocks.fetch.mockImplementation(async (url) =>
      new Response(url.endsWith('.md') ? SCRIPT.replace('- Nice trade.', '- Fresh trade.') : 'BossRoom: the Boss'))
    render(host)
    await wait()
    host.send(TRADE)
    expect(said()).toBe('Fresh trade.')
  })

  it('takes no clicks and stores no lines when he is stopped while they download', async () => {
    const host = fakeContext()
    host.mocks.getRecentLogLines.mockResolvedValue([HIDEOUT])
    host.mocks.fetch.mockImplementation(async (url) => {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      return new Response(url.endsWith('.md') ? SCRIPT : 'BossRoom: the Boss')
    })
    const cleanup = render(host)
    await wait(500)
    cleanup()
    await wait(5000)
    expect(document.querySelector('.scalpy')).toBeNull()
    expect(host.regions.at(-1)).toBeNull()
    expect(host.data.size).toBe(0)
  })

  it.each(['HideoutCanal', 'hideoutcanal', '1_1_town', 'G1_Town'])('takes clicks with only the zone %s', async (zone) => {
    const host = await setup({ zone })
    expect(host.region()).not.toBeNull()
    expect(said()).toBeNull()
  })

  it.each(['MapStrand', 'MapHideoutLookalike', '1_1_town_2', undefined])('takes none with only the zone %s', async (zone) => {
    expectNothingClickable(await setup({ zone }))
  })

  it('believes an area line over the zone', async () => {
    expectNothingClickable(await setup({ recent: [MAP], zone: 'HideoutCanal' }))
  })

  it('is silent about old lines and uses the newest area', async () => {
    const host = await setup({ recent: [MAP, slain(), slain('Newchar'), HIDEOUT, TRADE] })
    expect(said()).toBeNull()
    expect(host.region()).not.toBeNull()
    expect(host.data.has('used')).toBe(false)
  })

  it('knows from old lines who else is there', async () => {
    script.text = SCRIPT.replace('## Traded', '## Level\nwhen: level up\nalways: yes\n- Level {level}.\n\n## Traded')
    const { send } = await setup({ recent: [logLine(': Friendo has joined the area.'), HIDEOUT] })
    send(logLine(': Friendo (Witch) is now level 42'))
    expect(said()).toBeNull()
    send(logLine(': Newchar (Witch) is now level 43'))
    expect(said()).toBe('Level 43.')
  })

  it('knows from old lines that the game is in the background', async () => {
    const { send } = await setup({ recent: [FOCUS, HIDEOUT, BLUR] })
    send(slain())
    expect(said()).toBeNull()
  })

  it('knows from old lines that a new launch is in front', async () => {
    const { send } = await setup({ recent: [HIDEOUT, BLUR, LAUNCH] })
    send(slain())
    expect(said()).toBe('You died.')
  })

  it('knows from old lines that a new launch went to the background', async () => {
    const { send } = await setup({ recent: [HIDEOUT, LAUNCH, BLUR] })
    send(slain())
    expect(said()).toBeNull()
  })

  it('uses lines that arrive while loading, and says nothing about them', async () => {
    const host = fakeContext({ names: ['Testchar'] })
    let finish!: (lines: string[]) => void
    host.mocks.getRecentLogLines.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    render(host)
    host.send(MAP, slain())
    await wait()
    finish([HIDEOUT])
    await wait()
    expect(said()).toBeNull()
    expectNothingClickable({ region: () => host.regions.at(-1) })
  })

  it('starts without a region, before anything is loaded', () => {
    const host = fakeContext()
    render(host)
    expect(host.regions).toEqual([null])
  })

  it.each([
    ['missing', {}],
    ['malformed', { names: 'Testchar', used: [1], talk: 'loud', position: { x: 'left', y: null }, hidden: 'no' }],
    ['half malformed', { names: [7, null], used: { 'Death: any other': 'You died.' }, position: { x: NaN, y: 0 } }],
  ])('copes with %s storage', async (_, stored) => {
    const host = fakeContext(stored)
    host.mocks.getRecentLogLines.mockResolvedValue([HIDEOUT])
    render(host)
    await wait()
    expect(host.regions.at(-1)).toEqual({ x: 1336, y: 503, width: 240, height: 217 })
    host.send(slain())
    press('That was me')
    expect(said()).toBe('You died.')
    await wait()
    expect(host.data.get('names')).toEqual(['Testchar'])
  })

  it('copes when nothing can be read', async () => {
    const host = fakeContext()
    host.mocks.get.mockRejectedValue(new Error('no'))
    host.mocks.getRecentLogLines.mockRejectedValue(new Error('no'))
    host.mocks.isOverlayVisible.mockRejectedValue(new Error('no'))
    render(host)
    await wait()
    host.send(HIDEOUT)
    him().click()
    expect(said()).toBe('Careful.')
  })

  it('uses what was stored', async () => {
    const { send, region } = await setup({
      recent: [HIDEOUT], stored: { talk: 'deaths', position: { x: 0.5, y: 0.5 }, used: { Tips: ['Tip one.'] } },
    })
    expect(region()).toMatchObject({ x: 800, y: 450 })
    send(TRADE)
    expect(said()).toBeNull()
    send(slain())
    expect(said()).toBe('You died.')
    openSettings()
    expect(document.querySelector('[aria-pressed=true]')?.textContent).toBe('Only when I die')
  })

  it('logs the problems in his script and carries on', async () => {
    script.text = SCRIPT.replace('mood: smug', 'mood: smgu')
    const { send, mocks } = await setup({ recent: [HIDEOUT] })
    expect(mocks.log).toHaveBeenCalledWith(expect.stringMatching(/^scalpy\.md line \d+: .*smgu/))
    send(TRADE)
    expect(said()).toBe('Nice trade.')
  })
})

describe('hidden or not', () => {
  it('remembers the hotkey', async () => {
    const { report, data, send } = await setup({ recent: [HIDEOUT] })
    report(false)
    await hiddenIsStored(send)
    expect(data.get('hidden')).toBe(true)
    report(true)
    await wait()
    expect(data.get('hidden')).toBe(false)
  })

  it('hides him at once, but stores it only once the game has gone on for over 3 s', async () => {
    const host = await setup({ recent: [HIDEOUT] })
    host.report(false)
    expect(host.region()).toBeNull()
    await wait(3000)
    host.send(CHAT)
    await wait(60_000)
    expect(host.data.get('hidden')).toBe(false)
    host.send(CHAT)
    await wait()
    expect(host.data.get('hidden')).toBe(true)
  })

  it.each([['the game was closed', false], ['he is shown again', true]])('stores no hide when %s', async (_, shown) => {
    const { report, data, send } = await setup({ recent: [HIDEOUT] })
    report(false)
    await wait(1000)
    send(CHAT)
    await wait(60_000)
    if (shown) report(true)
    else send(LAUNCH)
    await hiddenIsStored(send)
    expect(data.get('hidden')).toBe(false)
  })

  it('says and asks nothing while hidden, but keeps counting', async () => {
    const host = await setup({ recent: [HIDEOUT] })
    host.report(false)
    expectNothingClickable(host)
    host.send(MAP, slain(), slain('Newchar'), HIDEOUT)
    await wait(600_000)
    expect(said()).toBeNull()
    expect(host.data.has('used')).toBe(false)
    expectNothingClickable(host)
    host.report(true)
    expect(host.region()).not.toBeNull()
  })

  it('is shown by the first use of the hotkey', async () => {
    const host = await setup({ recent: [HIDEOUT], stored: { hidden: true }, visible: true })
    expect(host.data.get('hidden')).toBe(false)
    expect(host.region()).not.toBeNull()
  })

  it('goes by the stored value when Scalpel says he is not showing', async () => {
    const shown = await setup({ recent: [HIDEOUT], stored: { hidden: false }, visible: false })
    expect(shown.region()).not.toBeNull()
    const hidden = await setup({ recent: [HIDEOUT], stored: { hidden: true }, visible: false })
    expect(hidden.region()).toBeNull()
    expect(hidden.data.get('hidden')).toBe(true)
  })

  it('believes a report that comes while loading', async () => {
    const host = fakeContext({ names: ['Testchar'] })
    host.mocks.getRecentLogLines.mockResolvedValue([HIDEOUT])
    render(host)
    host.report(false)
    await wait()
    expect(host.regions.at(-1)).toBeNull()
    expect(host.data.get('hidden')).toBe(false)
    await hiddenIsStored(host.send)
    expect(host.data.get('hidden')).toBe(true)
  })

  it.each([['', [], true], [', unless the game was closed', [LAUNCH], false]])(
    'stores a hide while still loading%s', async (_, lines, stored) => {
      const host = fakeContext({ hidden: false })
      host.mocks.getRecentLogLines.mockReturnValue(new Promise(() => {}))
      render(host)
      host.report(false)
      host.send(...lines)
      await hiddenIsStored(host.send)
      expect(host.data.get('hidden')).toBe(stored)
    })

  it('stores no hide when he was removed', async () => {
    const { report, data, send, mocks } = await setup({ recent: [HIDEOUT] })
    data.clear()
    mocks.set.mockClear()
    report(false)
    await hiddenIsStored(send)
    expect(mocks.set).not.toHaveBeenCalled()
  })

  it('stores no hide when the storage cannot be read', async () => {
    const { report, data, send, mocks } = await setup({ recent: [HIDEOUT] })
    report(false)
    mocks.get.mockRejectedValue(new Error('no'))
    await hiddenIsStored(send)
    expect(data.get('hidden')).toBe(false)
  })

  it('stores the first hide ever, also when he loaded in the background', async () => {
    const { report, data, send } = await setup({ recent: [HIDEOUT], visible: false })
    expect(data.get('hidden')).toBe(false)
    report(false)
    await hiddenIsStored(send)
    expect(data.get('hidden')).toBe(true)
  })

  it('stores no hide when he is shown again while it reads the storage', async () => {
    const { report, data, send } = await setup({ recent: [HIDEOUT] })
    report(false)
    await wait(5000)
    send(CHAT)
    report(true)
    await wait()
    expect(data.get('hidden')).toBe(false)
  })

  it("doesn't make Go away stick", async () => {
    const { send, report, region, data, mocks } = await setup({ recent: [HIDEOUT] })
    send(TRADE)
    press('Go away')
    expect(mocks.closeOverlay).toHaveBeenCalledOnce()
    expect(region()).toBeNull()
    report(false)
    await hiddenIsStored(send)
    expect(data.get('hidden')).toBe(false)
    report(true)
    report(false)
    await hiddenIsStored(send)
    expect(data.get('hidden')).toBe(true)
  })

  it('stores the next hotkey hide when Go away was never reported', async () => {
    const { send, report, data } = await setup({ recent: [HIDEOUT] })
    send(TRADE)
    press('Go away')
    report(true)
    report(false)
    await hiddenIsStored(send)
    expect(data.get('hidden')).toBe(true)
  })
})

describe('with the main window', () => {
  /** Both copies of the plugin, on one storage and one log. */
  async function both(stored: Record<string, unknown> = {}) {
    const overlay = await setup({ recent: [HIDEOUT], stored })
    vi.resetModules()
    const main = fakeContext(overlay.data)
    ;(await import('./index.ts')).default(main.ctx)
    main.mocks.openOverlay.mockImplementation(() => overlay.report(true))
    return {
      ...overlay,
      openOverlay: main.mocks.openOverlay,
      async log(...lines: string[]) {
        main.send(...lines)
        overlay.send(...lines)
        await wait()
      },
    }
  }

  it('comes back after the game was closed and started again', async () => {
    const { log, report, data, region, openOverlay } = await both()
    await log(FOCUS)
    report(false)
    await wait(1000)
    await log(CHAT)
    await wait(60_000)
    await log(LAUNCH, CHAT)
    expect(data.get('hidden')).toBe(false)
    expect(region()).toBeNull()
    await log(FOCUS)
    expect(openOverlay).toHaveBeenCalledTimes(2)
    // Nothing to click at the login screen.
    expect(region()).toBeNull()
    await log(HIDEOUT)
    expect(region()).not.toBeNull()
    await wait(5000)
    await log(CHAT)
    expect(data.get('hidden')).toBe(false)
  })

  it('comes back after Go away when the game is started again', async () => {
    const { log, report, region, openOverlay } = await both()
    await log(FOCUS, TRADE)
    press('Go away')
    report(false)
    await wait(5000)
    await log(CHAT, BLUR, FOCUS)
    expect(openOverlay).toHaveBeenCalledOnce()
    await log(LAUNCH, FOCUS)
    expect(openOverlay).toHaveBeenCalledTimes(2)
    // Nothing to click at the login screen.
    expect(region()).toBeNull()
    await log(HIDEOUT)
    expect(region()).not.toBeNull()
  })

  it('stays away after the hotkey, also when the game is started again', async () => {
    const { log, report, region, openOverlay } = await both()
    await log(FOCUS)
    report(false)
    await wait(5000)
    await log(CHAT)
    await log(LAUNCH, FOCUS, HIDEOUT)
    expect(openOverlay).toHaveBeenCalledOnce()
    expect(region()).toBeNull()
  })
})

describe('his settings', () => {
  it('stores how much he talks', async () => {
    const { send, data } = await setup({ recent: [HIDEOUT] })
    openSettings()
    press('Only when I die')
    await wait()
    expect(data.get('talk')).toBe('deaths')
    send(TRADE)
    expect(said()).toBeNull()
  })

  it('forgets your characters', async () => {
    const { send, data } = await setup({ recent: [HIDEOUT] })
    openSettings()
    press('Forget my characters')
    await wait()
    expect(data.get('names')).toEqual([])
    send(slain())
    expect(said()).toBe('Somebody called Testchar just died. Was that you?')
  })

  it('stores where you put him', async () => {
    const { data } = await setup({ recent: [HIDEOUT] })
    const mouse = (target: EventTarget, type: string, x: number, buttons: number) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: 600, buttons }))
    mouse(him(), 'pointerdown', 1400, 1)
    mouse(window, 'pointermove', 864, 1)
    mouse(window, 'pointerup', 864, 0)
    await wait()
    expect(data.get('position')).toEqual({ x: 0.5, y: 503 / 900 })
  })

  it('logs a failed save without names or log lines', async () => {
    const { send, mocks } = await setup({ recent: [HIDEOUT] })
    mocks.set.mockRejectedValue(new Error('Could not write Newchar'))
    send(slain('Newchar'))
    press('That was me')
    await wait()
    expect(said()).toBe('You died.')
    expect(mocks.log).toHaveBeenCalled()
    expect(mocks.log.mock.calls.flat().map(String).join()).not.toMatch(/Newchar|slain/)
  })
})

describe('cleanup', () => {
  it('leaves one of him after render, cleanup, render', async () => {
    const host = fakeContext({ names: ['Testchar'] })
    host.mocks.getRecentLogLines.mockResolvedValue([HIDEOUT])
    render(host)()
    render(host)
    await wait()
    expect(document.querySelectorAll('.scalpy')).toHaveLength(1)
    expect(host.visibilityHandlers.size).toBe(1)
    host.send(slain())
    expect(document.querySelectorAll('.scalpy-balloon')).toHaveLength(1)
    expect(host.mocks.set.mock.calls.filter(([key]) => key === 'used')).toHaveLength(1)
  })

  it('lets go of the mouse when Scalpel reloads his window, and never takes it back', async () => {
    const host = await setup({ recent: [HIDEOUT] })
    host.send(slain())
    expect(host.region()).not.toBeNull()
    window.dispatchEvent(new Event('pagehide'))
    expect(host.region()).toBeNull()
    const { length } = host.regions
    host.send(HIDEOUT, slain())
    host.report(true)
    window.dispatchEvent(new Event('resize'))
    await wait(20_000)
    host.cleanup()
    expect(host.regions).toHaveLength(length)
    expect(host.mocks.unsubscribeLog).toHaveBeenCalledOnce()
  })

  it('takes no clicks when his window reloads while he loads', async () => {
    const host = fakeContext()
    host.mocks.getRecentLogLines.mockResolvedValue([HIDEOUT])
    render(host)
    window.dispatchEvent(new Event('pagehide'))
    await wait(5000)
    expect(host.regions.every((rect) => rect === null)).toBe(true)
    expect(document.querySelector('.scalpy')).toBeNull()
  })

  it('takes everything away', async () => {
    const host = await setup({ recent: [HIDEOUT] })
    host.send(slain())
    const saves = host.mocks.set.mock.calls.length
    host.cleanup()
    expect(host.region()).toBeNull()
    const { length } = host.regions
    window.dispatchEvent(new Event('pagehide'))
    expect(document.querySelector('.scalpy')).toBeNull()
    expect(host.visibilityHandlers.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    host.send(MAP, slain())
    host.report(false)
    await wait(20_000)
    // the opener's stays, his own is gone
    expect(host.mocks.unsubscribeLog).toHaveBeenCalledOnce()
    expect(host.lineHandlers.size).toBe(1)
    expect(host.regions).toHaveLength(length)
    expect(host.mocks.set.mock.calls).toHaveLength(saves)
  })
})
