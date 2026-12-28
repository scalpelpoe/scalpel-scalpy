import type { ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import bossList from '../bosses.txt?raw'
import script from '../scalpy.md?raw'
import { type Mood, parseBosses, parseContent } from './content.ts'
import { type Say, type Talk, createDirector } from './director.ts'
import { type LogEvent, isLaunch, parseLine } from './log.ts'
import { clickable, createStage } from './stage.ts'
import { type Moment, createTracker } from './tracker.ts'

interface Saved {
  names: string[]
  used: Record<string, string[]>
  talk: Talk
  position: { x: number; y: number } | null
  /** Null: nothing is stored yet. */
  hidden: boolean | null
}

const TALKS: Talk[] = ['deaths', 'normal', 'chatty']
/** The log gives every area with an ID like these seed 1. */
const TOWN_ID = /^Hideout|_town$/i
/** Closing the game writes a few lines that Scalpel reads late. */
const QUIT_LINES = 3000

/** Runs him in the overlay window until the returned cleanup is called. */
export function runOverlay(ctx: ScalpelPluginContext, container: HTMLElement): () => void {
  ctx.setInteractiveRegion(null)

  let ended = false
  let scalpy: Scalpy | undefined
  const early: LogEvent[] = []
  let shown: boolean | undefined
  const hiding = watchHiding(ctx)

  const stopLog = ctx.onLogLine((line) => {
    hiding.hear(line)
    const event = readEvent(line)
    if (!event) return
    if (scalpy) scalpy.hear(event)
    else early.push(event)
  })
  const stopVisibility = ctx.onOverlayVisibility((visible) => {
    hiding.report(visible)
    if (scalpy) scalpy.show(visible)
    else shown = visible
  })

  async function start(): Promise<void> {
    const [saved, recent, isVisible] = await Promise.all([
      load(ctx),
      ctx.getRecentLogLines().catch((): string[] => []),
      ctx.isOverlayVisible().catch(() => false),
    ])
    if (ended) return
    // Scalpel doesn't report the first time he's opened. And something must be stored for a later hide to count.
    if ((shown === undefined && isVisible) || saved.hidden === null) void save(ctx, 'hidden', false)
    const visible = shown ?? (isVisible || !saved.hidden)
    const events = [...recent.map(readEvent), ...early].filter((event) => event !== null)
    scalpy = createScalpy(ctx, container, saved, visible, latest(ctx, events), hiding.leave)
  }
  start().catch((error) => ctx.log("Scalpy couldn't start.", error))

  function end(): void {
    if (ended) return
    ended = true
    // First, before anything that could go wrong: give the mouse back.
    ctx.setInteractiveRegion(null)
    window.removeEventListener('pagehide', end)
    stopLog()
    stopVisibility()
    scalpy?.destroy()
  }
  // Reload in Scalpel's settings empties this window without calling the cleanup, and render doesn't run again until
  // Scalpel restarts. Scalpel would keep the last region, and it would go on taking clicks, also in maps.
  window.addEventListener('pagehide', end)
  return end
}

/** A launch counts as a focus line: the game starts in front, and doesn't always say so. */
const readEvent = (line: string): LogEvent | null =>
  isLaunch(line) ? { kind: 'focus', text: '' } : parseLine(line)

/**
 * Keeps `hidden` in the storage. Scalpel reports a closed game the same way as the hotkey, so a hide only counts
 * once the log shows that the game is still running.
 */
function watchHiding(ctx: ScalpelPluginContext) {
  let hiddenAt: number | null = null
  let leaving = false
  let reports = 0

  async function store(): Promise<void> {
    const report = reports
    // Removing the plugin hides him too, and has already deleted the storage. Writing would bring it back.
    const stored = await ctx.storage.get('hidden').catch(() => null)
    if (stored !== null && report === reports) await save(ctx, 'hidden', true)
  }

  return {
    /** He's being sent away, so the next hide isn't the hotkey. */
    leave() {
      leaving = true
    },
    report(visible: boolean) {
      reports++
      hiddenAt = visible || leaving ? null : Date.now()
      leaving = false
      if (visible) void save(ctx, 'hidden', false)
    },
    hear(line: string) {
      if (hiddenAt === null) return
      if (isLaunch(line)) {
        hiddenAt = null
      } else if (Date.now() - hiddenAt > QUIT_LINES) {
        hiddenAt = null
        void store()
      }
    },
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
  leave: () => void,
): Scalpy {
  const content = parseContent(script)
  const { settings, fixed } = content
  for (const { line, text } of content.problems) ctx.log(`scalpy.md line ${line}: ${text}`)

  const tracker = createTracker({
    bosses: parseBosses(bossList), streakWindow: settings.streakWindow, names: saved.names,
  })
  const director = createDirector(content, { used: saved.used, talk: saved.talk })

  let visible = startVisible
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
      leave()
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
    hidden: hidden === null ? null : hidden === true,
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
