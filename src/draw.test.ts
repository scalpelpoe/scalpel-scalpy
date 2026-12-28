import type { Mood } from './content.ts'
import { ART, createPuppet } from './draw.ts'

/** Longest a mood may move for: about a second to settle, 4 s of life, and slack. */
const SETTLED = 6500
const LONGEST_BLINK_WAIT = 6000
const BLINK = 130

/** Accepts any drawing call. Every full redraw clears the canvas once, so clears count redraws. */
function stubContext() {
  let clears = 0
  const context = new Proxy({} as Record<string | symbol, unknown>, {
    get(target, key) {
      if (key in target) return target[key]
      if (key === 'getTransform') return () => ({ d: 1 })
      if (String(key).startsWith('create')) return () => ({ addColorStop() {} })
      return () => {
        if (key === 'clearRect') clears++
      }
    },
  })
  return { context, clears: () => clears }
}

function setup({ width = 240, reducedMotion = false } = {}) {
  const contexts = new Map<HTMLCanvasElement, ReturnType<typeof stubContext>>()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    if (!contexts.has(this)) contexts.set(this, stubContext())
    return contexts.get(this)!.context as never
  })
  vi.stubGlobal('CanvasRenderingContext2D', class {})
  const media = { matches: reducedMotion }
  vi.stubGlobal('matchMedia', () => media)
  const canvas = document.createElement('canvas')
  Object.defineProperty(canvas, 'clientWidth', { value: width, configurable: true })
  const puppet = createPuppet(canvas)
  const redraws = () => contexts.get(canvas)!.clears()
  const redrawsIn = (ms: number) => {
    const before = redraws()
    vi.advanceTimersByTime(ms)
    return redraws() - before
  }
  const waitForBlink = () => {
    for (let waited = 0; waited <= LONGEST_BLINK_WAIT; waited += 10) if (redrawsIn(10) > 0) return
    throw new Error('He never blinked')
  }
  return { canvas, puppet, media, redraws, redrawsIn, waitForBlink }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('draws nothing until it starts', () => {
  const { puppet, redrawsIn } = setup()
  puppet.setMood('tip')
  expect(redrawsIn(1000)).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('draws at 30 frames a second at most', () => {
  const { puppet, redrawsIn } = setup()
  puppet.start()
  vi.advanceTimersByTime(100)
  const drawn = redrawsIn(2000)
  expect(drawn).toBeGreaterThan(50)
  expect(drawn).toBeLessThanOrEqual(60)
})

it('keeps moving for 4 s after the mood settles, then stops the loop', () => {
  const { puppet, redrawsIn } = setup()
  puppet.setMood('tip')
  puppet.start()
  vi.advanceTimersByTime(4000)
  expect(redrawsIn(200)).toBeGreaterThan(3)
  vi.advanceTimersByTime(SETTLED - 4200)
  expect(vi.getTimerCount()).toBe(1)
  expect(redrawsIn(1000)).toBe(0)
})

it('wakes for a blink of two redraws, then stops again', () => {
  const { puppet, redrawsIn, waitForBlink } = setup()
  puppet.start()
  vi.advanceTimersByTime(SETTLED)
  for (let blink = 0; blink < 3; blink++) {
    waitForBlink()
    expect(redrawsIn(BLINK)).toBe(1)
    expect(redrawsIn(2990)).toBe(0)
  }
})

it.each([[0, 3000], [0.999, LONGEST_BLINK_WAIT]])('waits 3 to 6 s between blinks (random %s)', (random, wait) => {
  vi.mocked(Math.random).mockReturnValue(random)
  const { puppet, redrawsIn, waitForBlink } = setup()
  puppet.start()
  vi.advanceTimersByTime(SETTLED)
  waitForBlink()
  vi.advanceTimersByTime(BLINK)
  expect(redrawsIn(wait - 50)).toBe(0)
  expect(redrawsIn(100)).toBe(1)
})

it('does not wake to blink while his eyes are shut from laughing', () => {
  const { puppet } = setup()
  puppet.setMood('laugh')
  puppet.start()
  vi.advanceTimersByTime(SETTLED)
  expect(vi.getTimerCount()).toBe(0)
})

it('wakes for a new mood, and for the same mood again', () => {
  const { puppet, redrawsIn } = setup()
  puppet.start()
  for (const mood of ['shock', 'shock'] as Mood[]) {
    vi.advanceTimersByTime(SETTLED)
    puppet.setMood(mood)
    expect(redrawsIn(1000)).toBeGreaterThan(25)
  }
  vi.advanceTimersByTime(SETTLED)
  expect(vi.getTimerCount()).toBe(1)
})

it('leaves nothing scheduled after stop, and start resumes', () => {
  const { puppet, redrawsIn, waitForBlink } = setup()
  const expectStopped = () => {
    puppet.stop()
    expect(vi.getTimerCount()).toBe(0)
    puppet.setMood('sad')
    expect(vi.getTimerCount()).toBe(0)
    expect(redrawsIn(20_000)).toBe(0)
  }
  puppet.start()
  vi.advanceTimersByTime(500)
  expectStopped()

  puppet.start()
  expect(redrawsIn(500)).toBeGreaterThan(10)
  vi.advanceTimersByTime(SETTLED)
  expectStopped()

  puppet.start()
  vi.advanceTimersByTime(SETTLED)
  waitForBlink()
  expectStopped()
})

it('runs one loop however often it is started', () => {
  const { puppet } = setup()
  puppet.start()
  puppet.start()
  puppet.setMood('tip')
  expect(vi.getTimerCount()).toBe(1)
})

it('draws one still frame per mood with reduced motion', () => {
  const { puppet, redraws, redrawsIn } = setup({ reducedMotion: true })
  puppet.start()
  expect(redraws()).toBe(1)
  puppet.setMood('shock')
  puppet.setMood('sad')
  expect(redraws()).toBe(3)
  expect(vi.getTimerCount()).toBe(0)
  expect(redrawsIn(20_000)).toBe(0)
})

it('comes to rest when reduced motion is turned on mid-loop', () => {
  const { puppet, media, redrawsIn } = setup()
  puppet.start()
  vi.advanceTimersByTime(500)
  media.matches = true
  expect(redrawsIn(100)).toBe(1)
  expect(vi.getTimerCount()).toBe(0)
})

it('sizes the backing store by CSS width and pixel ratio, in the shape of the art', () => {
  vi.stubGlobal('devicePixelRatio', 2)
  const { canvas, puppet } = setup({ width: 300, reducedMotion: true })
  puppet.start()
  expect(canvas.width).toBe(600)
  expect(canvas.height).toBe(Math.round((600 * ART.height) / ART.width))
  expect(canvas.style.aspectRatio).toBe('250 / 226')
})

it('draws at 1.5 times the CSS size at least', () => {
  vi.stubGlobal('devicePixelRatio', 1)
  const { canvas, puppet } = setup({ width: 300, reducedMotion: true })
  puppet.start()
  expect(canvas.width).toBe(450)
})

it('gives a canvas with no CSS width the width of the art, so it cannot grow', () => {
  vi.stubGlobal('devicePixelRatio', 2)
  const { canvas, puppet } = setup({ reducedMotion: true })
  // as in a browser: without a CSS width it's as wide as its own pixels
  Object.defineProperty(canvas, 'clientWidth', { get: () => parseFloat(canvas.style.width) || canvas.width })
  puppet.start()
  for (const mood of ['tip', 'sad'] as Mood[]) {
    puppet.setMood(mood)
    expect(canvas.style.width).toBe('250px')
    expect(canvas.width).toBe(500)
  }
})

it.each([
  ['jsdom has none', () => {}],
  ['the browser refuses one', () => {
    vi.stubGlobal('CanvasRenderingContext2D', class {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  }],
])('does nothing without a 2d context: %s', (_, arrange) => {
  arrange()
  const output = [
    ...(['log', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level)),
    vi.spyOn(process.stdout, 'write'),
    vi.spyOn(process.stderr, 'write'),
  ]
  const puppet = createPuppet(document.createElement('canvas'))
  puppet.start()
  puppet.setMood('laugh')
  puppet.stop()
  puppet.start()
  expect(vi.getTimerCount()).toBe(0)
  for (const spy of output) expect(spy).not.toHaveBeenCalled()
})
