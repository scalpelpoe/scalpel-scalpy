export type LogEvent = { text: string } & (
  | { kind: 'area'; level: number; id: string; seed: string }
  | { kind: 'slain' | 'suicide' | 'joined'; name: string }
  | { kind: 'level'; name: string; level: number }
  | { kind: 'craftFail' | 'disconnect'; reason: string }
  | { kind: 'respec'; passive: string }
  | { kind: 'destroyed' | 'trade' | 'afkOn' | 'afkOff' | 'focus' | 'blur' }
  /** From `isLaunch`, never from `parseLine`: no trigger may react to its text. */
  | { kind: 'launch' }
  | { kind: 'other' }
)

const HEADER = /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d \d+ \S+ \[\w+ Client \d+\] (.*)$/
const LAUNCH = /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d \*{5} LOG FILE OPENING \*{5}$/
const TIME = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d) /

type Read = (match: RegExpExecArray, text: string) => LogEvent

// Game messages start with ": " and chat starts with a channel symbol or a name, so chat can't fake one.
const PATTERNS: [RegExp, Read][] = [
  [/^Generating level (\d+) area "([^"]+)" with seed (\d+)/,
    (m, text) => ({ kind: 'area', level: Number(m[1]), id: m[2], seed: m[3], text })],
  [/^: (\S+) has been slain\.$/, (m, text) => ({ kind: 'slain', name: m[1], text })],
  [/^: (\S+) has committed suicide\.$/, (m, text) => ({ kind: 'suicide', name: m[1], text })],
  [/^: (\S+) \(([^)]+)\) is now level (\d+)$/,
    (m, text) => ({ kind: 'level', name: m[1], level: Number(m[3]), text })],
  [/^: (\S+) has joined the area\.$/, (m, text) => ({ kind: 'joined', name: m[1], text })],
  [/^: Failed to apply item: (.+)$/, (m, text) => ({ kind: 'craftFail', reason: m[1], text })],
  [/^: Item on cursor destroyed\.$/, (_, text) => ({ kind: 'destroyed', text })],
  [/^Successfully unallocated passive skill id: (\S+), name: (.+)$/,
    (m, text) => ({ kind: 'respec', passive: m[2], text })],
  [/^: Trade accepted\.$/, (_, text) => ({ kind: 'trade', text })],
  [/^: AFK mode is now ON/, (_, text) => ({ kind: 'afkOn', text })],
  [/^: AFK mode is now OFF/, (_, text) => ({ kind: 'afkOff', text })],
  [/^Abnormal disconnect: (.+)$/, (m, text) => ({ kind: 'disconnect', reason: m[1], text })],
  [/^\[WINDOW\] Gained focus$/, (_, text) => ({ kind: 'focus', text })],
  [/^\[WINDOW\] Lost focus$/, (_, text) => ({ kind: 'blur', text })],
  [/^: /, (_, text) => ({ kind: 'other', text })],
]

/** Null for chat, NPC speech, engine noise and anything without a header. */
export function parseLine(line: string): LogEvent | null {
  const text = HEADER.exec(line.trimEnd())?.[1]
  if (text === undefined) return null
  for (const [pattern, read] of PATTERNS) {
    const match = pattern.exec(text)
    if (match) return read(match, text)
  }
  return null
}

/** True for the line each start of the game writes. */
export const isLaunch = (line: string): boolean => LAUNCH.test(line.trimEnd())

/** The line's own timestamp in ms, for the replay. */
export function lineTime(line: string): number | null {
  const match = TIME.exec(line)
  if (!match) return null
  const [, year, month, day, hour, minute, second] = match.map(Number)
  return new Date(year, month - 1, day, hour, minute, second).getTime()
}
