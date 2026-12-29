import { type AppEvent, type PoeItem, type ScalpelPluginContext, compareVersions } from '@scalpelpoe/plugin-sdk'
import { type Mood, RARITIES } from './content.ts'
import { type Say, type Talk, createDirector } from './director.ts'
import { type LogEvent, isLaunch, parseLine } from './log.ts'
import { createPrices, isWhite } from './prices.ts'
import { onRelayedItem } from './relay.ts'
import { type Script, loadScript } from './script.ts'
import { clickable, createStage } from './stage.ts'
import { type Fact, type Moment, createTracker } from './tracker.ts'

interface Saved {
  names: string[]
  used: Record<string, string[]>
  talk: Talk
  position: { x: number; y: number } | null
  /** Null: nothing is stored yet. */
  hidden: boolean | null
  /** Of Scalpel, when he last ran. Null: nothing is stored yet, or it was too old to say. */
  scalpel: string | null
}

const TALKS: Talk[] = ['deaths', 'normal', 'chatty']
/** The log gives every area with an ID like these seed 1. */
const TOWN_ID = /^Hideout|_town$/i
/** Closing the game writes a few lines that Scalpel reads late. */
const QUIT_LINES = 3000
/** The same item within this time of the last one isn't a new check. */
const SAME_ITEM = 60_000
/** Moving an item changes the filter too, and Scalpel reports that a moment later. */
const SAME_MOVE = 1000

/** Runs him in the overlay window until the returned cleanup is called. */
export function runOverlay(ctx: ScalpelPluginContext, container: HTMLElement): () => void {
  ctx.setInteractiveRegion(null)

  let ended = false
  const ending = new AbortController()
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

  const stopItems = onRelayedItem((item) => scalpy?.check(item))
  const stopFilter = ctx.filter.onChange(() => scalpy?.filterChanged())
  // Older versions of Scalpel don't have this one.
  const stopScalpel = ctx.onAppEvent?.((event) => scalpy?.scalpel(event))

  async function start(): Promise<void> {
    const [saved, script, recent, isVisible] = await Promise.all([
      load(ctx),
      loadScript(ctx, ending.signal),
      ctx.getRecentLogLines().catch((): string[] => []),
      ctx.isOverlayVisible().catch(() => false),
    ])
    if (ended) return
    // Scalpel doesn't report the first time he's opened. And something must be stored for a later hide to count.
    if ((shown === undefined && isVisible) || saved.hidden === null) void save(ctx, 'hidden', false)
    const visible = shown ?? (isVisible || !saved.hidden)
    const events = [...recent.map(readEvent), ...early].filter((event) => event !== null)
    scalpy = createScalpy(ctx, container, script, saved, visible, latest(ctx, events), hiding.leave)
  }
  start().catch((error) => ctx.log("Scalpy couldn't start.", error))

  function end(): void {
    if (ended) return
    ended = true
    ending.abort()
    // First, before anything that could go wrong: give the mouse back.
    ctx.setInteractiveRegion(null)
    window.removeEventListener('pagehide', end)
    stopLog()
    stopVisibility()
    stopItems()
    stopFilter()
    stopScalpel?.()
    scalpy?.destroy()
  }
  // Reload in Scalpel's settings empties this window without calling the cleanup, and render doesn't run again until
  // Scalpel restarts. Scalpel would keep the last region, and it would go on taking clicks, also in maps.
  window.addEventListener('pagehide', end)
  return end
}

const readEvent = (line: string): LogEvent | null =>
  isLaunch(line) ? { kind: 'launch', text: '' } : parseLine(line)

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

/** Who joined, the newest launch, and the newest area and focus change since then. */
function latest(ctx: ScalpelPluginContext, events: LogEvent[]): LogEvent[] {
  let launch: LogEvent | undefined
  let area: LogEvent | undefined
  let focus: LogEvent | undefined
  for (const event of events) {
    if (event.kind === 'launch') {
      launch = event
      area = focus = undefined
    }
    if (event.kind === 'area') area = event
    if (event.kind === 'focus' || event.kind === 'blur') focus = event
  }
  // After a launch, the zone is still the one of the last game.
  if (!area && !launch) {
    const zone = ctx.getCurrentZone()
    if (zone && TOWN_ID.test(zone.areaCode)) {
      area = { kind: 'area', level: zone.areaLevel, id: zone.areaCode, seed: '1', text: '' }
    }
  }
  const joined = events.filter((event) => event.kind === 'joined')
  return [...joined, launch, area, focus].filter((event) => event !== undefined)
}

interface Scalpy {
  hear(event: LogEvent): void
  check(item: PoeItem): void
  filterChanged(): void
  scalpel(event: AppEvent): void
  show(visible: boolean): void
  destroy(): void
}

function createScalpy(
  ctx: ScalpelPluginContext, container: HTMLElement, { content, bosses }: Script, saved: Saved, startVisible: boolean,
  startEvents: LogEvent[], leave: () => void,
): Scalpy {
  const { settings, fixed } = content
  for (const { line, text } of content.problems) ctx.log(`scalpy.md line ${line}: ${text}`)

  const tracker = createTracker({ bosses, streakWindow: settings.streakWindow, names: saved.names })
  const prices = createPrices(ctx)
  const director = createDirector(content, { used: saved.used, talk: saved.talk })

  let visible = startVisible
  let diedAt: number | null = null
  /** He's asking whose death it was. */
  let asking = false
  let deathTimer: ReturnType<typeof setTimeout> | undefined
  /** Of the last line, for the reply to one of its buttons. */
  let mood: Mood = 'idle'
  let savedUsed = JSON.stringify(saved.used)
  let lastItem: { text: string; at: number } | undefined
  let checks = 0
  /** When he last said something about a move. */
  let movedAt = -Infinity
  let destroyed = false
  let updated = isUpdate(saved.scalpel, ctx.scalpelVersion)
  if (!updated) void saveVersion()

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
    asking = false
    clearTimeout(deathTimer)
    if (at === null) return
    deathTimer = setTimeout(() => {
      setDeath(null)
      updateMouse(Date.now())
    }, settings.deathButtons)
  }

  async function saveVersion(): Promise<void> {
    const { scalpelVersion } = ctx
    if (scalpelVersion !== undefined && scalpelVersion !== saved.scalpel) await save(ctx, 'scalpel', scalpelVersion)
  }

  /** Things that come by themselves, also in a fight. */
  const UNASKED: Moment['when'][] = ['somebody else died', 'live search hit', 'randomly', 'time in map', 'time in hideout']

  /** True when he says something. */
  function react(moment: Moment, now: number): boolean {
    // The balloon takes clicks after a death that is or may be the player's. Nothing that comes by itself in a fight
    // may use that, and nothing may take the place of his question.
    if (diedAt !== null && UNASKED.includes(moment.when)) return false
    if (asking && moment.when !== 'death' && moment.when !== 'suicide' && moment.when !== 'poke') return false
    const what = director.consider(moment, now)
    say(what)
    return !!what?.text
  }

  /** The first moment in the game. News about Scalpel comes before his greeting. */
  function arrive(moment: Moment, now: number): void {
    if (updated) {
      updated = false
      void saveVersion()
      if (react({ ...moment, when: 'scalpel updated' }, now)) return
    }
    react(moment, now)
  }

  async function check(item: PoeItem): Promise<void> {
    // Scalpel makes these up itself, for a search or a click on a list.
    if (item.isSynthetic) return
    // Each edit of the filter sends the open item again.
    const text = item.originalItemText ?? JSON.stringify(item)
    const at = Date.now()
    const again = text === lastItem?.text && at - lastItem.at < SAME_ITEM
    lastItem = { text, at }
    if (again || !visible) return
    const turn = ++checks
    const price = await prices.of(item)
    // Gone, hidden, or you're already looking at another item.
    if (destroyed || !visible || turn !== checks) return
    const now = Date.now()
    react(tracker.notice('item checked', now, {
      item: {
        names: [item.name, item.baseType],
        // Fragments and such count as Normal in the game, but nobody calls them white items.
        rarity: RARITIES.find((r) => r === item.rarity.toLowerCase() && (r !== 'normal' || isWhite(item))),
        identified: item.identified,
        price: price?.div,
      },
      values: { ...(price && { price: price.text }) },
    }), now)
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
    asking = true
    stage.ask(name, (isMe) => {
      asking = false
      if (!isMe) {
        setDeath(null)
        updateMouse(Date.now())
      }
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
    // Also while hidden, so that he doesn't come out with it late.
    const stay = tracker.stay(now)
    if (!visible) return
    const arrival = tracker.arrive(now)
    if (arrival) return arrive(arrival, now)
    if (stay && react(stay, now)) return
    const idle = tracker.tick(now, director.lastSpokeAt)
    if (idle && react(idle, now)) return
    const random = tracker.random(now, director.lastSpokeAt)
    if (random) react(random, now)
  }, 1000)

  return {
    hear(event) {
      const now = Date.now()
      const fact = tracker.handle(event, now)
      if (event.kind === 'area') setDeath(null)
      if (fact && isMaybeMine(fact)) setDeath(now)
      // Before he says anything: in a map a balloon must never take a click.
      updateMouse(now)
      if (!fact || !visible || !tracker.focused) return
      if (fact.type === 'ask') return ask(fact.name)
      // Before the area itself, which could use up the gap.
      const arrival = event.kind === 'area' ? tracker.arrive(now) : null
      if (arrival) arrive(arrival, now)
      react(fact.moment, now)
    },
    check: (item) => void check(item).catch((error) => ctx.log("Scalpy couldn't look at an item.", error)),
    filterChanged() {
      const now = Date.now()
      // The game isn't in front now: you're in Scalpel.
      if (visible && now - movedAt > SAME_MOVE) react(tracker.notice('filter changed', now), now)
    },
    scalpel(event) {
      if (!visible) return
      const now = Date.now()
      switch (event.type) {
        case 'tier-changed':
          if (react(tracker.notice('tier changed', now, { moved: event.direction }), now)) movedAt = now
          break
        case 'no-item-found':
          react(tracker.notice('no item found', now), now)
          break
        case 'trade-rate-limited':
          react(tracker.notice('trade rate limit', now), now)
          break
        case 'live-search-hit':
          // It can come while you're in the browser, where you wouldn't see him.
          if (tracker.focused) react(tracker.notice('live search hit', now), now)
      }
    },
    show(next) {
      visible = next
      updateMouse(Date.now())
    },
    destroy() {
      destroyed = true
      prices.stop()
      clearInterval(timer)
      clearTimeout(deathTimer)
      stage.destroy()
    },
  }
}

/** A death of the player, or one he has to ask about. */
const isMaybeMine = (fact: Fact): boolean =>
  fact.type === 'ask' || fact.moment.when === 'death' || fact.moment.when === 'suicide'

/** Not the first time he runs, and not after going back to an older version. */
const isUpdate = (last: string | null, version: string | undefined): boolean =>
  last !== null && version !== undefined && compareVersions(version, last) > 0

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
  const [names, used, talk, position, hidden, scalpel] = await Promise.all([
    read('names'), read('used'), read('talk'), read('position'), read('hidden'),
    read('scalpel'),
  ])
  return {
    names: strings(names),
    used: Object.fromEntries(Object.entries(fields(used)).map(([trigger, lines]) => [trigger, strings(lines)])),
    talk: TALKS.find((known) => known === talk) ?? 'normal',
    position: point(position),
    hidden: hidden === null ? null : hidden === true,
    scalpel: typeof scalpel === 'string' ? scalpel : null,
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
