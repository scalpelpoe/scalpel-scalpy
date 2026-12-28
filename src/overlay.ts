import type { ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import bossList from '../bosses.txt?raw'
import script from '../scalpy.md?raw'
import { type Mood, parseBosses, parseContent } from './content.ts'
import { type Say, type Talk, createDirector } from './director.ts'
import { type LogEvent, parseLine } from './log.ts'
import { clickable, createStage } from './stage.ts'
import { type Moment, createTracker } from './tracker.ts'

interface Saved {
  names: string[]
  used: Record<string, string[]>
  talk: Talk
  position: { x: number; y: number } | null
  hidden: boolean
}

const TALKS: Talk[] = ['deaths', 'normal', 'chatty']
/** The log gives every area with an ID like these seed 1. */
const TOWN_ID = /^Hideout|_town$/i

/** Runs him in the overlay window until the returned cleanup is called. */
export function runOverlay(ctx: ScalpelPluginContext, container: HTMLElement): () => void {
  // After a reload Scalpel still has the old region.
  ctx.setInteractiveRegion(null)

  let ended = false
  let scalpy: Scalpy | undefined
  const early: LogEvent[] = []
  let shown: boolean | undefined

  const stopLog = ctx.onLogLine((line) => {
    const event = parseLine(line)
    if (!event) return
    if (scalpy) scalpy.hear(event)
    else early.push(event)
  })
  const stopVisibility = ctx.onOverlayVisibility((visible) => {
    if (scalpy) return scalpy.show(visible)
    shown = visible
    void save(ctx, 'hidden', !visible)
  })

  async function start(): Promise<void> {
    const [saved, recent, isVisible] = await Promise.all([
      load(ctx),
      ctx.getRecentLogLines().catch((): string[] => []),
      ctx.isOverlayVisible().catch(() => false),
    ])
    if (ended) return
    // Scalpel doesn't report the first time he's opened.
    if (shown === undefined && isVisible) void save(ctx, 'hidden', false)
    const visible = shown ?? (isVisible || !saved.hidden)
    const events = [...recent.map(parseLine), ...early].filter((event) => event !== null)
    scalpy = createScalpy(ctx, container, saved, visible, latest(ctx, events))
  }
  start().catch((error) => ctx.log("Scalpy couldn't start.", error))

  return () => {
    ended = true
    stopLog()
    stopVisibility()
    scalpy?.destroy()
  }
}

/** The newest area and the newest focus change. */
function latest(ctx: ScalpelPluginContext, events: LogEvent[]): LogEvent[] {
  let area: LogEvent | undefined
  let focus: LogEvent | undefined
  for (const event of events) {
    if (event.kind === 'area') area = event
    if (event.kind === 'focus' || event.kind === 'blur') focus = event
  }
  if (!area) {
    const zone = ctx.getCurrentZone()
    if (zone && TOWN_ID.test(zone.areaCode)) {
      area = { kind: 'area', level: zone.areaLevel, id: zone.areaCode, seed: '1', text: '' }
    }
  }
  return [area, focus].filter((event) => event !== undefined)
}

interface Scalpy {
  hear(event: LogEvent): void
  show(visible: boolean): void
  destroy(): void
}

function createScalpy(
  ctx: ScalpelPluginContext, container: HTMLElement, saved: Saved, startVisible: boolean, startEvents: LogEvent[],
): Scalpy {
  const content = parseContent(script)
  const { settings, fixed } = content
  for (const { line, text } of content.problems) ctx.log(`scalpy.md line ${line}: ${text}`)

  const tracker = createTracker({
    bosses: parseBosses(bossList), streakWindow: settings.streakWindow, names: saved.names,
  })
  const director = createDirector(content, { used: saved.used, talk: saved.talk })

  let visible = startVisible
  /** He was sent away, and Scalpel still has to report it. */
  let leaving = false
  let diedAt: number | null = null
  let deathTimer: ReturnType<typeof setTimeout> | undefined
  /** Of the last line, for the reply to one of its buttons. */
  let mood: Mood = 'idle'
  let savedUsed = JSON.stringify(saved.used)

  const stage = createStage(container, {
    settings, fixed,
    position: saved.position,
    talk: () => director.memory.talk,
    setRegion: (rect) => ctx.setInteractiveRegion(rect),
    onButton(button) {
      const reply = director.click(button, Date.now())
      if (reply !== null) stage.reply(reply, mood)
    },
    onAgain: (trigger) => say(director.another(trigger, Date.now())),
    onPoke: () => react({ when: 'poke', place: tracker.place, visits: 0, values: {} }, Date.now()),
    onLeave() {
      leaving = true
      visible = false
      updateMouse(Date.now())
      ctx.closeOverlay()
    },
    onTalk(talk) {
      director.setTalk(talk)
      void save(ctx, 'talk', talk)
    },
    onForgetNames() {
      tracker.forgetNames()
      void save(ctx, 'names', tracker.names())
    },
    onMove: (position) => void save(ctx, 'position', position),
  })

  function updateMouse(now: number): void {
    const msSinceDeath = diedAt === null ? null : now - diedAt
    const { place } = tracker
    stage.setClickable(visible ? clickable({ place, msSinceDeath, deathButtons: settings.deathButtons }) : 'none')
  }

  function setDeath(at: number | null): void {
    diedAt = at
    clearTimeout(deathTimer)
    if (at === null) return
    deathTimer = setTimeout(() => {
      diedAt = null
      updateMouse(Date.now())
    }, settings.deathButtons)
  }

  function react(moment: Moment, now: number): void {
    say(director.consider(moment, now))
  }

  function say(what: Say | null): void {
    if (!what) return
    mood = what.mood
    stage.say(what)
    const { used } = director.memory
    const json = JSON.stringify(used)
    if (json === savedUsed) return
    savedUsed = json
    void save(ctx, 'used', used)
  }

  function ask(name: string): void {
    stage.ask(name, (isMe) => {
      const moment = tracker.answer(name, isMe)
      if (isMe) void save(ctx, 'names', tracker.names())
      if (moment) react(moment, Date.now())
    })
  }

  const startedAt = Date.now()
  for (const event of startEvents) tracker.handle(event, startedAt)
  updateMouse(startedAt)

  const timer = setInterval(() => {
    const now = Date.now()
    // Also when nothing changed: Scalpel can drop a region.
    updateMouse(now)
    const idle = visible ? tracker.tick(now, director.lastSpokeAt) : null
    if (idle) react(idle, now)
  }, 1000)

  return {
    hear(event) {
      const now = Date.now()
      const fact = tracker.handle(event, now)
      if (event.kind === 'area') setDeath(null)
      if (fact && (event.kind === 'slain' || event.kind === 'suicide')) setDeath(now)
      // Before he says anything: in a map a balloon must never take a click.
      updateMouse(now)
      if (!fact || !visible || !tracker.focused) return
      if (fact.type === 'ask') ask(fact.name)
      else react(fact.moment, now)
    },
    show(next) {
      visible = next
      if (next || !leaving) void save(ctx, 'hidden', !next)
      leaving = false
      updateMouse(Date.now())
    },
    destroy() {
      clearInterval(timer)
      clearTimeout(deathTimer)
      stage.destroy()
    },
  }
}

// ---------- Storage ----------

// No error text in the log: it could quote what was being saved.
async function save<K extends keyof Saved>(ctx: ScalpelPluginContext, key: K, value: Saved[K]): Promise<void> {
  try {
    await ctx.storage.set(key, value)
  } catch {
    ctx.log(`Couldn't save "${key}".`)
  }
}

async function load(ctx: ScalpelPluginContext): Promise<Saved> {
  const read = async (key: keyof Saved): Promise<unknown> => {
    try {
      return await ctx.storage.get(key)
    } catch {
      ctx.log(`Couldn't read "${key}".`)
      return null
    }
  }
  const [names, used, talk, position, hidden] = await Promise.all([
    read('names'), read('used'), read('talk'), read('position'), read('hidden'),
  ])
  return {
    names: strings(names),
    used: Object.fromEntries(Object.entries(fields(used)).map(([trigger, lines]) => [trigger, strings(lines)])),
    talk: TALKS.find((known) => known === talk) ?? 'normal',
    position: point(position),
    hidden: hidden === true,
  }
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []

const fields = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? { ...value } : {}

function point(value: unknown): Saved['position'] {
  const { x, y } = fields(value)
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
}
