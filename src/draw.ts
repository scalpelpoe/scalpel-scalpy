import type { Mood } from './content.ts'

export interface Puppet { setMood(m: Mood): void; start(): void; stop(): void }

/** Natural size of the art; the canvas keeps this ratio. */
export const ART: { width: 250; height: 226 } = { width: 250, height: 226 }

type Context = CanvasRenderingContext2D
type Point = [number, number]
type Colour = [number, number, number]
type ColourStop = [number, string]

// ---------- Moods ----------

/** L and R are his left and right eye as you look at him. Lengths are in art units, angles in radians. */
const NEUTRAL = {
  lean: -.04, bend: .1, curl: 0, stretch: 1, drop: 0,
  openL: 1, openR: 1, pupilX: 0, pupilY: 0, pupilSize: 1,
  browL: 0, browR: 0, browTiltL: 0, browTiltR: 0,
  happy: 0, tear: 0, tail: 0, lidTilt: 0,
}
type Pose = typeof NEUTRAL
const PARTS = Object.keys(NEUTRAL) as (keyof Pose)[]

const MOODS: Record<Mood, Partial<Pose>> = {
  idle: {},
  tip: {
    lean: -.12, bend: .26, openL: 1, openR: .56, pupilX: 0, pupilY: 0,
    browL: 0, browR: 5, browTiltL: .16, browTiltR: -.62, tail: .35,
  },
  smug: {
    lean: .2, bend: -.5, openL: .56, openR: .56, pupilX: -.55, pupilY: .1,
    browL: -2, browR: 5, browTiltL: .22, browTiltR: -.5, tail: .15,
  },
  laugh: { lean: .12, bend: -.45, happy: 1, browL: 5, browR: 5, browTiltL: -.22, browTiltR: -.22, tail: .5 },
  shock: {
    lean: 0, bend: 0, stretch: 1.08, openL: 1.2, openR: 1.2, pupilSize: .35,
    browL: 8, browR: 8, browTiltL: -.15, browTiltR: -.15, tail: 1.15,
  },
  sad: {
    lean: -.16, bend: .75, openL: .8, openR: .8, pupilX: -.2, pupilY: .45,
    browL: 2, browR: 2, browTiltL: -.5, browTiltR: -.5, tear: 1, tail: -.75, lidTilt: -.5,
  },
  cross: {
    lean: .03, bend: -.12, stretch: .96, openL: .72, openR: .72, pupilY: .15, pupilSize: .8,
    browL: -3, browR: -3, browTiltL: .42, browTiltR: .42, tail: -.4, lidTilt: .42,
  },
  bored: {
    lean: -.3, bend: .95, curl: .12, stretch: .95, openL: .42, openR: .38, pupilX: .3, pupilY: .6,
    browL: -1, browR: -1, tail: -1, lidTilt: -.1,
  },
}
const poseFor = (mood: Mood): Pose => ({ ...NEUTRAL, ...MOODS[mood] })
const blinking = (pose: Pose): Pose => ({ ...pose, openL: .06, openR: .06 })

const BLINK_SECONDS = .13

/** The movement layered on a mood. `t` is in seconds. */
function alive(pose: Pose, mood: Mood, t: number): Pose {
  const p = { ...pose }
  p.bend += Math.sin(t * 1.7) * .035
  p.lean += Math.sin(t * 1.1) * .012
  p.tail += Math.sin(t * 2.3) * .1
  if (mood === 'tip') {
    p.drop -= Math.abs(Math.sin(t * 4)) * 3
    p.bend += Math.sin(t * 4) * .05
    p.tail += Math.sin(t * 8) * .28
  }
  if (mood === 'laugh') {
    const shake = Math.sin(t * 17)
    p.stretch += shake * .035
    p.bend += shake * .06
    p.tail -= shake * .45
    p.drop -= Math.abs(shake) * 4
  }
  if (mood === 'shock') {
    p.lean += Math.sin(t * 40) * .012
    p.tail += Math.sin(t * 34) * .12
  }
  if (mood === 'cross') {
    p.curl += Math.sin(t * 9) * .03
    p.tail += Math.max(0, Math.sin(t * 6)) * .7
  }
  if (mood === 'smug') p.browR += Math.sin(t * 3) * 1.5
  return !p.happy && t % 4.1 < BLINK_SECONDS ? blinking(p) : p
}

function blend(from: Pose, to: Pose, amount: number): Pose {
  const p = { ...from }
  for (const part of PARTS) p[part] += (to[part] - from[part]) * amount
  return p
}

// ---------- Curves and colours ----------

const TAU = Math.PI * 2

/** A smooth curve through every knot. */
function spline(knots: Point[], steps = 12): Point[] {
  const points: Point[] = []
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i - 1] || knots[i], b = knots[i], c = knots[i + 1], d = knots[i + 2] || c
    for (let j = 0; j < steps; j++) {
      const t = j / steps
      const on = (q: 0 | 1): number => .5 * (2 * b[q] + (c[q] - a[q]) * t
        + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t
        + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)
      points.push([on(0), on(1)])
    }
  }
  points.push(knots[knots.length - 1])
  return points
}

function bezier(a: Point, b: Point, c: Point, d: Point, steps = 20): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, s = 1 - t
    const on = (q: 0 | 1): number => s * s * s * a[q] + 3 * s * s * t * b[q] + 3 * s * t * t * c[q] + t * t * t * d[q]
    return [on(0), on(1)]
  })
}

function straight(a: Point, b: Point, steps = 12): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) =>
    [a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps])
}

function trace(c: Context, points: Point[], dx = 0, dy = 0): void {
  c.beginPath()
  points.forEach(([x, y], i) => (i ? c.lineTo(x + dx, y + dy) : c.moveTo(x + dx, y + dy)))
}

function gradient(c: Context, from: Point, to: Point, stops: ColourStop[]): CanvasGradient {
  const g = c.createLinearGradient(...from, ...to)
  for (const stop of stops) g.addColorStop(...stop)
  return g
}

const STEEL: Colour[] = [
  [61, 59, 98], [84, 82, 122], [112, 110, 148], [142, 140, 172], [168, 166, 194], [192, 191, 212], [214, 213, 227],
]
/** Steel from the dark rim (0) to the highlight (1). */
function steel(t: number): string {
  const f = Math.min(STEEL.length - 1.001, t * (STEEL.length - 1)), i = Math.floor(f)
  return `rgb(${STEEL[i].map((v, j) => Math.round(v + (STEEL[i + 1][j] - v) * (f - i)))})`
}

// ---------- Paper ----------

// The edge, then each of the 18 ruled lines, back to front, in the pixels of the reference picture.
const PAPER_LEFT: Point[] = [
  [213, -9], [205, -3], [190, 8], [175, 20], [160, 36], [137, 62], [113, 92], [88, 128], [63, 165], [36, 203],
  [8, 245], [-22, 287], [-58, 333], [-90, 371], [-125, 408], [-156, 442], [-192, 474], [-226, 503], [-243, 519],
  [-262, 533],
]
const PAPER_RIGHT: Point[] = [
  [755, 3], [735, 19], [721.5, 33], [704, 54], [681, 84], [656.5, 122], [633.5, 166], [612, 214], [589.5, 266],
  [567, 322], [540, 379], [514, 436], [488, 496], [462, 552], [436, 607], [410, 657], [384, 702], [362, 738],
  [342, 774], [337, 786],
]
const PAPER_MARGIN: Point[] = [
  [283, -5], [240, 20], [213, 50], [150, 150], [75, 262], [0, 380], [-40, 435], [-115, 508], [-197, 561],
]
const toArt = ([x, y]: Point): Point => [(x + 262) / 4.185 + 3, (y + 9) / 4.185 + 30]

function drawPaper(c: Context): void {
  const left = spline(PAPER_LEFT.map(toArt), 5), right = spline(PAPER_RIGHT.map(toArt), 5)
  const nearLeft = toArt(PAPER_LEFT[PAPER_LEFT.length - 1]), nearRight = toArt(PAPER_RIGHT[PAPER_RIGHT.length - 1])
  trace(c, left)
  c.quadraticCurveTo((nearLeft[0] + nearRight[0]) / 2, (nearLeft[1] + nearRight[1]) / 2 + 1, ...nearRight)
  for (const point of right.reverse()) c.lineTo(...point)
  c.closePath()
  c.fillStyle = gradient(c, toArt([500, 0]), toArt([40, 640]),
    [[0, '#e6e797'], [.18, '#eeee9f'], [.6, '#ebec9c'], [1, '#e9ea98']])
  c.fill()

  c.save()
  c.clip()
  c.lineCap = 'butt'
  for (let i = 1; i < PAPER_LEFT.length - 1; i++) {
    const a = toArt(PAPER_LEFT[i]), b = toArt(PAPER_RIGHT[i])
    const sag = (a[1] + b[1]) / 2 + Math.min(1.3, i * .25)
    for (const [width, colour] of [[1.5, 'rgba(160,161,92,.35)'], [.75, 'rgba(112,112,58,.75)']] as const) {
      c.beginPath()
      c.moveTo(...a)
      c.quadraticCurveTo((a[0] + b[0]) / 2, sag, ...b)
      c.strokeStyle = colour
      c.lineWidth = width * (.72 + i * .018)
      c.stroke()
    }
  }
  trace(c, spline(PAPER_MARGIN.map(toArt)))
  c.strokeStyle = 'rgba(255,160,122,.85)'
  c.lineWidth = 1.5
  c.stroke()
  c.restore()
}

// ---------- Scalpy ----------

/** Where he touches the paper. */
const FOOT: Point = [108, 185]
const HANDLE_LENGTH = 182
const HANDLE_SCALE = .92

/** His spine. Parts are placed by distance along it from the foot, and across it. */
interface Rig {
  angle(along: number): number
  place(along: number, across: number): Point
}

function rig(p: Pose): Rig {
  const joints = 80, spacing = HANDLE_LENGTH / joints
  const spine: [x: number, y: number, angle: number][] = []
  let x = 96, y = 184 + p.drop
  for (let i = 0; i <= joints; i++) {
    const k = i / joints, angle = p.lean + p.bend * k + p.curl * Math.sin(TAU * k)
    spine.push([x, y, angle])
    x += Math.sin(angle) * spacing * HANDLE_SCALE * p.stretch
    y -= Math.cos(angle) * spacing * HANDLE_SCALE * p.stretch
  }
  const at = (along: number): number[] => {
    const f = Math.max(0, Math.min(joints - .001, along / spacing)), i = Math.floor(f)
    return spine[i].map((v, j) => v + (spine[i + 1][j] - v) * (f - i))
  }
  return {
    angle: (along) => at(along)[2],
    place(along, across) {
      const [px, py, angle] = at(along), offset = across * HANDLE_SCALE / Math.sqrt(p.stretch)
      return [px + Math.cos(angle) * offset, py + Math.sin(angle) * offset]
    },
  }
}

const handle = (tail: number): Point[] => spline([
  [57 + tail * 11, 33 + tail * 7], [42 + tail * 7, 34 + tail * 4], [20 + tail * 2, 31 + tail],
  [7, 15], [15, -3], [36, -7], [64, -5], [90, -1], [111, 0],
])

/** Round steel: nested strokes that step evenly from the dark rim to the highlight. */
function drawHandle(c: Context, { place }: Rig, tail: number): void {
  const line = handle(tail).map((point) => place(...point)), width = 15.5, layers = 22
  c.lineCap = c.lineJoin = 'round'
  for (let i = 0; i <= layers; i++) {
    const t = i / layers, layer = width * (1 - Math.pow(t, .8) * .9), offset = (width - layer) * .2
    trace(c, line, -offset, -offset * .75)
    c.strokeStyle = steel(t)
    c.lineWidth = layer
    c.stroke()
  }
}

function drawBlade(c: Context, { place }: Rig): void {
  const at = (along: number, across: number): Point => place(120 + along * 62, across * 21)
  const shape = (points: Point[]): Point[] => points.map((point) => at(...point))
  const tip: Point = [1, -.5]
  c.lineCap = c.lineJoin = 'round'

  const outline = shape([...bezier([0, .5], [.12, 1.35], [.62, 1.45], tip), ...straight(tip, [0, -.5])])
  trace(c, outline)
  c.closePath()
  c.fillStyle = gradient(c, at(.5, -.52), at(.42, 1.25),
    [[0, '#6f6d96'], [.1, '#a5a3be'], [.32, '#dddce8'], [.5, '#c3c1d4'], [.72, '#9896b3'], [1, '#8482a5']])
  c.fill()
  c.fillStyle = gradient(c, at(0, 0), at(1, 0),
    [[0, 'rgba(50,48,90,.5)'], [.3, 'rgba(50,48,90,0)'], [.7, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,.55)']])
  c.fill()

  const bevel = bezier(tip, [.62, .72], [.3, .85], [.03, .5])
  trace(c, shape([...bezier([.03, .65], [.16, 1.35], [.62, 1.45], tip), ...bevel]))
  c.closePath()
  c.fillStyle = gradient(c, at(.35, .68), at(.42, 1.24), [[0, '#c9c8d9'], [.35, '#ffffff'], [1, '#dcdbe8']])
  c.fill()
  trace(c, shape(bevel))
  c.strokeStyle = 'rgba(88,86,125,.55)'
  c.lineWidth = .8
  c.stroke()

  trace(c, shape([
    ...straight([.12, -.16], [.42, -.16]), ...bezier([.42, -.16], [.48, -.16], [.48, .16], [.42, .16], 8),
    ...straight([.42, .16], [.12, .16]), ...bezier([.12, .16], [.06, .16], [.06, -.16], [.12, -.16], 8),
  ]))
  c.closePath()
  c.fillStyle = gradient(c, at(.27, -.16), at(.27, .16), [[0, '#25243f'], [1, '#5d5b84']])
  c.fill()
  c.strokeStyle = 'rgba(255,255,255,.55)'
  c.lineWidth = .6
  c.stroke()

  trace(c, outline)
  c.closePath()
  c.strokeStyle = 'rgba(66,64,104,.8)'
  c.lineWidth = .8
  c.stroke()
}

function drawGrip(c: Context, { place }: Rig): void {
  for (const along of [47, 53, 59]) {
    const across = -6.4 + (along - 47) * .1
    const groove = [place(along, across - 5.6), place(along - .8, across), place(along, across + 6)]
    c.lineCap = 'round'
    trace(c, groove, 0, .9)
    c.strokeStyle = 'rgba(255,255,255,.5)'
    c.lineWidth = .8
    c.stroke()
    trace(c, groove)
    c.strokeStyle = 'rgba(43,41,75,.75)'
    c.lineWidth = 1.3
    c.stroke()
  }
}

function drawCollar(c: Context, { place }: Rig): void {
  const along = 113, reach = 11, thickness = 8.5
  c.lineCap = 'round'
  c.strokeStyle = gradient(c, place(along, -reach), place(along, reach),
    [[0, '#6d4f1d'], [.18, '#c39d56'], [.38, '#fbeabf'], [.58, '#d3ab63'], [1, '#6a4c1b']])
  c.lineWidth = thickness
  trace(c, [
    place(along + thickness / 2, -reach + thickness / 2),
    place(along + thickness / 2, reach - thickness / 2),
  ])
  c.stroke()
}

/** One eye, drawn around the middle of its oval. */
interface Eye { rx: number; ry: number; open: number; shut: boolean; lidTilt: number }

function oval(c: Context, { rx, ry }: Eye, scale = 1): void {
  c.beginPath()
  c.ellipse(0, 0, rx * scale, ry * scale, 0, 0, TAU)
}

function drawEyeball(c: Context, eye: Eye): void {
  const { rx, ry } = eye
  // Shadows ignore the canvas transform, so their sizes are scaled here.
  c.save()
  c.shadowColor = 'rgba(20,18,45,.5)'
  c.shadowBlur = 2.2 * c.getTransform().d
  c.shadowOffsetY = .8 * c.getTransform().d
  oval(c, eye)
  c.fillStyle = '#fff'
  c.fill()
  c.restore()

  c.save()
  oval(c, eye)
  c.clip()
  c.scale(1, ry / rx)
  const shading = c.createRadialGradient(-1, -rx * .27, 0, -1, -rx * .27, rx * 1.29)
  const stops: ColourStop[] = [[0, '#fff'], [.62, '#fff'], [.76, '#eeedf4'], [.88, '#c6c4d7'], [1, '#8f8dae']]
  for (const stop of stops) shading.addColorStop(...stop)
  c.fillStyle = shading
  c.fillRect(-rx - 1, -rx - 1, rx * 2 + 2, rx * 2 + 2)
  c.restore()
}

function drawPupil(c: Context, eye: Eye, p: Pose): void {
  const x = p.pupilX * 7.5, y = p.pupilY * 6, size = .45 + .55 * p.pupilSize, rx = 9.4 * size, ry = 7.5 * size
  c.save()
  oval(c, eye)
  c.clip()
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, TAU)
  c.fillStyle = gradient(c, [x - rx * .6, y - ry], [x + rx * .5, y + ry],
    [[0, '#505050'], [.4, '#262626'], [.75, '#080808'], [1, '#141414']])
  c.fill()
  c.restore()
}

function drawLid(c: Context, eye: Eye, happy: boolean): void {
  const { rx, ry, open, shut, lidTilt } = eye
  const edgeY = shut ? ry * 1.3 : -ry + 2 * ry * (1 - open) - ry * .02
  const edge = (): void => {
    c.beginPath()
    c.moveTo(-rx * 1.06, edgeY + ry * .15 - lidTilt)
    c.quadraticCurveTo(0, edgeY - ry * .17, rx * 1.06, edgeY + ry * .15 + lidTilt)
  }
  const lid = (): void => {
    edge()
    c.lineTo(rx * 1.2, -ry * 1.4)
    c.lineTo(-rx * 1.2, -ry * 1.4)
    c.closePath()
  }

  c.save()
  oval(c, eye, 1.035)
  c.clip()
  if (!shut) {
    edge()
    c.strokeStyle = 'rgba(30,28,60,.28)'
    c.lineWidth = 3
    c.stroke()
  }
  lid()
  c.fillStyle = gradient(c, [0, -ry * 1.04], [0, shut ? ry * 1.04 : edgeY + ry * .08], [
    [0, '#8a88a9'], [.14, '#b5b3c8'], [.36, '#cfcdda'], [.58, '#c0bdce'], [.8, '#9a98b0'], [.95, '#5b5980'],
    [1, '#4a486e'],
  ])
  c.fill()
  const rim = c.createRadialGradient(0, 0, rx * .8, 0, 0, rx * 1.06)
  rim.addColorStop(0, 'rgba(74,72,112,0)')
  rim.addColorStop(1, 'rgba(74,72,112,.55)')
  lid()
  c.clip()
  c.scale(1, ry / rx)
  c.fillStyle = rim
  c.fillRect(-rx * 1.1, -rx * 1.1, rx * 2.2, rx * 2.2)
  c.restore()

  if (!shut) return
  c.beginPath()
  if (happy) {
    c.moveTo(-rx * .62, ry * .38)
    c.quadraticCurveTo(0, -ry * .85, rx * .62, ry * .38)
  } else {
    c.moveTo(-rx * .9, ry * .2)
    c.quadraticCurveTo(0, ry * .95, rx * .9, ry * .2)
  }
  c.strokeStyle = '#2b2947'
  c.lineWidth = happy ? 2.5 : 1.3
  c.lineCap = 'round'
  c.stroke()
}

function drawTear(c: Context, { ry }: Eye): void {
  const x = -9, y = ry * .72
  c.beginPath()
  c.moveTo(x, y)
  c.bezierCurveTo(x - 7.5, y + 12, x + 7.5, y + 12, x, y)
  const water = c.createRadialGradient(x - 1.5, y + 6, .3, x, y + 6, 6)
  water.addColorStop(0, '#fff')
  water.addColorStop(.4, '#a9dcff')
  water.addColorStop(1, '#3b8fd6')
  c.fillStyle = water
  c.fill()
}

/** A blunt inner end that sweeps out to a point. */
function drawBrow(c: Context, { ry }: Eye, side: number, raise: number, tilt: number): void {
  c.scale(side, 1)
  c.translate(-tilt * 8, -ry - 6.5 - raise * .8)
  c.rotate(-tilt)
  c.beginPath()
  c.moveTo(-13.5, 4.4)
  c.bezierCurveTo(-17, 3.6, -16.6, -.4, -13.4, -.9)
  c.bezierCurveTo(-5, -5.6, 7, -5.4, 16.5, 3.4)
  c.bezierCurveTo(7, -1.4, -2, -1.2, -9, 2.9)
  c.bezierCurveTo(-10.6, 3.9, -12, 4.7, -13.5, 4.4)
  c.closePath()
  c.fillStyle = gradient(c, [0, -6], [0, 4], [[0, '#3a3a3e'], [.45, '#0c0c0e'], [1, '#000']])
  c.lineJoin = 'round'
  c.strokeStyle = 'rgba(196,194,216,.5)'
  c.lineWidth = 1.1
  c.stroke()
  c.fill()
}

function drawFace(c: Context, { angle, place }: Rig, p: Pose): void {
  const along = 90, happy = p.happy > .5
  c.save()
  c.translate(...place(along, -1))
  c.rotate(angle(along) * .8)
  for (const side of [-1, 1]) {
    const isLeft = side < 0, open = isLeft ? p.openL : p.openR, wide = Math.max(1, open)
    const eye: Eye = {
      rx: 18.6 * (1 + (wide - 1) * .4),
      ry: 14.1 * wide,
      open,
      shut: happy || open < .12,
      lidTilt: p.lidTilt * -side * 7,
    }
    c.save()
    c.translate(side * 21.6, isLeft ? -3.6 : 4)
    drawEyeball(c, eye)
    if (!happy) drawPupil(c, eye, p)
    if (open < .98 || eye.shut) drawLid(c, eye, happy)
    if (isLeft && p.tear > .5) drawTear(c, eye)
    drawBrow(c, eye, side, isLeft ? p.browL : p.browR, isLeft ? p.browTiltL : p.browTiltR)
    c.restore()
  }
  c.restore()
}

function drawFigure(c: Context, p: Pose): void {
  const spine = rig(p)
  drawBlade(c, spine)
  drawHandle(c, spine, p.tail)
  drawGrip(c, spine)
  drawCollar(c, spine)
  drawFace(c, spine, p)
}

// ---------- Canvas ----------

/**
 * Returns a function that redraws the canvas in a pose. The paper is drawn once per size. He is drawn once per
 * pose, on his own layer, and that layer also makes his cast shadow and soft edge.
 */
function createPainter(canvas: HTMLCanvasElement, c: Context): (pose: Pose) => void {
  const newLayer = (): Context => document.createElement('canvas').getContext('2d')!
  const paper = newLayer(), figure = newLayer()
  let paperScale = 0

  const currentScale = () => (canvas.clientWidth || ART.width) * Math.max(1.5, devicePixelRatio || 1) / ART.width

  return (pose) => {
    let scale = currentScale()
    const resized = scale !== paperScale
    if (resized) {
      canvas.width = Math.round(ART.width * scale)
      if (currentScale() !== scale) {
        // It has no CSS width, so it's as wide as its own pixels and would grow at every redraw.
        canvas.style.width = `${ART.width}px`
        scale = currentScale()
      }
    }
    const width = Math.round(ART.width * scale), height = Math.round(ART.height * scale)
    if (resized) {
      paperScale = scale
      for (const layer of [canvas, paper.canvas, figure.canvas]) {
        layer.width = width
        layer.height = height
      }
      paper.scale(scale, scale)
      drawPaper(paper)
    }

    figure.setTransform(1, 0, 0, 1, 0, 0)
    figure.clearRect(0, 0, width, height)
    figure.setTransform(scale, 0, 0, scale, 0, 0)
    drawFigure(figure, pose)

    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, width, height)
    c.drawImage(paper.canvas, 0, 0)

    // The cast shadow lies on the sheet, so only the paper receives it. The figure itself is drawn off-canvas.
    const [x, y] = FOOT, offCanvas = 9000
    c.save()
    c.globalCompositeOperation = 'source-atop'
    c.shadowColor = 'rgba(72,72,30,.5)'
    c.shadowBlur = 3.4 * scale
    c.shadowOffsetX = offCanvas
    c.setTransform(scale * .73, scale * .034, scale * -.581, scale * .57,
      scale * (x - .73 * x + .581 * y) - offCanvas, scale * (y - .034 * x - .57 * y))
    c.drawImage(figure.canvas, 0, 0, ART.width, ART.height)
    c.restore()

    c.save()
    c.shadowColor = 'rgba(15,14,35,.55)'
    c.shadowBlur = 2.6 * scale
    c.shadowOffsetX = .5 * scale
    c.shadowOffsetY = .9 * scale
    c.drawImage(figure.canvas, 0, 0)
    c.restore()
  }
}

// ---------- Movement ----------

const FRAME = 1000 / 30
const SECONDS_BEFORE_REST = 4
/** He eases to a stop at the end of that time, so he never freezes mid-shake. */
const WIND_DOWN_SECONDS = .5
const EASING = 13
/** Too small a difference to see. */
const CLOSE = .0005

export function createPuppet(canvas: HTMLCanvasElement): Puppet {
  // jsdom prints a notice when it's asked for a context it doesn't have, so check before asking.
  const context = 'CanvasRenderingContext2D' in window ? canvas.getContext('2d') : null
  if (!context) return { setMood() {}, start() {}, stop() {} }
  canvas.style.aspectRatio = `${ART.width} / ${ART.height}`

  const draw = createPainter(canvas, context)
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  let mood: Mood = 'idle'
  let pose = poseFor(mood)
  let tailSpeed = 0
  /** How much of the layered movement shows, 0 to 1. */
  let liveliness = 0
  let settledFor = 0
  let running = false
  let frame = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastDraw: number | null = null
  let nextDraw = 0

  const cancel = (): void => {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }

  const wake = (): void => {
    cancel()
    settledFor = 0
    if (calm?.matches) rest()
    else frame = requestAnimationFrame(tick)
  }

  const rest = (): void => {
    cancel()
    pose = poseFor(mood)
    tailSpeed = 0
    liveliness = 0
    lastDraw = null
    draw(pose)
    scheduleBlink()
  }

  const scheduleBlink = (): void => {
    if (calm?.matches || pose.happy) return
    timer = setTimeout(() => {
      draw(blinking(pose))
      timer = setTimeout(() => {
        draw(pose)
        scheduleBlink()
      }, BLINK_SECONDS * 1000)
    }, 3000 + Math.random() * 3000)
  }

  const tick = (now: number): void => {
    if (calm?.matches) return rest()
    frame = requestAnimationFrame(tick)
    if (now < nextDraw) return
    // Step from the planned time, not from now, so 60 Hz jitter can't drop it to 20 frames a second.
    nextDraw = (now - nextDraw < FRAME ? nextDraw : now) + FRAME
    const seconds = lastDraw === null ? FRAME / 1000 : Math.min(.1, (now - lastDraw) / 1000)
    lastDraw = now

    moveTowardsMood(seconds)
    if (settledFor >= SECONDS_BEFORE_REST) return rest()
    draw(blend(pose, alive(pose, mood, now / 1000), liveliness))
  }

  const moveTowardsMood = (seconds: number): void => {
    const target = poseFor(mood), ease = 1 - Math.exp(-seconds * EASING)
    for (const part of PARTS) if (part !== 'tail') pose[part] += (target[part] - pose[part]) * ease
    for (let i = 0; i < 4; i++) {
      tailSpeed += ((target.tail - pose.tail) * 260 - tailSpeed * 11) * seconds / 4
      pose.tail += tailSpeed * seconds / 4
    }
    if (Math.abs(tailSpeed) < CLOSE * 20 && PARTS.every((part) => Math.abs(target[part] - pose[part]) < CLOSE)) {
      pose = target
      tailSpeed = 0
      settledFor += seconds
    }
    const lively = settledFor < SECONDS_BEFORE_REST - WIND_DOWN_SECONDS ? 1 : 0
    liveliness += (lively - liveliness) * ease
  }

  return {
    setMood(next) {
      mood = next
      if (running) wake()
    },
    start() {
      if (running) return
      running = true
      wake()
    },
    stop() {
      running = false
      cancel()
      lastDraw = null
    },
  }
}
