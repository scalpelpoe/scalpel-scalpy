import type { Button, Content, Count, Line, Mood, PriceLimit, Trigger } from './content.ts'
import type { Moment } from './tracker.ts'

export type Talk = 'deaths' | 'normal' | 'chatty'
export interface Say { trigger: string; mood: Mood; text: string | null; buttons: Button[]; again?: string }
export interface Memory { used: Record<string, string[]>; talk: Talk }
export interface Director {
  /** Null: do nothing. text null: make the face only. */
  consider(moment: Moment, now: number): Say | null
  /** Another line from the same trigger. Ignores cooldown and gap. */
  another(trigger: string, now: number): Say | null
  /** A button was clicked. Returns the reply to say, if it has one. */
  click(button: Button, now: number): string | null
  readonly lastSpokeAt: number | null
  readonly memory: Memory
  setTalk(talk: Talk): void
}

type Values = Moment['values']
interface State {
  times: number[]
  /** When it last said a line, or made its face if it has no lines. */
  firedAt?: number
  values: Values
  /** For a random one: how long it has waited, and for how long it has to. */
  waited: number
  wait?: number
}

/** Random moments come more often than this. After a longer gap, nobody was listening in between. */
const STEP = 30_000

const reaches = (counts: Count[], value: number | undefined) =>
  value !== undefined && counts.some(({ n, orMore }) => (orMore ? value >= n : value === n))

/** True once, when the time is up. */
const passes = (time: number | undefined, stayed: Moment['stayed']) =>
  time !== undefined && !!stayed && stayed.from < time && stayed.to >= time

const under = (limit: number, value: number | undefined) => value !== undefined && value < limit

function fits(t: Trigger, m: Moment): boolean {
  // A trigger with nothing to set it off would otherwise fit everything.
  if (t.off || (!t.when && !t.log)) return false
  return (
    (!t.when || t.when === m.when) &&
    (!t.log || !!m.text?.toLowerCase().includes(t.log.toLowerCase())) &&
    (!t.where || t.where === m.place || (t.where === 'map' && m.place === 'boss')) &&
    (!t.firstVisit || m.visits === 1) &&
    (!t.deathsInMap || reaches(t.deathsInMap, m.deathsInMap)) &&
    (!t.deathsInARow || reaches(t.deathsInARow, m.deathsInARow)) &&
    (t.afterLevelUp === undefined || under(t.afterLevelUp, m.sinceLevelUp)) &&
    (t.afterEntering === undefined || under(t.afterEntering, m.sinceEntering)) &&
    (!t.away || (m.away !== undefined && m.away >= t.away.min && m.away <= t.away.max)) &&
    (t.idle === undefined || (m.idle !== undefined && m.idle >= t.idle)) &&
    (t.after === undefined && !m.stayed || passes(t.after, m.stayed)) &&
    (!t.item || !!m.item?.names.some((name) => name.toLowerCase() === t.item!.toLowerCase())) &&
    (!t.rarity || t.rarity === m.item?.rarity) &&
    (t.identified === undefined || t.identified === m.item?.identified) &&
    (!t.price || within(t.price, m.item?.price)) &&
    (!t.moved || t.moved === m.moved)
  )
}

const within = ({ over, div }: PriceLimit, price: number | undefined) =>
  price !== undefined && (over ? price > div : price < div)

/** Null if the text needs a word we don't know. A word at the start gets a capital. */
export function fill(text: string, values: Values): string | null {
  let missing = false
  const filled = text.replace(/\{([^{}]*)\}/g, (whole, word: keyof Values) => {
    const value = Object.hasOwn(values, word) ? values[word] : undefined
    if (value === undefined) missing = true
    return value ?? whole
  })
  if (missing) return null
  return text.startsWith('{') ? filled.charAt(0).toUpperCase() + filled.slice(1) : filled
}

function fillLine(line: Line, values: Values) {
  let missing = false
  const word = (text: string) => {
    const filled = fill(text, values)
    if (filled === null) missing = true
    return filled ?? text
  }
  const text = word(line.text)
  // on death waits for the death's words
  const buttons = line.buttons.map(({ label, reply, onDeath }): Button => ({
    label: word(label),
    ...(reply !== undefined && { reply: word(reply) }),
    ...(onDeath !== undefined && { onDeath }),
  }))
  return missing ? null : { raw: line.text, text, buttons }
}

export function createDirector(content: Content, memory: Memory, random: () => number = Math.random): Director {
  const { settings, triggers } = content
  const used = { ...memory.used }
  let talk = memory.talk
  let lastSpokeAt: number | null = null
  let comeback: { text: string; at: number } | undefined
  const states = new Map<Trigger, State>()
  let randomAt: number | undefined

  function stateOf(trigger: Trigger): State {
    let state = states.get(trigger)
    if (!state) states.set(trigger, (state = { times: [], values: {}, waited: 0 }))
    return state
  }

  /** Counts this moment for a trigger with `times`. True once there are enough of them, or it has none. */
  function often(trigger: Trigger, now: number): boolean {
    if (!trigger.times) return true
    const { n, within } = trigger.times
    const state = stateOf(trigger)
    state.times = [...state.times.filter((at) => now - at < within), now]
    return state.times.length >= n
  }

  const lucky = ({ chance }: Trigger) => chance === undefined || random() < chance

  const scale = () => (talk === 'chatty' ? 0.5 : 1)

  const isCooling = (trigger: Trigger, now: number) => {
    const { firedAt } = stateOf(trigger)
    return firedAt !== undefined && now - firedAt < trigger.cooldown * scale()
  }

  /** Moves the time on for each random trigger that fits, and returns the first one that has waited long enough. */
  function due(moment: Moment, now: number): Trigger | undefined {
    const passed = randomAt === undefined ? 0 : Math.min(now - randomAt, STEP)
    randomAt = now
    return triggers.filter((t) => t.every && fits(t, moment)).filter((t) => {
      const { min, max } = t.every!
      const state = stateOf(t)
      state.wait ??= min + random() * (max - min)
      state.waited += passed
      return state.waited >= state.wait * scale() && !isCooling(t, now)
    })[0]
  }

  /** It has had its turn, so its time starts again. */
  function fired(trigger: Trigger, now: number): void {
    const state = stateOf(trigger)
    state.firedAt = now
    state.waited = 0
    state.wait = undefined
  }

  function say(trigger: Trigger, text: string, buttons: Button[], now: number): Say {
    fired(trigger, now)
    lastSpokeAt = now
    return { trigger: trigger.name, mood: trigger.mood, text, buttons }
  }

  /** Null when no line can be filled, or, with `noRepeat`, when only the last one said can. */
  function pick(trigger: Trigger, values: Values, now: number, noRepeat: boolean): Say | null {
    const fillable = trigger.lines.flatMap((line) => fillLine(line, values) ?? [])
    const said = used[trigger.name] ?? []
    const last = said.at(-1)
    let pool = fillable.filter((line) => !said.includes(line.raw))
    const startingAgain = pool.length === 0
    if (startingAgain) {
      const others = fillable.filter((line) => line.raw !== last)
      pool = others.length || noRepeat ? others : fillable
    }
    if (!pool.length) return null

    const line = pool[Math.floor(random() * pool.length)]
    used[trigger.name] = startingAgain ? [line.raw] : [...said, line.raw]
    const spoken = say(trigger, line.text, line.buttons, now)
    const again = trigger.again === undefined ? null : fill(trigger.again, values)
    return again === null ? spoken : { ...spoken, again }
  }

  return {
    consider(moment, now) {
      if (talk === 'deaths' && moment.when !== 'death' && moment.when !== 'suicide' && moment.when !== 'poke') {
        return null
      }
      const trigger = moment.when === 'randomly' ? due(moment, now)
        : triggers.find((t) => fits(t, moment) && often(t, now) && lucky(t))
      if (!trigger) return null
      const state = stateOf(trigger)
      state.values = moment.values

      const { firedAt } = state
      if (isCooling(trigger, now)) return null
      if (!trigger.lines.length) {
        // A face doesn't end a quiet stretch the way a line does, so without this it would come back every tick.
        if (moment.idle !== undefined && firedAt !== undefined && firedAt >= now - moment.idle) return null
        fired(trigger, now)
        return { trigger: trigger.name, mood: trigger.mood, text: null, buttons: [] }
      }
      if (!trigger.always && lastSpokeAt !== null && now - lastSpokeAt < settings.gap * scale()) return null

      if (trigger.comebacks && comeback && now - comeback.at < settings.comebackWithin) {
        const text = fill(comeback.text, moment.values)
        if (text !== null) {
          comeback = undefined
          return say(trigger, text, [], now)
        }
      }
      return pick(trigger, moment.values, now, false)
    },
    another(name, now) {
      const trigger = triggers.find((t) => t.name === name)
      return trigger ? pick(trigger, stateOf(trigger).values, now, true) : null
    },
    click(button, now) {
      if (button.onDeath !== undefined) comeback = { text: button.onDeath, at: now }
      if (button.reply === undefined) return null
      lastSpokeAt = now
      return button.reply
    },
    get lastSpokeAt() {
      return lastSpokeAt
    },
    get memory() {
      return { used: { ...used }, talk }
    },
    setTalk(next) {
      talk = next
    },
  }
}
