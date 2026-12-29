import { type Draft, lint } from './lint.ts'

const MOODS = ['idle', 'tip', 'smug', 'laugh', 'shock', 'sad', 'cross', 'bored'] as const
const EVENTS = [
  'death', 'suicide', 'level up', 'enter area', 'failed craft', 'item destroyed',
  'passive removed', 'trade accepted', 'back from afk', 'disconnect', 'idle in town', 'poke',
  'game started', 'item checked', 'filter changed', 'somebody else died',
  'tier changed', 'no item found', 'trade rate limit', 'live search hit', 'scalpel updated',
  'randomly', 'time in map', 'time in hideout',
] as const
const PLACES = ['town', 'hideout', 'map', 'boss'] as const
const MOVES = ['down', 'up'] as const
export const RARITIES = ['normal', 'magic', 'rare', 'unique'] as const
const WORDS = ['boss', 'level', 'reason', 'passive', 'map deaths', 'streak', 'price'] as const

export type Mood = (typeof MOODS)[number]
export type When = (typeof EVENTS)[number]
export interface Button { label: string; reply?: string; onDeath?: string }
export interface Line { text: string; buttons: Button[] }
/** A limit in Divine Orbs. */
export type PriceLimit = { over: boolean; div: number }
export type Count = { n: number; orMore: boolean }
/** All durations are in milliseconds. */
export interface Trigger {
  name: string
  when?: When
  log?: string
  where?: (typeof PLACES)[number]
  firstVisit: boolean
  deathsInMap?: Count[]
  deathsInARow?: Count[]
  afterLevelUp?: number
  afterEntering?: number
  times?: { n: number; within: number }
  away?: { min: number; max: number }
  idle?: number
  /** For "when: randomly": he waits a random time between these. */
  every?: { min: number; max: number }
  /** For "when: time in map" and "when: time in hideout": how long the player has to stay there, alive. */
  after?: number
  /** From 0 to 1. Left out: always. */
  chance?: number
  /** A name or a base type. */
  item?: string
  rarity?: (typeof RARITIES)[number]
  identified?: boolean
  price?: PriceLimit
  moved?: (typeof MOVES)[number]
  mood: Mood
  cooldown: number
  always: boolean
  comebacks: boolean
  again?: string
  off: boolean
  lines: Line[]
}
export interface Settings {
  gap: number; balloon: number; deathButtons: number
  comebackWithin: number; streakWindow: number; size: number
}
export type FixedText = Record<'go away' | 'ask name' | 'ask yes' | 'ask no' | 'settings'
  | 'talk deaths' | 'talk normal' | 'talk chatty' | 'forget names', string>
export interface Problem { line: number; text: string }
export interface Content { settings: Settings; triggers: Trigger[]; fixed: FixedText; problems: Problem[] }

const DEFAULT_SETTINGS: Settings = {
  gap: 180_000, balloon: 6000, deathButtons: 10_000,
  comebackWithin: 600_000, streakWindow: 600_000, size: 240,
}
const DEFAULT_FIXED: FixedText = {
  'go away': 'Go away',
  'ask name': 'Somebody called {name} just died. Was that you?',
  'ask yes': 'That was me',
  'ask no': 'Someone else',
  settings: 'How much should I talk?',
  'talk deaths': 'Only when I die',
  'talk normal': 'Normal',
  'talk chatty': 'Never stop',
  'forget names': 'Forget my characters',
}

const SECTIONS = ['settings', 'triggers', 'fixed text'] as const
type Section = (typeof SECTIONS)[number]
const SETTING_KEYS = new Map<string, keyof Settings>([
  ['gap', 'gap'],
  ['balloon', 'balloon'],
  ['death buttons', 'deathButtons'],
  ['comeback within', 'comebackWithin'],
  ['streak window', 'streakWindow'],
  ['size', 'size'],
])
const FIXED_KEYS = Object.keys(DEFAULT_FIXED) as (keyof FixedText)[]
const TRIGGER_KEYS = [
  'when', 'log', 'where', 'first visit', 'deaths in map', 'deaths in a row', 'after level up',
  'after entering', 'times', 'away', 'idle', 'every', 'after', 'chance', 'item', 'rarity', 'identified', 'price', 'moved', 'mood', 'cooldown', 'always', 'comebacks', 'again', 'off',
]
const LINE_KEYS = ['button', 'reply', 'on death']
const UNIT_MS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000 }

type Report = (text: string) => void

const squash = (s: string) => s.trim().replace(/\s+/g, ' ')
const known = <T extends string>(list: readonly T[], value: string) =>
  list.find((item) => item === squash(value).toLowerCase())

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    row = next
  }
  return row[b.length]
}

function closest<T extends string>(word: string, list: readonly T[]): T | undefined {
  const w = squash(word).toLowerCase()
  let best: T | undefined
  let bestDistance = Math.min(3, w.length)
  for (const item of list) {
    const d = distance(w, item)
    if (d < bestDistance) [best, bestDistance] = [item, d]
  }
  return best
}

const NEWLINE = /\r\n|\r|\n/
const NOT_UNDERSTOOD = 'I don\'t understand this. A line he says starts with "- ".'
const didYouMean = (word: string | undefined) => (word ? ` Did you mean "${word}"?` : '')

function oneOf<T extends string>(list: readonly T[], value: string, what: string, report: Report) {
  const found = known(list, value)
  if (!found) report(`I don't know ${what}"${value}".${didYouMean(closest(value, list))}`)
  return found
}

function event(value: string, report: Report): When | undefined {
  const found = known(EVENTS, value)
  if (found) return found
  const near = closest(value, EVENTS)
  const [inside] = near ? [] : squash(value).toLowerCase().match(new RegExp(`\\b(${EVENTS.join('|')})\\b`)) ?? []
  const hint = inside ? ` Use one event for each trigger, such as "when: ${inside}".` : didYouMean(near)
  report(`I don't know "${value}".${hint}`)
}

function logText(value: string, report: Report): string | undefined {
  const quoted = /^(?:["“”](.*)["“”]|['‘’](.*)['‘’])$/.exec(value)
  const text = quoted ? quoted[1] ?? quoted[2] : value
  if (text.trim()) return text
  report('"log:" has nothing after it.')
}

function duration(value: string, report: Report): number | undefined {
  const s = value.toLowerCase().replace(/\s+/g, '')
  if (s === '0') return 0
  if (!/^(\d+(\.\d+)?(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h))+$/.test(s)) {
    report(`"${value}" isn't a time. Try 30s, 5m or 1h.`)
    return
  }
  let total = 0
  for (const [, n, unit] of s.matchAll(/([\d.]+)([a-z]+)/g)) total += Number(n) * UNIT_MS[unit[0]]
  return total
}

function yesNo(value: string, report: Report): boolean | undefined {
  const v = value.toLowerCase()
  if (v === 'yes' || v === 'true') return true
  if (v === 'no' || v === 'false') return false
  report(`"${value}" isn't yes or no.`)
}

function counts(value: string, report: Report): Count[] | undefined {
  const found: Count[] = []
  for (const part of value.replace(/\s+\+/g, '+').split(/[,\s]+/).filter(Boolean)) {
    const match = /^([1-9]\d*)(\+?)$/.exec(part)
    if (!match) {
      report(`"${part}" isn't a count. Try 3, 3+ or 3, 5.`)
      return
    }
    found.push({ n: Number(match[1]), orMore: match[2] === '+' })
  }
  return found
}

function times(value: string, report: Report): Trigger['times'] {
  const match = /^([1-9]\d*)\s+in\s+(.+)$/i.exec(value)
  if (!match) {
    report(`"${value}" isn't a number of times. Try 3 in 30s.`)
    return
  }
  const within = duration(match[2], report)
  if (within !== undefined) return { n: Number(match[1]), within }
}

function chance(value: string, report: Report): number | undefined {
  const percent = /^(\d+(?:\.\d+)?)\s*%$/.exec(value)
  const oneIn = /^(\d+)\s+in\s+(\d+)$/i.exec(value)
  const found = percent ? Number(percent[1]) / 100 : oneIn ? Number(oneIn[1]) / Number(oneIn[2]) : 0
  if (found > 0 && found <= 1) return found
  report(`"${value}" isn't a chance. Try 25% or 1 in 4.`)
}

function range(value: string, example: string, report: Report): Trigger['away'] {
  const parts = value.split(/\s+to\s+|-/i)
  if (parts.length === 2) {
    const min = duration(parts[0].trim(), report)
    const max = duration(parts[1].trim(), report)
    if (min === undefined || max === undefined) return
    if (min <= max) return { min, max }
  }
  report(`"${value}" isn't a range. Try ${example}, shortest first.`)
}

function price(value: string, report: Report): PriceLimit | undefined {
  const match = /^(over|under)\s+(\d+(?:\.\d+)?)\s*(?:div|divs|divines?)$/i.exec(value)
  if (match) return { over: match[1].toLowerCase() === 'over', div: Number(match[2]) }
  report(`"${value}" isn't a price. Try over 1 div, or under 0.5 div.`)
}

/** Lower-cases the words he fills in and reports the ones he doesn't know. */
function filled(text: string, words: readonly string[], report: Report): string {
  if (/[{}]/.test(text.replace(/\{[^{}]*\}/g, ''))) report('A { or } is missing its partner.')
  return text.replace(/\{([^{}]*)\}/g, (whole, word: string) => {
    const found = known(words, word)
    if (found) return `{${found}}`
    const near = closest(word, words)
    report(`I don't know the word ${whole}.${near ? ` Did you mean {${near}}?` : ''}`)
    return whole
  })
}

function setTrigger(trigger: Trigger, key: string, value: string, report: Report): void {
  switch (key) {
    case 'when': trigger.when = event(value, report); break
    case 'log': trigger.log = logText(value, report); break
    case 'where': trigger.where = oneOf(PLACES, value, 'the place ', report); break
    case 'first visit': trigger.firstVisit = yesNo(value, report) ?? false; break
    case 'deaths in map': trigger.deathsInMap = counts(value, report); break
    case 'deaths in a row': trigger.deathsInARow = counts(value, report); break
    case 'after level up': trigger.afterLevelUp = duration(value, report); break
    case 'after entering': trigger.afterEntering = duration(value, report); break
    case 'times': trigger.times = times(value, report); break
    case 'away': trigger.away = range(value, '10m to 4h', report); break
    case 'idle': trigger.idle = duration(value, report); break
    case 'every': trigger.every = range(value, '20m to 60m', report); break
    case 'after': trigger.after = duration(value, report); break
    case 'chance': trigger.chance = chance(value, report); break
    case 'item': trigger.item = squash(value); break
    case 'rarity': trigger.rarity = oneOf(RARITIES, value, 'the rarity ', report); break
    case 'identified': trigger.identified = yesNo(value, report); break
    case 'price': trigger.price = price(value, report); break
    case 'moved': trigger.moved = oneOf(MOVES, value, 'the direction ', report); break
    case 'mood': trigger.mood = oneOf(MOODS, value, 'the mood ', report) ?? trigger.mood; break
    case 'cooldown': trigger.cooldown = duration(value, report) ?? 0; break
    case 'always': trigger.always = yesNo(value, report) ?? false; break
    case 'comebacks': trigger.comebacks = yesNo(value, report) ?? false; break
    case 'again': trigger.again = filled(value, WORDS, report); break
    case 'off': trigger.off = yesNo(value, report) ?? false; break
  }
}

export function parseContent(source: string): Content {
  const settings = { ...DEFAULT_SETTINGS }
  const fixed = { ...DEFAULT_FIXED }
  const drafts: Draft[] = []
  const problems: Problem[] = []

  let section: Section | 'unknown' | undefined
  let fixedHeader: number | undefined
  const seenTop = new Map<string, number>()
  const names = new Map<string, number>()

  /** The trigger being read. */
  let draft: Draft | undefined
  let askedToStart = false
  let line: Line | undefined
  // null is a third button, whose reply and on death are dropped with it
  let button: Button | null | undefined

  let number = 0
  const report: Report = (text) => problems.push({ line: number, text })
  /** For a mistake in a trigger's settings: until it's fixed, nobody knows what the trigger fits. */
  const reportSetting: Report = (text) => {
    if (draft) draft.unsure = true
    report(text)
  }

  function endTrigger() {
    if (draft && !askedToStart) {
      problems.push({ line: draft.line, text: 'This trigger needs a "when:" or a "log:" to set it off.' })
    }
    draft = line = undefined
    button = undefined
  }

  function startTrigger(name: string) {
    endTrigger()
    section = 'triggers'
    askedToStart = false
    const trigger: Trigger = {
      name, firstVisit: false, mood: 'idle', cooldown: 0,
      always: false, comebacks: false, off: false, lines: [],
    }
    draft = { trigger, line: number, keys: new Map(), texts: [], unsure: false }
    drafts.push(draft)
    if (!name) report('This trigger needs a name after the ##.')
    const first = names.get(name.toLowerCase())
    if (first) report(`There's already a trigger called "${name}" on line ${first}. Give this one another name.`)
    else if (name) names.set(name.toLowerCase(), number)
  }

  const reportSection = (name: string) =>
    report(`I don't know the section "${name}". A trigger starts with ##, and a note to yourself starts with >.`)

  function header(marks: string, name: string) {
    const exact = known(SECTIONS, name)
    const near = exact ?? (marks === '#' ? closest(name, SECTIONS) : undefined)
    if (near) {
      if (!exact) report(`I don't know the section "${name}".${didYouMean(`# ${near[0].toUpperCase()}${near.slice(1)}`)}`)
      endTrigger()
      section = near
      if (near === 'fixed text') fixedHeader = number
    } else if (marks !== '#') {
      startTrigger(name)
    } else if (section === 'triggers') {
      reportSection(name)
      startTrigger(name)
    } else {
      reportSection(name)
      section = 'unknown'
    }
  }

  /** Checks something he says, and keeps its place for the lint. */
  function spoken(raw: string, onDeath = false): string {
    const text = filled(raw, WORDS, report)
    draft?.texts.push({ line: number, text, onDeath })
    return text
  }

  function bullet(text: string) {
    if (!draft) return report('A line he says goes inside a trigger, under a "## " name.')
    line = { text: spoken(text), buttons: [] }
    button = undefined
    if (text) draft.trigger.lines.push(line)
    else report('This line is empty.')
  }

  /** After a line he can't use, so its buttons don't land on the one before it. */
  function dropLine() {
    if (!line) return
    line = { text: '', buttons: [] }
    button = undefined
  }

  function dashedKey(key: string) {
    if (key === 'when' || key === 'log') askedToStart = true
    // the reply and on death under a dropped button must not land on the one before it
    if (key === 'button') button = null
    else if (!LINE_KEYS.includes(key)) dropLine()
    reportSetting(
      `If this is a setting, take the "-" off the front of "${key}:". If he says this, start it with another word.`)
  }

  function lineKey(key: string, value: string) {
    if (!line) return report(`"${key}:" needs a "- " line above it.`)
    if (key === 'button') {
      if (line.buttons.length === 2) {
        button = null
        return report('A line can have two buttons at most.')
      }
      button = { label: spoken(value) }
      line.buttons.push(button)
      return
    }
    if (button === null) return
    if (!button) return report(`"${key}:" needs a "button:" above it.`)
    const field = key === 'reply' ? 'reply' : 'onDeath'
    if (button[field] !== undefined) return report(`This button already has a "${key}:".`)
    button[field] = spoken(value, key === 'on death')
  }

  /** True the first time a setting or fixed text is given. */
  function firstTime(key: string) {
    const first = seenTop.get(key)
    if (first) report(`"${key}:" is already set on line ${first}.`)
    else seenTop.set(key, number)
    return !first
  }

  function entry(rawKey: string, value: string) {
    const lower = squash(rawKey).toLowerCase()
    const isSetting = SETTING_KEYS.has(lower)
    const isFixed = FIXED_KEYS.includes(lower as keyof FixedText)
    const isTrigger = TRIGGER_KEYS.includes(lower)
    const isLine = LINE_KEYS.includes(lower)

    if (!isSetting && !isFixed && !isTrigger && !isLine) {
      const here = section === 'settings' ? [...SETTING_KEYS.keys()]
        : section === 'fixed text' ? FIXED_KEYS
        : [...TRIGGER_KEYS, ...LINE_KEYS]
      const near = closest(lower, here)
      // one problem is enough for a misspelled "when:"
      if (near === 'when' || near === 'log') askedToStart = true
      const hint = near ? didYouMean(near) : draft ? ' A line he says starts with "- ".' : ''
      return reportSetting(`I don't know "${squash(rawKey)}".${hint}`)
    }
    if (lower === 'when' || lower === 'log') askedToStart = true
    if (!value) return reportSetting(`"${lower}:" has nothing after it.`)

    if (section === 'settings' && isSetting) {
      if (!firstTime(lower)) return
      const field = SETTING_KEYS.get(lower)!
      if (field !== 'size') {
        settings[field] = duration(value, report) ?? settings[field]
      } else {
        const size = Number(value.replace(/\s*px$/i, ''))
        if (size > 0 && size < Infinity) settings.size = size
        else report(`"${value}" isn't a size. Try 240.`)
      }
    } else if (section === 'fixed text' && isFixed) {
      const key = lower as keyof FixedText
      if (firstTime(key)) fixed[key] = filled(value, key === 'ask name' ? ['name'] : [], report)
    } else if (draft && isLine) {
      lineKey(lower, value)
    } else if (draft && isTrigger) {
      if (line) return reportSetting(`"${lower}:" goes above the first "- " line. Is a "## " name missing?`)
      if (draft.keys.has(lower)) return reportSetting(`This trigger already has a "${lower}:". Is a "## " name missing?`)
      draft.keys.set(lower, number)
      // With a mood he doesn't know, it still fits the same things.
      setTrigger(draft.trigger, lower, value, lower === 'mood' ? report : reportSetting)
    } else if (isSetting) {
      report(`"${lower}:" goes under "# Settings".`)
    } else if (isFixed) {
      report(`"${lower}:" goes under "# Fixed text".`)
    } else {
      report(`"${lower}:" goes inside a trigger, under a "## " name.`)
    }
  }

  for (const [index, raw] of source.split(NEWLINE).entries()) {
    number = index + 1
    const text = raw.trim()
    if (!text || text.startsWith('>')) continue

    const heading = /^(#+)\s*(.*)$/.exec(text)
    if (heading) {
      header(heading[1], squash(heading[2]))
      continue
    }
    if (section === 'unknown') continue

    const dash = /^[-*•–—](\s*)(.*)$/.exec(text)
    if (dash) {
      const [, space, said] = dash
      const dashed = squash(/^([^:]*):/.exec(said)?.[1] ?? '').toLowerCase()
      if (TRIGGER_KEYS.includes(dashed) || LINE_KEYS.includes(dashed)) {
        dashedKey(dashed)
      } else if (space || !said) {
        bullet(said)
      } else {
        dropLine()
        report(NOT_UNDERSTOOD)
      }
      continue
    }

    const pair = /^([^:]*):(.*)$/.exec(text)
    if (pair) {
      entry(pair[1], pair[2].trim())
      continue
    }
    const lower = squash(text).toLowerCase()
    const unfinished = [...TRIGGER_KEYS, ...LINE_KEYS, ...SETTING_KEYS.keys(), ...FIXED_KEYS]
      .find((key) => lower === key || lower.startsWith(`${key} `))
    if (unfinished && draft) {
      reportSetting(`If he says this, start it with "- ". If it's a setting, put ":" after "${unfinished}".`)
    } else if (unfinished) report(`Put a ":" after "${unfinished}".`)
    else reportSetting(NOT_UNDERSTOOD)
  }
  endTrigger()

  if (fixedHeader) {
    number = fixedHeader
    for (const key of FIXED_KEYS) {
      if (!seenTop.has(key)) report(`"# Fixed text" is missing "${key}:". He'll use "${DEFAULT_FIXED[key]}".`)
    }
  }

  problems.push(...lint(drafts))
  problems.sort((a, b) => a.line - b.line)
  // Without the setting he can't read, the trigger could go off all the time. It may be one that only a newer Scalpy has.
  const triggers = drafts.map(({ trigger, unsure }) => (unsure ? { ...trigger, off: true } : trigger))
  return { settings, triggers, fixed, problems }
}

/** One line of bosses.txt. Null for a note or a blank line, undefined for a mistake. */
function readBoss(raw: string): { id: string; name: string } | null | undefined {
  const text = raw.trim()
  if (!text || text.startsWith('>')) return null
  const match = /^([^:\s]+)\s*:\s*(.+)$/.exec(text)
  return match ? { id: match[1], name: match[2] } : undefined
}

/** Keys are lower-cased IDs. */
export function parseBosses(source: string): Map<string, string> {
  const bosses = new Map<string, string>()
  for (const raw of source.split(NEWLINE)) {
    const boss = readBoss(raw)
    if (boss) bosses.set(boss.id.toLowerCase(), boss.name)
  }
  return bosses
}

export const bossProblems = (source: string): Problem[] =>
  source.split(NEWLINE).flatMap((raw, index) => readBoss(raw) === undefined ? {
    line: index + 1,
    text: 'I don\'t understand this. A boss is "ID: name", with no spaces in the ID. A note starts with >.',
  } : [])
