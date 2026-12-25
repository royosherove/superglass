import type { Point } from './flatten'
import { rootIsHarmless } from './hidesItself'
import { parseArtwork, without } from './parse'
import type { Artwork } from './parse'

/**
 * Whether a picture is written for the artwork format (parse.ts), and the reader of path data that the answer
 * stands on. Nothing here asks the page (no store, no DOM, no parser of a browser), so the file loads in Node
 * as it does in the page.
 */

/* ------------------------------------------------------------------- paths */

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

/** Path data reduced to absolute moves, lines and Bézier curves: all of which stay what they are under any affine transform. */
export type Seg =
  | { c: 'M' | 'L'; x: number; y: number }
  | { c: 'Q'; x1: number; y1: number; x: number; y: number }
  | { c: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { c: 'Z' }

/** An elliptical arc as cubic curves (a quarter turn or less each), ending exactly on (x, y). */
export function arcToCubics(x0: number, y0: number, rx: number, ry: number, rotation: number, large: boolean, sweep: boolean, x: number, y: number): Seg[] {
  if (x0 === x && y0 === y) return []
  rx = Math.abs(rx)
  ry = Math.abs(ry)
  if (rx === 0 || ry === 0) return [{ c: 'L', x, y }]
  const phi = (rotation * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (x0 - x) / 2
  const dy = (y0 - y) / 2
  const x1 = cos * dx + sin * dy
  const y1 = -sin * dx + cos * dy
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
  if (lambda > 1) {
    rx *= Math.sqrt(lambda)
    ry *= Math.sqrt(lambda)
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1
  let coef = den === 0 ? 0 : Math.sqrt(Math.max(0, num / den))
  if (large === sweep) coef = -coef
  const cxp = (coef * rx * y1) / ry
  const cyp = (-coef * ry * x1) / rx
  const cx = cos * cxp - sin * cyp + (x0 + x) / 2
  const cy = sin * cxp + cos * cyp + (y0 + y) / 2
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy)
    const a = Math.acos(clamp(len === 0 ? 1 : (ux * vx + uy * vy) / len, -1, 1))
    return ux * vy - uy * vx < 0 ? -a : a
  }
  const theta = angle(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry)
  let delta = angle((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry)
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  else if (sweep && delta < 0) delta += 2 * Math.PI
  const pieces = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9))
  const step = delta / pieces
  const handle = (4 / 3) * Math.tan(step / 4)
  const at = (ux: number, uy: number): Point => ({ x: cx + cos * rx * ux - sin * ry * uy, y: cy + sin * rx * ux + cos * ry * uy })
  const out: Seg[] = []
  for (let k = 0; k < pieces; k++) {
    const a1 = theta + k * step
    const a2 = a1 + step
    const c1 = at(Math.cos(a1) - handle * Math.sin(a1), Math.sin(a1) + handle * Math.cos(a1))
    const c2 = at(Math.cos(a2) + handle * Math.sin(a2), Math.sin(a2) - handle * Math.cos(a2))
    const end = k === pieces - 1 ? { x, y } : at(Math.cos(a2), Math.sin(a2))
    out.push({ c: 'C', x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, x: end.x, y: end.y })
  }
  return out
}

const PATH_NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y
const PATH_SPACE = /[\s,]*/y

/**
 * Reads SVG path data the way a browser does (arc flags may be glued to the number after them, a command
 * repeats while numbers follow, malformed data keeps what came before it) into absolute segments.
 * `plain` reports whether a reader that knows nothing about arc flags would see the same numbers.
 */
export function parsePath(d: string): { segs: Seg[]; plain: boolean } {
  const segs: Seg[] = []
  let plain = true
  let i = 0
  const skip = () => {
    PATH_SPACE.lastIndex = i
    PATH_SPACE.exec(d)
    i = PATH_SPACE.lastIndex
  }
  const num = (): number => {
    skip()
    PATH_NUMBER.lastIndex = i
    const m = PATH_NUMBER.exec(d)
    if (!m) throw new Error('number expected')
    i = PATH_NUMBER.lastIndex
    return Number(m[0])
  }
  const flag = (): boolean => {
    skip()
    const ch = d[i]
    if (ch !== '0' && ch !== '1') throw new Error('flag expected')
    i += 1
    // "01.5" is the flag 0 and then 1.5; a plain reader would take "01.5" for one number.
    if (i < d.length && /[\d.]/.test(d[i])) plain = false
    return ch === '1'
  }

  let cx = 0
  let cy = 0
  let startX = 0
  let startY = 0
  let lastCubic: Point | null = null
  let lastQuad: Point | null = null
  let command = ''
  /** True right after a close: drawing on without a move starts a new subpath at the same start point. */
  let reopened = false
  const drawing = () => {
    if (!reopened) return
    reopened = false
    segs.push({ c: 'M', x: startX, y: startY })
  }

  try {
    for (;;) {
      skip()
      if (i >= d.length) break
      const ch = d[i]
      if (/[a-z]/i.test(ch)) {
        if (!'MmLlHhVvCcSsQqTtAaZz'.includes(ch)) break
        // A path that does not begin with a move draws nothing.
        if (segs.length === 0 && ch !== 'M' && ch !== 'm') break
        command = ch
        i += 1
        if (ch === 'Z' || ch === 'z') {
          segs.push({ c: 'Z' })
          cx = startX
          cy = startY
          lastCubic = lastQuad = null
          reopened = true
          continue
        }
      } else if (command === '' || command === 'Z' || command === 'z') {
        break
      }
      const relative = command === command.toLowerCase()
      const ox = relative ? cx : 0
      const oy = relative ? cy : 0
      switch (command.toUpperCase()) {
        case 'M': {
          const x = ox + num()
          const y = oy + num()
          segs.push({ c: 'M', x, y })
          cx = startX = x
          cy = startY = y
          reopened = false
          lastCubic = lastQuad = null
          // Further pairs after a move are lines.
          command = relative ? 'l' : 'L'
          break
        }
        case 'L': {
          const x = ox + num()
          const y = oy + num()
          drawing()
          segs.push({ c: 'L', x, y })
          cx = x
          cy = y
          lastCubic = lastQuad = null
          break
        }
        case 'H': {
          const x = ox + num()
          drawing()
          segs.push({ c: 'L', x, y: cy })
          cx = x
          lastCubic = lastQuad = null
          break
        }
        case 'V': {
          const y = oy + num()
          drawing()
          segs.push({ c: 'L', x: cx, y })
          cy = y
          lastCubic = lastQuad = null
          break
        }
        case 'C':
        case 'S': {
          const smooth = command.toUpperCase() === 'S'
          const x1: number = smooth ? (lastCubic ? 2 * cx - lastCubic.x : cx) : ox + num()
          const y1: number = smooth ? (lastCubic ? 2 * cy - lastCubic.y : cy) : oy + num()
          const x2 = ox + num()
          const y2 = oy + num()
          const x = ox + num()
          const y = oy + num()
          drawing()
          segs.push({ c: 'C', x1, y1, x2, y2, x, y })
          lastCubic = { x: x2, y: y2 }
          lastQuad = null
          cx = x
          cy = y
          break
        }
        case 'Q':
        case 'T': {
          const smooth = command.toUpperCase() === 'T'
          const x1: number = smooth ? (lastQuad ? 2 * cx - lastQuad.x : cx) : ox + num()
          const y1: number = smooth ? (lastQuad ? 2 * cy - lastQuad.y : cy) : oy + num()
          const x = ox + num()
          const y = oy + num()
          drawing()
          segs.push({ c: 'Q', x1, y1, x, y })
          lastQuad = { x: x1, y: y1 }
          lastCubic = null
          cx = x
          cy = y
          break
        }
        default: {
          // A
          const rx = num()
          const ry = num()
          const rotation = num()
          const large = flag()
          const sweep = flag()
          const x = ox + num()
          const y = oy + num()
          drawing()
          segs.push(...arcToCubics(cx, cy, rx, ry, rotation, large, sweep, x, y))
          cx = x
          cy = y
          lastCubic = lastQuad = null
        }
      }
    }
  } catch {
    /* malformed data: what was read so far is drawn, as browsers do */
  }
  const sound = segs.filter((s) => Object.values(s).every((v) => typeof v === 'string' || Number.isFinite(v)))
  return { segs: sound.length === segs.length ? segs : [], plain }
}

/* ------------------------------------------------------------- the test */

/** Artwork that is already in the format keeps its size when it is shape-sized; icons and posters are refitted. */
const KEEP_SIZE = { min: 48, max: 480 }

/**
 * The text as artwork when it already is artwork: the strict parser has nothing to say about it, nothing the
 * strict parser overlooks (inherited paint on the root, path data only a browser reads right) is in play, and
 * it is the size of a shape or says by its own markers that it was made for the format (`authored`).
 *
 * The test bounds no text: its caller does. The importer hands it at most 5,000,000 letters (`MAX_SOURCE` of
 * importSvg.ts); a pack's picture is at most 200,000 bytes (`svgBytes` of src/extend/packs/manifest.ts).
 */
export function alreadyArtwork(text: string): { artwork: Artwork; authored: boolean } | null {
  const { artwork, problems } = parseArtwork(text)
  if (!artwork || problems.length > 0) return null
  // A picture with a run goes the reader's own way, which says what became one colour.
  if (artwork.elements.some((e) => e.run)) return null
  const source = without(text, /<!--/g, '-->')
  if (!rootIsHarmless(source)) return null
  if (artwork.elements.some((e) => e.tag === 'path' && !parsePath(e.geometry.d ?? '').plain)) return null
  const authored = /\bdata-(role|raise|height|label)\s*=/.test(source)
  const longest = Math.max(artwork.width, artwork.depth)
  return authored || (longest >= KEEP_SIZE.min && longest <= KEEP_SIZE.max) ? { artwork, authored } : null
}
