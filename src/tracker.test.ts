import { parseBosses } from './content.ts'
import { parseLine } from './log.ts'
import { createTracker, type Tracker } from './tracker.ts'

const make = (o: Partial<Parameters<typeof createTracker>[0]> = {}) =>
  createTracker({
    bosses: parseBosses('MavenBoss: the Maven'), streakWindow: 600_000, names: ['Testchar'], ...o,
  })
const send = (t: Tracker, seconds: number, message: string) =>
  t.handle(parseLine(`2026/12/27 10:00:00 1 a [INFO Client 9] ${message}`)!, seconds * 1000)
const feed = (t: Tracker, session: [number, string][]) => session.map(([s, m]) => send(t, s, m))
const momentOf = (fact: ReturnType<Tracker['handle']>) => (fact?.type === 'moment' ? fact.moment : undefined)

const area = (id: string, seed: number) => `Generating level 80 area "${id}" with seed ${seed}`
const slain = (name = 'Testchar') => `: ${name} has been slain.`
const levelUp = (name = 'Testchar') => `: ${name} (Witch) is now level 42`
const town = area('HideoutCanal', 1)

it('counts deaths per map', () => {
  const t = make()
  const facts = feed(t, [
    [0, area('MapStrand', 5)], [1, slain()], [2, town],
    [3, area('MapStrand', 5)], [4, slain()], [5, town],
    [6, area('MapStrand', 5)], [7, slain()],
  ])
  expect([1, 4, 7].map((i) => momentOf(facts[i])?.deathsInMap)).toEqual([1, 2, 3])
  expect(momentOf(facts[7])).toEqual({
    when: 'death', text: slain(), place: 'map', visits: 3, deathsInMap: 3, deathsInARow: 3,
    sinceEntering: 1000, values: { 'map deaths': '3', streak: '3' },
  })
})

it('starts again in a new map', () => {
  const t = make()
  const facts = feed(t, [[0, area('MapStrand', 5)], [1, slain()], [2, area('MapStrand', 6)], [3, slain()]])
  expect(momentOf(facts[3])).toMatchObject({ deathsInMap: 1, visits: 1 })
})

it('counts a streak', () => {
  const t = make()
  const facts = feed(t, [[0, slain()], [500, slain()], [1000, slain()], [1700, slain()]])
  expect(facts.map((f) => momentOf(f)?.deathsInARow)).toEqual([1, 2, 3, 1])
})

it('seed 1 is a town, or a hideout', () => {
  const t = make()
  const [entered, died] = feed(t, [[0, town], [1, slain()]])
  expect(t.place).toBe('hideout')
  expect(momentOf(entered)).toMatchObject({ when: 'enter area', place: 'hideout', visits: 1, sinceEntering: 0 })
  expect(momentOf(died)).toMatchObject({ deathsInARow: 1, values: { streak: '1' } })
  expect(momentOf(died)?.deathsInMap).toBeUndefined()
})

it.each(['HeistHub', 'KalguuranSettlersLeague', 'DeepwaterHub', 'SanctumFoyer_1', 'Sanctum_2_Foyer',
  'Abyss_Hub', 'IncursionHub_2', 'Labyrinth_Airlock'])('hubs are town: %s', (id) => {
  const t = make()
  send(t, 0, area(id, 555))
  expect(t.place).toBe('town')
})

it('only listed bosses count', () => {
  const t = make()
  send(t, 0, area('SettlersBossAlleyway', 5))
  expect(t.place).toBe('map')
})

it('names the boss', () => {
  const t = make()
  const [entered, died] = feed(t, [[0, area('MavenBoss', 5)], [1, slain()]])
  expect(momentOf(entered)?.values).toEqual({ boss: 'the Maven' })
  expect(momentOf(died)).toMatchObject({ place: 'boss', values: { boss: 'the Maven' } })
})

it('is in a map before the first area line', () => {
  const t = make()
  expect(t.place).toBe('map')
  expect(t.tick(600_000, null)).toBeNull()
  expect(momentOf(send(t, 0, slain()))?.sinceEntering).toBeUndefined()
})

/** What he may know of another player's death: that it happened, and nothing with the name in it. */
const someoneElse = (fact: ReturnType<Tracker['handle']>, name: string) => {
  expect(momentOf(fact)).toMatchObject({ when: 'somebody else died', values: {} })
  expect(JSON.stringify(fact)).not.toContain(name)
}

it('knows the deaths of party members from yours', () => {
  const t = make({ names: [] })
  const facts = feed(t, [[0, ': Pal has joined the area.'], [1, slain('Pal')], [2, levelUp('Pal')]])
  expect(momentOf(facts[0])?.when).toBeUndefined()
  someoneElse(facts[1], 'Pal')
  expect(facts[2]).toBeNull()
  send(t, 3, slain('Testchar'))
  expect(t.answer('Testchar', true)?.deathsInARow).toBe(1)
})

it("keeps the player's own name out of the party", () => {
  const t = make()
  send(t, 0, ': Testchar has joined the area.')
  expect(momentOf(send(t, 1, slain()))?.when).toBe('death')
})

it('follows focus', () => {
  const t = make()
  expect(t.focused).toBe(true)
  expect(send(t, 0, '[WINDOW] Lost focus')).toBeNull()
  expect(t.focused).toBe(false)
  expect(send(t, 1, '[WINDOW] Gained focus')).toBeNull()
  expect(t.focused).toBe(true)
})

it('asks about a new name', () => {
  const t = make()
  expect(send(t, 0, slain('Newchar'))).toEqual({ type: 'ask', name: 'Newchar' })
})

it('yes returns the joke', () => {
  const t = make()
  feed(t, [[0, area('MapStrand', 5)], [10, slain('Newchar')], [20, town]])
  expect(t.answer('Newchar', true)).toEqual({
    when: 'death', text: slain('Newchar'), place: 'map', visits: 1, deathsInMap: 1, deathsInARow: 1,
    sinceEntering: 10_000, values: { 'map deaths': '1', streak: '1' },
  })
  expect(t.names()).toContain('Newchar')
})

it('counts a held death at the time it happened', () => {
  const t = make()
  feed(t, [[0, area('MapStrand', 5)], [1, slain('Newchar')], [500, slain()]])
  expect(t.answer('Newchar', true)).toMatchObject({ deathsInMap: 1, deathsInARow: 1 })
  expect(momentOf(send(t, 900, slain()))).toMatchObject({ deathsInMap: 3, deathsInARow: 3 })
})

it('returns the newest held death', () => {
  const t = make()
  feed(t, [[0, area('MapStrand', 5)], [1, slain('Newchar')], [2, area('MapStrand', 6)]])
  expect(send(t, 5, slain('Newchar'))).toEqual({ type: 'ask', name: 'Newchar' })
  expect(t.answer('Newchar', true)).toMatchObject({ deathsInMap: 1, sinceEntering: 3000 })
})

it('no is remembered', () => {
  const t = make()
  send(t, 0, slain('Other'))
  expect(t.answer('Other', false)).toBeNull()
  someoneElse(send(t, 1, slain('Other')), 'Other')
  expect(t.names()).not.toContain('Other')
  expect(momentOf(send(t, 2, slain()))?.deathsInARow).toBe(1)
})

it('counts every held death of a name on a yes', () => {
  const t = make()
  feed(t, [[0, area('MapStrand', 5)], [1, slain('Newchar')], [100, slain('Newchar')]])
  expect(t.answer('Newchar', true)).toMatchObject({ deathsInMap: 2, deathsInARow: 2 })
  expect(momentOf(send(t, 200, slain('Newchar')))).toMatchObject({ deathsInMap: 3, deathsInARow: 3 })
})

it('saves a yes with nothing held', () => {
  const t = make()
  expect(t.answer('Newchar', true)).toBeNull()
  expect(t.names()).toEqual(['Testchar', 'Newchar'])
  expect(momentOf(send(t, 0, slain('Newchar')))?.when).toBe('death')
})

it('remembers a no with nothing held', () => {
  const t = make()
  expect(t.answer('Other', false)).toBeNull()
  someoneElse(send(t, 0, slain('Other')), 'Other')
})

it("ignores a no about one of the player's names", () => {
  const t = make()
  t.answer('Testchar', false)
  t.forgetNames()
  expect(send(t, 0, slain())).toEqual({ type: 'ask', name: 'Testchar' })
  t.answer('Testchar', true)
  t.answer('Testchar', false)
  expect(momentOf(send(t, 1, slain()))?.when).toBe('death')
})

it('drops the other waiting death on a yes, without calling it someone else', () => {
  const t = make()
  feed(t, [[0, slain('Newchar')], [1, slain('Altchar')]])
  expect(t.answer('Newchar', true)).not.toBeNull()
  expect(send(t, 2, slain('Altchar'))).toEqual({ type: 'ask', name: 'Altchar' })
  expect(t.answer('Altchar', true)).toMatchObject({ deathsInARow: 2 })
})

it('forgets names, and answers about them', () => {
  const t = make()
  send(t, 0, slain('Other'))
  t.answer('Other', false)
  t.forgetNames()
  expect(t.names()).toEqual([])
  expect(send(t, 1, slain('Other'))).toEqual({ type: 'ask', name: 'Other' })
  expect(send(t, 2, slain())).toEqual({ type: 'ask', name: 'Testchar' })
})

it('takes unjoined names as the player for the replay', () => {
  const t = make({ names: [], assumeMine: () => true })
  const facts = feed(t, [[0, ': Pal has joined the area.'], [1, slain('Pal')], [2, levelUp('Newchar')], [3, slain('Newchar')]])
  someoneElse(facts[1], 'Pal')
  expect(momentOf(facts[3])).toMatchObject({ when: 'death', sinceLevelUp: 1000 })
})

it('takes a level-up for yours, unless it knows better', () => {
  const t = make()
  const level = (name: string) => momentOf(send(t, 0, levelUp(name)))?.when
  expect(level('Newchar')).toBe('level up')
  expect(t.names()).toEqual(['Testchar'])
  send(t, 0, ': Friendo has joined the area.')
  expect(level('Friendo')).toBeUndefined()
  expect(send(t, 0, slain('Stranger'))).toMatchObject({ type: 'ask' })
  t.answer('Stranger', false)
  expect(level('Stranger')).toBeUndefined()
  expect(level('Testchar')).toBe('level up')
})

it("doesn't measure your death from a stranger's level-up", () => {
  const t = make()
  send(t, 0, levelUp('Stranger'))
  expect(momentOf(send(t, 30, slain()))?.sinceLevelUp).toBeUndefined()
})

it('measures from your own level-up', () => {
  const t = make()
  expect(momentOf(send(t, 0, levelUp()))).toMatchObject({ when: 'level up', values: { level: '42' } })
  expect(momentOf(send(t, 30, slain()))?.sinceLevelUp).toBe(30_000)
})

it.each([
  [': Testchar has committed suicide.', 'suicide', {}],
  [': Failed to apply item: No room.', 'failed craft', { reason: 'No room.' }],
  [': Item on cursor destroyed.', 'item destroyed', {}],
  ['Successfully unallocated passive skill id: life12, name: Thick Skin', 'passive removed', { passive: 'Thick Skin' }],
  [': Trade accepted.', 'trade accepted', {}],
  ['Abnormal disconnect: Timed out.', 'disconnect', { reason: 'Timed out.' }],
])('turns %s into %s', (message, when, values) => {
  expect(momentOf(send(make(), 0, message))).toMatchObject({ when, text: message, values })
})

it.each([': This chest is locked.', ': AFK mode is now ON', ': AFK mode is now OFF'])(
  'leaves %s for log triggers', (message) => {
    const moment = momentOf(send(make(), 0, message))
    expect(moment).toMatchObject({ text: message })
    expect(moment?.when).toBeUndefined()
  })

it('measures time away', () => {
  const t = make()
  const [, back] = feed(t, [[0, ': AFK mode is now ON'], [700, ': AFK mode is now OFF']])
  expect(momentOf(back)).toMatchObject({ when: 'back from afk', away: 700_000 })
})

it('idle needs a town or hideout, and focus', () => {
  const t = make()
  send(t, 0, town)
  expect(t.tick(540_000, null)).toEqual({
    when: 'idle in town', place: 'hideout', visits: 1, idle: 540_000, sinceEntering: 540_000, values: {},
  })
  send(t, 541, '[WINDOW] Lost focus')
  expect(t.tick(542_000, null)).toBeNull()
  send(t, 543, '[WINDOW] Gained focus')
  send(t, 544, area('MapStrand', 5))
  expect(t.tick(1_100_000, null)).toBeNull()
})

it('is not idle while away', () => {
  const t = make()
  feed(t, [[0, town], [1, ': AFK mode is now ON']])
  expect(t.tick(540_000, null)).toBeNull()
})

it('counts idle from the last thing he said, and gives up after 2 hours', () => {
  const t = make()
  feed(t, [[100, town], [400, ': Something happened.']])
  expect(t.tick(700_000, 400_000)?.idle).toBe(300_000)
  expect(t.tick(700_000, 50_000)?.idle).toBe(600_000)
  expect(t.tick(100_000 + 7_200_001, null)).toBeNull()
})

it('gives one tip, then waits for something to happen', () => {
  const t = make()
  send(t, 0, town)
  expect(t.tick(480_000, null)?.idle).toBe(480_000)
  expect(t.tick(2_280_000, 480_000)).toBeNull()
  send(t, 2_300, '[WINDOW] Gained focus')
  expect(t.tick(2_300_000, 480_000)?.idle).toBe(1_820_000)
})

it('can be idle again after a line said in reaction to an event', () => {
  const t = make()
  send(t, 0, town)
  expect(t.tick(480_000, 0)?.idle).toBe(480_000)
})

it('is back once you enter an area, with no welcome back', () => {
  const t = make()
  const [, entered] = feed(t, [[0, ': AFK mode is now ON'], [1, town]])
  expect(momentOf(entered)).toMatchObject({ when: 'enter area' })
  expect(momentOf(entered)?.away).toBeUndefined()
  expect(t.tick(540_000, null)?.when).toBe('idle in town')
  const off = momentOf(send(t, 600, ': AFK mode is now OFF'))
  expect(off?.when).toBeUndefined()
  expect(off?.away).toBeUndefined()
})

const launch = { kind: 'launch', text: '' } as const

describe('arriving', () => {
  it('happens once, in the first area with the game in front', () => {
    const t = make()
    expect(t.arrive(0)).toBeNull()
    feed(t, [[1, '[WINDOW] Lost focus'], [2, town]])
    expect(t.arrive(3000)).toBeNull()
    send(t, 4, '[WINDOW] Gained focus')
    expect(t.arrive(5000)).toMatchObject({ when: 'game started', place: 'hideout' })
    send(t, 6, area('MapStrand', 5))
    expect(t.arrive(7000)).toBeNull()
  })

  it('happens again after a launch, but not at the login screen', () => {
    const t = make()
    feed(t, [[0, town], [1, '[WINDOW] Lost focus']])
    expect(t.handle(launch, 2000)).toBeNull()
    expect(t.focused).toBe(true)
    expect(t.arrive(3000)).toBeNull()
    expect(t.place).toBe('map')
    expect(t.tick(600_000, null)).toBeNull()
    send(t, 601, town)
    expect(t.arrive(602_000)?.when).toBe('game started')
    expect(t.arrive(603_000)).toBeNull()
  })
})

it('notices what the log does not show, and takes it as a sign of life', () => {
  const t = make()
  feed(t, [[0, area('MavenBoss', 5)], [1, town]])
  const item = { names: ['Mirror of Kalandra'], identified: true }
  expect(t.notice('item checked', 600_000, { item, values: { price: '3 div' } })).toMatchObject({
    when: 'item checked', place: 'hideout', item, values: { price: '3 div' },
  })
  expect(t.notice('tier changed', 600_000, { moved: 'down' })).toMatchObject({ when: 'tier changed', moved: 'down', values: {} })
  expect(t.notice('filter changed', 600_000)).toMatchObject({ when: 'filter changed', values: {} })
  expect(t.tick(1_200_000, 500_000)?.when).toBe('idle in town')
})

it("doesn't take a live search hit for a sign of life", () => {
  const t = make()
  feed(t, [[0, town]])
  t.notice('live search hit', 600_000)
  expect(t.tick(1_200_000, 500_000)).toBeNull()
})

describe('time in a map', () => {
  const MAP = area('MapStrand', 5)
  /** Looks every second, as he does, and returns the time each look covers. */
  function look(t: Tracker, from: number, to: number) {
    let last: ReturnType<Tracker['stay']> = null
    for (let s = from; s <= to; s++) last = t.stay(s * 1000)
    return last?.stayed
  }

  it('counts from the entrance, in maps and boss arenas', () => {
    const t = make()
    send(t, 0, MAP)
    expect(look(t, 0, 69)).toEqual({ from: 68_000, to: 69_000 })
    expect(t.stay(70_000)).toMatchObject({ when: 'time in map', place: 'map', visits: 1 })
    send(t, 100, area('MavenBoss', 5))
    expect(look(t, 100, 105)).toEqual({ from: 4000, to: 5000 })
  })

  it('starts again after a death, but not after the death of somebody else', () => {
    const t = make()
    feed(t, [[0, MAP], [1, ': Friend has joined the area.']])
    look(t, 0, 10)
    send(t, 10, slain('Friend'))
    expect(look(t, 11, 20)).toEqual({ from: 19_000, to: 20_000 })
    send(t, 20, slain())
    expect(look(t, 21, 30)).toEqual({ from: 9000, to: 10_000 })
    // It may be the player's.
    send(t, 30, slain('Newchar'))
    expect(look(t, 31, 40)).toEqual({ from: 9000, to: 10_000 })
  })

  it('needs the game in front, somebody there, and a map', () => {
    const t = make()
    expect(look(t, 0, 5)).toBeUndefined()
    feed(t, [[5, MAP], [6, '[WINDOW] Lost focus']])
    expect(look(t, 6, 10)).toBeUndefined()
    feed(t, [[10, '[WINDOW] Gained focus'], [11, ': AFK mode is now ON']])
    expect(look(t, 11, 15)).toBeUndefined()
    send(t, 16, ': AFK mode is now OFF')
    expect(look(t, 16, 20)).toEqual({ from: 14_000, to: 15_000 })
    send(t, 21, area('1_1_town', 1))
    expect(look(t, 21, 30)).toBeUndefined()
  })

  it('has its own moment in a hideout', () => {
    const t = make()
    feed(t, [[0, MAP], [50, town]])
    look(t, 0, 60)
    expect(t.stay(61_000)).toMatchObject({ when: 'time in hideout', place: 'hideout', stayed: { from: 10_000, to: 11_000 } })
  })

  it("doesn't make up for the time he wasn't looking", () => {
    const t = make()
    send(t, 0, MAP)
    look(t, 0, 10)
    expect(t.stay(600_000)).toBeNull()
    expect(t.stay(601_000)?.stayed).toEqual({ from: 600_000, to: 601_000 })
  })
})

describe('random moments', () => {
  const MAP = area('MapStrand', 5)

  it.each([['1_1_town', 'town'], ['G_Endgame_Town', 'town'], ['HideoutCanal', 'hideout'], ['hideoutcanal', 'hideout']])(
    'come in %s, a %s', (id, place) => {
      const t = make()
      send(t, 0, area(id, 1))
      expect(t.random(60_000, null)).toMatchObject({ when: 'randomly', place, sinceEntering: 60_000 })
    })

  it('come in maps and boss arenas', () => {
    const t = make()
    send(t, 0, MAP)
    expect(t.random(1000, null)).toMatchObject({ place: 'map' })
    send(t, 2, area('MavenBoss', 5))
    expect(t.random(3000, null)).toMatchObject({ place: 'boss', values: { boss: 'the Maven' } })
  })

  it('need the game in front, an area, and somebody there', () => {
    const t = make()
    expect(t.random(0, null)).toBeNull()
    feed(t, [[0, MAP], [1, '[WINDOW] Lost focus']])
    expect(t.random(2000, null)).toBeNull()
    feed(t, [[3, '[WINDOW] Gained focus'], [4, ': AFK mode is now ON']])
    expect(t.random(5000, null)).toBeNull()
    send(t, 6, ': AFK mode is now OFF')
    expect(t.random(7000, null)).not.toBeNull()
  })

  it('stop after he has spoken, until something happens', () => {
    const t = make()
    send(t, 0, MAP)
    expect(t.random(20_000, 10_000)).toBeNull()
    send(t, 30, ': Something happened.')
    expect(t.random(31_000, 10_000)).not.toBeNull()
  })
})
