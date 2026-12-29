import type { Count, Problem, Trigger, When } from './content.ts'
import { isSafe } from './tracker.ts'

/** A trigger as it was read, and where its parts are in scalpy.md. */
export interface Draft {
  trigger: Trigger
  line: number
  /** The line of each setting. */
  keys: Map<string, number>
  /** What he says in it, with the buttons. */
  texts: { line: number; text: string; onDeath: boolean }[]
  /** One of its settings has a mistake, so what it fits isn't known. */
  unsure: boolean
}

const DEATHS: When[] = ['death', 'suicide']
const CHECKED: When[] = ['item checked']
/** What tracker.ts and a poke leave out of some moments. Anything else is there for every event. */
const EVENTS_FOR: Record<string, { only?: When[]; never?: When[] }> = {
  '{level}': { only: ['level up'] },
  '{reason}': { only: ['failed craft', 'disconnect'] },
  '{passive}': { only: ['passive removed'] },
  '{streak}': { only: DEATHS },
  '{map deaths}': { only: DEATHS },
  '{price}': { only: CHECKED },
  '{boss}': { never: ['idle in town', 'poke', 'time in hideout'] },
  '"deaths in map:"': { only: DEATHS },
  '"deaths in a row:"': { only: DEATHS },
  '"away:"': { only: ['back from afk'] },
  '"idle:"': { only: ['idle in town'] },
  '"every:"': { only: ['randomly'] },
  '"after:"': { only: ['time in map', 'time in hideout'] },
  // Both come every second, so a chance would only make him wait a moment.
  '"chance:"': { never: ['idle in town', 'randomly'] },
  '"times:"': { never: ['randomly'] },
  '"item:"': { only: CHECKED },
  '"rarity:"': { only: CHECKED },
  '"identified:"': { only: CHECKED },
  '"price:"': { only: CHECKED },
  '"moved:"': { only: ['tier changed'] },
  '"log:"': {
    never: [
      'idle in town', 'poke', 'game started', 'item checked', 'filter changed', 'somebody else died',
      'tier changed', 'no item found', 'trade rate limit', 'live search hit', 'scalpel updated',
      'randomly', 'time in map', 'time in hideout',
    ],
  },
  '"first visit:"': { never: ['poke'] },
  '"after level up:"': { never: ['poke'] },
  '"after entering:"': { never: ['poke'] },
}
const ON_DEATH = ['{boss}', '{streak}', '{map deaths}']
const CONDITIONS = [
  ['log', 'log'], ['first visit', 'firstVisit'], ['deaths in map', 'deathsInMap'], ['deaths in a row', 'deathsInARow'],
  ['after level up', 'afterLevelUp'], ['after entering', 'afterEntering'], ['away', 'away'], ['idle', 'idle'],
  ['every', 'every'], ['after', 'after'], ['chance', 'chance'], ['times', 'times'],
  ['item', 'item'], ['rarity', 'rarity'], ['identified', 'identified'], ['price', 'price'],
  ['moved', 'moved'],
] as const satisfies [string, keyof Trigger][]

/** Without a `when`, only a "log:" sets it off. No game message has an item or a tier. */
function mismatch(what: string, when: When | undefined): string | undefined {
  const { only, never } = EVENTS_FOR[what]
  if (!when && only !== CHECKED && what !== '"moved:"') return
  if (only && !(when && only.includes(when))) return `${what} only works with ${only.map((e) => `"when: ${e}"`).join(' or ')}.`
  if (when && never?.includes(when)) return `${what} doesn't work with "when: ${when}".`
}

const wordsIn = (text: string) =>
  [...new Set(text.match(/\{[^{}]*\}/g))].filter((word) => Object.hasOwn(EVENTS_FOR, word))

function wordProblems({ trigger, keys, texts }: Draft): Problem[] {
  const { when, log, again } = trigger
  const all = again === undefined ? texts : [...texts, { line: keys.get('again')!, text: again, onDeath: false }]
  return all.flatMap(({ line, text, onDeath }) => wordsIn(text).flatMap((word) => {
    if (onDeath) {
      return ON_DEATH.includes(word) ? []
        : { line, text: `${word} doesn't work in an "on death:". Only {boss}, {streak} and {map deaths} do.` }
    }
    const problem = when || log ? mismatch(word, when) : undefined
    return problem ? { line, text: problem } : []
  }))
}

function conditionProblems({ trigger, keys }: Draft): Problem[] {
  const { when, log } = trigger
  if (!when && !log) return []
  const found = CONDITIONS.flatMap(([key, field]) => {
    const isSet = field === 'firstVisit' ? trigger.firstVisit : trigger[field] !== undefined
    const problem = isSet && mismatch(`"${key}:"`, when)
    return problem ? { line: keys.get(key)!, text: problem } : []
  })
  if (when === 'randomly' && !keys.has('every')) {
    found.push({ line: keys.get('when')!, text: '"when: randomly" needs an "every:", such as "every: 20m to 60m".' })
  }
  if (when === 'time in map' || when === 'time in hideout') {
    const { where } = trigger
    if (!keys.has('after')) {
      found.push({ line: keys.get('when')!, text: `"when: ${when}" needs an "after:", such as "after: ${when === 'time in map' ? '69s' : '10m'}".` })
    }
    if (where && (when === 'time in map' ? isSafe(where) : where !== 'hideout')) {
      found.push({ line: keys.get('where')!, text: `"where: ${where}" doesn't work with "when: ${when}".` })
    }
  }
  return found
}

/** True when every number that fits `narrow` fits `wide` too. */
function coversCounts(wide: Count[], narrow: Count[]): boolean {
  const from = Math.min(...wide.filter((c) => c.orMore).map((c) => c.n))
  const has = (n: number) => n >= from || wide.some((c) => c.n === n)
  return narrow.every(({ n, orMore }) => {
    if (!orMore) return has(n)
    if (from === Infinity) return false
    // stops at the first gap, so never later than the end of the list
    while (n < from && has(n)) n++
    return n >= from
  })
}

/** True when `a` has no such condition, or `b` has it too and `a`'s covers it. */
const covers = <T>(a: T | undefined, b: T | undefined, wider: (a: T, b: T) => boolean) =>
  a === undefined || (b !== undefined && wider(a, b))

/** True when `a` fits every event that `b` fits. Mirrors `fits` in director.ts. */
const hides = (a: Trigger, b: Trigger): boolean =>
  covers(a.when, b.when, (x, y) => x === y) &&
  covers(a.log, b.log, (x, y) => y.toLowerCase().includes(x.toLowerCase())) &&
  covers(a.where, b.where, (x, y) => x === y || (x === 'map' && y === 'boss')) &&
  (!a.firstVisit || b.firstVisit) &&
  covers(a.deathsInMap, b.deathsInMap, coversCounts) &&
  covers(a.deathsInARow, b.deathsInARow, coversCounts) &&
  covers(a.afterLevelUp, b.afterLevelUp, (x, y) => x >= y) &&
  covers(a.afterEntering, b.afterEntering, (x, y) => x >= y) &&
  covers(a.away, b.away, (x, y) => x.min <= y.min && x.max >= y.max) &&
  covers(a.idle, b.idle, (x, y) => x <= y) &&
  covers(a.after, b.after, (x, y) => x === y) &&
  // Below a chance, the others still get their turn.
  a.chance === undefined &&
  covers(a.item, b.item, (x, y) => x.toLowerCase() === y.toLowerCase()) &&
  covers(a.rarity, b.rarity, (x, y) => x === y) &&
  covers(a.identified, b.identified, (x, y) => x === y) &&
  covers(a.price, b.price, (x, y) => x.over === y.over && (x.over ? x.div <= y.div : x.div >= y.div)) &&
  covers(a.moved, b.moved, (x, y) => x === y) &&
  covers(a.times, b.times, (x, y) => x.n <= y.n && x.within >= y.within)

const canFire = ({ off, when, log }: Trigger) => !off && !!(when || log)

function orderProblems(drafts: Draft[]): Problem[] {
  return drafts.flatMap(({ trigger, line }, index) => {
    // Each random one waits for its own time, so none of them is in the way of another.
    if (!canFire(trigger) || trigger.when === 'randomly') return []
    const first = drafts.slice(0, index).find((d) => !d.unsure && canFire(d.trigger) && hides(d.trigger, trigger))
    if (!first) return []
    const advice = hides(trigger, first.trigger)
      ? 'Put their lines together, or narrow the first one down.'
      : 'Move this one above it.'
    return {
      line,
      text: `He never gets to this trigger, because "${first.trigger.name}" on line ${first.line} always fits first. ${advice}`,
    }
  })
}

/** Finds what each line alone can't show: parts of a trigger that don't go together, and triggers in the wrong order. */
export const lint = (drafts: Draft[]): Problem[] =>
  [...drafts.flatMap((draft) => [...conditionProblems(draft), ...wordProblems(draft)]), ...orderProblems(drafts)]
