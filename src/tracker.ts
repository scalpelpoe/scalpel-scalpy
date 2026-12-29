import type { Trigger, When } from './content.ts'
import type { LogEvent } from './log.ts'

export interface Moment {
  when?: When
  /** The game message, for "log:" triggers. */
  text?: string
  place: 'town' | 'hideout' | 'map' | 'boss'
  visits: number
  deathsInMap?: number
  deathsInARow?: number
  sinceLevelUp?: number
  sinceEntering?: number
  /** For "time in map" and "time in hideout": how long the player had been there, alive, at the last look, and now. */
  stayed?: { from: number; to: number }
  away?: number
  idle?: number
  item?: {
    /** Its name and its base type. */
    names: string[]
    rarity?: Trigger['rarity']
    identified: boolean
    /** In Divine Orbs. */
    price?: number
  }
  /** Which way an item went between tiers, if that's clear. */
  moved?: 'up' | 'down'
  values: Partial<Record<'boss' | 'level' | 'reason' | 'passive' | 'map deaths' | 'streak' | 'price', string>>
}
/** Where nothing can hurt you. */
export const isSafe = (place: Moment['place']): boolean => place === 'town' || place === 'hideout'

export type Fact = { type: 'moment'; moment: Moment } | { type: 'ask'; name: string }
export interface Tracker {
  handle(event: LogEvent, now: number): Fact | null
  /** Something the log doesn't show, as it is now. */
  notice(when: When, now: number, more?: Partial<Pick<Moment, 'item' | 'moved' | 'values'>>): Moment
  /** Once per start, of the game or of him: the first time he's in an area with the game in front. */
  arrive(now: number): Moment | null
  /** The idle moment, or null when away, unfocused, not in town, or he has spoken since the last event. */
  tick(now: number, lastSpokeAt: number | null): Moment | null
  /** A moment to say something at random. Null when away, unfocused, or he has spoken since the last event. */
  random(now: number, lastSpokeAt: number | null): Moment | null
  /** How long the player has been in this map or hideout, alive. Ask often: time he wasn't looking doesn't come back. */
  stay(now: number): Moment | null
  /** On yes, counts the held deaths and returns the latest. Null on no, or with none held. */
  answer(name: string, isMe: boolean): Moment | null
  readonly place: Moment['place']
  /** False after `[WINDOW] Lost focus`, true after `Gained focus`. Starts true. */
  readonly focused: boolean
  names(): string[]
  forgetNames(): void
}

const HIDEOUT = /^Hideout/i
const HUB = /^(HeistHub|KalguuranSettlersLeague|DeepwaterHub|SanctumFoyer|Sanctum_\d_Foyer|Abyss_Hub|IncursionHub|Labyrinth_Airlock)/
const IDLE_LIMIT = 2 * 3_600_000
/** After a longer gap, a time that ended in between is over. */
const LOOK_LIMIT = 30_000

export function createTracker(o: {
  bosses: Map<string, string>
  streakWindow: number
  names: string[]
  /** Replay only: treat any name that never joined the area as the player. */
  assumeMine?: (name: string) => boolean
}): Tracker {
  const mine = new Set(o.names)
  const notMine = new Set<string>()
  const party = new Set<string>()
  /** Deaths of names we're still asking about. Calling one counts it. */
  const held = new Map<string, (() => Moment)[]>()
  const visits = new Map<string, number>()
  /** Counted deaths, oldest first. */
  const deaths: { at: number; map: string }[] = []

  // 'map' until the first area line, so nothing is clickable by mistake.
  let place: Moment['place'] = 'map'
  let map = ''
  let boss: string | undefined
  let enteredAt: number | undefined
  let aliveSince: number | undefined
  let lookedAt: number | undefined
  let levelledAt: number | undefined
  let levelled = ''
  let awayAt: number | undefined
  let focused = true
  let lastEventAt = 0
  let arrived = false
  let inGame = false

  const isOther = (name: string) => !mine.has(name) && (party.has(name) || notMine.has(name))
  const isMine = (name: string) => mine.has(name) || (!party.has(name) && !!o.assumeMine?.(name))

  function moment(now: number, more: Partial<Moment>): Moment {
    return {
      ...more,
      place,
      visits: visits.get(map) ?? 0,
      sinceLevelUp: levelledAt === undefined ? undefined : now - levelledAt,
      sinceEntering: enteredAt === undefined ? undefined : now - enteredAt,
      values: { ...more.values, ...(place === 'boss' && { boss }) },
    }
  }

  const fact = (now: number, more: Partial<Moment>): Fact => ({ type: 'moment', moment: moment(now, more) })

  /** Captures the death as it is now, to be counted now or once the player says it was theirs. */
  function death(at: number, when: When, text: string, name: string): () => Moment {
    const where = map
    const seen = moment(at, { when, text })
    if (levelled !== name) seen.sinceLevelUp = undefined
    return () => {
      let i = deaths.length
      while (i > 0 && deaths[i - 1].at > at) i--
      deaths.splice(i, 0, { at, map: where })

      let inARow = 1
      for (let j = i; j > 0 && deaths[j].at - deaths[j - 1].at < o.streakWindow; j--) inARow++
      const inMap = isSafe(seen.place)
        ? undefined
        : deaths.slice(0, i + 1).filter((d) => d.map === where).length

      return {
        ...seen,
        deathsInMap: inMap,
        deathsInARow: inARow,
        values: {
          ...seen.values,
          ...(inMap !== undefined && { 'map deaths': String(inMap) }),
          streak: String(inARow),
        },
      }
    }
  }

  /** In the game, with somebody there. Once he has spoken into a quiet log, nobody is there to hear more. */
  const listening = (lastSpokeAt: number | null) =>
    focused && awayAt === undefined && enteredAt !== undefined && (lastSpokeAt === null || lastSpokeAt <= lastEventAt)

  function handle(event: LogEvent, now: number): Fact | null {
    const { text } = event
    lastEventAt = now
    switch (event.kind) {
      case 'area': {
        map = `${event.id} ${event.seed}`
        visits.set(map, (visits.get(map) ?? 0) + 1)
        boss = o.bosses.get(event.id.toLowerCase())
        const safe = event.seed === '1' || HUB.test(event.id)
        place = safe ? (HIDEOUT.test(event.id) ? 'hideout' : 'town') : boss ? 'boss' : 'map'
        enteredAt = aliveSince = now
        awayAt = undefined
        inGame = true
        return fact(now, { when: 'enter area', text })
      }
      case 'slain':
      case 'suicide': {
        const { name } = event
        // Also when he still has to ask: "without dying" must not be wrong.
        if (!isOther(name)) aliveSince = now
        const count = death(now, event.kind === 'slain' ? 'death' : 'suicide', text, name)
        if (isMine(name)) return { type: 'moment', moment: count() }
        // Without the text, which has the name in it.
        if (isOther(name)) return fact(now, { when: 'somebody else died' })
        held.set(name, [...(held.get(name) ?? []), count])
        return { type: 'ask', name }
      }
      case 'level':
        // Not worth a question. A stranger who levels up nearby is rare, and a wrong guess only costs a line.
        if (isOther(event.name)) return null
        levelledAt = now
        levelled = event.name
        return fact(now, { when: 'level up', text, values: { level: String(event.level) } })
      case 'joined':
        if (!mine.has(event.name)) {
          party.add(event.name)
          held.delete(event.name)
        }
        return fact(now, { text })
      case 'craftFail':
        return fact(now, { when: 'failed craft', text, values: { reason: event.reason } })
      case 'disconnect':
        return fact(now, { when: 'disconnect', text, values: { reason: event.reason } })
      case 'respec':
        return fact(now, { when: 'passive removed', text, values: { passive: event.passive } })
      case 'destroyed':
        return fact(now, { when: 'item destroyed', text })
      case 'trade':
        return fact(now, { when: 'trade accepted', text })
      case 'afkOn':
        awayAt ??= now
        return fact(now, { text })
      case 'afkOff': {
        const away = awayAt === undefined ? undefined : now - awayAt
        awayAt = undefined
        return fact(now, away === undefined ? { text } : { when: 'back from afk', text, away })
      }
      case 'launch':
        focused = true
        arrived = inGame = false
        // The login screen: nowhere yet, so he isn't idle there and takes no clicks.
        place = 'map'
        map = ''
        boss = enteredAt = aliveSince = awayAt = undefined
        return null
      case 'focus':
      case 'blur':
        focused = event.kind === 'focus'
        return null
      case 'other':
        return fact(now, { text })
    }
  }

  return {
    handle,
    notice(when, now, more) {
      // A live search finds things while nobody is at the keyboard.
      if (when !== 'live search hit') lastEventAt = now
      return moment(now, { when, ...more })
    },
    arrive(now) {
      if (arrived || !inGame || !focused) return null
      arrived = true
      return moment(now, { when: 'game started' })
    },
    tick(now, lastSpokeAt) {
      if (!isSafe(place) || enteredAt === undefined || !listening(lastSpokeAt)) return null
      const idle = now - Math.max(enteredAt, lastSpokeAt ?? enteredAt)
      return idle > IDLE_LIMIT ? null : moment(now, { when: 'idle in town', idle })
    },
    random: (now, lastSpokeAt) => (listening(lastSpokeAt) ? moment(now, { when: 'randomly' }) : null),
    stay(now) {
      const last = lookedAt
      lookedAt = now
      if (last === undefined || now - last > LOOK_LIMIT) return null
      if (!focused || awayAt !== undefined || aliveSince === undefined || place === 'town') return null
      const when = place === 'hideout' ? 'time in hideout' : 'time in map'
      return moment(now, { when, stayed: { from: last - aliveSince, to: now - aliveSince } })
    },
    answer(name, isMe) {
      const waiting = held.get(name)
      if (!isMe) {
        if (!mine.has(name)) notMine.add(name)
        held.delete(name)
        return null
      }
      mine.add(name)
      if (!waiting) return null
      held.clear()
      // In order, so each one counts towards the next.
      return waiting.map((count) => count()).at(-1)!
    },
    get place() {
      return place
    },
    get focused() {
      return focused
    },
    names: () => [...mine],
    forgetNames() {
      mine.clear()
      notMine.clear()
      held.clear()
    },
  }
}
