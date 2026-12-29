import type { Button, FixedText, Mood, Settings } from './content.ts'
import type { Say, Talk } from './director.ts'
import { ART, createPuppet } from './draw.ts'
import { type Moment, isSafe } from './tracker.ts'

export type Clickable = 'none' | 'balloon' | 'all'
export interface Rect { x: number; y: number; width: number; height: number }
export interface StageOptions {
  settings: Settings
  fixed: FixedText
  /** His top-left corner, as fractions of the stage. Null: bottom right. */
  position: { x: number; y: number } | null
  talk(): Talk
  setRegion(rect: Rect | null): void
  onButton(b: Button): void
  onAgain(trigger: string): void
  onPoke(): void
  onLeave(): void
  onTalk(t: Talk): void
  onForgetNames(): void
  onMove(p: { x: number; y: number }): void
}
export interface Stage {
  say(s: Say): void
  reply(text: string, mood: Mood): void
  ask(name: string, answer: (isMe: boolean) => void): void
  setClickable(c: Clickable): void
  destroy(): void
}

export function clickable(s: { place: Moment['place']; msSinceDeath: number | null; deathButtons: number }): Clickable {
  if (isSafe(s.place)) return 'all'
  return s.msSinceDeath !== null && s.msSinceDeath <= s.deathButtons ? 'balloon' : 'none'
}

type Side = 'left' | 'above' | 'right'
interface Choice { label: string; pressed?: boolean; run(): void }
interface Balloon {
  element: HTMLElement
  options: HTMLElement
  choices: Choice[]
  /** A question and the settings are no use without their buttons, so they don't stay up in a map. */
  needsButtons: boolean
  closesAt: number
}

const TOWN_BALLOON = 20_000
const DRAG_DISTANCE = 5
const HOME = { right: 24, bottom: 180 }
const ROOM_ON_LEFT = 300
/** Kept free between the balloon and the edge of the stage. */
const EDGE = 8
/** The text stops shrinking at 13 px, so the balloon stops too. */
const NARROWEST = 280

// In mockup pixels, before scaling.
const WIDTH = 380
const TAIL_REACH = 24.5
const TAIL_BASE = 17
const CORNER = 9
const BELOW_TIP = 23

/** Where the tail points on him, as fractions of his width and height. */
const TARGET: Record<Side, { x: number; y: number }> = {
  left: { x: .193, y: .469 },
  above: { x: .43, y: 0 },
  right: { x: .6, y: .469 },
}

const scaled = (px: number) => `calc(var(--scalpy-scale) * ${px}px)`
const text = (px: number) => `max(13px, ${scaled(px)})`

// Two classes deep, so Scalpel's own button styles can't win.
const CSS = `
.scalpy .scalpy-him {
  all: unset; position: absolute; display: block; cursor: pointer; user-select: none; touch-action: none;
}
.scalpy .scalpy-him canvas { display: block; width: 100% }
.scalpy .scalpy-balloon {
  position: absolute; box-sizing: border-box; padding: ${scaled(14)} ${scaled(8)};
  background: #ffc; color: #111; border: max(1px, ${scaled(1.5)}) solid #272824; border-radius: ${scaled(CORNER)};
  font: normal ${text(20)}/1.17 Arial, Helvetica, "Liberation Sans", sans-serif; text-align: left;
  cursor: default; user-select: none; animation: scalpy-pop .22s ease-out;
}
@keyframes scalpy-pop { from { transform: scale(.6); opacity: 0 } }
.scalpy .scalpy-text { margin: 0; padding: 0 ${scaled(12)}; overflow-wrap: anywhere; text-wrap: pretty }
.scalpy .scalpy-options {
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: ${scaled(8)};
  margin: ${scaled(24)} 0 ${scaled(-5)}; padding: 0;
}
.scalpy .scalpy-options:empty { display: none }
.scalpy .scalpy-option {
  all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: center;
  max-width: 100%; min-height: max(26px, ${scaled(36)}); padding: 2px max(8px, ${scaled(10)});
  background: #ffc; color: #333; border: max(1px, ${scaled(1.3)}) solid #cbc8ad; border-radius: ${scaled(5)};
  font-size: ${text(15)}; line-height: 1.17; letter-spacing: .03em; text-align: center; overflow-wrap: anywhere;
  cursor: pointer; user-select: none;
}
.scalpy .scalpy-option:hover { border-color: #8f8c74; background: #fffee0 }
.scalpy .scalpy-option:active { background: #f3f2b4 }
.scalpy .scalpy-option[aria-pressed=true] { border-color: #272824; background: #f3f2b4; color: #111; font-weight: bold }
.scalpy .scalpy-option[aria-pressed=true]::before { content: "\\2713"; margin-right: .4em }
.scalpy .scalpy-option:focus-visible, .scalpy .scalpy-him:focus-visible { outline: 2px solid #1d3fbb; outline-offset: 1px }
.scalpy .scalpy-tail { position: absolute; display: none; overflow: visible }
.scalpy [data-side=above] .scalpy-tail-down {
  display: block; left: var(--scalpy-tail); top: calc(100% - ${scaled(1)}); width: ${scaled(TAIL_BASE)}; height: ${scaled(27)};
}
.scalpy :is([data-side=left], [data-side=right]) .scalpy-tail-side {
  display: block; top: var(--scalpy-tail); left: calc(100% - ${scaled(1)}); width: ${scaled(27)}; height: ${scaled(TAIL_BASE)};
}
.scalpy [data-side=right] .scalpy-tail-side { left: auto; right: calc(100% - ${scaled(1)}); transform: scaleX(-1) }
@media (prefers-reduced-motion: reduce) { .scalpy .scalpy-balloon { animation: none } }
`

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(value, most))

function around(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return {
    x, y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  }
}

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.className = className
  return element
}

/** The outline, then a stroke of balloon yellow over the edge it grows out of. */
function createTail(name: string, viewBox: string, outline: string, seam: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', `scalpy-tail ${name}`)
  svg.setAttribute('viewBox', viewBox)
  svg.setAttribute('aria-hidden', 'true')
  svg.style.pointerEvents = 'none'
  const add = (attributes: Record<string, string>) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    for (const [key, value] of Object.entries(attributes)) path.setAttribute(key, value)
    svg.append(path)
  }
  add({ d: outline, fill: '#ffc', stroke: '#272824', 'stroke-width': '1.5', 'stroke-linejoin': 'round' })
  add({ d: seam, stroke: '#ffc', 'stroke-width': '2.4' })
  return svg
}

export function createStage(root: HTMLElement, o: StageOptions): Stage {
  const { settings, fixed } = o
  const scale = settings.size / 400
  const size = { width: settings.size, height: Math.round(settings.size * ART.height / ART.width) }

  const wrapper = create('div', 'scalpy')
  wrapper.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none'
  wrapper.style.setProperty('--scalpy-scale', String(scale))
  wrapper.setAttribute('aria-live', 'polite')
  const style = document.createElement('style')
  style.textContent = CSS
  const him = create('button', 'scalpy-him')
  him.type = 'button'
  him.setAttribute('aria-label', 'Poke Scalpy')
  him.style.width = `${size.width}px`
  him.style.height = `${size.height}px`
  const canvas = document.createElement('canvas')
  him.append(canvas)
  wrapper.append(style, him)
  root.append(wrapper)
  const puppet = createPuppet(canvas)

  let mode: Clickable = 'none'
  let mood: Mood = 'idle'
  let position = o.position
  let balloon: Balloon | null = null
  let press: { x: number; y: number; from: Rect; moved: boolean } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let destroyed = false
  let himRect: Rect = { x: 0, y: 0, ...size }
  let balloonRect: Rect | null = null
  let sentRegion: Rect | null = null

  function setMood(next: Mood): void {
    mood = next
    puppet.setMood(next)
  }

  // ---------- Mouse ----------

  function region(): Rect | null {
    if (destroyed || mode === 'none') return null
    if (mode === 'balloon') return balloonRect
    if (press) return { x: 0, y: 0, width: wrapper.clientWidth, height: wrapper.clientHeight }
    return balloonRect ? around(himRect, balloonRect) : himRect
  }

  function sendRegion(rect = region()): void {
    // Scalpel applies a null at once, but a new rectangle only on the next mouse move. After a death the old one
    // must not go on taking clicks until then.
    const changed = sentRegion && rect && JSON.stringify(rect) !== JSON.stringify(sentRegion)
    if (mode === 'balloon' && changed) o.setRegion(null)
    sentRegion = rect
    o.setRegion(rect)
  }

  function applyMouse(): void {
    him.style.pointerEvents = mode === 'all' ? 'auto' : 'none'
    // so the keyboard can't reach him either
    him.disabled = mode !== 'all'
    if (balloon) balloon.element.style.pointerEvents = mode === 'none' ? 'none' : 'auto'
    sendRegion()
  }

  // ---------- Layout ----------

  function layout(): void {
    const width = wrapper.clientWidth, height = wrapper.clientHeight
    const wanted = position
      ? { x: position.x * width, y: position.y * height }
      : { x: width - HOME.right - size.width, y: height - HOME.bottom - size.height }
    himRect = {
      ...size,
      x: Math.round(clamp(wanted.x, 0, Math.max(0, width - size.width))),
      y: Math.round(clamp(wanted.y, 0, Math.max(0, height - size.height))),
    }
    him.style.left = `${himRect.x}px`
    him.style.top = `${himRect.y}px`
    balloonRect = balloon ? placeBalloon(balloon.element, width, height) : null
    sendRegion()
  }

  function placeBalloon(element: HTMLElement, width: number, height: number): Rect {
    const reach = TAIL_REACH * scale
    const tipFor = (side: Side) => ({
      x: himRect.x + TARGET[side].x * size.width,
      y: himRect.y + TARGET[side].y * size.height,
    })
    const room: Record<Side, number> = {
      left: tipFor('left').x - reach - EDGE,
      above: width - EDGE * 2,
      right: width - EDGE - tipFor('right').x - reach,
    }
    const fit = (side: Side): Side => {
      element.style.width = `${Math.floor(Math.max(0, Math.min(room[side], Math.max(NARROWEST, WIDTH * scale))))}px`
      return side
    }
    const pickSide = (): Side => {
      if (himRect.x >= ROOM_ON_LEFT) return fit('left')
      fit('above')
      if (tipFor('above').y - reach - EDGE >= element.offsetHeight) return 'above'
      return fit(room.right >= Math.min(ROOM_ON_LEFT, room.left) ? 'right' : 'left')
    }

    const side = pickSide(), tip = tipFor(side)
    const box = { width: element.offsetWidth, height: element.offsetHeight }
    const wanted = {
      left: { x: tip.x - reach - box.width, y: tip.y + BELOW_TIP * scale - box.height },
      above: { x: tip.x - TARGET.above.x * box.width, y: tip.y - reach - box.height },
      right: { x: tip.x + reach, y: tip.y + BELOW_TIP * scale - box.height },
    }[side]
    const x = Math.round(clamp(wanted.x, EDGE, Math.max(EDGE, width - EDGE - box.width)))
    const y = Math.round(clamp(wanted.y, EDGE, Math.max(EDGE, height - EDGE - box.height)))

    const [along, length, tipInTail] = side === 'above' ? [tip.x - x, box.width, 9.5] : [tip.y - y, box.height, 7.5]
    const tail = clamp(along - tipInTail * scale, CORNER * scale, length - (CORNER + TAIL_BASE) * scale)
    element.dataset.side = side
    element.style.left = `${x}px`
    element.style.top = `${y}px`
    element.style.transformOrigin = `${tip.x - x}px ${tip.y - y}px`
    element.style.setProperty('--scalpy-tail', `${tail}px`)
    return { x, y, ...box }
  }

  // ---------- Balloon ----------

  const lifetime = () => ({ none: settings.balloon, balloon: settings.deathButtons, all: TOWN_BALLOON })[mode]

  function closeIn(b: Balloon, ms: number): void {
    clearTimeout(timer)
    b.closesAt = Date.now() + ms
    timer = setTimeout(close, ms)
  }

  function open(what: { text: string; mood: Mood; choices: Choice[]; needsButtons: boolean }): void {
    if (destroyed) return
    if (balloon && mode === 'balloon') sendRegion(null)
    balloon?.element.remove()
    const element = create('div', 'scalpy-balloon'), words = create('p', 'scalpy-text')
    const options = create('div', 'scalpy-options')
    words.textContent = what.text
    element.append(
      words, options,
      createTail('scalpy-tail-side', '0 0 27 17', 'M0 0 L27 7.5 L0 17', 'M-.5 1V16'),
      createTail('scalpy-tail-down', '0 0 17 27', 'M0 0 L9.5 27 L17 0', 'M1 -.5H16'),
    )
    const opened: Balloon = {
      element, options, choices: what.choices, needsButtons: what.needsButtons, closesAt: 0,
    }
    // Restarts the clock and doesn't stop it: the overlay can miss the mouse leaving.
    const stayOpen = () => {
      if (mode === 'all' && balloon === opened) closeIn(opened, lifetime())
    }
    element.addEventListener('pointerenter', stayOpen)
    element.addEventListener('pointermove', stayOpen)
    balloon = opened
    showChoices(opened)
    wrapper.append(element)
    setMood(what.mood)
    closeIn(opened, lifetime())
    watchSizes()
    layout()
    applyMouse()
  }

  function showChoices(b: Balloon): void {
    b.options.replaceChildren(...(mode === 'none' ? [] : b.choices).map((choice) => {
      const button = create('button', 'scalpy-option')
      button.type = 'button'
      button.textContent = choice.label
      if (choice.pressed !== undefined) button.setAttribute('aria-pressed', String(choice.pressed))
      button.addEventListener('click', () => {
        if (mode === 'none' || balloon !== b) return
        close()
        choice.run()
      })
      return button
    }))
  }

  function close(): void {
    clearTimeout(timer)
    balloon?.element.remove()
    balloon = null
    setMood('idle')
    watchSizes()
    layout()
  }

  function openSettings(): void {
    const choice = (talk: Talk, label: string): Choice => ({
      label, pressed: o.talk() === talk, run: () => o.onTalk(talk),
    })
    open({
      text: fixed.settings,
      mood: 'tip',
      needsButtons: true,
      choices: [
        choice('deaths', fixed['talk deaths']),
        choice('normal', fixed['talk normal']),
        choice('chatty', fixed['talk chatty']),
        { label: fixed['forget names'], run: () => o.onForgetNames() },
      ],
    })
  }

  // ---------- Pressing and dragging him ----------

  function onDown(event: PointerEvent): void {
    if (event.button !== 0 || mode !== 'all') return
    press = { x: event.clientX, y: event.clientY, from: himRect, moved: false }
    // From the press, not from the first 5 px: a fast drag can leave his rectangle in one step.
    sendRegion()
  }

  function onMove(event: PointerEvent): void {
    if (!press) return
    // With another button held, the left one coming up is a move and not a pointerup.
    if (!(event.buttons & 1)) return endPress()
    const x = event.clientX - press.x, y = event.clientY - press.y
    if (!press.moved && Math.hypot(x, y) < DRAG_DISTANCE) return
    press.moved = true
    const width = wrapper.clientWidth, height = wrapper.clientHeight
    position = {
      x: clamp(press.from.x + x, 0, Math.max(0, width - size.width)) / width,
      y: clamp(press.from.y + y, 0, Math.max(0, height - size.height)) / height,
    }
    layout()
  }

  function onUp(event: PointerEvent): void {
    if (!press) return
    const poked = event.button === 0 && !press.moved
    endPress()
    if (poked) o.onPoke()
  }

  function endPress(): void {
    if (!press) return
    const { moved } = press
    press = null
    sendRegion()
    if (moved && position) o.onMove({ ...position })
  }

  function onClick(event: MouseEvent): void {
    // Only the keyboard: a mouse click was already handled when the button came up.
    if (event.detail === 0 && mode === 'all') o.onPoke()
  }

  function onContextMenu(event: Event): void {
    event.preventDefault()
    if (mode === 'all' && !press && him.contains(event.target as Node)) openSettings()
  }

  function onResize(): void {
    layout()
    // the pixel ratio may have changed, and he only redraws when he moves
    setMood(mood)
  }

  him.addEventListener('pointerdown', onDown)
  him.addEventListener('click', onClick)
  wrapper.addEventListener('contextmenu', onContextMenu)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', endPress)
  window.addEventListener('blur', endPress)
  window.addEventListener('resize', onResize)
  const sizes = new ResizeObserver(layout)

  function watchSizes(): void {
    sizes.disconnect()
    sizes.observe(wrapper)
    if (balloon) sizes.observe(balloon.element)
  }

  watchSizes()
  layout()
  applyMouse()
  puppet.start()

  return {
    say(s) {
      if (destroyed) return
      if (s.text === null) {
        // The player is still choosing. The face goes when the balloon does.
        if (balloon?.needsButtons) return setMood(s.mood)
        close()
        setMood(s.mood)
        timer = setTimeout(setMood, settings.balloon, 'idle')
        return
      }
      const choices: Choice[] = s.buttons.map((button) => ({ label: button.label, run: () => o.onButton(button) }))
      if (s.again !== undefined) choices.push({ label: s.again, run: () => o.onAgain(s.trigger) })
      choices.push({ label: fixed['go away'], run: () => o.onLeave() })
      open({ text: s.text, mood: s.mood, choices, needsButtons: false })
    },
    reply(text, mood) {
      open({ text, mood, choices: [], needsButtons: false })
    },
    ask(name, answer) {
      open({
        text: fixed['ask name'].replaceAll('{name}', () => name),
        mood: 'tip',
        needsButtons: true,
        choices: [
          { label: fixed['ask yes'], run: () => answer(true) },
          { label: fixed['ask no'], run: () => answer(false) },
        ],
      })
    },
    setClickable(next) {
      if (destroyed) return
      const from = mode
      mode = next
      // First, before anything that could go wrong: give the mouse back.
      applyMouse()
      if (balloon && next !== from) {
        if (next === 'none' && (from === 'balloon' || balloon.needsButtons)) {
          close()
        } else {
          if (next === 'none' || from === 'none') showChoices(balloon)
          closeIn(balloon, next === 'none' ? Math.min(balloon.closesAt - Date.now(), lifetime()) : lifetime())
          layout()
        }
      }
      if (next !== 'all') endPress()
    },
    destroy() {
      destroyed = true
      press = null
      balloon = null
      o.setRegion(null)
      clearTimeout(timer)
      sizes.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', endPress)
      window.removeEventListener('blur', endPress)
      window.removeEventListener('resize', onResize)
      puppet.stop()
      wrapper.remove()
    },
  }
}
