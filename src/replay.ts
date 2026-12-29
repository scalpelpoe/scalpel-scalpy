import type { Content, Trigger } from './content.ts'
import { createDirector } from './director.ts'
import { type LogEvent, isLaunch, lineTime, parseLine } from './log.ts'
import { createTracker, type Moment } from './tracker.ts'

export interface ReplayOptions {
  /** Last day to include, as YYYY/MM/DD. */
  until?: string
  idle?: boolean
}
export interface Result {
  /** Times each trigger fired, faces included. */
  counts: Record<string, number>
  said: number
  faces: number
  hours: number
  busiest: number
  unlisted: string[]
}

const TICK = 15_000
const TICK_LIMIT = 2 * 3_600_000
// Most of a log is engine noise, so look for these before running the patterns.
const MARKERS = ['***** LOG FILE OPENING', '] : ', '] Generating level ', '] [WINDOW] ', '] Successfully ', '] Abnormal ']

const hourOf = (at: number) => new Date(at).setMinutes(0, 0, 0)

/** Mulberry32, so two runs over one log pick the same lines. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One log: `scan` every line, then `play` every line. */
export function createReplay(content: Content, bosses: Map<string, string>, options: ReplayOptions = {}) {
  const { until, idle = true } = options
  const joined = new Set<string>()
  const tracker = createTracker({
    bosses,
    streakWindow: content.settings.streakWindow,
    names: [],
    assumeMine: (name) => !joined.has(name),
  })
  const director = createDirector(content, { used: {}, talk: 'normal' }, seeded(1))

  const counts: Record<string, number> = {}
  const hours = new Set<number>()
  const saidIn = new Map<number, number>()
  const unlisted = new Set<string>()
  let said = 0
  let faces = 0
  let last: number | undefined
  let nextTick = 0

  const wanted = (line: string) => !until || line.slice(0, 10) <= until

  function consider(moment: Moment, at: number) {
    if (!tracker.focused) return
    const say = director.consider(moment, at)
    if (!say) return
    counts[say.trigger] = (counts[say.trigger] ?? 0) + 1
    if (say.text === null) {
      faces++
    } else {
      said++
      saidIn.set(hourOf(at), (saidIn.get(hourOf(at)) ?? 0) + 1)
    }
  }

  return {
    scan(line: string): void {
      if (!line.includes(' has joined the area.') || !wanted(line)) return
      const event = parseLine(line)
      if (event?.kind === 'joined') joined.add(event.name)
    },
    play(line: string): void {
      if (!MARKERS.some((marker) => line.includes(marker)) || !wanted(line)) return
      const event: LogEvent | null = isLaunch(line) ? { kind: 'launch', text: '' } : parseLine(line)
      const now = event && lineTime(line)
      if (!event || now === null) return

      // The game ticks on its own timer, so messages don't restart the count. Log times are whole
      // seconds; half a second off them, a tick never counts as a reaction to an event.
      if (last === undefined) {
        nextTick = now + TICK - 500
      } else if (idle) {
        const end = Math.min(now, last + TICK_LIMIT)
        for (; nextTick < end; nextTick += TICK) {
          const stay = tracker.stay(nextTick)
          if (stay) consider(stay, nextTick)
          const moment = tracker.tick(nextTick, director.lastSpokeAt)
          if (moment) consider(moment, nextTick)
          const random = tracker.random(nextTick, director.lastSpokeAt)
          if (random) consider(random, nextTick)
        }
        // Skip the ticks past the limit without running them.
        if (nextTick < now) nextTick += Math.ceil((now - nextTick) / TICK) * TICK
      }
      last = now

      if (event.kind === 'area') {
        hours.add(hourOf(now))
        if (/boss/i.test(event.id) && !bosses.has(event.id.toLowerCase())) unlisted.add(event.id)
      }
      const fact = tracker.handle(event, now)
      const arrival = tracker.arrive(now)
      if (arrival) consider(arrival, now)
      if (fact?.type === 'moment') consider(fact.moment, now)
    },
    result(): Result {
      return {
        counts: { ...counts },
        said,
        faces,
        hours: hours.size,
        busiest: Math.max(0, ...saidIn.values()),
        unlisted: [...unlisted].sort(),
      }
    },
  }
}

const NOT_LOGGED: Trigger['when'][] = [
  'poke', 'item checked', 'filter changed',
  'tier changed', 'no item found', 'trade rate limit', 'live search hit', 'scalpel updated',
]

function remark(t: Trigger): string {
  if (t.off) return ' (off)'
  if (NOT_LOGGED.includes(t.when)) return " (the log can't show this)"
  return t.lines.length ? '' : ' (face only)'
}

export function formatReport(title: string, triggers: Trigger[], result: Result): string {
  const rows: [string, number, string][] = [
    ...triggers.map((t): [string, number, string] =>
      [t.name, result.counts[t.name] ?? 0, remark(t)]),
    ['Lines said', result.said, ''],
    ['Faces only', result.faces, ''],
  ]
  const width = Math.max(...rows.map(([name]) => name.length))
  return [
    title,
    ...rows.map(([name, count, mark]) => `  ${name.padEnd(width)}  ${String(count).padStart(6)}${mark}`),
    '',
    `  Hours of play: ${result.hours}`,
    `  Lines per hour of play: ${result.hours ? (result.said / result.hours).toFixed(1) : '0.0'}`,
    `  Busiest hour: ${result.busiest}`,
    `  Unlisted boss areas: ${result.unlisted.join(', ') || 'none'}`,
  ].join('\n')
}

type Args = { path?: string; until?: string; idle: boolean } | { error: string }

export function parseArgs(args: string[]): Args {
  let path: string | undefined
  let until: string | undefined
  let idle = true
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--no-idle') {
      idle = false
    } else if (arg === '--until') {
      until = args[++i]
      if (!/^\d{4}\/\d\d\/\d\d$/.test(until ?? '')) return { error: '--until needs a day, as YYYY/MM/DD.' }
    } else if (arg.startsWith('-')) {
      return { error: `I don't know "${arg}". I know --until YYYY/MM/DD and --no-idle.` }
    } else if (path !== undefined) {
      return { error: 'I can only read one path at a time.' }
    } else {
      path = arg
    }
  }
  return { idle, ...(path !== undefined && { path }), ...(until !== undefined && { until }) }
}
