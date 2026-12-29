import { parseContent } from './content.ts'
import { createDirector, fill, type Memory } from './director.ts'
import type { Moment } from './tracker.ts'

const MIN = 60_000

function content(triggers: string) {
  const parsed = parseContent(`# Triggers\n\n${triggers}`)
  expect(parsed.problems).toEqual([])
  return parsed
}
const make = (triggers: string, memory: Memory = { used: {}, talk: 'normal' }, random = () => 0) =>
  createDirector(content(triggers), memory, random)

const moment = (more: Partial<Moment> = {}): Moment => ({ place: 'map', visits: 1, values: {}, ...more })
const death = (more: Partial<Moment> = {}) => moment({ when: 'death', ...more })
const level = (more: Partial<Moment> = {}) => moment({ when: 'level up', ...more })

const checked = (item: Partial<NonNullable<Moment['item']>>): Partial<Moment> =>
  ({ when: 'item checked', item: { names: [], identified: true, ...item } })

/** One trigger with no lines, so a fit is a face and a miss is null. */
const fits = (condition: string, more: Partial<Moment>) =>
  make(`## T\nwhen: ${more.when ?? 'death'}\n${condition}`).consider(death(more), 0) !== null

it('uses the first trigger that fits', () => {
  const d = make('## A\nwhen: death\nwhere: map\nmood: laugh\n- upper\n## B\nwhen: death\n- lower')
  expect(d.consider(death(), 0)).toEqual({ trigger: 'A', mood: 'laugh', text: 'upper', buttons: [] })
})

it('stays quiet when the winner is on cooldown', () => {
  const d = make('## A\nwhen: death\nwhere: map\ncooldown: 20m\nalways: yes\n- upper\n## B\nwhen: death\nalways: yes\n- lower')
  d.consider(death(), 0)
  expect(d.consider(death(), MIN)).toBeNull()
  expect(d.consider(death(), 20 * MIN)?.text).toBe('upper')
})

it('waits for the gap between lines', () => {
  const d = make('## A\nwhen: death\n- a\n## B\nwhen: level up\n- b')
  d.consider(death(), 0)
  expect(d.consider(level(), 2 * MIN)).toBeNull()
  expect(d.consider(level(), 3 * MIN)?.text).toBe('b')
})

it('ignores the gap with always', () => {
  const d = make('## A\nwhen: death\n- a\n## B\nwhen: level up\nalways: yes\n- b\n## C\nwhen: poke\n- c')
  d.consider(death(), 0)
  expect(d.consider(level(), 1000)?.text).toBe('b')
  expect(d.lastSpokeAt).toBe(1000)
  expect(d.consider(moment({ when: 'poke' }), 3 * MIN)).toBeNull()
})

it('counts times, even while on cooldown', () => {
  const triggers = '## A\nwhen: failed craft\ntimes: 3 in 30s\ncooldown: 1m\nalways: yes\n- a'
  const fail = moment({ when: 'failed craft' })
  const d = make(triggers)
  expect(d.consider(fail, 0)).toBeNull()
  expect(d.consider(fail, 1000)).toBeNull()
  expect(d.consider(fail, 2000)?.text).toBe('a')
  for (const t of [50_000, 55_000]) expect(d.consider(fail, t)).toBeNull()
  expect(d.consider(fail, 62_000)?.text).toBe('a')

  const late = make(triggers)
  late.consider(fail, 0)
  late.consider(fail, 20_000)
  expect(late.consider(fail, 31_000)).toBeNull()

  const exact = make(triggers)
  exact.consider(fail, 0)
  exact.consider(fail, 1000)
  expect(exact.consider(fail, 30_000)).toBeNull()
})

it('only counts times for the winner', () => {
  const d = make('## A\nwhen: death\nwhere: boss\n- a\n## B\nwhen: death\ntimes: 2 in 1h\n- b')
  expect(d.consider(death({ place: 'boss' }), 0)?.text).toBe('a')
  expect(d.consider(death(), 4 * MIN)).toBeNull()
})

it('leaves a moment to the triggers below until the times are reached', () => {
  const d = make('## Many\nwhen: filter changed\ntimes: 3 in 10m\ncooldown: 2h\nalways: yes\n- many\n## One\nwhen: filter changed\nalways: yes\n- one')
  const said = [0, 1, 2, 3, 20].map((min) => d.consider(moment({ when: 'filter changed' }), min * MIN)?.text)
  // The fourth is still one of many, so it's quiet with them.
  expect(said).toEqual(['one', 'one', 'many', undefined, 'one'])
})

it('reads 3+ as three or more', () => {
  expect(fits('deaths in a row: 3+', { deathsInARow: 4 })).toBe(true)
  expect(fits('deaths in a row: 3, 5', { deathsInARow: 4 })).toBe(false)
  expect(fits('deaths in a row: 3, 5', { deathsInARow: 5 })).toBe(true)
  expect(fits('deaths in map: 3', { deathsInMap: 3 })).toBe(true)
})

it.each<[string, Partial<Moment>, boolean]>([
  ['where: map', { place: 'boss' }, true],
  ['where: map', { place: 'town' }, false],
  ['where: boss', { place: 'map' }, false],
  ['where: town', { place: 'town' }, true],
  ['where: town', { place: 'hideout' }, false],
  ['where: hideout', { place: 'hideout' }, true],
  ['where: hideout', { place: 'town' }, false],
  ['where: map', { place: 'hideout' }, false],
  ['first visit: yes', { visits: 1 }, true],
  ['first visit: yes', { visits: 2 }, false],
  ['deaths in map: 3', {}, false],
  ['deaths in a row: 1+', {}, false],
  ['after level up: 2m', { sinceLevelUp: 2 * MIN - 1 }, true],
  ['after level up: 2m', { sinceLevelUp: 2 * MIN }, false],
  ['after level up: 2m', {}, false],
  ['after entering: 20s', { sinceEntering: 19_999 }, true],
  ['after entering: 20s', { sinceEntering: 20_000 }, false],
  ['after entering: 20s', {}, false],
  ['away: 10m to 4h', { when: 'back from afk', away: 10 * MIN }, true],
  ['away: 10m to 4h', { when: 'back from afk', away: 240 * MIN }, true],
  ['away: 10m to 4h', { when: 'back from afk', away: 10 * MIN - 1 }, false],
  ['away: 10m to 4h', { when: 'back from afk', away: 240 * MIN + 1 }, false],
  ['away: 10m to 4h', { when: 'back from afk' }, false],
  ['idle: 8m', { when: 'idle in town', idle: 8 * MIN }, true],
  ['idle: 8m', { when: 'idle in town', idle: 8 * MIN - 1 }, false],
  ['idle: 8m', { when: 'idle in town' }, false],
  ['item: mirror of  KALANDRA', checked({ names: ['Mirror of Kalandra', 'Mirror of Kalandra'] }), true],
  ['item: Heavy Belt', checked({ names: ['Mageblood', 'Heavy Belt'] }), true],
  ['item: Mirror', checked({ names: ['Mirror of Kalandra'] }), false],
  ['item: Mirror', { when: 'item checked' }, false],
  ['rarity: normal', checked({ rarity: 'normal' }), true],
  ['rarity: normal', checked({ rarity: 'rare' }), false],
  ['rarity: normal', checked({}), false],
  ['moved: down', { when: 'tier changed', moved: 'down' }, true],
  ['moved: down', { when: 'tier changed', moved: 'up' }, false],
  ['moved: down', { when: 'tier changed' }, false],
  ['identified: no', checked({ identified: false }), true],
  ['identified: no', checked({ identified: true }), false],
  ['identified: yes', checked({ identified: true }), true],
  ['price: over 1 div', checked({ price: 1.1 }), true],
  ['price: over 1 div', checked({ price: 1 }), false],
  ['price: over 1 div', checked({}), false],
  ['price: under 0.5 div', checked({ price: 0.4 }), true],
  ['price: under 0.5 div', checked({ price: 0.5 }), false],
  ['price: under 0.5 div', checked({}), false],
])('%s with %o fits: %s', (condition, more, expected) => {
  expect(fits(condition, more)).toBe(expected)
})

it('only makes the face for a trigger with no lines', () => {
  const d = make('## A\nwhen: death\nmood: laugh\nagain: More')
  const face = { trigger: 'A', mood: 'laugh', text: null, buttons: [] }
  expect(d.consider(death(), 0)).toEqual(face)
  expect(d.consider(death(), 1)).toEqual(face)
  expect(d.lastSpokeAt).toBeNull()
})

it('waits for the cooldown between faces, but not for the gap', () => {
  const d = make('## A\nwhen: level up\nalways: yes\n- a\n## B\nwhen: death\ncooldown: 20m')
  d.consider(level(), 0)
  expect(d.consider(death(), 1)).not.toBeNull()
  expect(d.consider(death(), 20 * MIN)).toBeNull()
  expect(d.consider(death(), 20 * MIN + 1)).not.toBeNull()
  d.setTalk('chatty')
  expect(d.consider(death(), 30 * MIN)).toBeNull()
  expect(d.consider(death(), 30 * MIN + 1)).not.toBeNull()
  expect(d.lastSpokeAt).toBe(0)
})

/** Nothing happens in town from `since` on. Returns the minutes in which he did something. */
function quiet(d: ReturnType<typeof make>, since: number, minutes: number) {
  const done: [number, string][] = []
  for (let now = since; now <= since + minutes * MIN; now += 1000) {
    const say = d.consider(moment({ when: 'idle in town', place: 'town', idle: now - since }), now)
    if (say) done.push([(now - since) / MIN, say.text ?? say.mood])
  }
  return done
}

it('makes one idle face in each quiet stretch, also with no cooldown', () => {
  const d = make('## A\nwhen: idle in town\nidle: 2m\nmood: bored')
  expect(quiet(d, 0, 30)).toEqual([[2, 'bored']])
  expect(quiet(d, 40 * MIN, 30)).toEqual([[2, 'bored']])
})

it('still gives a tip after an idle face', () => {
  const d = make('## Tip\nwhen: idle in town\nidle: 8m\ncooldown: 30m\n- Tip.\n## Face\nwhen: idle in town\nidle: 2m\nmood: bored')
  expect(quiet(d, 0, 8)).toEqual([[2, 'bored'], [8, 'Tip.']])
})

describe('time in a map', () => {
  const stayed = (from: number, to: number, more: Partial<Moment> = {}) =>
    moment({ when: 'time in map', stayed: { from: from * 1000, to: to * 1000 }, ...more })

  it('speaks once, when the time is up', () => {
    const d = make('## A\nwhen: time in map\nafter: 69s\nalways: yes\n- nice')
    const said = Array.from({ length: 300 }, (_, i) => d.consider(stayed(i, i + 1), i * 1000)?.text && i + 1).filter(Boolean)
    expect(said).toEqual([69])
  })

  it('keeps maps and hideouts apart', () => {
    const d = make('## A\nwhen: time in map\nafter: 69s\n- map\n## B\nwhen: time in hideout\nafter: 69s\n- hideout')
    expect(d.consider(stayed(68, 69, { when: 'time in hideout', place: 'hideout' }), 0)?.text).toBe('hideout')
  })

  it.each(['map', 'hideout'])('does nothing without a time, in a %s', (place) => {
    const { triggers, settings } = parseContent(`# Triggers\n## A\nwhen: time in ${place}\nalways: yes\n- x`)
    const d = createDirector({ triggers, settings } as ReturnType<typeof parseContent>, { used: {}, talk: 'normal' })
    expect(d.consider(stayed(68, 69, { when: `time in ${place}` as Moment['when'] }), 0)).toBeNull()
  })
})

describe('a chance', () => {
  it.each([[0.2499, 'rare'], [0.25, 'common']])('with a roll of %s he says the %s one', (roll, text) => {
    const d = make('## A\nwhen: death\nchance: 25%\n- rare\n## B\nwhen: death\n- common', undefined, () => roll)
    // Only the roll matters here: each trigger has one line.
    expect(d.consider(death(), 0)?.text).toBe(text)
  })

  it('rolls again each time', () => {
    const rolls = [0.9, 0.9, 0.1, 0]
    const d = make('## A\nwhen: death\nchance: 25%\nalways: yes\n- a', undefined, () => rolls.shift()!)
    expect([0, 1, 2].map((i) => d.consider(death(), i * MIN)?.text)).toEqual([undefined, undefined, 'a'])
  })

  it("doesn't roll for a moment that doesn't fit", () => {
    const random = vi.fn(() => 0)
    make('## A\nwhen: death\nchance: 25%\n- a', undefined, random).consider(level(), 0)
    expect(random).not.toHaveBeenCalled()
  })
})

describe('at random', () => {
  type Director = ReturnType<typeof make>
  /** He's in one place from one minute to another. Returns the minutes in which he did something. */
  function stay(d: Director, place: Moment['place'], from: number, to: number) {
    const done: [number, string][] = []
    for (let now = from * MIN; now < to * MIN; now += 1000) {
      const say = d.consider(moment({ when: 'randomly', place }), now)
      if (say) done.push([now / MIN, say.text ?? say.mood])
    }
    return done
  }
  const PLACES = ['town', 'hideout', 'map'].map((where) => `## ${where}\nwhen: randomly\nevery: 10m to 20m\nwhere: ${where}\n- ${where}`).join('\n')

  it.each([[0, 10], [0.5, 15], [0.999_999, 20]])('waits a time in between: %s gives %s minutes', (random, minutes) => {
    const d = make('## A\nwhen: randomly\nevery: 10m to 20m\n- a', undefined, () => random)
    const [first, second] = stay(d, 'map', 0, 45).map(([minute]) => minute)
    expect(first).toBeCloseTo(minutes, 1)
    expect(second - first).toBeCloseTo(minutes, 1)
  })

  it('picks a new time after each line', () => {
    const randoms = [0, 0, 0.999_999, 0]
    const d = make('## A\nwhen: randomly\nevery: 10m to 20m\n- a', undefined, () => randoms.shift() ?? 0)
    const [first, second] = stay(d, 'map', 0, 45).map(([minute]) => minute)
    expect(first).toBeCloseTo(10, 1)
    expect(second - first).toBeCloseTo(20, 1)
  })

  it('has other lines for each place, and counts only the time there', () => {
    const d = make(PLACES, undefined, () => 0)
    expect(stay(d, 'town', 0, 6)).toEqual([])
    expect(stay(d, 'hideout', 6, 14)).toEqual([])
    expect(stay(d, 'town', 14, 19).map(([, text]) => text)).toEqual(['town'])
    expect(stay(d, 'hideout', 19, 28).map(([, text]) => text)).toEqual(['hideout'])
    expect(stay(d, 'boss', 28, 39).map(([, text]) => text)).toEqual(['map'])
  })

  it("doesn't count the time when nobody was listening", () => {
    const d = make('## A\nwhen: randomly\nevery: 10m to 10m\n- a')
    expect(stay(d, 'map', 0, 5)).toEqual([])
    expect(stay(d, 'map', 65, 69)).toEqual([])
    expect(stay(d, 'map', 69, 71)).toHaveLength(1)
  })

  it('waits for the gap to end, and then says it', () => {
    const d = make('## L\nwhen: level up\nalways: yes\n- l\n## A\nwhen: randomly\nevery: 10m to 10m\n- a')
    expect(stay(d, 'map', 0, 9)).toEqual([])
    d.consider(level(), 9 * MIN)
    expect(stay(d, 'map', 9, 20)).toEqual([[12, 'a']])
  })

  it("lets the next one speak while the first can't yet", () => {
    const d = make('## A\nwhen: randomly\nevery: 1m to 1m\ncooldown: 2h\nalways: yes\n- a\n## B\nwhen: randomly\nevery: 5m to 5m\nalways: yes\n- b')
    expect(stay(d, 'map', 0, 12).map(([, text]) => text)).toEqual(['a', 'b', 'b'])
  })

  it('talks twice as often on "never stop", and not at all on "only when I die"', () => {
    const d = make('## A\nwhen: randomly\nevery: 10m to 10m\n- a')
    d.setTalk('chatty')
    expect(stay(d, 'map', 0, 6)).toEqual([[5, 'a']])
    d.setTalk('deaths')
    expect(stay(d, 'map', 6, 60)).toEqual([])
  })

  it('makes a face without lines', () => {
    expect(stay(make('## A\nwhen: randomly\nevery: 1m to 1m\nmood: bored'), 'map', 0, 3)).toEqual([[1, 'bored'], [2, 'bored']])
  })
})

it('says every line before repeating, and never the last one twice', () => {
  const triggers = '## A\nwhen: death\nalways: yes\n- one\n- two\n- three'
  for (const random of [() => 0, () => 0.999]) {
    const d = make(triggers, undefined, random)
    const said = [0, 1, 2, 3].map((t) => d.consider(death(), t)!.text)
    expect(new Set(said.slice(0, 3)).size).toBe(3)
    expect(said).toContain(said[3])
    expect(said[3]).not.toBe(said[2])
    expect(d.memory.used.A).toEqual([said[3]])
  }
})

it('repeats a single line', () => {
  const d = make('## A\nwhen: death\nalways: yes\n- one')
  d.consider(death(), 0)
  expect(d.consider(death(), 1)?.text).toBe('one')
})

it('remembers used lines without touching what it was given', () => {
  const memory: Memory = { used: { A: ['one {level}'] }, talk: 'normal' }
  const d = make('## A\nwhen: level up\n- one {level}\n- two {level}', memory)
  expect(d.consider(level({ values: { level: '9' } }), 0)?.text).toBe('two 9')
  expect(d.memory).toEqual({ used: { A: ['one {level}', 'two {level}'] }, talk: 'normal' })
  d.setTalk('chatty')
  expect(d.memory.talk).toBe('chatty')
  expect(memory).toEqual({ used: { A: ['one {level}'] }, talk: 'normal' })
})

it('fills in words, in the buttons too', () => {
  const d = make(
    '## A\nwhen: death\nagain: More\n- {boss} won.\n  button: Blame {boss}\n  reply: {boss} did it.\n  on death: {boss} again.',
  )
  expect(d.consider(death({ values: { boss: 'the Maven' } }), 0)).toEqual({
    trigger: 'A',
    mood: 'idle',
    text: 'The Maven won.',
    buttons: [{ label: 'Blame the Maven', reply: 'The Maven did it.', onDeath: '{boss} again.' }],
    again: 'More',
  })
})

it('starts with a capital when the text starts with a word he fills in', () => {
  const values = { boss: 'the Maven', reason: 'état' }
  expect(fill('{boss} beat {boss}.', values)).toBe('The Maven beat the Maven.')
  expect(fill('{reason}', values)).toBe('État')
  expect(fill('so {boss} won.', values)).toBe('so the Maven won.')

  const d = make('## A\nwhen: death\n- {boss} won.')
  d.consider(death({ values }), 0)
  expect(d.memory.used.A).toEqual(['{boss} won.'])
})

it('fills in the again label, and drops it when it needs an unknown word', () => {
  const d = make('## A\nwhen: death\nalways: yes\nagain: More about {boss}\n- Ouch.')
  expect(d.consider(death({ values: { boss: 'the Maven' } }), 0)?.again).toBe('More about the Maven')
  expect(d.consider(death(), 1)).toEqual({ trigger: 'A', mood: 'idle', text: 'Ouch.', buttons: [] })
})

it('keeps a line whose on death needs a word it does not know yet', () => {
  const d = make("## A\nwhen: death\n- Ouch.\n  button: Ok\n  on death: {boss} didn't wait either.")
  expect(d.consider(death(), 0)?.buttons).toEqual([{ label: 'Ok', onDeath: "{boss} didn't wait either." }])
})

it('skips lines that need a word it does not know', () => {
  const d = make('## A\nwhen: death\n- {boss} won.\n- Ouch.\n  button: Blame {boss}\n- Splat.')
  expect(d.consider(death(), 0)?.text).toBe('Splat.')
})

it('says nothing and starts no cooldown when no line can be filled', () => {
  const d = make('## A\nwhen: death\ncooldown: 20m\n- {boss} won.')
  expect(d.consider(death(), 0)).toBeNull()
  expect(d.lastSpokeAt).toBeNull()
  expect(d.memory.used).toEqual({})
  expect(d.consider(death({ values: { boss: 'the Maven' } }), 1)?.text).toBe('The Maven won.')
})

const COMEBACK = `## Tip
when: idle in town
idle: 0
- Stand still.
  button: Ok
  on death: He did not.
## Death
when: death
comebacks: yes
cooldown: 1m
always: yes
again: More
- normal`

function clicked(at: number) {
  const d = make(COMEBACK)
  const tip = d.consider(moment({ when: 'idle in town', idle: 0 }), 0)!
  expect(d.click(tip.buttons[0], at)).toBeNull()
  return d
}

it('uses a saved comeback once', () => {
  const d = clicked(1000)
  expect(d.consider(death(), 2000)).toEqual({ trigger: 'Death', mood: 'idle', text: 'He did not.', buttons: [] })
  expect(d.lastSpokeAt).toBe(2000)
  expect(d.memory.used.Death).toBeUndefined()
  expect(d.consider(death(), 3000)).toBeNull()
  expect(d.consider(death(), 2 * MIN)?.text).toBe('normal')
})

it('lets a comeback expire', () => {
  expect(clicked(0).consider(death(), 11 * MIN)?.text).toBe('normal')
})

it('keeps only the latest comeback', () => {
  const d = clicked(0)
  d.click({ label: 'B', onDeath: 'second' }, 1)
  expect(d.consider(death(), 2)?.text).toBe('second')
})

it('fills a comeback with the words of the death', () => {
  const d = make(COMEBACK)
  d.click({ label: 'B', onDeath: "{boss} didn't wait either." }, 0)
  expect(d.consider(death({ values: { boss: 'the Maven' } }), 1)?.text).toBe("The Maven didn't wait either.")
})

it('keeps a comeback it cannot fill yet, until it expires', () => {
  const d = make(COMEBACK)
  d.click({ label: 'B', onDeath: '{boss} waited.' }, 0)
  expect(d.consider(death(), 1)?.text).toBe('normal')
  expect(d.consider(death({ values: { boss: 'the Maven' } }), 2 * MIN)?.text).toBe('The Maven waited.')

  d.click({ label: 'B', onDeath: '{boss} waited.' }, 3 * MIN)
  expect(d.consider(death(), 5 * MIN)?.text).toBe('normal')
  expect(d.consider(death({ values: { boss: 'the Maven' } }), 14 * MIN)?.text).toBe('normal')
})

it('keeps a comeback while the cooldown blocks its trigger', () => {
  const d = make(COMEBACK)
  d.consider(death(), 0)
  d.click({ label: 'B', onDeath: 'later' }, 1)
  expect(d.consider(death(), 2)).toBeNull()
  expect(d.consider(death(), MIN)?.text).toBe('later')
})

it('keeps a comeback while the gap blocks its trigger', () => {
  const d = make('## A\nwhen: level up\n- a\n## D\nwhen: death\ncomebacks: yes\n- normal')
  d.consider(level(), 0)
  d.click({ label: 'B', onDeath: 'later' }, 1)
  expect(d.consider(death(), 2)).toBeNull()
  expect(d.consider(death(), 3 * MIN)?.text).toBe('later')
})

it('leaves a comeback alone on a trigger without comebacks', () => {
  const d = make('## B\nwhen: death\nwhere: boss\nalways: yes\n- boss line\n## D\nwhen: death\ncomebacks: yes\nalways: yes\n- normal')
  d.click({ label: 'B', onDeath: 'later' }, 0)
  expect(d.consider(death({ place: 'boss' }), 1)?.text).toBe('boss line')
  expect(d.consider(death(), 2)?.text).toBe('later')
})

it('replies to a click', () => {
  const d = make('')
  expect(d.click({ label: 'A', reply: 'Sure.' }, 5)).toBe('Sure.')
  expect(d.lastSpokeAt).toBe(5)
})

it('only speaks about deaths and pokes when asked to', () => {
  const d = make(
    '## D\nwhen: death\n- d\n## S\nwhen: suicide\nalways: yes\n- s\n## P\nwhen: poke\nalways: yes\n- p\n' +
      '## L\nwhen: level up\nalways: yes\n- l\n## Own\nlog: chest\nalways: yes\n- c',
    { used: {}, talk: 'deaths' },
  )
  expect(d.consider(death(), 0)?.text).toBe('d')
  expect(d.consider(moment({ when: 'suicide' }), 0)?.text).toBe('s')
  expect(d.consider(moment({ when: 'poke' }), 0)?.text).toBe('p')
  expect(d.consider(level(), 0)).toBeNull()
  expect(d.consider(moment({ text: 'chest' }), 0)).toBeNull()
  d.setTalk('normal')
  expect(d.consider(level(), 0)?.text).toBe('l')
})

it('halves cooldowns and the gap when chatty', () => {
  const d = make('## A\nwhen: death\ncooldown: 20m\n- a\n## B\nwhen: level up\n- b', { used: {}, talk: 'chatty' })
  d.consider(death(), 0)
  expect(d.consider(level(), 90_000 - 1)).toBeNull()
  expect(d.consider(level(), 90_000)?.text).toBe('b')
  expect(d.consider(death(), 10 * MIN)?.text).toBe('a')
})

it('never fits a trigger that is off', () => {
  expect(make('## A\nwhen: death\noff: yes\n- a').consider(death(), 0)).toBeNull()
})

it('matches your own trigger anywhere in the message, ignoring case', () => {
  const d = make('## A\nlog: chest is locked\nalways: yes\n- a')
  expect(d.consider(moment({ text: ': This Chest Is Locked.' }), 0)?.text).toBe('a')
  expect(d.consider(moment({ text: 'nothing' }), 0)).toBeNull()
  expect(d.consider(moment(), 0)).toBeNull()
})

it('needs both when and log if it has both', () => {
  const d = make('## A\nwhen: death\nlog: slain\nalways: yes\n- a')
  expect(d.consider(death({ text: 'x' }), 0)).toBeNull()
  expect(d.consider(level({ text: 'slain' }), 0)).toBeNull()
  expect(d.consider(death({ text: 'was slain' }), 0)?.text).toBe('a')
})

it('gives another line from the same trigger, ignoring cooldown and gap', () => {
  const d = make('## A\nwhen: level up\ncooldown: 20m\nagain: More\n- one {level}\n- two {level}')
  d.consider(level({ values: { level: '2' } }), 0)
  d.consider(level({ values: { level: '3' } }), 1)
  expect(d.another('A', 2)).toEqual({ trigger: 'A', mood: 'idle', text: 'two 3', buttons: [], again: 'More' })
  expect(d.lastSpokeAt).toBe(2)
  expect(d.another('A', 3)?.text).toBe('one 3')
  expect(d.another('Nobody', 4)).toBeNull()
})

it('gives no other line when it could only repeat itself', () => {
  const d = make('## A\nwhen: death\n- one\n- {boss} won.')
  d.consider(death(), 0)
  expect(d.another('A', 1)).toBeNull()
  expect(d.lastSpokeAt).toBe(0)
  expect(d.memory.used.A).toEqual(['one'])
})
