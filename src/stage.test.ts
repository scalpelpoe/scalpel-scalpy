import type { Button, FixedText, Mood, Settings } from './content.ts'
import type { Say, Talk } from './director.ts'
import { type Clickable, type Rect, type Stage, type StageOptions, clickable, createStage } from './stage.ts'

const setMood = vi.hoisted(() => vi.fn<(mood: Mood) => void>())
const stop = vi.hoisted(() => vi.fn())
vi.mock('./draw.ts', async (original) => ({
  ...(await original<typeof import('./draw.ts')>()),
  createPuppet: () => ({ setMood, start() {}, stop }),
}))

const settings: Settings = {
  gap: 180_000, balloon: 6000, deathButtons: 10_000,
  comebackWithin: 600_000, streakWindow: 600_000, size: 240,
}
const fixed: FixedText = {
  'go away': 'Go away',
  'ask name': 'Was {name} you?',
  'ask yes': 'Yes',
  'ask no': 'No',
  settings: 'How much?',
  'talk deaths': 'Deaths',
  'talk normal': 'Normal',
  'talk chatty': 'Lots',
  'forget names': 'Forget',
}
const TOWN = 20_000
const HIM = { width: 240, height: 217 }

const stand: Button = { label: 'Stand still', onDeath: 'He did not get tired.' }
const lag: Button = { label: 'It was lag', reply: 'Lag. Yes.' }
const line = (more: Partial<Say> = {}): Say => ({ trigger: 'Bad tip', mood: 'tip', text: 'Stand still.', buttons: [], ...more })

let size: { width: number; height: number }
let balloonHeight: number
let stages: Stage[] = []
let observers: { notify(): void; watched: Set<Element> }[]

beforeEach(() => {
  vi.useFakeTimers()
  size = { width: 1600, height: 900 }
  balloonHeight = 120
  observers = []
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => size.width)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() => size.height)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return parseFloat(this.style.width)
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => balloonHeight)
  vi.stubGlobal('ResizeObserver', class {
    watched = new Set<Element>()
    notify: () => void
    constructor(notify: () => void) {
      this.notify = notify
      observers.push(this)
    }
    observe(element: Element) { this.watched.add(element) }
    unobserve(element: Element) { this.watched.delete(element) }
    disconnect() { this.watched.clear() }
  })
})
afterEach(() => {
  for (const stage of stages.splice(0)) stage.destroy()
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  setMood.mockClear()
  stop.mockClear()
})

function setup(mode: Clickable | null = 'all', more: Partial<StageOptions> = {}) {
  let talk: Talk = 'normal'
  const regions: (Rect | null)[] = []
  const calls = {
    onButton: vi.fn(), onAgain: vi.fn(), onPoke: vi.fn(), onLeave: vi.fn(),
    onTalk: vi.fn((next: Talk) => { talk = next }), onForgetNames: vi.fn(), onMove: vi.fn(),
  }
  const root = document.createElement('div')
  document.body.append(root)
  const stage: Stage = createStage(root, {
    settings, fixed, position: null, talk: () => talk, setRegion: (rect) => regions.push(rect), ...calls, ...more,
  })
  stages.push(stage)
  if (mode) stage.setClickable(mode)
  const him = root.querySelector<HTMLElement>('.scalpy-him')!
  return { root, stage, calls, regions, him, region: () => regions.at(-1) }
}

const balloon = () => document.querySelector<HTMLElement>('.scalpy-balloon')
const said = () => document.querySelector('.scalpy-text')?.textContent ?? null
const buttons = () => [...(balloon()?.querySelectorAll('button') ?? [])]
const labels = () => buttons().map((button) => button.textContent)
const press = (label: string) => buttons().find((button) => button.textContent === label)!.click()
const mood = () => setMood.mock.lastCall?.[0]

/** Every drawn element that takes the mouse, as the browser would work it out. */
function mouseTargets(root: HTMLElement): string[] {
  const parts = [...root.querySelectorAll('*')].filter((element) => element.localName !== 'style')
  const taking = parts.filter((element) => getComputedStyle(element).pointerEvents !== 'none')
  return [...new Set(taking.map((element) => element.closest('.scalpy-balloon, .scalpy-him')?.className ?? 'other'))].sort()
}

const boxOf = (element: HTMLElement, height: number): Rect => ({
  x: parseFloat(element.style.left), y: parseFloat(element.style.top), width: parseFloat(element.style.width), height,
})
const balloonBox = () => boxOf(balloon()!, balloonHeight)
const himBox = (him: HTMLElement) => boxOf(him, HIM.height)
const around = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return {
    x, y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  }
}
const everything = () => ({ x: 0, y: 0, ...size })

const mouse = (target: EventTarget, type: string, x: number, y: number, more: PointerEventInit = {}) => {
  const event = new PointerEvent(type, {
    bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, ...more,
  })
  target.dispatchEvent(event)
  return event
}
const rightClick = (target: EventTarget) => {
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
  target.dispatchEvent(event)
  return event
}

describe('clickable', () => {
  const at = (place: 'town' | 'hideout' | 'map' | 'boss', msSinceDeath: number | null = null) =>
    clickable({ place, msSinceDeath, deathButtons: 10_000 })

  it('is only clickable where it is safe', () => {
    expect(at('town')).toBe('all')
    expect(at('hideout')).toBe('all')
    expect(at('map')).toBe('none')
    expect(at('boss')).toBe('none')
    expect(at('map', 5_000)).toBe('balloon')
    expect(at('boss', 0)).toBe('balloon')
    expect(at('map', 10_000)).toBe('balloon')
    expect(at('map', 10_001)).toBe('none')
    expect(at('town', 5_000)).toBe('all')
  })
})

describe('what takes the mouse', () => {
  it('takes nothing until it is told to', () => {
    const { root, region, stage } = setup(null)
    expect(region()).toBeNull()
    expect(mouseTargets(root)).toEqual([])
    stage.say(line({ buttons: [stand] }))
    expect(region()).toBeNull()
    expect(mouseTargets(root)).toEqual([])
    expect(labels()).toEqual([])
  })

  it('takes him and the balloon in town', () => {
    const { root, region, stage, him } = setup('all')
    expect(mouseTargets(root)).toEqual(['scalpy-him'])
    expect(region()).toEqual(himBox(him))
    stage.say(line())
    expect(mouseTargets(root)).toEqual(['scalpy-balloon', 'scalpy-him'])
    expect(region()).toEqual(around(himBox(him), balloonBox()))
    press('Go away')
    expect(mouseTargets(root)).toEqual(['scalpy-him'])
    expect(region()).toEqual(himBox(him))
  })

  it('takes only the balloon after a death', () => {
    const { root, region, stage } = setup('balloon')
    expect(region()).toBeNull()
    expect(mouseTargets(root)).toEqual([])
    stage.say(line())
    expect(region()).toEqual(balloonBox())
    expect(mouseTargets(root)).toEqual(['scalpy-balloon'])
    expect(labels()).toEqual(['Go away'])
    press('Go away')
    expect(region()).toBeNull()
    expect(mouseTargets(root)).toEqual([])
  })

  it('lets go of the mouse at once on entering a map', () => {
    const { root, region, stage } = setup('all')
    stage.say(line({ buttons: [stand, lag], again: 'Another tip' }))
    expect(labels()).toHaveLength(4)
    stage.setClickable('none')
    expect(region()).toBeNull()
    expect(labels()).toEqual([])
    expect(mouseTargets(root)).toEqual([])
    expect(said()).toBe('Stand still.')
  })

  it.each<[Clickable, Clickable]>([
    ['none', 'balloon'], ['none', 'all'], ['balloon', 'all'], ['all', 'balloon'],
  ])('changes from %s to %s with a line open', (from, to) => {
    const { root, region, stage, him } = setup(from)
    stage.say(line({ buttons: [stand] }))
    stage.setClickable(to)
    expect(labels()).toEqual(['Stand still', 'Go away'])
    expect(region()).toEqual(to === 'all' ? around(himBox(him), balloonBox()) : balloonBox())
    expect(mouseTargets(root)).toEqual(to === 'all' ? ['scalpy-balloon', 'scalpy-him'] : ['scalpy-balloon'])
  })

  // The host applies a null at once, but a new rectangle only on the next mouse move.
  describe('after a death, lets go of the old rectangle before taking a new one', () => {
    /** What was sent since, without repeats. */
    const sent = (regions: (Rect | null)[], since: number) =>
      regions.slice(since).filter((rect, i, all) => i === 0 || JSON.stringify(rect) !== JSON.stringify(all[i - 1]))

    it.each<[string, (stage: Stage) => void]>([
      ['line', (stage) => stage.say(line({ text: 'More.' }))],
      ['reply', (stage) => stage.reply('More.', 'smug')],
      ['question', (stage) => stage.ask('Someone', () => {})],
    ])('for a new %s', (_, speak) => {
      const { stage, regions } = setup('balloon')
      stage.say(line())
      balloonHeight = 60
      const since = regions.length
      speak(stage)
      expect(sent(regions, since)).toEqual([null, balloonBox()])
    })

    it('for a new line of the same size', () => {
      const { stage, regions } = setup('balloon')
      stage.say(line())
      const since = regions.length
      stage.say(line({ text: 'More.' }))
      expect(sent(regions, since)).toEqual([null, balloonBox()])
    })

    it('when the balloon changes size', () => {
      const { stage, regions } = setup('balloon')
      stage.say(line())
      balloonHeight = 60
      const since = regions.length
      observers.forEach((observer) => observer.notify())
      expect(sent(regions, since)).toEqual([null, balloonBox()])
    })

    it('on coming from town', () => {
      const { stage, regions } = setup('all')
      stage.say(line())
      const since = regions.length
      stage.setClickable('balloon')
      expect(sent(regions, since)).toEqual([null, balloonBox()])
    })

    it('but keeps one that did not change', () => {
      const { stage, regions } = setup('balloon')
      stage.say(line())
      const since = regions.length
      stage.setClickable('balloon')
      observers.forEach((observer) => observer.notify())
      expect(sent(regions, since)).toEqual([balloonBox()])
    })
  })

  it('stays out of the way in a map whatever happens', () => {
    const { root, region, stage, him, calls } = setup('none')
    const expectNothing = () => {
      expect(region()).toBeNull()
      expect(mouseTargets(root)).toEqual([])
      expect(labels()).toEqual([])
    }
    const things: (() => void)[] = [
      () => stage.say(line({ buttons: [stand], again: 'Another tip' })),
      () => stage.reply('Fine.', 'smug'),
      () => stage.ask('Someone', () => {}),
      () => stage.setClickable('none'),
      () => { observers.forEach((observer) => observer.notify()) },
      () => { window.dispatchEvent(new Event('resize')) },
      () => { mouse(him, 'pointerdown', 1400, 600); mouse(window, 'pointermove', 900, 300); mouse(window, 'pointerup', 900, 300) },
      () => { rightClick(him) },
      () => him.click(),
      () => { vi.advanceTimersByTime(30_000) },
    ]
    for (const thing of things) {
      thing()
      expectNothing()
    }
    for (const call of Object.values(calls)) expect(call).not.toHaveBeenCalled()
  })

  it('draws everything inside one wrapper that lets clicks through', () => {
    const { root, stage } = setup('all')
    stage.say(line())
    expect(root.children).toHaveLength(1)
    const wrapper = root.children[0] as HTMLElement
    expect(getComputedStyle(wrapper).pointerEvents).toBe('none')
    expect(wrapper.style.position).toBe('absolute')
  })

  it('does not run a button that was already taken away', () => {
    const { stage, calls } = setup('all')
    stage.say(line({ buttons: [stand] }))
    const [old] = buttons()
    stage.setClickable('none')
    old.click()
    expect(calls.onButton).not.toHaveBeenCalled()
    expect(said()).toBe('Stand still.')
  })
})

describe('the balloon', () => {
  it('shows names as text', () => {
    const { stage } = setup('all')
    stage.ask('<b>x</b>', () => {})
    expect(said()).toBe('Was <b>x</b> you?')
    expect(balloon()!.querySelector('b')).toBeNull()
    stage.ask('$&$1', () => {})
    expect(said()).toBe('Was $&$1 you?')
    stage.say(line({ text: '<i>y</i>', buttons: [{ label: '<u>z</u>' }] }))
    expect(said()).toBe('<i>y</i>')
    expect(labels()[0]).toBe('<u>z</u>')
    expect(balloon()!.querySelector('i, u')).toBeNull()
  })

  it('adds "Another tip" and "Go away" after the line\'s own buttons', () => {
    const { stage } = setup('all')
    stage.say(line({ buttons: [stand, lag], again: 'Another tip' }))
    expect(labels()).toEqual(['Stand still', 'It was lag', 'Another tip', 'Go away'])
    stage.say(line())
    expect(labels()).toEqual(['Go away'])
  })

  it('gives a reply no buttons and a question only yes and no', () => {
    const { stage } = setup('all')
    stage.reply('Lag. Yes.', 'smug')
    expect(said()).toBe('Lag. Yes.')
    expect(mood()).toBe('smug')
    expect(labels()).toEqual([])
    stage.ask('Someone', () => {})
    expect(labels()).toEqual(['Yes', 'No'])
  })

  it('closes before it calls back, so the callback can speak', () => {
    const { stage, calls } = setup('all')
    calls.onButton.mockImplementation((button: Button) => {
      expect(balloon()).toBeNull()
      stage.reply(button.reply!, 'laugh')
    })
    stage.say(line({ buttons: [lag] }))
    const [button] = buttons()
    button.click()
    button.click()
    expect(calls.onButton).toHaveBeenCalledExactlyOnceWith(lag)
    expect(said()).toBe('Lag. Yes.')
    expect(mood()).toBe('laugh')
  })

  it('calls back for another line and for going away', () => {
    const { stage, calls } = setup('all')
    stage.say(line({ again: 'Another tip' }))
    press('Another tip')
    expect(calls.onAgain).toHaveBeenCalledExactlyOnceWith('Bad tip')
    expect(calls.onLeave).not.toHaveBeenCalled()
    stage.say(line())
    press('Go away')
    expect(calls.onLeave).toHaveBeenCalledOnce()
    expect(balloon()).toBeNull()
  })

  it.each([['Yes', true], ['No', false]])('answers a question: %s', (label, isMe) => {
    const { stage } = setup('balloon')
    const answer = vi.fn()
    stage.ask('Someone', answer)
    press(label)
    expect(answer).toHaveBeenCalledExactlyOnceWith(isMe)
    expect(balloon()).toBeNull()
  })

  it('calls nothing when a question is replaced or runs out', () => {
    const { stage } = setup('all')
    const answer = vi.fn()
    stage.ask('Someone', answer)
    stage.say(line())
    expect(document.querySelectorAll('.scalpy-balloon')).toHaveLength(1)
    stage.ask('Someone', answer)
    vi.advanceTimersByTime(TOWN)
    expect(balloon()).toBeNull()
    expect(answer).not.toHaveBeenCalled()
  })

  it('only changes his face when there is no text', () => {
    const { stage, region, him } = setup('all')
    stage.say(line())
    stage.say(line({ text: null, mood: 'laugh' }))
    expect(balloon()).toBeNull()
    expect(region()).toEqual(himBox(him))
    expect(mood()).toBe('laugh')
    vi.advanceTimersByTime(settings.balloon - 1)
    expect(mood()).toBe('laugh')
    vi.advanceTimersByTime(1)
    expect(mood()).toBe('idle')
  })

  it('never makes a face last longer or shorter by moving between places', () => {
    const { stage } = setup('none')
    stage.say(line({ text: null, mood: 'laugh' }))
    vi.advanceTimersByTime(3000)
    stage.setClickable('all')
    stage.setClickable('none')
    vi.advanceTimersByTime(2999)
    expect(mood()).toBe('laugh')
    vi.advanceTimersByTime(1)
    expect(mood()).toBe('idle')
  })
})

describe('how long a balloon stays', () => {
  /** Runs the clock and checks the balloon closes exactly then. */
  const expectClosesAfter = (ms: number) => {
    vi.advanceTimersByTime(ms - 1)
    expect(balloon()).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(balloon()).toBeNull()
    expect(mood()).toBe('idle')
  }

  it.each<[Clickable, number]>([
    ['none', settings.balloon], ['balloon', settings.deathButtons], ['all', TOWN],
  ])('%s: %i ms', (mode, ms) => {
    const { stage } = setup(mode)
    stage.say(line())
    expect(mood()).toBe('tip')
    expectClosesAfter(ms)
  })

  it('starts the clock again for a new line', () => {
    const { stage } = setup('none')
    stage.say(line())
    vi.advanceTimersByTime(4000)
    stage.say(line({ text: 'More.' }))
    expectClosesAfter(settings.balloon)
  })

  it('works whichever comes first, the line or the place', () => {
    const { stage } = setup('none')
    stage.say(line())
    stage.setClickable('balloon')
    expectClosesAfter(settings.deathButtons)
  })

  it('does not start again when told the same place twice', () => {
    const { stage } = setup('all')
    stage.say(line())
    vi.advanceTimersByTime(TOWN - 1000)
    stage.setClickable('all')
    expectClosesAfter(1000)
  })

  it('leaves a town line up for the map time at most', () => {
    const { stage } = setup('all')
    stage.say(line())
    stage.setClickable('none')
    expectClosesAfter(settings.balloon)

    stage.setClickable('all')
    stage.say(line())
    vi.advanceTimersByTime(TOWN - 2000)
    stage.setClickable('none')
    expectClosesAfter(2000)
  })

  it('closes a death line at once when the death time is over', () => {
    const { stage, region } = setup('balloon')
    stage.say(line())
    stage.setClickable('none')
    expect(balloon()).toBeNull()
    expect(region()).toBeNull()
    expect(mood()).toBe('idle')
  })

  it.each<Clickable>(['balloon', 'all'])('closes a question at once on leaving %s for a map', (mode) => {
    const { stage, region } = setup(mode)
    const answer = vi.fn()
    stage.ask('Someone', answer)
    stage.setClickable('none')
    expect(balloon()).toBeNull()
    expect(region()).toBeNull()
    expect(answer).not.toHaveBeenCalled()
  })

  it.each(['pointerenter', 'pointermove'])('starts the town clock again on %s, and needs no pointerleave to close', (type) => {
    const { stage } = setup('all')
    stage.say(line())
    vi.advanceTimersByTime(15_000)
    mouse(balloon()!, type, 0, 0, { buttons: 0 })
    expectClosesAfter(TOWN)
  })

  it('leaves a line up for the map time at most after the mouse was on it', () => {
    const { stage } = setup('all')
    stage.say(line())
    vi.advanceTimersByTime(TOWN - 2000)
    mouse(balloon()!, 'pointermove', 0, 0, { buttons: 0 })
    stage.setClickable('none')
    expectClosesAfter(settings.balloon)
  })

  it.each<[Clickable, number]>([
    ['none', settings.balloon], ['balloon', settings.deathButtons],
  ])('is not kept up by the mouse in %s', (mode, ms) => {
    const { stage } = setup(mode)
    stage.say(line())
    vi.advanceTimersByTime(ms - 1000)
    mouse(balloon()!, 'pointerenter', 0, 0, { buttons: 0 })
    mouse(balloon()!, 'pointermove', 0, 0, { buttons: 0 })
    expectClosesAfter(1000)
  })
})

describe('clicking and dragging him', () => {
  const drag = (him: HTMLElement, from: [number, number], to: [number, number]) => {
    mouse(him, 'pointerdown', ...from)
    mouse(window, 'pointermove', ...to)
  }

  it('starts 24 px from the right and 180 px from the bottom', () => {
    const { him } = setup('all')
    expect(himBox(him)).toEqual({ x: 1600 - 24 - 240, y: 900 - 180 - 217, ...HIM })
    size = { width: 1000, height: 700 }
    window.dispatchEvent(new Event('resize'))
    expect(himBox(him)).toEqual({ x: 1000 - 24 - 240, y: 700 - 180 - 217, ...HIM })
  })

  it('counts under 5 px as a poke', () => {
    const { him, calls } = setup('all')
    const before = himBox(him)
    drag(him, [1400, 600], [1403, 603])
    mouse(window, 'pointerup', 1403, 603)
    expect(calls.onPoke).toHaveBeenCalledOnce()
    expect(calls.onMove).not.toHaveBeenCalled()
    expect(himBox(him)).toEqual(before)
  })

  it('can be poked with the keyboard, but only in town', () => {
    const { him, calls, stage } = setup('all')
    him.click()
    expect(calls.onPoke).toHaveBeenCalledOnce()
    stage.setClickable('balloon')
    him.click()
    him.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(calls.onPoke).toHaveBeenCalledOnce()
  })

  it('drags from 5 px, and holds the whole stage while it does', () => {
    const { him, calls, region, stage } = setup('all')
    stage.say(line())
    const before = himBox(him)
    drag(him, [1400, 600], [1395, 600])
    expect(himBox(him)).toEqual({ ...before, x: before.x - 5 })
    mouse(window, 'pointermove', 700, 300)
    expect(himBox(him)).toEqual({ ...before, x: before.x - 700, y: before.y - 300 })
    expect(region()).toEqual(everything())
    observers.forEach((observer) => observer.notify())
    expect(region()).toEqual(everything())
    expect(calls.onMove).not.toHaveBeenCalled()

    mouse(window, 'pointerup', 700, 300)
    // the browser sends a click after every press
    mouse(him, 'click', 700, 300, { detail: 1 })
    expect(calls.onPoke).not.toHaveBeenCalled()
    expect(calls.onMove).toHaveBeenCalledExactlyOnceWith({ x: (before.x - 700) / 1600, y: (before.y - 300) / 900 })
    expect(region()).toEqual(around(himBox(him), balloonBox()))
    mouse(window, 'pointermove', 100, 100)
    expect(himBox(him).x).toBe(before.x - 700)
  })

  it('keeps him inside the window', () => {
    const { him, calls } = setup('all')
    drag(him, [1400, 600], [-5000, -5000])
    expect(himBox(him)).toEqual({ x: 0, y: 0, ...HIM })
    mouse(window, 'pointermove', 5000, 5000)
    expect(himBox(him)).toEqual({ x: 1360, y: 683, ...HIM })
    mouse(window, 'pointerup', 5000, 5000)
    expect(calls.onMove).toHaveBeenCalledExactlyOnceWith({ x: 1360 / 1600, y: 683 / 900 })
  })

  it('puts him where he was left, and back inside if that is off the edge', () => {
    expect(himBox(setup('all', { position: { x: 0.25, y: 0.5 } }).him)).toEqual({ x: 400, y: 450, ...HIM })
    expect(himBox(setup('all', { position: { x: 7, y: -3 } }).him)).toEqual({ x: 1360, y: 0, ...HIM })
    const { him, region } = setup('all', { position: { x: 0.8, y: 0.7 } })
    size = { width: 800, height: 600 }
    window.dispatchEvent(new Event('resize'))
    expect(himBox(him)).toEqual({ x: 560, y: 383, ...HIM })
    expect(region()).toEqual(himBox(him))
    size = { width: 1600, height: 900 }
    window.dispatchEvent(new Event('resize'))
    expect(himBox(him)).toEqual({ x: 1280, y: 630, ...HIM })
  })

  it('drops the drag when a map starts', () => {
    const { him, calls, region, root, stage } = setup('all')
    const before = himBox(him)
    drag(him, [1400, 600], [1300, 600])
    stage.setClickable('none')
    expect(region()).toBeNull()
    expect(mouseTargets(root)).toEqual([])
    expect(calls.onMove).toHaveBeenCalledExactlyOnceWith({ x: (before.x - 100) / 1600, y: before.y / 900 })
    mouse(window, 'pointermove', 900, 300)
    mouse(window, 'pointerup', 900, 300)
    expect(himBox(him).x).toBe(before.x - 100)
    expect(region()).toBeNull()
    expect(calls.onMove).toHaveBeenCalledOnce()
    expect(calls.onPoke).not.toHaveBeenCalled()
  })

  it('does not poke when a map starts between press and release', () => {
    const { him, calls, region, stage } = setup('all')
    mouse(him, 'pointerdown', 1400, 600)
    stage.setClickable('none')
    mouse(window, 'pointerup', 1400, 600)
    expect(region()).toBeNull()
    expect(calls.onPoke).not.toHaveBeenCalled()
  })

  it.each<[string, () => void]>([
    ['the release was missed', () => mouse(window, 'pointermove', 800, 300, { buttons: 0 })],
    ['the left button comes up while another is held', () => mouse(window, 'pointermove', 1300, 600, { buttons: 2 })],
    ['only the other button is seen coming up', () => mouse(window, 'pointerup', 1300, 600, { button: 2, buttons: 0 })],
    ['the press is cancelled', () => mouse(window, 'pointercancel', 800, 300)],
    ['the window loses focus', () => window.dispatchEvent(new Event('blur'))],
  ])('lets go of the whole stage when %s', (_, happen) => {
    const { him, calls, region } = setup('all')
    drag(him, [1400, 600], [1300, 600])
    expect(region()).toEqual(everything())
    happen()
    expect(region()).toEqual(himBox(him))
    expect(calls.onMove).toHaveBeenCalledOnce()
    expect(calls.onPoke).not.toHaveBeenCalled()
  })

  it.each<[string, () => void]>([
    ['comes up while another is held', () => mouse(window, 'pointermove', 1400, 600, { buttons: 2 })],
    ['is only noticed when another comes up', () => mouse(window, 'pointerup', 1400, 600, { button: 2, buttons: 0 })],
  ])('lets go without a poke when the left button %s', (_, happen) => {
    const { him, calls, region } = setup('all')
    mouse(him, 'pointerdown', 1400, 600)
    mouse(window, 'pointermove', 1400, 600, { button: 2, buttons: 3 })
    expect(region()).toEqual(everything())
    happen()
    expect(region()).toEqual(himBox(him))
    mouse(window, 'pointerup', 1400, 600, { button: 2, buttons: 0 })
    expect(calls.onPoke).not.toHaveBeenCalled()
    expect(calls.onMove).not.toHaveBeenCalled()
  })

  it('ignores the other mouse buttons for poking and dragging', () => {
    const { him, calls, region } = setup('all')
    const before = himBox(him)
    mouse(him, 'pointerdown', 1400, 600, { button: 2, buttons: 2 })
    mouse(window, 'pointermove', 1200, 600, { buttons: 2 })
    mouse(window, 'pointerup', 1200, 600, { button: 2, buttons: 0 })
    expect(himBox(him)).toEqual(before)
    expect(region()).toEqual(before)
    expect(calls.onPoke).not.toHaveBeenCalled()
  })
})

describe('the settings balloon', () => {
  it('opens on right-click, marks the current choice, and has only its own buttons', () => {
    const { him, stage, calls } = setup('all')
    stage.say(line())
    expect(rightClick(him).defaultPrevented).toBe(true)
    expect(said()).toBe('How much?')
    expect(labels()).toEqual(['Deaths', 'Normal', 'Lots', 'Forget'])
    expect(buttons().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', null])
    press('Lots')
    expect(calls.onTalk).toHaveBeenCalledExactlyOnceWith('chatty')
    expect(balloon()).toBeNull()
    rightClick(him)
    expect(buttons().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', null])
    press('Deaths')
    expect(calls.onTalk).toHaveBeenLastCalledWith('deaths')
    rightClick(him)
    press('Normal')
    expect(calls.onTalk).toHaveBeenLastCalledWith('normal')
    rightClick(him)
    press('Forget')
    expect(calls.onForgetNames).toHaveBeenCalledOnce()
  })

  it('opens only in town', () => {
    const { him, stage } = setup('balloon')
    stage.say(line())
    rightClick(him)
    expect(said()).toBe('Stand still.')
  })

  it('closes at once on entering a map', () => {
    const { him, stage, region } = setup('all')
    rightClick(him)
    stage.setClickable('none')
    expect(balloon()).toBeNull()
    expect(region()).toBeNull()
  })

  it('stays open when he makes a face, and so does a question', () => {
    const { him, stage } = setup('all')
    for (const [open, words] of [[() => rightClick(him), 'How much?'], [() => stage.ask('Someone', vi.fn()), 'Was Someone you?']] as const) {
      open()
      vi.advanceTimersByTime(TOWN - 1000)
      stage.say(line({ text: null, mood: 'bored' }))
      expect(said()).toBe(words)
      expect(mood()).toBe('bored')
      vi.advanceTimersByTime(1000)
      expect(balloon()).toBeNull()
      expect(mood()).toBe('idle')
    }
  })

  it('keeps the browser menu away from the balloon too', () => {
    const { stage } = setup('all')
    stage.say(line())
    expect(rightClick(balloon()!).defaultPrevented).toBe(true)
    expect(said()).toBe('Stand still.')
  })
})

describe('where the balloon goes', () => {
  const place = (x: number, y: number) => {
    stages.pop()?.destroy()
    const { stage, him } = setup('all', { position: { x: x / size.width, y: y / size.height } })
    stage.say(line())
    const box = balloonBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(size.width)
    expect(box.y + box.height).toBeLessThanOrEqual(size.height)
    return { side: balloon()!.dataset.side, box, him: himBox(him) }
  }

  it('goes to his left with 300 px of room, and above him with less', () => {
    expect(place(300, 500).side).toBe('left')
    const above = place(299, 500)
    expect(above.side).toBe('above')
    expect(above.box.y + above.box.height).toBeLessThanOrEqual(above.him.y)
    expect(place(0, 500).side).toBe('above')
  })

  it('goes to his right when there is no room left or above', () => {
    const { side, box, him } = place(0, 20)
    expect(side).toBe('right')
    expect(box.x).toBeGreaterThan(him.x + him.width / 2)
  })

  it('stays on his roomier side when the window is too narrow for either', () => {
    size = { width: 500, height: 400 }
    expect(place(250, 20).side).toBe('left')
    expect(place(20, 20).side).toBe('right')
  })

  it('stays inside at every corner', () => {
    for (const x of [0, 500, 1360]) for (const y of [0, 300, 683]) place(x, y)
  })

  it('follows the text when its height changes', () => {
    const { stage, region, him } = setup('all')
    stage.say(line())
    const before = balloonBox()
    expect(observers.some((observer) => observer.watched.has(balloon()!))).toBe(true)
    balloonHeight = 200
    observers.forEach((observer) => observer.notify())
    expect(balloonBox().y).toBe(before.y - 80)
    expect(region()).toEqual(around(himBox(him), balloonBox()))
  })
})

describe('destroy', () => {
  it('leaves nothing behind', () => {
    const { stage, root, region, regions, him, calls } = setup('all')
    stage.say(line())
    mouse(him, 'pointerdown', 1400, 600)
    mouse(window, 'pointermove', 1300, 600)
    stage.destroy()
    expect(root.childElementCount).toBe(0)
    expect(region()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
    expect(stop).toHaveBeenCalledOnce()
    expect(observers.every((observer) => observer.watched.size === 0)).toBe(true)

    calls.onMove.mockClear()
    const count = regions.length
    mouse(window, 'pointermove', 900, 300)
    mouse(window, 'pointerup', 900, 300)
    window.dispatchEvent(new Event('resize'))
    window.dispatchEvent(new Event('blur'))
    stage.say(line())
    stage.say(line({ text: null }))
    stage.reply('Hm.', 'smug')
    stage.ask('Someone', () => {})
    stage.setClickable('all')
    expect(regions.slice(count).every((rect) => rect === null)).toBe(true)
    expect(calls.onMove).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    expect(root.childElementCount).toBe(0)
  })
})

it('draws him again when the window changes, as the pixel ratio may have', () => {
  const { stage } = setup('all')
  stage.say(line({ mood: 'smug' }))
  setMood.mockClear()
  window.dispatchEvent(new Event('resize'))
  expect(setMood).toHaveBeenCalledExactlyOnceWith('smug')
})
