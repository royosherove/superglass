import { NO_COLOUR, OTHER_FORM, alphaValue, readCssColour, type Paint } from '../model/cssColour'
import type { Color } from '../model/types'
import { flattenElement, pointInRing, ringArea, toRegions } from './flatten'
import type { Point, Ring } from './flatten'
import { LETTERS_RAISE } from './lettersPath'
import { mendXml } from './mendXml'
import { ART_LIMITS, parseArtwork, serializeArtwork, without } from './parse'
import type { ArtElement, ArtRole, ArtTag, Artwork } from './parse'
import { middleOfStops, sixDigits } from './run'
import { classNames, LETTERS_A_STEP, MOST, readSelectors, selects, standings } from './selectors'
import type { Asked, Selector, Standing } from './selectors'
import type { SvgElement, SvgTree } from './svgTree'
import { BOUND_BROKEN, brokenBound, TEXT_BOUNDS, type TextBound } from './textCount'
import { alreadyArtwork, arcToCubics, clamp, parsePath } from './writtenForFormat'
import type { Seg } from './writtenForFormat'

/**
 * The reader of SVG: any SVG file (an icon, a logo, a drawing) becomes artwork a shape can be made of.
 *
 * The artwork format (parse.ts) is a strict, flat subset of SVG. Files from drawing tools are nothing like it:
 * they nest groups with transforms, style things through classes, reuse parts with <use>, paint with gradients.
 * `readSvg` reads such a file and writes the same picture in the format: every drawable element with
 * its transforms applied and its colours resolved, fitted to a shape-sized box, with the biggest filled mass
 * marked as the body (the part that takes the shape's colour) and the heights of the relief worked out from
 * what lies on what.
 *
 * It knows no browser. Who calls it hands it the parser of the text (`SvgHands`): the page hands the browser's own
 * (`importSvg.ts`), and what runs without a page hands the small tree of `svgTree.ts`.
 *
 * WHAT IT HANDS ON, to whatever builds of a picture outside the page:
 * - `readSentSvg(text, wordsRead, hands, work)` is the door for a text that an operation carries. It answers the
 *   picture in the format as `svg` (`parseArtwork` reads it back: every part a path or a plain shape in one frame
 *   that begins at 0 0, y down, in the units of the sender's viewBox, with its colour, line, role and height; every
 *   group, turn, copy and style is resolved into it), the sentences of what was left out as `problems`, and the
 *   words as they were laid; or `unread` with why it came to nothing; or null, where the text says nothing but what
 *   the format has a word for: then `parseArtwork(text)` is the reading.
 * - `hands` is `{ tree: treeOf, colour: () => null }` where there is no page.
 * - `work` is one object for all the pictures of a batch (`svgWorkOfBatch`), handed to every reading of it.
 *
 * SAFETY. The file is foreign and may be hostile. Its text is counted (`textCount.ts`), then parsed as XML by the
 * parser that was handed, and by no other, into a detached, inert document (nothing in it runs or loads) and never
 * put into the page. Nothing is copied from it: the result is built from numbers and colours this file computed,
 * serialised by `serializeArtwork`, and checked by the strict parser.
 * Styles are resolved here (attributes, <style> rules, inheritance) rather than by asking the page for a
 * computed style, which would mean attaching foreign markup to it; that also lets the importer run under
 * tests without a real browser.
 */

/* ------------------------------------------------------------------ limits */

/** Longer side of imported artwork, in app units: a comfortable shape next to a 160 × 80 box. */
const TARGET_SIDE = 120
/** A picture is never thinner than this, so a hairline still has something to grab. */
const MIN_SIDE = 16
/** A picture whose longer side is shorter than this is written with one decimal more: an icon counts in 24 units. */
const FEW_UNITS = 100
/** Room left around line art that is put on a plate. */
const PLATE_MARGIN = 13
/** Source text longer than this is not read. */
export const MAX_SOURCE = 5_000_000
/**
 * The work one picture may ask for, in steps: a step is one style rule asked of one element, about a
 * microsecond. A small file can ask for any amount of work (a <use> copies a part many times over, every rule
 * is asked of every element, an outline is held against every other), so whatever a file can multiply draws
 * on this before it is done, and past it the rest of the picture is not read.
 */
const WORK_BUDGET = 1_000_000
/**
 * What composing may always draw, however much the reading took, and what fitting the outlines to the format
 * may always draw after that: a picture that was cut short is still made.
 */
const COMPOSING_FLOOR = WORK_BUDGET / 4
/** What a step of each kind draws on the budget. */
const COST = {
  /** An element visited, where it stands or as a copy. */
  visit: 10,

  /** A piece laid for drawing, and each straight and each curved stretch of its outline: written, read back and flattened. */
  piece: 10,
  line: 2,
  curve: 12,
  /** A child of a gradient, looked at for its stops. */
  stop: 1,
} as const
/** Sayings of a rule that are laid over an element it matches for one step. */
const SAYINGS_LAID = 8
/** Points held against one point of an outline, or one corner of a clip, for a step. */
const POINTS_HELD = 256
/** Clips of a piece that are gone through for a step: each is held against the box of the piece, and its corners are counted. */
const CLIPS_HELD = 32
/** Cutting a point along one side of an outline costs what holding it against this many points costs. */
const CUT = 8
/** Asking one ring of an outline whether another lies in it costs a call besides holding its points: about what this many points more would. */
const RING_ASKED = 4
/** Asking whether a filled piece holds a point costs what holding the point against this many points costs: it is asked of every side, with a root for each. */
const HOLD = 10
/** Points that simplifying an outline goes through before it draws on the budget for them. */
const POINTS_OWED = 16 * POINTS_HELD
/** Style rules read of a picture; the ones past them are left out, and the reading says so. */
const MOST_RULES = 2000
/**
 * Attributes of one element that the reader goes through. An engine goes through a long list of them by the
 * square, so a picture with an element that says more is refused whole, before anything goes through what it
 * says. A drawing tool's fullest element has some tens.
 */
export const MOST_ATTRIBUTES = 256
const USE_DEPTH = 10
/**
 * Elements inside each other deeper than this are not read: the reader follows the nesting one call deep for
 * each. A picture whose text nests deeper is not handed to a parser at all; a copy can still stand deeper.
 */
const MOST_NESTED = TEXT_BOUNDS.around
/** Path data longer than this, or with more segments, is redrawn as a simpler outline. */
const PATH_BUDGET = { chars: 6000, segments: 420 }
/** The whole artwork is stored in the document with every shape made from it, so it is kept compact. */
const TOTAL_BUDGET = 60_000
/** Paint fainter than this draws nothing worth a slab. */
const FAINT = 0.02
/** The flat colour for paint that has none of its own (a pattern). */
const MID_COLOUR: Color = '#8a94a6'
const PLATE = { light: '#dfe5ee', dark: '#1d1f24' } as const

/* ------------------------------------------------------------------- maths */

/** A 2D affine transform as SVG writes it: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = readonly [number, number, number, number, number, number]

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** The transform that applies `n` first and `m` after it. */
export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}

export function apply(m: Matrix, x: number, y: number): Point {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }
}

/** How much a transform scales lengths, on average. */
function scaleOf(m: Matrix): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
}

const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g

function numbers(text: string): number[] {
  return (text.match(NUMBER) ?? []).map(Number)
}

/**
 * The text up to its last `close`. An expression that reads from an opener to the next `close` finds all it can
 * find there, each at its first attempt. Handed the rest as well, it would look for a `close` from every opener
 * in it, to the end of the text each time, and find none.
 */
function closedPart(text: string, close: string): string {
  return text.slice(0, text.lastIndexOf(close) + 1)
}

/** An SVG transform list ("translate(4 2) rotate(30)") as one matrix; CSS units on the numbers are tolerated. */
export function parseTransform(text: string | null | undefined): Matrix {
  let m = IDENTITY
  if (!text) return m
  for (const part of closedPart(text, ')').matchAll(/(matrix|translate|scale|rotate|skewx|skewy)\s*\(([^)]*)\)/gi)) {
    const v = numbers(part[2])
    let t: Matrix | null = null
    switch (part[1].toLowerCase()) {
      case 'matrix':
        if (v.length >= 6) t = [v[0], v[1], v[2], v[3], v[4], v[5]]
        break
      case 'translate':
        t = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0]
        break
      case 'scale':
        t = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]
        break
      case 'rotate': {
        const angle = ((v[0] ?? 0) * Math.PI) / 180
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        const turn: Matrix = [cos, sin, -sin, cos, 0, 0]
        t = v.length >= 3 ? multiply(multiply([1, 0, 0, 1, v[1], v[2]], turn), [1, 0, 0, 1, -v[1], -v[2]]) : turn
        break
      }
      case 'skewx':
        t = [1, 0, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 1, 0, 0]
        break
      default:
        t = [1, Math.tan(((v[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0]
    }
    if (t && t.every(Number.isFinite)) m = multiply(m, t)
  }
  return m
}

/** A length in user units. Percentages are of `reference`; absolute units use CSS's 96 per inch. */
function length(value: string | null | undefined, reference: number, fallback = 0): number {
  if (value === null || value === undefined) return fallback
  // Every part can be read in one way only, so digits or spaces that end in something else are given up once.
  const m = /^([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)\s*([a-z%]*)$/i.exec(value.trim())
  if (!m) return fallback
  const n = Number(m[1])
  switch (m[2].toLowerCase()) {
    case '':
    case 'px':
      return n
    case '%':
      return (n / 100) * reference
    case 'pt':
      return (n * 4) / 3
    case 'pc':
      return n * 16
    case 'mm':
      return (n * 96) / 25.4
    case 'cm':
      return (n * 96) / 2.54
    case 'in':
      return n * 96
    case 'em':
    case 'rem':
      return n * 16
    default:
      return fallback
  }
}

interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

function boxOf(points: readonly Point[], grow = 0): Box | null {
  let box: Box | null = null
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (!box) box = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }
    else {
      box.minX = Math.min(box.minX, p.x)
      box.minY = Math.min(box.minY, p.y)
      box.maxX = Math.max(box.maxX, p.x)
      box.maxY = Math.max(box.maxY, p.y)
    }
  }
  return box && { minX: box.minX - grow, minY: box.minY - grow, maxX: box.maxX + grow, maxY: box.maxY + grow }
}

function union(a: Box | null, b: Box | null): Box | null {
  if (!a || !b) return a ?? b
  return { minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }
}

function intersection(a: Box, b: Box): Box | null {
  const box = { minX: Math.max(a.minX, b.minX), minY: Math.max(a.minY, b.minY), maxX: Math.min(a.maxX, b.maxX), maxY: Math.min(a.maxY, b.maxY) }
  return box.maxX >= box.minX && box.maxY >= box.minY ? box : null
}

function touches(a: Box, b: Box): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
}

/* ------------------------------------------------------------------ colour */

/**
 * A CSS colour as `#rrggbb` plus alpha, or null when it is not a colour. `other` is asked for a colour that is
 * written in none of the forms read here (lab(), oklch(), color-mix()…), and for no other.
 */
export function cssColour(value: string, other: (value: string) => Paint | null): Paint | null {
  const read = readCssColour(value)
  if (read === NO_COLOUR) return null
  return read === OTHER_FORM ? other(value) : read
}

function luminance(color: Color): number {
  const channel = (i: number) => Number.parseInt(color.slice(i, i + 2), 16) / 255
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/* ------------------------------------------------------------------- paths */

/** Four cubic curves around an ellipse. */
function ellipseSegs(cx: number, cy: number, rx: number, ry: number): Seg[] {
  return [
    { c: 'M', x: cx + rx, y: cy },
    ...arcToCubics(cx + rx, cy, rx, ry, 0, false, true, cx, cy + ry),
    ...arcToCubics(cx, cy + ry, rx, ry, 0, false, true, cx - rx, cy),
    ...arcToCubics(cx - rx, cy, rx, ry, 0, false, true, cx, cy - ry),
    ...arcToCubics(cx, cy - ry, rx, ry, 0, false, true, cx + rx, cy),
    { c: 'Z' },
  ]
}

function rectSegs(x: number, y: number, w: number, h: number, rx: number, ry: number): Seg[] {
  if (rx <= 0 || ry <= 0) {
    return [{ c: 'M', x, y }, { c: 'L', x: x + w, y }, { c: 'L', x: x + w, y: y + h }, { c: 'L', x, y: y + h }, { c: 'Z' }]
  }
  return [
    { c: 'M', x: x + rx, y },
    { c: 'L', x: x + w - rx, y },
    ...arcToCubics(x + w - rx, y, rx, ry, 0, false, true, x + w, y + ry),
    { c: 'L', x: x + w, y: y + h - ry },
    ...arcToCubics(x + w, y + h - ry, rx, ry, 0, false, true, x + w - rx, y + h),
    { c: 'L', x: x + rx, y: y + h },
    ...arcToCubics(x + rx, y + h, rx, ry, 0, false, true, x, y + h - ry),
    { c: 'L', x, y: y + ry },
    ...arcToCubics(x, y + ry, rx, ry, 0, false, true, x + rx, y),
    { c: 'Z' },
  ]
}

/** A number as artwork text: fixed decimals, no exponent, no negative zero. */
function fmt(v: number, digits: number): string {
  const text = Number(v.toFixed(digits)).toString()
  return text === '-0' ? '0' : text
}

function pathData(segs: readonly Seg[], m: Matrix, digits: number): string {
  const at = (x: number, y: number) => {
    const p = apply(m, x, y)
    return `${fmt(p.x, digits)} ${fmt(p.y, digits)}`
  }
  return segs
    .map((s) => {
      if (s.c === 'Z') return 'Z'
      if (s.c === 'C') return `C ${at(s.x1, s.y1)} ${at(s.x2, s.y2)} ${at(s.x, s.y)}`
      if (s.c === 'Q') return `Q ${at(s.x1, s.y1)} ${at(s.x, s.y)}`
      return `${s.c} ${at(s.x, s.y)}`
    })
    .join(' ')
}

/* ------------------------------------------------------------------ shapes */

/** One drawable element's own geometry, in its own coordinates. */
type Shape =
  | { type: 'rect'; x: number; y: number; width: number; height: number; rx: number; ry: number }
  | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'poly'; points: Point[]; closed: boolean }
  | { type: 'path'; segs: Seg[] }

interface Geometry {
  tag: ArtTag
  geometry: Record<string, string>
}

/**
 * The shape as an artwork element after a transform. A rectangle stays a rectangle and a circle a circle for as
 * long as the transform only moves and scales them; turned or slanted, they become paths (whose curves are
 * still curves).
 */
function place(shape: Shape, m: Matrix, digits: number): Geometry {
  const f = (v: number) => fmt(v, digits)
  const upright = Math.abs(m[1]) + Math.abs(m[2]) < 1e-9 * (Math.abs(m[0]) + Math.abs(m[3]))
  switch (shape.type) {
    case 'rect': {
      if (!upright) return place({ type: 'path', segs: rectSegs(shape.x, shape.y, shape.width, shape.height, shape.rx, shape.ry) }, m, digits)
      const a = apply(m, shape.x, shape.y)
      const b = apply(m, shape.x + shape.width, shape.y + shape.height)
      const geometry: Record<string, string> = {
        x: f(Math.min(a.x, b.x)),
        y: f(Math.min(a.y, b.y)),
        width: f(Math.abs(b.x - a.x)),
        height: f(Math.abs(b.y - a.y)),
      }
      const rx = shape.rx * Math.abs(m[0])
      const ry = shape.ry * Math.abs(m[3])
      if (rx >= 0.01 && ry >= 0.01) {
        geometry.rx = f(rx)
        geometry.ry = f(ry)
      }
      return { tag: 'rect', geometry }
    }
    case 'ellipse': {
      const c = apply(m, shape.cx, shape.cy)
      if (!upright) {
        // A circle that is only turned, mirrored and scaled evenly is still a circle.
        const even = Math.abs(Math.hypot(m[0], m[1]) - Math.hypot(m[2], m[3])) < 1e-9 * scaleOf(m) && Math.abs(m[0] * m[2] + m[1] * m[3]) < 1e-9 * scaleOf(m) ** 2
        if (even && shape.rx === shape.ry) return { tag: 'circle', geometry: { cx: f(c.x), cy: f(c.y), r: f(shape.rx * scaleOf(m)) } }
        return place({ type: 'path', segs: ellipseSegs(shape.cx, shape.cy, shape.rx, shape.ry) }, m, digits)
      }
      const rx = shape.rx * Math.abs(m[0])
      const ry = shape.ry * Math.abs(m[3])
      if (Math.abs(rx - ry) < 0.005) return { tag: 'circle', geometry: { cx: f(c.x), cy: f(c.y), r: f(rx) } }
      return { tag: 'ellipse', geometry: { cx: f(c.x), cy: f(c.y), rx: f(rx), ry: f(ry) } }
    }
    case 'line': {
      const a = apply(m, shape.x1, shape.y1)
      const b = apply(m, shape.x2, shape.y2)
      return { tag: 'line', geometry: { x1: f(a.x), y1: f(a.y), x2: f(b.x), y2: f(b.y) } }
    }
    case 'poly': {
      const points = shape.points.map((p) => apply(m, p.x, p.y)).map((p) => `${f(p.x)},${f(p.y)}`)
      return { tag: shape.closed ? 'polygon' : 'polyline', geometry: { points: points.join(' ') } }
    }
    default:
      return { tag: 'path', geometry: { d: pathData(shape.segs, m, digits) } }
  }
}

/** Every point that defines the shape, control points included: together they bound it. */
function definingPoints(shape: Shape): Point[] {
  switch (shape.type) {
    case 'rect':
      return [
        { x: shape.x, y: shape.y },
        { x: shape.x + shape.width, y: shape.y },
        { x: shape.x + shape.width, y: shape.y + shape.height },
        { x: shape.x, y: shape.y + shape.height },
      ]
    case 'ellipse':
      return [
        { x: shape.cx - shape.rx, y: shape.cy - shape.ry },
        { x: shape.cx + shape.rx, y: shape.cy - shape.ry },
        { x: shape.cx + shape.rx, y: shape.cy + shape.ry },
        { x: shape.cx - shape.rx, y: shape.cy + shape.ry },
      ]
    case 'line':
      return [
        { x: shape.x1, y: shape.y1 },
        { x: shape.x2, y: shape.y2 },
      ]
    case 'poly':
      return shape.points
    default: {
      const out: Point[] = []
      for (const s of shape.segs) {
        if (s.c === 'Z') continue
        if (s.c === 'C') out.push({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 })
        if (s.c === 'Q') out.push({ x: s.x1, y: s.y1 })
        out.push({ x: s.x, y: s.y })
      }
      return out
    }
  }
}

/* ------------------------------------------------------------------ styles */

/** The properties the importer follows through the cascade. */
const PROPERTIES = new Set([
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'fill-rule',
  'fill-opacity',
  'stroke-opacity',
  'opacity',
  'color',
  'display',
  'visibility',
  'transform',
  'stop-color',
  'stop-opacity',
  'clip-path',
  'mask',
  'filter',
])

interface Declaration {
  name: string
  value: string
  important: boolean
}

interface Rule {
  selector: Selector
  order: number
  /** What the cascade can take of what its block says: see `lastSaid`. */
  declarations: Declaration[]
  /** What laying its declarations over an element it matches draws on the budget. */
  lays: number
}

/** Splits at a separator that is not inside brackets or quotes ("url(data:a;b)" stays whole). */
function splitTop(text: string, separator: string): string[] {
  const out: string[] = []
  let depth = 0
  let quote = ''
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '(' || ch === '[') depth += 1
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1)
    else if (ch === separator && depth === 0) {
      out.push(text.slice(start, i))
      start = i + 1
    }
  }
  out.push(text.slice(start))
  return out
}

function parseDeclarations(text: string): Declaration[] {
  const out: Declaration[] = []
  for (const part of splitTop(text, ';')) {
    const colon = part.indexOf(':')
    if (colon < 0) continue
    const name = part.slice(0, colon).trim().toLowerCase()
    if (!PROPERTIES.has(name)) continue
    const raw = part.slice(colon + 1).trim()
    const value = raw.replace(/!\s*important\s*$/i, '').trim()
    if (value !== '') out.push({ name, value, important: value.length !== raw.length })
  }
  return out
}

/** True for a value that says nothing of its own: the property stays what it is without the saying. */
function inherits(value: string): boolean {
  return /^inherit$/i.test(value)
}

/**
 * What the cascade can take of the declarations of one block: for each property its last saying that is not
 * `inherit`, among the important ones and among the others. Everything else the block says of the property is
 * overruled inside the block, so a block lays two sayings for a property at the most, however often it names it.
 */
function lastSaid(declarations: readonly Declaration[]): Declaration[] {
  const last = new Map<string, Declaration>()
  for (const d of declarations) if (!inherits(d.value)) last.set(`${d.important ? '!' : ''}${d.name}`, d)
  return [...last.values()]
}

/**
 * The style rules of a <style> element. At-rules (@media, @font-face, @import…) are not for us and are skipped.
 * A rule that is left out is said: one whose selector the reader does not understand, one that holds only
 * under a condition (@media), and one that finds no room among the rules that are read.
 */
function parseStyleSheet(css: string, reading: Reading): void {
  const { rules } = reading
  const text = without(css, /\/\*/g, '*/').replace(/<!\[CDATA\[|\]\]>|<!--|-->/g, '')
  let i = 0
  while (i < text.length) {
    const open = text.indexOf('{', i)
    if (open < 0) break
    let depth = 1
    let j = open + 1
    while (j < text.length && depth > 0) {
      if (text[j] === '{') depth += 1
      else if (text[j] === '}') depth -= 1
      j += 1
    }
    const prelude = text.slice(i, open)
    const body = text.slice(open + 1, depth === 0 ? j - 1 : j)
    i = j
    // Statement at-rules ("@import url(x);") may sit in front of the selector.
    const selector = prelude.slice(prelude.lastIndexOf(';') + 1).trim()
    if (selector.toLowerCase().startsWith('@media') && body.includes('{')) reading.notes.add('styles')
    if (selector === '' || selector.startsWith('@')) continue
    const said = parseDeclarations(body)
    if (said.length === 0) continue
    const declarations = lastSaid(said)
    const lays = Math.ceil(declarations.length / SAYINGS_LAID)
    // Reading the selectors goes through their letters once, as far as they are read at all.
    if (!afford(reading, 1 + Math.floor(Math.min(selector.length, MOST.letters) / LETTERS_A_STEP))) return
    const read = readSelectors(selector)
    if (read.outside) reading.notes.add('styles')
    for (const one of read.selectors) {
      // One block may name a hundred selectors: the bound holds inside it too. A rule past it ends the sheet.
      if (rules.length >= MOST_RULES) {
        reading.notes.add('styles')
        return
      }
      rules.push({ selector: one, order: rules.length, declarations, lays })
    }
  }
}

/** Kinds of node, by the numbers the DOM gives them. */
const TEXT_NODE = 3
const CDATA_NODE = 4

/**
 * The text that stands in the element itself, as a browser reads a style sheet: not what stands in the elements
 * inside it, so that sheets one inside the other are each read once.
 */
function ownText(el: SvgElement): string {
  let text = ''
  for (const node of Array.from(el.childNodes)) if (node.nodeType === TEXT_NODE || node.nodeType === CDATA_NODE) text += node.nodeValue ?? ''
  return text
}

/**
 * Where the element stands under its parent: found for every element in one pass, the first time a selector
 * asks. The table is made before it is paid for: one pass over the elements of the file, once a picture, so
 * the file bounds it. Its steps are drawn after it, by the number of elements found; where the budget does not
 * have them the reading ends, which whoever asked sees for itself.
 */
function standingOf(el: SvgElement, reading: Reading): Standing | undefined {
  if (reading.kept.standings === null) {
    reading.kept.standings = standings(reading.root, reading.passed)
    afford(reading, Math.floor(reading.kept.standings.size / LETTERS_A_STEP))
  }
  return reading.kept.standings.get(el)
}

/** True for more attributes than the reader goes through. Only their number is asked, which costs nothing. */
const tooMany = (said: { readonly length: number }): boolean => said.length > MOST_ATTRIBUTES

/**
 * All that the element says, as pairs of a name and a value. Asked by its names: an engine that is taken
 * through the list by its places builds a node for each attribute, at several times the cost.
 */
const saidBy = (el: SvgElement): [string, string][] => el.getAttributeNames().map((name) => [name, el.getAttribute(name) ?? ''])

const NO_CLASSES: ReadonlySet<string> = new Set()

/** The element's classes, split once: the split draws on the budget by the letters it goes through. */
function classesOf(el: SvgElement, reading: Reading): ReadonlySet<string> {
  return kept(reading.kept.classes, el, () => {
    const said = el.getAttribute('class') ?? ''
    return afford(reading, Math.floor(said.length / LETTERS_A_STEP)) ? classNames(said) : NO_CLASSES
  })
}

const NO_ATTRIBUTES: ReadonlyMap<string, string> = new Map()

/**
 * What the element says under each name, for the rules that ask for an attribute: the table is made once for
 * the element, and the reading draws on the budget by the number of its attributes first. No element says more
 * than the reader goes through by then: a picture with one is refused before a rule is read, and nothing stands
 * around the picture in its document. The reading goes through what an element says at two more places, by its
 * names each time: where it looks for what could run, and where it reads the element's own style.
 */
function attributesOf(el: SvgElement, reading: Reading): ReadonlyMap<string, string> {
  return kept(reading.kept.attributes, el, () => {
    const steps = Math.floor(el.attributes.length / LETTERS_A_STEP)
    return afford(reading, steps) ? new Map(saidBy(el)) : NO_ATTRIBUTES
  })
}

/**
 * What an element says about itself, by the rules of the cascade: presentation attributes, then matching style
 * rules by specificity and order, then its style attribute; `!important` on top of all that. Read once for the
 * element: no copy of it and nothing that refers to it reads it again.
 */
function declared(el: SvgElement, reading: Reading): ReadonlyMap<string, string> {
  return kept(reading.kept.declared, el, () => cascade(el, reading))
}

/** The sayings about an element, each laid over the ones it overrules: the last one laid for a property stands. */
function cascade(el: SvgElement, reading: Reading): Map<string, string> {
  const out = new Map<string, string>()
  const lay = (name: string, value: string) => {
    if (!inherits(value)) out.set(name, value)
  }
  for (const [said, value] of saidBy(el)) {
    const name = said.toLowerCase()
    if (PROPERTIES.has(name) && value.trim() !== '') lay(name, value.trim())
  }
  const asked: Asked = {
    afford: (steps) => afford(reading, steps),
    standing: (of) => standingOf(of, reading),
    classes: (of) => classesOf(of, reading),
    attribute: (of, name) => attributesOf(of, reading).get(name) ?? null,
  }
  const matching: Rule[] = []
  for (const rule of reading.rules) {
    // Rules times elements has a bound, and so has every element that a selector goes to for its answer: each
    // draws on the budget before it is held. Past it the rest of the picture is not read, and the reading says so.
    const selected = selects(rule.selector, el, asked)
    if (reading.work < 0) break
    if (!selected) continue
    // So has what the rules say, times the elements they say it of.
    if (!afford(reading, rule.lays)) break
    matching.push(rule)
  }
  matching.sort((a, b) => a.selector.specificity - b.selector.specificity || a.order - b.order)
  const inline = parseDeclarations(el.getAttribute('style') ?? '')
  for (const important of [false, true]) {
    for (const rule of matching) for (const d of rule.declarations) if (d.important === important) lay(d.name, d.value)
    for (const d of inline) if (d.important === important) lay(d.name, d.value)
  }
  return out
}

/** The properties that pass from an element to what is inside it. */
interface Inherited {
  fill: string
  stroke: string
  /** In user units. */
  strokeWidth: number
  lineCap: string
  lineJoin: string
  /** Whether the line is drawn in dashes, which the format has no word for. */
  dashed: boolean
  fillRule: string
  fillOpacity: number
  strokeOpacity: number
  color: string
  visibility: string
}

const INITIAL: Inherited = {
  fill: 'black',
  stroke: 'none',
  strokeWidth: 1,
  lineCap: 'butt',
  lineJoin: 'miter',
  dashed: false,
  fillRule: 'nonzero',
  fillOpacity: 1,
  strokeOpacity: 1,
  color: 'black',
  visibility: 'visible',
}

/**
 * What an element's own declarations change of the style it hands down, each as it will stand in that style.
 * Made once for the element and laid over what each of its copies inherits.
 */
function handedDown(own: ReadonlyMap<string, string>, view: Viewport): Partial<Inherited> {
  const color = own.get('color')
  const width = own.get('stroke-width')
  const dashes = own.get('stroke-dasharray')
  const alpha = (name: string) => {
    const said = alphaValue(own.get(name), Number.NaN)
    return Number.isNaN(said) ? undefined : said
  }
  const changes: { [K in keyof Inherited]: Inherited[K] | undefined } = {
    fill: own.get('fill'),
    stroke: own.get('stroke'),
    strokeWidth: width === undefined ? undefined : length(width, view.diagonal, 1),
    lineCap: own.get('stroke-linecap')?.toLowerCase(),
    lineJoin: own.get('stroke-linejoin')?.toLowerCase(),
    // A pattern of nothing but noughts is a whole line.
    dashed: dashes === undefined ? undefined : /[1-9]/.test(dashes),
    fillRule: own.get('fill-rule')?.toLowerCase(),
    fillOpacity: alpha('fill-opacity'),
    strokeOpacity: alpha('stroke-opacity'),
    color: color && !/^currentcolor$/i.test(color) ? color : undefined,
    visibility: own.get('visibility')?.toLowerCase(),
  }
  return Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) as Partial<Inherited>
}

function inherit(from: Inherited, changes: Partial<Inherited>): Inherited {
  return { ...from, ...changes }
}

/* ----------------------------------------------------------------- reading */

/** What the importer left out or changed, by kind; each kind is said once. */
type NoteKind = 'scripts' | 'words' | 'text' | 'images' | 'gradients' | 'clipping' | 'external' | 'colour' | 'styles' | 'complex' | 'capped' | 'cropped' | 'simplified' | 'dashes' | 'plate'

const NOTES: Record<NoteKind, string> = {
  scripts: 'Scripts and embedded web content were removed.',
  words: "Words were drawn in the app's monospace font. For the exact lettering, convert them to outlines in a drawing tool.",
  text: 'Text was left out. Convert it to outlines in a drawing tool to keep it.',
  images: 'Photos and other embedded images were left out.',
  gradients: 'Gradients and patterns became flat colours.',
  clipping: 'Clipping, masks and filters were ignored.',
  external: 'Parts kept in other files were left out.',
  colour: 'A colour that could not be read was drawn in black.',
  styles: 'Some style rules of the picture could not be read and were left out.',
  complex: 'The picture asks for too much work; only the first part of it was read.',
  capped: `Only the ${ART_LIMITS.elements} largest parts were kept.`,
  cropped: 'Parts that reach outside the frame of the picture were cut off there.',
  simplified: 'Very detailed outlines were simplified.',
  dashes: 'A dashed line was drawn as one whole line.',
  plate: 'The picture is line art, so it was put on a plate that takes the shape colour.',
}

/** The notes worth telling the person who dropped the file: parts of the picture that are simply gone. */
const LOSSES: readonly NoteKind[] = ['words', 'text', 'images', 'gradients', 'external', 'styles', 'complex', 'capped']

/** One drawable element of the source, ready to be placed. */
interface Piece {
  shape: Shape
  /** From the shape's own coordinates to the picture's (the root's user space). */
  matrix: Matrix
  fill: Color | null
  stroke: Color | null
  /** In the picture's units. */
  strokeWidth: number
  lineCap: ArtElement['lineCap']
  lineJoin: ArtElement['lineJoin']
  fillRule: ArtElement['fillRule']
  opacity: number
  /** A role or height the file itself asks for (files written for the format carry them). */
  role: ArtRole | null
  raise: number | null
  /** Whether its line lies on the canvas beside the picture. */
  onCanvas: boolean
  /** Which word of the picture it is a path of, where that word says no raise; null for a part. */
  word: number | null
  /** Whether it is a path of the letters of a word. */
  letter: boolean
  /** The clip-paths it is seen through, outermost first. */
  clips: readonly Clip[]
}

/**
 * A clip-path the importer can cut along: one closed outline with no dents, as its corners in the picture's
 * coordinates, the inside on the left of every side.
 */
type Clip = readonly Point[]

interface Viewport {
  width: number
  height: number
  /** What a percentage of "the size" means for a radius or a stroke width. */
  diagonal: number
}

interface Reading {
  /** The outermost <svg>: the picture itself. */
  root: SvgElement
  rules: Rule[]
  ids: Map<string, SvgElement>
  /** What could run or load something, and all that stands in it: passed over wherever the reading comes to it. */
  passed: ReadonlySet<SvgElement>
  viewport: Viewport
  /** The paths of the words that say no raise, by their path data: which word each is of. */
  words: ReadonlyMap<string, number>
  /** The paths of the letters of every word that was laid, by their path data. */
  letters: ReadonlySet<string>
  pieces: Piece[]
  notes: Set<NoteKind>
  /** Whether the picture keeps its own frame and gets no plate (`readSentSvg`), or is fitted to the box of a shape. */
  asSent: boolean
  /** How many times as long as `TARGET_SIDE` the artwork comes out: what a tolerance on that scale is there. */
  scale: number
  /** Decimals that the artwork is written with beside the usual ones: a picture that counts in few units needs more. */
  finer: number
  /** Asked for a colour in a form that is not read here: see `SvgHands`. */
  colour: SvgHands['colour']
  /** Steps of the budget still to draw; below zero once more was asked for than was left. */
  work: number
  /** Steps drawn so far, the reading and the composing together. */
  spent: number
  kept: Kept
}

/** What is read once and kept for the rest of a reading, so that a copy made with <use> reads nothing again. */
interface Kept {
  declared: Map<SvgElement, Map<string, string>>
  said: Map<SvgElement, Said>
  outlines: Map<SvgElement, Outline | null>
  frames: Map<SvgElement, Frame>
  clips: Map<SvgElement, ClipSource | null>
  gradients: Map<SvgElement, Paint | null>
  stops: Map<SvgElement, Stop>
  /** By the value of the fill or stroke. */
  paints: Map<string, Painted>
  /** By the value of `color`: the colour that `currentColor` stands for. */
  colours: Map<string, Paint | undefined>
  /** Made when the first selector asks where an element stands: most pictures have none that does. */
  standings: Map<SvgElement, Standing> | null
  classes: Map<SvgElement, ReadonlySet<string>>
  /** For the elements that a selector asked for an id or an attribute. */
  attributes: Map<SvgElement, ReadonlyMap<string, string>>
}

/** What `read` makes of the key: made the first time it is asked for, and kept. */
function kept<K, T>(store: Map<K, T>, key: K, read: () => T): T {
  if (!store.has(key)) store.set(key, read())
  return store.get(key) as T
}

/**
 * Draws the steps on the budget. False when they are not there: the caller leaves that work undone, the reading
 * says that it cut the picture short, and from then on nothing that costs is done.
 */
function afford(reading: Reading, steps: number): boolean {
  if (steps > reading.work) {
    reading.spent += Math.max(0, reading.work)
    reading.work = -1
    reading.notes.add('complex')
    return false
  }
  reading.work -= steps
  reading.spent += steps
  return true
}

interface Scope {
  matrix: Matrix
  style: Inherited
  /** Group opacity so far: opacity does not inherit, it multiplies. */
  opacity: number
  /** How many <use> elements deep. */
  depth: number
  /** How many elements deep, each copy that a <use> makes counted as one more. */
  nested: number
  /** The clip-paths everything in here is seen through, outermost first. */
  clips: readonly Clip[]
}

const GROUPS = new Set(['g', 'a', 'switch'])
const DRAWABLE = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'])
const TEXT = new Set(['text', 'tspan', 'textpath', 'tref'])
const UNSAFE = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas'])

/** Longer than the name of any element the reader knows. */
const LONGEST_TAG = 20

/** The element's name in small letters; none for a name too long to be one the reader knows, which it need not read. */
function tagOf(el: SvgElement): string {
  return el.localName.length > LONGEST_TAG ? '' : el.localName.toLowerCase()
}

function viewBoxOf(el: SvgElement): { x: number; y: number; width: number; height: number } | null {
  const v = numbers(el.getAttribute('viewBox') ?? el.getAttribute('viewbox') ?? '')
  return v.length === 4 && v.every(Number.isFinite) && v[2] > 0 && v[3] > 0 ? { x: v[0], y: v[1], width: v[2], height: v[3] } : null
}

function hrefOf(el: SvgElement): string {
  return (el.getAttribute('href') ?? el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? el.getAttribute('xlink:href') ?? '').trim()
}

/** The transform that fits a viewBox into a width × height area, centred, keeping its proportions. */
function fitViewBox(box: { x: number; y: number; width: number; height: number }, width: number, height: number): Matrix {
  const s = Math.min(width / box.width, height / box.height)
  return [s, 0, 0, s, (width - box.width * s) / 2 - box.x * s, (height - box.height * s) / 2 - box.y * s]
}

function shapeOf(el: SvgElement, tag: string, view: Viewport): Shape | null {
  const len = (name: string, reference: number) => length(el.getAttribute(name), reference, 0)
  const given = (name: string) => {
    const v = el.getAttribute(name)
    return v !== null && v.trim() !== '' && v.trim() !== 'auto'
  }
  switch (tag) {
    case 'rect': {
      const width = len('width', view.width)
      const height = len('height', view.height)
      if (!(width > 0) || !(height > 0)) return null
      // One radius given stands for both.
      let rx = given('rx') ? len('rx', view.width) : given('ry') ? len('ry', view.height) : 0
      let ry = given('ry') ? len('ry', view.height) : rx
      rx = clamp(rx, 0, width / 2)
      ry = clamp(ry, 0, height / 2)
      return { type: 'rect', x: len('x', view.width), y: len('y', view.height), width, height, rx, ry }
    }
    case 'circle': {
      const r = len('r', view.diagonal)
      return r > 0 ? { type: 'ellipse', cx: len('cx', view.width), cy: len('cy', view.height), rx: r, ry: r } : null
    }
    case 'ellipse': {
      const rx = given('rx') ? len('rx', view.width) : len('ry', view.height)
      const ry = given('ry') ? len('ry', view.height) : rx
      return rx > 0 && ry > 0 ? { type: 'ellipse', cx: len('cx', view.width), cy: len('cy', view.height), rx, ry } : null
    }
    case 'line':
      return { type: 'line', x1: len('x1', view.width), y1: len('y1', view.height), x2: len('x2', view.width), y2: len('y2', view.height) }
    case 'polyline':
    case 'polygon': {
      const v = numbers(el.getAttribute('points') ?? '')
      const points: Point[] = []
      for (let i = 0; i + 1 < v.length; i += 2) points.push({ x: v[i], y: v[i + 1] })
      return points.length >= 2 ? { type: 'poly', points, closed: tag === 'polygon' } : null
    }
    default: {
      const { segs } = parsePath(el.getAttribute('d') ?? '')
      return segs.length >= 2 ? { type: 'path', segs } : null
    }
  }
}

/** What a stop of a gradient says: read once, however many gradients borrow the stop. */
interface Stop {
  /** As the stop says it: not yet held behind the stop before it. */
  offset: number
  color: Color
  alpha: number
}

function stopOf(stop: SvgElement, reading: Reading): Stop {
  return kept(reading.kept.stops, stop, () => {
    const own = declared(stop, reading)
    const raw = stop.getAttribute('offset') ?? '0'
    const paint = cssColour(own.get('stop-color') ?? 'black', reading.colour) ?? { color: '#000000', alpha: 1 }
    return {
      offset: raw.trim().endsWith('%') ? Number.parseFloat(raw) / 100 : Number.parseFloat(raw) || 0,
      color: paint.color,
      alpha: paint.alpha * alphaValue(own.get('stop-opacity'), 1),
    }
  })
}

/** The colour of a gradient at its middle: a colour that really is in it, which a first stop often is not. */
function gradientColour(gradient: SvgElement, reading: Reading, hops = 0): Paint | null {
  // Many gradients may borrow the stops of one: every look at a gradient's children is paid for.
  if (!afford(reading, gradient.childElementCount * COST.stop)) return null
  const stops = Array.from(gradient.children).filter((child) => tagOf(child) === 'stop')
  if (stops.length === 0) {
    // A gradient without stops of its own borrows them from the one it refers to.
    const target = frameOf(gradient, reading).copies
    return target && hops < 5 ? gradientColour(target, reading, hops + 1) : null
  }
  let last = 0
  const read = stops.map((stop) => {
    const said = stopOf(stop, reading)
    const offset = clamp(said.offset, last, 1)
    last = offset
    return { offset, color: said.color, alpha: said.alpha }
  })
  return middleOfStops(read)
}

/**
 * A paint server named by a fill or stroke, quoted or not, and what is written after it: `url(#a) #fff`. Every
 * space in it can be read by one part of the expression only.
 */
const PAINT_SERVER = /^url\(\s*(?:['"]([^'")]*)|((?:[^'")\s][^'")]*)?))(?:['"]\s*)?\)\s*((?:\S.*)?)$/i

/** A fill or stroke value that stands for the element's own `color`. */
const CURRENT_COLOUR = 'currentColor'

/** What a fill or stroke value comes to: one flat colour, null for no paint, undefined for a paint the importer cannot read, or the element's own `color`. */
type Painted = Paint | null | undefined | typeof CURRENT_COLOUR

function paintOf(value: string, reading: Reading): Painted {
  let v = value.trim()
  if (v === '' || /^none$/i.test(v)) return null
  const reference = PAINT_SERVER.exec(v)
  if (reference) {
    const named = reference[1] ?? reference[2]
    const server = named.startsWith('#') ? reading.ids.get(named.slice(1).trim()) : undefined
    if (server) {
      reading.notes.add('gradients')
      const kind = tagOf(server)
      const flat = kind === 'lineargradient' || kind === 'radialgradient' ? kept(reading.kept.gradients, server, () => gradientColour(server, reading)) : null
      return flat ?? { color: MID_COLOUR, alpha: 1 }
    }
    // Nothing to refer to: the colour written after the reference, if any, stands in.
    v = reference[3].trim()
    if (v === '' || /^none$/i.test(v)) return null
  }
  const variable = /^var\([^,)]*(?:,(.*))?\)$/i.exec(v)
  if (variable) v = (variable[1] ?? '').trim()
  if (/^currentcolor$/i.test(v)) return CURRENT_COLOUR
  return cssColour(v, reading.colour) ?? undefined
}

/**
 * A fill or stroke value as one flat colour, or null for no paint. A value is read once, and so is a colour that
 * `currentColor` stands for: every copy is painted alike, and a value is not read again for each colour.
 */
function resolvePaint(value: string, current: string, reading: Reading, fallback: Paint | null): Paint | null {
  let paint = kept(reading.kept.paints, value, () => paintOf(value, reading))
  if (paint === CURRENT_COLOUR) paint = kept(reading.kept.colours, current, () => cssColour(current, reading.colour) ?? undefined)
  if (paint !== undefined) return paint
  if (fallback) reading.notes.add('colour')
  return fallback
}

/** A drawable element's own outline, and what the file says of its part in a shape: read once, drawn for every copy. */
interface Outline {
  shape: Shape
  /** What laying one copy of it for drawing draws on the budget. */
  cost: number
  /** A role or height the file itself asks for (files written for the format carry them). */
  role: ArtRole | null
  raise: number | null
  /** Whether a sent picture says that its line lies on the canvas beside it (`data-line`). */
  onCanvas: boolean
  word: number | null
  letter: boolean
}

function outlineOf(el: SvgElement, tag: string, reading: Reading): Outline | null {
  return kept(reading.kept.outlines, el, () => {
    const shape = shapeOf(el, tag, reading.viewport)
    if (!shape) return null
    const role = el.getAttribute('data-role')
    const raise = Number.parseFloat(el.getAttribute('data-raise') ?? '')
    // Asked only of a picture with words that were laid: its text is within the bound of the reader of words.
    const lettersData = tag === 'path' && reading.letters.size > 0 ? (el.getAttribute('d') ?? '') : null
    const word = (lettersData === null ? undefined : reading.words.get(lettersData)) ?? null
    return {
      shape,
      cost: drawingCost(shape),
      role: role === 'body' || role === 'accent' || (role === 'mark' && reading.asSent) ? role : null,
      // What is written for a word that says no raise is its raise on a bare plate: the stacking gives it its height.
      raise: word === null && Number.isFinite(raise) ? Math.round(clamp(raise, 0, ART_LIMITS.raise)) : null,
      onCanvas: reading.asSent && el.getAttribute('data-line') === 'canvas',
      word,
      letter: lettersData !== null && reading.letters.has(lettersData),
    }
  })
}

/** What laying the shape for drawing draws on the budget: its outline is written out, read back and flattened for every copy. */
function drawingCost(shape: Shape): number {
  switch (shape.type) {
    case 'rect':
      return COST.piece + 4 * COST.line + (shape.rx > 0 && shape.ry > 0 ? 4 * COST.curve : 0)
    case 'ellipse':
      return COST.piece + 4 * COST.curve
    case 'line':
      return COST.piece + COST.line
    case 'poly':
      return COST.piece + shape.points.length * COST.line
    default:
      return COST.piece + shape.segs.reduce((sum, s) => sum + (s.c === 'C' || s.c === 'Q' ? COST.curve : COST.line), 0)
  }
}

function draw(outline: Outline, scope: Scope, reading: Reading): void {
  const { style, matrix } = scope
  if (style.visibility !== 'visible') return
  let { shape } = outline
  const scale = scaleOf(matrix)
  if (!matrix.every(Number.isFinite) || !(scale > 0)) return

  // A paint the importer cannot read is drawn in black rather than lost; an outline it cannot read is left off.
  let fill = shape.type === 'line' ? null : resolvePaint(style.fill, style.color, reading, { color: '#000000', alpha: 1 })
  let stroke = resolvePaint(style.stroke, style.color, reading, null)
  const strokeWidth = style.strokeWidth * scale
  if (!(strokeWidth > 0)) stroke = null
  const fillAlpha = fill ? fill.alpha * style.fillOpacity : 0
  const strokeAlpha = stroke ? stroke.alpha * style.strokeOpacity : 0
  if (fillAlpha < FAINT) fill = null
  if (strokeAlpha < FAINT) stroke = null
  if (!fill && !stroke) return
  // The format has one opacity for the whole element: that of its fill when it has one.
  const alpha = scope.opacity * (fill ? fillAlpha : strokeAlpha)
  if (alpha < FAINT) return
  // Every copy is composed by itself, and goes through every clip it is seen through.
  if (!afford(reading, outline.cost + Math.floor(scope.clips.length / CLIPS_HELD))) return

  if (stroke && style.dashed) reading.notes.add('dashes')

  // SVG fills an open polyline as if it were closed while leaving its outline open; a path says the same thing.
  if (shape.type === 'poly' && !shape.closed && fill) {
    shape = { type: 'path', segs: shape.points.map((p, i) => ({ c: i === 0 ? 'M' : 'L', x: p.x, y: p.y })) }
  }
  reading.pieces.push({
    shape,
    matrix,
    fill: fill ? fill.color : null,
    stroke: stroke ? stroke.color : null,
    strokeWidth: stroke ? strokeWidth : 0,
    lineCap: style.lineCap === 'round' || style.lineCap === 'square' ? style.lineCap : 'butt',
    lineJoin: style.lineJoin === 'round' || style.lineJoin === 'bevel' ? style.lineJoin : 'miter',
    fillRule: style.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
    opacity: Math.round(clamp(alpha, 0, 1) * 100) / 100,
    role: outline.role,
    raise: outline.raise,
    onCanvas: outline.onCanvas,
    word: outline.word,
    letter: outline.letter,
    clips: scope.clips,
  })
}

/** Elements that say something about a picture without drawing any of it. */
const DESCRIPTIVE = new Set(['title', 'desc', 'metadata'])

function isSet(value: string | undefined): value is string {
  return !!value && !/^none$/i.test(value.trim())
}

/**
 * The outline a `clip-path` cuts along, in the picture's coordinates, when it is one the importer can cut
 * along: a <clipPath> in user space that holds one closed shape without dents (a rectangle, rounded or not, a
 * circle, an ellipse, a polygon or path that bulges nowhere inward), drawn there or copied in with <use>. That
 * covers what drawing tools write for a frame and for a round picture. Anything else (several shapes, a
 * dented outline, bounding-box units, a CSS shape) is null: that clip is ignored, and the notes say so.
 *
 * `matrix` is the user space of the element that asks for the clip, its own transform included.
 */
function clipOutline(target: SvgElement | null, matrix: Matrix, reading: Reading): Clip | null {
  const source = target && kept(reading.kept.clips, target, () => clipSource(target, reading))
  // The outline is placed and flattened anew for every element that asks for it, copies included.
  if (!source || !afford(reading, source.outline.cost)) return null
  const { shape } = source.outline
  const m = source.placing.reduce(multiply, matrix)
  if (!m.every(Number.isFinite)) return null
  // Curves are flattened at about the size a picture is worked on, whatever units the file counts in.
  const rough = boxOf(definingPoints(shape).map((p) => apply(m, p.x, p.y)))
  const span = rough ? Math.max(rough.maxX - rough.minX, rough.maxY - rough.minY) : 0
  if (!rough || !(span > 0) || !Number.isFinite(span)) return null
  const k = TARGET_SIDE / span
  const { tag: placedTag, geometry } = place(shape, multiply([k, 0, 0, k, -rough.minX * k, -rough.minY * k], m), 5)
  const rings = flattenElement(placedTag, geometry)
  if (rings.length !== 1) return null
  const outline = convexOutline(rings[0].points)
  return outline && outline.map((p) => ({ x: p.x / k + rough.minX, y: p.y / k + rough.minY }))
}

/**
 * A <clipPath> the importer can cut along: its one shape, and the transforms that lie between an element that
 * asks for the clip and that shape, outermost first.
 */
interface ClipSource {
  outline: Outline
  placing: readonly Matrix[]
}

/** What a <clipPath> says, read once for all that are seen through it; null when the importer cannot cut along it. */
function clipSource(target: SvgElement, reading: Reading): ClipSource | null {
  if ((target.getAttribute('clipPathUnits') ?? 'userSpaceOnUse').trim() !== 'userSpaceOnUse') return null
  const own = declared(target, reading)
  if (isSet(own.get('clip-path')) || isSet(own.get('mask'))) return null
  const shapes = Array.from(target.children).filter((child) => !DESCRIPTIVE.has(tagOf(child)) && !reading.passed.has(child))
  if (shapes.length !== 1) return null
  const unseen = (style: ReadonlyMap<string, string>) =>
    (style.get('display') ?? '').toLowerCase() === 'none' || /^(hidden|collapse)$/i.test((style.get('visibility') ?? '').trim()) || isSet(style.get('clip-path'))
  let drawn = shapes[0]
  let placing: Matrix = IDENTITY
  if (tagOf(drawn) === 'use') {
    // What some drawing tools write: the clip is a copy of a shape that is kept in <defs>.
    const { copies, x, y } = frameOf(drawn, reading)
    const copy = declared(drawn, reading)
    if (!copies || unseen(copy)) return null
    placing = multiply(parseTransform(copy.get('transform')), [1, 0, 0, 1, x, y])
    drawn = copies
  }
  const tag = tagOf(drawn)
  if (!DRAWABLE.has(tag)) return null
  const style = declared(drawn, reading)
  if (unseen(style)) return null
  const outline = outlineOf(drawn, tag, reading)
  return outline && { outline, placing: [parseTransform(own.get('transform')), placing, parseTransform(style.get('transform'))] }
}

/** The id that a `url(#id)` names, quoted or not; null for a value that is no such reference. */
function referredId(value: string): string | null {
  const opens = /^url\(\s*(['"]?)#/i.exec(value)
  if (!opens || !value.endsWith(')')) return null
  const inside = value.slice(opens[0].length, -1).trimEnd()
  if (!inside.endsWith(opens[1])) return null
  const id = inside.slice(0, inside.length - opens[1].length)
  return id === '' || /[\n\r\u2028\u2029]/.test(id) ? null : id.trim()
}

/** The <clipPath> that a `clip-path` names, or null when it names none in this file. */
function clipPathNamed(value: string, reading: Reading): SvgElement | null {
  const id = referredId(value)
  const target = id === null ? undefined : reading.ids.get(id)
  return target && tagOf(target) === 'clippath' ? target : null
}

/** Which side of the line from `a` to `b` the point is on: positive on the left, by its distance times the length. */
function sideOf(a: Point, b: Point, p: Point): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
}

/**
 * The ring as a clip outline: its corners in the order that keeps the inside on the left, or null when the
 * ring has a dent, crosses itself or encloses nothing. Sized for a ring about TARGET_SIDE across.
 */
function convexOutline(ring: readonly Point[]): Point[] | null {
  // A corner drawn twice (a path that ends where it began) is one corner.
  const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) > 1e-4
  const points: Point[] = []
  for (const p of ring) if (points.length === 0 || apart(p, points[points.length - 1])) points.push(p)
  if (points.length > 1 && !apart(points[0], points[points.length - 1])) points.pop()
  if (points.length < 3 || !points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) return null
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    area += a.x * b.y - b.x * a.y
  }
  if (Math.abs(area) < 1e-3) return null
  if (area < 0) points.reverse()
  // Every corner turns the same way, and all of them together turn once round: a star whose arms cross turns
  // the same way at every corner too, but goes round twice.
  let turned = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    const c = points[(i + 2) % points.length]
    const turn = Math.atan2(sideOf(a, b, c), (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y))
    if (turn < -1e-3) return null
    turned += turn
  }
  return Math.abs(turned - Math.PI * 2) < 0.01 ? points : null
}

/** What an element says of itself that every visit needs: read at its first visit, and by none of its copies again. */
interface Said {
  /** `display: none`. */
  hidden: boolean
  /** It has a mask or a filter. */
  veiled: boolean
  /** What it changes of the style it hands down. */
  style: Partial<Inherited>
  /** Its own opacity, which multiplies with that of what it is in. */
  opacity: number
  transform: Matrix
  /** The <clipPath> its clip-path names, null when that names none; undefined when it has no clip-path. */
  clip: SvgElement | null | undefined
}

function saidOf(el: SvgElement, reading: Reading): Said {
  return kept(reading.kept.said, el, () => {
    const own = declared(el, reading)
    const clipPath = own.get('clip-path')
    return {
      hidden: (own.get('display') ?? '').toLowerCase() === 'none',
      veiled: isSet(own.get('mask')) || isSet(own.get('filter')),
      style: handedDown(own, reading.viewport),
      opacity: alphaValue(own.get('opacity'), 1),
      transform: parseTransform(own.get('transform')),
      clip: isSet(clipPath) ? clipPathNamed(clipPath, reading) : undefined,
    }
  })
}

/** Where a <use>, a symbol or a picture inside the picture places what is in it, and which element it refers to, as the element says it. */
interface Frame {
  /** The element in this file that its href names: what a <use> copies, what a gradient borrows its stops from. */
  copies: SvgElement | undefined
  /** For a <use>: what it copies is kept in another file. */
  elsewhere: boolean
  x: number
  y: number
  /** Null where the element does not say. */
  width: number | null
  height: number | null
  box: ReturnType<typeof viewBoxOf>
}

function frameOf(el: SvgElement, reading: Reading): Frame {
  return kept(reading.kept.frames, el, () => {
    const { viewport, ids } = reading
    const href = hrefOf(el)
    const size = (name: string, reference: number) => {
      const said = el.getAttribute(name)
      return said === null ? null : length(said, reference)
    }
    return {
      copies: href.startsWith('#') ? ids.get(href.slice(1)) : undefined,
      elsewhere: href !== '' && !href.startsWith('#'),
      x: length(el.getAttribute('x'), viewport.width),
      y: length(el.getAttribute('y'), viewport.height),
      width: size('width', viewport.width),
      height: size('height', viewport.height),
      box: viewBoxOf(el),
    }
  })
}

function walk(el: SvgElement, scope: Scope, reading: Reading): void {
  // Drawn before anything is asked, the depth too: an element that is too deep was still gone to, as one of all
  // the children of what it is in.
  if (!afford(reading, COST.visit)) return
  // What is passed over and gone to is paid for like any other element; what stands in it is never gone to.
  // Nothing of either is read.
  if (reading.passed.has(el)) return
  if (scope.nested > MOST_NESTED) {
    reading.notes.add('complex')
    return
  }
  const tag = tagOf(el)
  if (TEXT.has(tag)) reading.notes.add('text')
  else if (tag === 'image') reading.notes.add('images')
  const nested = tag === 'svg'
  if (!GROUPS.has(tag) && !DRAWABLE.has(tag) && !nested && tag !== 'use') return

  const said = saidOf(el, reading)
  if (said.hidden) return
  if (said.veiled) reading.notes.add('clipping')
  const style = inherit(scope.style, said.style)
  const opacity = scope.opacity * said.opacity
  const matrix = multiply(scope.matrix, said.transform)
  let { clips } = scope
  if (said.clip !== undefined) {
    // On a <use> or a picture inside the picture the outline would have to follow that element's own placing:
    // left alone rather than cut in the wrong place.
    const outline = GROUPS.has(tag) || DRAWABLE.has(tag) ? clipOutline(said.clip, matrix, reading) : null
    if (outline) clips = [...clips, outline]
    else reading.notes.add('clipping')
  }
  const inside: Scope = { matrix, style, opacity, depth: scope.depth, nested: scope.nested + 1, clips }

  if (DRAWABLE.has(tag)) {
    const outline = outlineOf(el, tag, reading)
    if (outline) draw(outline, inside, reading)
    return
  }

  if (tag === 'use') {
    const use = frameOf(el, reading)
    if (use.elsewhere) reading.notes.add('external')
    const target = use.copies
    if (!target || scope.depth >= USE_DEPTH) return
    inside.matrix = multiply(matrix, [1, 0, 0, 1, use.x, use.y])
    inside.depth += 1
    const kind = tagOf(target)
    if (kind !== 'symbol' && kind !== 'svg') {
      // The copy is styled as a child of the <use>, wherever the original sits in the file.
      walk(target, inside, reading)
      return
    }
    // A symbol is a picture of its own: it is fitted into the size the <use> (or the symbol) asks for.
    const symbol = saidOf(target, reading)
    const frame = frameOf(target, reading)
    const width = use.width ?? frame.width ?? 0
    const height = use.height ?? frame.height ?? 0
    if (frame.box) inside.matrix = multiply(inside.matrix, width > 0 && height > 0 ? fitViewBox(frame.box, width, height) : [1, 0, 0, 1, -frame.box.x, -frame.box.y])
    inside.style = inherit(style, symbol.style)
    inside.opacity = opacity * symbol.opacity
    for (const child of Array.from(target.children)) walk(child, inside, reading)
    return
  }

  if (nested && el !== reading.root) {
    // A picture inside the picture: placed at x, y, with its viewBox fitted to its size.
    const frame = frameOf(el, reading)
    const width = frame.width ?? reading.viewport.width
    const height = frame.height ?? reading.viewport.height
    inside.matrix = multiply(matrix, [1, 0, 0, 1, frame.x, frame.y])
    if (frame.box && width > 0 && height > 0) inside.matrix = multiply(inside.matrix, fitViewBox(frame.box, width, height))
  }
  for (const child of Array.from(el.children)) walk(child, inside, reading)
}

/** What the reader is handed: a browser's own parser and its canvas in the page, a tree of our own (`svgTree.ts`) elsewhere. */
export interface SvgHands {
  /**
   * The picture of a text that is well-formed XML, in a document that cannot run or load anything; null for every
   * other text, and where its top element is no `<svg>`. It is handed only texts that `brokenBound` lets pass.
   */
  tree(text: string): SvgTree | null
  /** What a colour comes to that is written in a form the reader does not read itself; null where nobody can say. */
  colour(value: string): Paint | null
}

/**
 * The picture of a file. An unescaped "&", a prefix nobody declared, a web page around the picture: the reader
 * mends such a text itself (`mendXml.ts`), counts the mended text and asks the parser once more. An HTML parser
 * would forgive all of that and more, but it copies and nests elements by rules of its own, which no count of the
 * text binds.
 */
function treeOfFile(text: string, hands: SvgHands): SvgTree | TextBound | 'not-xml' {
  const asWritten = hands.tree(text)
  if (asWritten) return asWritten
  const mended = mendXml(text, MAX_SOURCE)
  if (mended === null) return 'not-xml'
  return brokenBound(mended) ?? hands.tree(mended) ?? 'not-xml'
}

/* -------------------------------------------------------------- composing */

/** A piece placed for analysis: what it weighs, where it is, and where its inside is. */
interface Placed {
  piece: Piece
  rings: Ring[]
  box: Box
  /** Area of a filled piece, or of the ink of an outline. */
  weight: number
  /** Points that are certainly inside a filled piece. */
  samples: Point[]
  /** How many points its rings have: what a question about where another point lies goes through. */
  points: number
}

function pointsOf(rings: readonly Ring[]): number {
  return rings.reduce((sum, ring) => sum + ring.points.length, 0)
}

/** What holding so many points against so many others (the rings or points of an outline, the corners of a clip) draws on the budget. */
function held(points: number, against: number): number {
  return Math.ceil((points * against) / POINTS_HELD)
}

/**
 * What finding the holes among the rings of a filled outline draws on the budget, together with whatever else
 * every point of it is held against (`besides`): every ring is asked of every other.
 */
function ringsHeld(rings: readonly Ring[], besides: number): number {
  return Math.ceil((pointsOf(rings) * (rings.length + besides) + RING_ASKED * rings.length * rings.length) / POINTS_HELD)
}

/** True when the point is inside the shape these rings draw (by the even-odd rule, as the relief is built). */
function inside(rings: readonly Ring[], p: Point): boolean {
  let count = 0
  for (const ring of rings) if (ring.points.length >= 3 && pointInRing(ring.points, p)) count += 1
  return count % 2 === 1
}

/** Points well inside a filled shape: the middles of the spans a few scan lines cut out of it. */
function interiorSamples(rings: readonly Ring[], box: Box): Point[] {
  const out: Point[] = []
  const lines = 5
  for (let k = 1; k <= lines; k++) {
    // Off the exact fractions, so a scan line rarely runs through a vertex.
    const y = box.minY + ((box.maxY - box.minY) * (k - 0.37)) / lines
    const crossings: number[] = []
    for (const ring of rings) {
      const pts = ring.points
      if (pts.length < 3) continue
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const a = pts[i]
        const b = pts[j]
        if (a.y > y !== b.y > y) crossings.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x)
      }
    }
    crossings.sort((a, b) => a - b)
    for (let i = 0; i + 1 < crossings.length; i += 2) out.push({ x: (crossings[i] + crossings[i + 1]) / 2, y })
  }
  return out
}

function ringLength(ring: Ring): number {
  let total = 0
  const pts = ring.points
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
  if (ring.closed && pts.length > 1) total += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y)
  return total
}

/**
 * The box around the ink of an outline: half its width around every corner, but not past an end that is cut
 * off square. Such an end reaches half the width to either side of the line and no further along it.
 */
function inkBox(rings: readonly Ring[], width: number, cap: ArtElement['lineCap']): Box | null {
  const half = width / 2
  let box: Box | null = null
  for (const { points, closed } of rings) {
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      const next = points[i === 0 ? 1 : points.length - 2]
      const along = next ? Math.hypot(next.x - p.x, next.y - p.y) : 0
      if (closed || cap !== 'butt' || (i > 0 && i < points.length - 1) || !(along > 0)) {
        box = union(box, boxOf([p], half))
        continue
      }
      const nx = (-(next.y - p.y) / along) * half
      const ny = ((next.x - p.x) / along) * half
      box = union(box, boxOf([{ x: p.x + nx, y: p.y + ny }, { x: p.x - nx, y: p.y - ny }]))
    }
  }
  return box
}

function analyse(piece: Piece, m: Matrix, scale: number, reading: Reading): Placed | null {
  const { tag, geometry } = place(piece.shape, multiply(m, piece.matrix), 3)
  const rings = flattenElement(tag, geometry)
  const points = pointsOf(rings)
  // A fill asks every ring of every other to find its holes, and lays a few lines through all of them.
  if (!afford(reading, piece.fill ? ringsHeld(rings, 5) : held(points, 1))) return null
  const strokeWidth = piece.strokeWidth * scale
  // With a fill, the ends of an outline are corners of the fill as well: half the width around every point
  // bounds both.
  const box =
    piece.stroke && !piece.fill
      ? inkBox(rings, strokeWidth, piece.lineCap)
      : boxOf(
          rings.flatMap((r) => r.points),
          piece.stroke ? strokeWidth / 2 : 0,
        )
  if (!box) return null
  if (!piece.fill) {
    return { piece, rings, box, weight: rings.reduce((sum, r) => sum + ringLength(r), 0) * strokeWidth, samples: [], points }
  }
  const regions = toRegions(rings)
  const area = regions.reduce((sum, r) => sum + Math.abs(ringArea(r.outer)) - r.holes.reduce((h, hole) => h + Math.abs(ringArea(hole)), 0), 0)
  if (!(area > 0)) {
    // A fill with no area (a filled line) draws nothing; its outline, if it has one, still does.
    if (!piece.stroke) return null
    return analyse({ ...piece, fill: null }, m, scale, reading)
  }
  return { piece, rings, box, weight: area, samples: interiorSamples(rings, box), points }
}

function overlaps(a: Placed, b: Placed, reading: Reading): boolean {
  if (!touches(a.box, b.box)) return false
  // A point asked of a piece is held against every point of its outline.
  const within = (piece: Placed) => (p: Point) => afford(reading, held(piece.points, 1)) && inside(piece.rings, p)
  return a.samples.some(within(b)) || b.samples.some(within(a))
}

/**
 * How high each filled piece stands: on the sheet when nothing is under it, otherwise one step above the highest
 * piece it lies on. Pieces side by side share a height, so a row of letters is one level, not a staircase.
 * Null when the picture is stacked deeper than the format can say, or when finding out asks for more work than
 * the budget has; drawing order then decides, as it does anyway.
 */
function stackLevels(filled: readonly Placed[], reading: Reading): number[] | null {
  const levels: number[] = []
  for (let i = 0; i < filled.length; i++) {
    let level = 0
    // Past the budget no question is answered, so none is asked.
    for (let j = 0; j < i && reading.work >= 0; j++) if (levels[j] >= level && overlaps(filled[j], filled[i], reading)) level = levels[j] + 1
    if (level > ART_LIMITS.raise) return null
    levels.push(level)
  }
  return reading.work < 0 ? null : levels
}

/**
 * The height of each word that says no raise, one for all its paths, by the number of the word. Where the parts
 * are stacked (`levels`, in their order among the filled pieces that are no letters): one step above the highest
 * part under a path of the word, and `ground` where it lies on none. Where they are not (the file says a raise,
 * or is stacked deeper than the format can say): one step above the highest part drawn before the word, a part
 * that says no raise counted by its place, as in a picture that an operation sends.
 */
function wordRaises(filled: readonly Placed[], levels: readonly number[] | null, ground: number, reading: Reading): Map<number, number> {
  const raises = new Map<number, number>()
  const parts: Placed[] = []
  let highest = 0
  filled.forEach((p, place) => {
    const { word } = p.piece
    if (word === null) {
      parts.push(p)
      highest = Math.max(highest, p.piece.raise ?? place + ground)
      return
    }
    const under = levels ? parts.flatMap((part, at) => (overlaps(part, p, reading) ? [levels[at] + LETTERS_RAISE] : [])) : [highest + LETTERS_RAISE]
    raises.set(word, Math.min(ART_LIMITS.raise, Math.max(ground, raises.get(word) ?? 0, ...under)))
  })
  return raises
}

/** A point this near the edge of a filled piece (where a picture is about TARGET_SIDE across) is on it. */
const ON_EDGE = 0.5

/** True when the point is in the filled piece or on its edge. */
function holds(f: Placed, p: Point, reading: Reading): boolean {
  if (p.x < f.box.minX - ON_EDGE || p.x > f.box.maxX + ON_EDGE || p.y < f.box.minY - ON_EDGE || p.y > f.box.maxY + ON_EDGE) return false
  // The point is held against the outline twice: is it inside, is it near an edge. What can no longer be asked counts as held.
  if (!afford(reading, held(f.points, HOLD))) return true
  if (inside(f.rings, p)) return true
  return f.rings.some((ring) =>
    ring.points.some((a, i) => {
      const b = ring.points[(i + 1) % ring.points.length]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
      return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t) <= ON_EDGE
    }),
  )
}

/**
 * How much of the picture's line work has no filled shape under it, as a share of its ink. Only what is inside
 * the frame is asked about, and a corner on the edge of a fill counts as held: a line that was cut at a clip or
 * at the frame ends on the very edge of whatever was cut there with it, and is not loose for that.
 */
function unsupportedInk(marks: readonly Placed[], filled: readonly Placed[], frame: Box | null, reading: Reading): number {
  let loose = 0
  for (const mark of marks) {
    const points = mark.rings.flatMap((r) => (frame ? clipLine(r.points, r.closed, frame).flat() : r.points))
    if (points.length === 0) continue
    const stride = Math.max(1, Math.floor(points.length / 24))
    let total = 0
    let off = 0
    for (let i = 0; i < points.length; i += stride) {
      total += 1
      if (!filled.some((f) => holds(f, points[i], reading))) off += 1
    }
    loose += mark.weight * (off / total)
  }
  return loose
}

/** Ramer–Douglas–Peucker on an open run of points, without recursion (rings can be very long). */
function simplifyRun(points: readonly Point[], tolerance: number, reading: Reading): Point[] {
  if (points.length <= 2) return [...points]
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack: Array<[number, number]> = [[0, points.length - 1]]
  // Every cut goes through its stretch once. Points laid out so that every cut is lopsided ask for a pass for
  // each of them: what the budget no longer pays for stays uncut, and the outline is the coarser for it.
  let owed = 0
  while (stack.length > 0) {
    const [from, to] = stack.pop() as [number, number]
    owed += to - from
    if (owed >= POINTS_OWED) {
      if (!afford(reading, held(owed, 1))) break
      owed = 0
    }
    const a = points[from]
    const b = points[to]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    let worst = -1
    let far = 0
    for (let i = from + 1; i < to; i++) {
      const p = points[i]
      const d = len === 0 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / len
      if (d > far) {
        far = d
        worst = i
      }
    }
    if (worst >= 0 && far > tolerance) {
      keep[worst] = 1
      stack.push([from, worst], [worst, to])
    }
  }
  return points.filter((_, i) => keep[i] === 1)
}

/** The rings redrawn as straight-sided path data with fewer points; null when the budget does not pay for writing them out. */
function simplifiedPath(rings: readonly Ring[], tolerance: number, reading: Reading): string | null {
  const parts: string[] = []
  for (const ring of rings) {
    let points: Point[]
    if (ring.closed && ring.points.length > 3) {
      // A closed ring has no ends to hold on to: cut it at the point farthest from its start and do both halves.
      let far = 0
      let split = 0
      ring.points.forEach((p, i) => {
        const d = Math.hypot(p.x - ring.points[0].x, p.y - ring.points[0].y)
        if (d > far) {
          far = d
          split = i
        }
      })
      const first = simplifyRun(ring.points.slice(0, split + 1), tolerance, reading)
      const second = simplifyRun([...ring.points.slice(split), ring.points[0]], tolerance, reading)
      points = [...first, ...second.slice(1, -1)]
    } else {
      points = simplifyRun(ring.points, tolerance, reading)
    }
    if (points.length < (ring.closed ? 3 : 2)) continue
    // An outline is written out again at every pass: each point of it is paid for as a stretch of a piece is.
    if (!afford(reading, points.length * COST.line)) return null
    parts.push(`${points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p.x, 1 + reading.finer)} ${fmt(p.y, 1 + reading.finer)}`).join(' ')}${ring.closed ? ' Z' : ''}`)
  }
  return parts.join(' ')
}

/** A point this near a cut (where a picture is about TARGET_SIDE across) is on it: the slack every cut here is given. */
const ON_CUT = 0.05
/** A ring that encloses less than this is nothing to see. */
const SPECK = 0.01

/**
 * What is left of a filled area on the left of the line from `a` to `b`. The area is what its rings enclose by
 * the even-odd rule: an outline and the holes in it.
 *
 * Cutting one ring at a time is not enough. A ring the line cuts in two would come back as one, its pieces
 * joined by a side that runs along the line, and a hole the line cuts open would stay a ring of its own, closed
 * by a side across its mouth. Nothing ends at such a side, but the relief builds a wall on every side there is.
 * So the rings are cut into the stretches that are inside, and the stretches are joined along the line only
 * where the area itself reaches it: between the first and the second place its outlines cross the line, the
 * third and the fourth, and so on.
 */
function cutByLine(rings: readonly (readonly Point[])[], a: Point, b: Point): Point[][] {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if (!(length > 0)) return rings.map((ring) => [...ring])
  const out: Point[][] = []
  /** The stretches of ring that are inside; each begins and ends on the line. */
  const stretches: Point[][] = []
  for (const ring of rings) {
    // A corner on the line counts as outside, so a side that runs along the line is not taken for an edge
    // that is still there.
    const off = ring.map((p) => sideOf(a, b, p) / length)
    const kept = off.map((d) => d > ON_CUT)
    const from = kept.indexOf(false)
    if (from < 0) out.push([...ring])
    if (from < 0 || !kept.includes(true)) continue
    let stretch: Point[] = []
    for (let k = 0; k < ring.length; k++) {
      const i = (from + k) % ring.length
      const j = (i + 1) % ring.length
      if (kept[i] !== kept[j]) {
        const t = clamp(off[i] / (off[i] - off[j]), 0, 1)
        const crossing = { x: ring[i].x + (ring[j].x - ring[i].x) * t, y: ring[i].y + (ring[j].y - ring[i].y) * t }
        if (kept[j]) stretch = [crossing]
        else stretches.push([...stretch, crossing])
      }
      if (kept[j]) stretch.push(ring[j])
    }
  }

  // The ends of the stretches in their order along the line, joined two by two.
  const along = (p: Point) => (p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)
  const ends = stretches
    .flatMap((stretch, index) => [
      { index, first: true, at: along(stretch[0]) },
      { index, first: false, at: along(stretch[stretch.length - 1]) },
    ])
    .sort((e, f) => e.at - f.at)
  interface End {
    index: number
    first: boolean
  }
  const joined = stretches.map((): End[] => [])
  for (let i = 0; i + 1 < ends.length; i += 2) {
    joined[ends[i].index][ends[i].first ? 0 : 1] = ends[i + 1]
    joined[ends[i + 1].index][ends[i + 1].first ? 0 : 1] = ends[i]
  }
  const used = stretches.map(() => false)
  for (let start = 0; start < stretches.length; start++) {
    const ring: Point[] = []
    let index = start
    let forwards = true
    while (!used[index]) {
      used[index] = true
      // Point by point: a stretch can have more points than one call takes.
      const stretch = stretches[index]
      for (let k = 0; k < stretch.length; k++) ring.push(stretch[forwards ? k : stretch.length - 1 - k])
      // Out by the far end and along the line to the stretch that ends there, which may run the other way.
      const next: End = joined[index][forwards ? 1 : 0]
      index = next.index
      forwards = next.first
    }
    if (ring.length > 0) out.push(ring)
  }
  return out
}

/** The corners of a box as an outline to cut along: the inside on the left of every side. */
function boxOutline(box: Box): Clip {
  return [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY },
    { x: box.minX, y: box.maxY },
  ]
}

/**
 * A filled shape cut down to what lies inside every one of the outlines, as closed rings that paint the same
 * by the shape's own fill rule. A ring that is cut in two comes back as two; a hole that is cut open becomes a
 * bay in the outline around it; a hole the cuts do not reach stays a hole.
 */
function fillInOutlines(rings: readonly Ring[], rule: ArtElement['fillRule'], outlines: readonly Clip[], reading: Reading): Point[][] {
  // Every ring is asked of every other to find the holes, and every point is held against every side it is cut along.
  const sides = outlines.reduce((sum, outline) => sum + outline.length, 0)
  if (!afford(reading, ringsHeld(rings, CUT * sides))) return []
  const areas = toRegions(rings, rule)
  // A ring the fill rule makes neither an outline nor a hole of (it is painted on both sides) is cut by itself.
  const placed = new Set(areas.flatMap((area) => [area.outer, ...area.holes]))
  for (const ring of rings) if (ring.points.length >= 3 && !placed.has(ring.points)) areas.push({ outer: ring.points, holes: [] })
  const out: Point[][] = []
  for (const area of areas) {
    let cut: Point[][] = [area.outer, ...area.holes]
    for (const outline of outlines) {
      for (let i = 0; i < outline.length && cut.length > 0; i++) cut = cutByLine(cut, outline[i], outline[(i + 1) % outline.length])
    }
    // A point said twice in a row (a corner that was on a cut) is one point.
    const apart = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) > 1e-6
    const tidy = cut
      .map((ring) => ring.filter((p, i) => apart(p, ring[(i + ring.length - 1) % ring.length])))
      .filter((ring) => ring.length >= 3 && Math.abs(ringArea(ring)) > SPECK)
    // Outlines run the way the outline did and holes the other way, which is what the non-zero rule goes by.
    const turn = Math.sign(ringArea(area.outer)) || 1
    const facing = (ring: Point[], way: number) => (Math.sign(ringArea(ring)) === way ? ring : [...ring].reverse())
    // A cut can leave a ring in many pieces, and each of them is asked of every other.
    const pieces = tidy.map((points) => ({ points, closed: true }))
    if (!afford(reading, ringsHeld(pieces, 0))) return out
    for (const left of toRegions(pieces)) {
      out.push(facing(left.outer, turn), ...left.holes.map((hole) => facing(hole, -turn)))
    }
  }
  return out
}

/** A line cut down to the runs of it that lie inside a box (Liang–Barsky, one segment at a time). */
function clipLine(points: readonly Point[], closed: boolean, box: Box): Point[][] {
  const runs: Point[][] = []
  let run: Point[] = []
  const end = () => {
    if (run.length > 1) runs.push(run)
    run = []
  }
  const segments = closed ? points.length : points.length - 1
  for (let i = 0; i < segments; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    const dx = b.x - a.x
    const dy = b.y - a.y
    let from = 0
    let to = 1
    let visible = true
    for (const [p, q] of [
      [-dx, a.x - box.minX],
      [dx, box.maxX - a.x],
      [-dy, a.y - box.minY],
      [dy, box.maxY - a.y],
    ]) {
      if (p === 0) {
        if (q < 0) visible = false
      } else if (p < 0) from = Math.max(from, q / p)
      else to = Math.min(to, q / p)
    }
    if (!visible || from > to) {
      end()
      continue
    }
    if (run.length === 0 || from > 0) {
      end()
      run = [{ x: a.x + dx * from, y: a.y + dy * from }]
    }
    run.push({ x: a.x + dx * to, y: a.y + dy * to })
    if (to < 1) end()
  }
  end()
  return runs
}

/**
 * A cut run of an outline, with its middle marked when it is one straight stretch. Where an outline is cut, a
 * fill under it is usually cut along the same line, so both ends of the run lie on the very edge of that fill.
 * The relief stands a line on the highest surface under any of its corners, and a corner on an edge is under
 * nothing: the line would lie on the ground, inside the shape. Its middle is over the fill.
 */
function withMiddle(run: readonly Point[]): Point[] {
  if (run.length !== 2) return [...run]
  const [a, b] = run
  return [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b]
}

/** A line cut down to the runs of it that lie inside a clip outline (Cyrus–Beck, one segment at a time). */
function lineInOutline(points: readonly Point[], closed: boolean, outline: Clip): Point[][] {
  const runs: Point[][] = []
  let run: Point[] = []
  const end = () => {
    if (run.length > 1) runs.push(run)
    run = []
  }
  const segments = closed ? points.length : points.length - 1
  for (let i = 0; i < segments; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    let from = 0
    let to = 1
    for (let j = 0; j < outline.length && from <= to; j++) {
      const u = outline[j]
      const v = outline[(j + 1) % outline.length]
      const sa = sideOf(u, v, a)
      const sb = sideOf(u, v, b)
      if (sa < 0 && sb < 0) from = 2
      else if (sa < 0) from = Math.max(from, sa / (sa - sb))
      else if (sb < 0) to = Math.min(to, sa / (sa - sb))
    }
    if (from > to) {
      end()
      continue
    }
    if (run.length === 0 || from > 0) {
      end()
      run = [{ x: a.x + (b.x - a.x) * from, y: a.y + (b.y - a.y) * from }]
    }
    run.push({ x: a.x + (b.x - a.x) * to, y: a.y + (b.y - a.y) * to })
    if (to < 1) end()
  }
  end()
  return runs
}

/** True when the point is inside the outline, or outside it by no more than `slack`. */
function withinOutline(outline: Clip, p: Point, slack: number): boolean {
  return outline.every((a, i) => {
    const b = outline[(i + 1) % outline.length]
    return sideOf(a, b, p) >= -slack * Math.hypot(b.x - a.x, b.y - a.y)
  })
}

/**
 * The piece as its clip-paths leave it. Lying wholly inside them it is itself (a circle stays a circle).
 * Reaching outside, it is what is left of it, redrawn with straight sides: its fill cut along the outlines,
 * and its outline as the runs of it that are inside (a browser draws no outline along the cut either). Lying
 * wholly outside, it is nothing.
 *
 * `m` takes the picture's coordinates to the scale it is worked on, where curves are flattened finely enough;
 * `placed` keeps the corners of each clip at that scale, since many pieces are seen through one clip.
 */
function seenThroughClips(piece: Piece, m: Matrix, placed: Map<Clip, Clip>, reading: Reading): Piece[] {
  if (piece.clips.length === 0) return [piece]
  const free: Piece = { ...piece, clips: [] }
  const { tag, geometry } = place(piece.shape, multiply(m, piece.matrix), 3)
  const rings = flattenElement(tag, geometry)
  const points = pointsOf(rings)
  // A piece without a point is nothing to see, through any clip: no corner is gone to for it.
  if (points === 0) return []
  // Every point of the piece is held against every side of its clips, with a root for each: weighed as cutting it along them is.
  const corners = piece.clips.reduce((sum, clip) => sum + clip.length, 0)
  if (!afford(reading, held(points, CUT * corners))) return []
  const clips = piece.clips.map((clip) => kept(placed, clip, () => clip.map((p) => apply(m, p.x, p.y))))
  const inside = (ring: Ring) => ring.points.every((p) => clips.every((clip) => withinOutline(clip, p, 0.05)))
  if (rings.every(inside)) return [free]

  // Back from the working scale to the picture's coordinates: `m` is a scale and a move.
  const det = m[0] * m[3] - m[1] * m[2]
  const back: Matrix = [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det]
  const line = (points: readonly Point[], closed: boolean): Seg[] => [
    ...points.map((p, i): Seg => ({ c: i === 0 ? 'M' : 'L', x: p.x, y: p.y })),
    ...(closed ? [{ c: 'Z' } as Seg] : []),
  ]
  const parts: Piece[] = []
  if (piece.fill) {
    const cut = fillInOutlines(rings, piece.fillRule, clips, reading)
    if (cut.length > 0) {
      parts.push({ ...free, shape: { type: 'path', segs: cut.flatMap((points) => line(points, true)) }, matrix: back, stroke: null, strokeWidth: 0 })
    }
  }
  if (piece.stroke) {
    const segs = rings.flatMap((ring) => {
      // A ring the clips do not reach keeps its closed outline; one they cut is left as open runs.
      if (inside(ring)) return line(ring.points, ring.closed)
      let runs = [{ points: ring.points, closed: ring.closed }]
      for (const clip of clips) {
        runs = runs.flatMap((run) => lineInOutline(run.points, run.closed, clip).map((points) => ({ points, closed: false })))
      }
      return runs.flatMap((run) => line(withMiddle(run.points), false))
    })
    if (segs.length > 0) parts.push({ ...free, shape: { type: 'path', segs }, matrix: back, fill: null })
  }
  return parts
}

/**
 * The element cut off at the frame of the picture, as straight-sided path data ('' when nothing of it is left).
 * A browser shows nothing outside a picture's frame; a shape has no frame to hide things behind, so what
 * reaches outside has to go.
 */
function croppedPath(geometry: Geometry, fillRule: ArtElement['fillRule'] | null, frame: Box, reading: Reading): string {
  const point = (p: Point, i: number) => `${i === 0 ? 'M' : 'L'} ${fmt(p.x, 2 + reading.finer)} ${fmt(p.y, 2 + reading.finer)}`
  const rings = flattenElement(geometry.tag, geometry.geometry)
  const left = fillRule ? fillInOutlines(rings, fillRule, [boxOutline(frame)], reading) : rings.flatMap((ring) => clipLine(ring.points, ring.closed, frame)).map(withMiddle)
  // What is left is written out point by point, each paid for as a stretch of a piece is: unpaid, the element is left out.
  if (!afford(reading, left.reduce((sum, run) => sum + run.length, 0) * COST.line)) return ''
  return left.map((run) => `${run.map(point).join(' ')}${fillRule ? ' Z' : ''}`).join(' ')
}

/**
 * Keeps path data within what the format, and a document that stores it with every shape, can take, and answers
 * the elements that stay. Where the budget does not pay for a pass no further pass is made. A path that is
 * still longer than the format takes after the passes is left out, so that the rest of the picture stands, and
 * the reading says that the picture is not whole.
 */
function trim(elements: ArtElement[], reading: Reading): ArtElement[] {
  reading.work = Math.max(reading.work, COMPOSING_FLOOR)
  const paths = elements.filter((e) => e.tag === 'path')
  const original = new Map<ArtElement, Ring[]>()
  const redrawn = new Set<ArtElement>()
  /** False when the budget did not pay for the pass: the path stays as it stood. */
  const redraw = (e: ArtElement, tolerance: number): boolean => {
    const rings = kept(original, e, () => flattenElement('path', e.geometry))
    const d = simplifiedPath(rings, tolerance * reading.scale, reading)
    if (d === null) return false
    if (d !== '') e.geometry = { d }
    redrawn.add(e)
    return true
  }
  /** The passes, to the first one that the budget does not pay for. */
  const simplify = (): void => {
    for (const e of paths) {
      const segments = (e.geometry.d.match(/[LCQ]/g) ?? []).length
      if (e.geometry.d.length <= PATH_BUDGET.chars && segments <= PATH_BUDGET.segments) continue
      for (let tolerance = 0.2; tolerance < 12; tolerance *= 1.7) {
        if (!redraw(e, tolerance)) return
        if (e.geometry.d.length <= PATH_BUDGET.chars) break
      }
    }
    const total = () => elements.reduce((sum, e) => sum + Object.values(e.geometry).join('').length, 0)
    for (let tolerance = 0.3; total() > TOTAL_BUDGET && tolerance < 12; tolerance *= 1.7) {
      for (const e of paths) if (e.geometry.d.length > 1200 && !redraw(e, tolerance)) return
    }
  }
  simplify()
  const stay = elements.filter((e) => e.tag !== 'path' || e.geometry.d.length <= ART_LIMITS.pathData)
  if (stay.length < elements.length) reading.notes.add('complex')
  // Said of an outline that is in the picture: one that is left out was simplified for nobody to see.
  if (stay.some((e) => redrawn.has(e))) reading.notes.add('simplified')
  return stay
}

/**
 * Leaves the longest outlines out of the artwork until its text is no longer than the format takes, and has
 * the reading say that the picture is not whole: the strict parser would refuse all of a text that is too long.
 */
function fitText(artwork: Artwork, reading: Reading): void {
  const written = (elements: ArtElement[]): number => serializeArtwork({ ...artwork, elements }).length
  let length = written(artwork.elements)
  while (length > ART_LIMITS.text) {
    const longest = artwork.elements.reduce<ArtElement | null>((most, e) => (e.tag === 'path' && (!most || e.geometry.d.length > most.geometry.d.length) ? e : most), null)
    if (!longest) return
    artwork.elements = artwork.elements.filter((e) => e !== longest)
    length -= written([longest]) - written([])
    reading.notes.add('complex')
  }
}

/** Where a picture that was worked on at one scale comes to stand: the scale from there, the size of the artwork and the move. */
interface Laid {
  k: number
  width: number
  depth: number
  offsetX: number
  offsetY: number
}

/** What is drawn (`content`) fitted to the box of a shape, with a margin around it; null where it has no size. */
function inShapeBox(content: Box, margin: number): Laid | null {
  const longest = Math.max(content.maxX - content.minX, content.maxY - content.minY)
  if (!(longest > 0)) return null
  const k = (TARGET_SIDE - margin * 2) / longest
  const width = Math.max(MIN_SIDE, (content.maxX - content.minX) * k + margin * 2)
  const depth = Math.max(MIN_SIDE, (content.maxY - content.minY) * k + margin * 2)
  // Centred, which only matters when a side had to be padded up to the minimum.
  const offsetX = (width - (content.maxX - content.minX) * k) / 2 - content.minX * k
  const offsetY = (depth - (content.maxY - content.minY) * k) / 2 - content.minY * k
  return { k, width, depth, offsetX, offsetY }
}

/** The picture in its own frame and its own units, the frame's corner at 0 0. `seen` was worked on at the scale `s0`, from its own corner. */
function asItStands(frame: Box, seen: Box, s0: number): Laid {
  return { k: 1 / s0, width: frame.maxX - frame.minX, depth: frame.maxY - frame.minY, offsetX: seen.minX - frame.minX, offsetY: seen.minY - frame.minY }
}

/** Builds the artwork from the pieces that were read: the fit, the body, the heights, the plate under line art. */
function compose(reading: Reading, view: Box | null, root: SvgElement): Artwork | null {
  const { pieces, notes } = reading
  if (pieces.length === 0) return null
  // What the reading left of the budget, and never less than the floor: a file that was cut short still makes a picture.
  reading.work = Math.max(reading.work, COMPOSING_FLOOR)

  // A first, generous idea of where the picture is (control points bound their curves), to work at a sensible scale.
  let rough: Box | null = null
  /** Many pieces are seen through one clip: its box is worked out once. */
  const clipBoxes = new Map<Clip, Box | null>()
  for (const piece of pieces) {
    const points = definingPoints(piece.shape).map((p) => apply(piece.matrix, p.x, p.y))
    let box = boxOf(points, piece.stroke ? piece.strokeWidth / 2 : 0)
    // Seen through a clip-path, a piece reaches no further than the clip does.
    for (const clip of piece.clips) {
      const seenBox = kept(clipBoxes, clip, () => boxOf(clip))
      box = box && seenBox && intersection(box, seenBox)
    }
    rough = union(rough, box)
  }
  if (!rough) return null
  // What lies outside the file's own frame is not part of the picture, unless all of it does.
  const frame = view && intersection(rough, view) ? view : null
  if (reading.asSent && !frame) return null
  const seen = frame ? (intersection(rough, frame) as Box) : rough
  const span = Math.max(seen.maxX - seen.minX, seen.maxY - seen.minY)
  if (!(span > 0) || !Number.isFinite(span)) return null
  const s0 = TARGET_SIDE / span
  const first: Matrix = [s0, 0, 0, s0, -seen.minX * s0, -seen.minY * s0]
  const frame0: Box | null = frame && {
    minX: (frame.minX - seen.minX) * s0,
    minY: (frame.minY - seen.minY) * s0,
    maxX: (frame.maxX - seen.minX) * s0,
    maxY: (frame.maxY - seen.minY) * s0,
  }

  let placed: Placed[] = []
  const placedClips = new Map<Clip, Clip>()
  for (const piece of pieces) {
    for (const part of seenThroughClips(piece, first, placedClips, reading)) {
      const p = analyse(part, first, s0, reading)
      if (p && (!frame0 || touches(p.box, frame0))) placed.push(p)
    }
  }
  if (placed.length === 0) return null

  // The format takes a limited number of elements: the biggest stay, in their drawing order.
  const limit = (max: number) => {
    if (placed.length <= max) return
    const kept = new Set([...placed].sort((a, b) => b.weight - a.weight).slice(0, max))
    placed = placed.filter((p) => kept.has(p))
    notes.add('capped')
  }
  limit(ART_LIMITS.elements)

  // Line work with nothing filled under it would lie flat on the sheet: no shape at all. It gets a plate to
  // stand on, which also gives the shape a body to colour.
  const marks = placed.filter((p) => !p.piece.fill)
  const ink = marks.reduce((sum, p) => sum + p.weight, 0)
  const mass = placed.filter((p) => p.piece.fill).reduce((sum, p) => sum + p.weight, 0)
  const loose = unsupportedInk(
    marks,
    placed.filter((p) => p.piece.fill),
    frame0,
    reading,
  )
  const plate = !reading.asSent && marks.length > 0 && (mass === 0 || (loose > ink * 0.35 && loose > mass * 0.15))
  if (plate) {
    limit(ART_LIMITS.elements - 1)
    notes.add('plate')
  }

  let content: Box | null = null
  for (const p of placed) content = union(content, p.box)
  if (content && frame0) content = intersection(content, frame0) ?? content
  if (!content) return null
  const laid = reading.asSent && frame ? asItStands(frame, seen, s0) : inShapeBox(content, plate ? PLATE_MARGIN : 0)
  if (!laid) return null
  const { k, width, depth, offsetX, offsetY } = laid
  const fit = multiply([k, 0, 0, k, offsetX, offsetY], first)

  const filled = placed.filter((p) => p.piece.fill)
  // The letters of a word that says no raise are no parts: the parts are stacked as the file is without the word.
  const parts = filled.filter((p) => p.piece.word === null)
  const ownBody = filled.some((p) => p.piece.role === 'body')
  const ownRaise = placed.some((p) => p.piece.raise !== null)
  const largest = filled.reduce<Placed | null>((best, p) => (!best || p.weight > best.weight ? p : best), null)
  // The plate is one more level under everything else. Stacked deeper than the format can say, the picture is
  // left to its drawing order.
  let levels = ownRaise ? null : stackLevels(parts, reading)
  if (levels && plate) levels = levels.map((level) => level + 1)
  if (levels?.some((level) => level > ART_LIMITS.raise)) levels = null
  const wordRaise = wordRaises(filled, levels, plate ? 1 : 0, reading)

  const elements: ArtElement[] = []
  const letters = new Set<ArtElement>()
  if (plate) {
    // Dark lines read on a light plate and light lines on a dark one.
    const tone = ink > 0 ? marks.reduce((sum, p) => sum + luminance(p.piece.stroke as Color) * p.weight, 0) / ink : 0
    const radius = fmt(Math.min(width, depth) * 0.14, 2)
    elements.push({
      tag: 'rect',
      geometry: { x: '0', y: '0', width: fmt(width, 2), height: fmt(depth, 2), rx: radius, ry: radius },
      fill: tone > 0.6 ? PLATE.dark : PLATE.light,
      stroke: null,
      strokeWidth: 0,
      lineCap: 'round',
      lineJoin: 'round',
      fillRule: 'nonzero',
      opacity: 1,
      role: 'body',
      raise: levels ? 0 : null,
    })
  }
  // The file's own frame, where the picture ends, in the artwork's coordinates.
  const edge: Box | null = frame0 && {
    minX: frame0.minX * k + offsetX,
    minY: frame0.minY * k + offsetY,
    maxX: frame0.maxX * k + offsetX,
    maxY: frame0.maxY * k + offsetY,
  }
  for (const p of placed) {
    const { piece } = p
    let { tag, geometry } = place(piece.shape, multiply(fit, piece.matrix), 2 + reading.finer)
    // Judged by the geometry alone: an outline that straddles the frame by half its width is no reason to cut.
    const reach = edge && boxOf(p.rings.flatMap((r) => r.points))
    if (edge && reach) {
      const slack = 0.05 * reading.scale
      const out =
        reach.minX * k + offsetX < edge.minX - slack ||
        reach.minY * k + offsetY < edge.minY - slack ||
        reach.maxX * k + offsetX > edge.maxX + slack ||
        reach.maxY * k + offsetY > edge.maxY + slack
      if (out) {
        const d = croppedPath({ tag, geometry }, piece.fill ? piece.fillRule : null, edge, reading)
        if (d === '') continue
        tag = 'path'
        geometry = { d }
        notes.add('cropped')
      }
    }
    let role: ArtRole = piece.role ?? 'detail'
    // The body is what takes the shape's colour: the biggest filled mass, and whatever else is painted the same.
    if (!plate && !ownBody && largest && piece.fill && piece.fill === largest.piece.fill && (p === largest || piece.opacity >= 0.99)) role = 'body'
    if (plate && role === 'body') role = 'detail'
    let raise = piece.raise
    if (piece.word !== null) raise = wordRaise.get(piece.word) ?? null
    else if (piece.fill && levels) raise = levels[parts.indexOf(p)]
    const element: ArtElement = {
      tag,
      geometry,
      fill: piece.fill,
      stroke: piece.stroke,
      strokeWidth: piece.stroke ? clamp(Number((piece.strokeWidth * s0 * k).toFixed(2)), 0.1, 100) : 0,
      lineCap: piece.lineCap,
      lineJoin: piece.lineJoin,
      fillRule: piece.fillRule,
      opacity: piece.opacity,
      role,
      raise,
    }
    if (piece.stroke && piece.onCanvas) element.line = 'canvas'
    elements.push(element)
    if (piece.letter) letters.add(element)
  }
  const artwork: Artwork = {
    width: Number(width.toFixed(2 + reading.finer)),
    depth: Number(depth.toFixed(2 + reading.finer)),
    elements: trim(elements, reading),
    bodyFill: MID_COLOUR,
    label: root.getAttribute('data-label') === 'face' ? 'face' : 'below',
  }
  const height = Number.parseFloat(root.getAttribute('data-height') ?? '')
  if (Number.isFinite(height)) artwork.height = clamp(height, 1, 400)
  fitText(artwork, reading)
  // A plate that nothing stands on is no picture, and neither is nothing at all.
  if (artwork.elements.length === (plate ? 1 : 0)) return null
  // Said of a letter that is in the picture: words of which none is kept were drawn for nobody to see.
  if (artwork.elements.some((e) => letters.has(e))) notes.add('words')
  artwork.bodyFill = artwork.elements.find((e) => e.role === 'body' && e.fill)?.fill ?? MID_COLOUR
  return artwork
}

/* --------------------------------------------------------------- importing */

/**
 * True when the strict parser and SVG itself agree on how the picture is painted. They part ways on a few
 * things the format defines for itself (outlines end and join round unless they say otherwise, an open line is
 * never filled); a file that was not written for the format means what SVG says.
 */
function sameReading(artwork: Artwork, pieces: readonly Piece[]): boolean {
  if (artwork.elements.length !== pieces.length) return false
  // The format has no clipping: a piece seen through a clip-path is not what the strict parser read.
  if (pieces.some((p) => p.clips.length > 0)) return false
  return artwork.elements.every((e, i) => {
    const p = pieces[i]
    if (e.fill !== p.fill || e.stroke !== p.stroke || Math.abs(e.opacity - p.opacity) > 0.011) return false
    if (e.fill && e.tag === 'path' && e.fillRule !== p.fillRule) return false
    if (!e.stroke || e.tag === 'circle' || e.tag === 'ellipse') return true
    // A closed outline has no ends to cap.
    const capped = e.tag === 'rect' || e.tag === 'polygon' || e.lineCap === p.lineCap
    return capped && e.lineJoin === p.lineJoin
  })
}

export interface Imported {
  svg: string
  /** Everything that was left out or changed, in plain words. */
  problems: string[]
  /** The problems that mean part of the picture is missing. */
  losses: string[]
}

/**
 * Why a picture came to nothing: it holds nothing a shape is made of, or more than is read of one picture, or
 * an element that says more than the reader goes through, or a text that no parser is handed, or a text that
 * is no XML and that the reader cannot mend.
 */
export type Unread = 'empty' | 'too-big' | 'not-xml' | 'over-full' | TextBound

/** A picture as a road reads its words, and what a person is told of them. */
export interface WordsRead {
  text: string
  /** Whether the road read the words of the picture: a person is then told what became of them. */
  told: boolean
  /** Why an element was left out or what of it was not drawn, a fixed sentence each. */
  reasons: string[]
  /** The paths that were laid for the words that say no raise, by their path data: which word each is of. */
  unraised: ReadonlyMap<string, number>
  /** The path data of every letter that was laid. */
  letters: ReadonlySet<string>
}

/** The picture as it came: its `<text>` elements are left to the walk, which leaves them out and says so. */
export function wordsLeft(text: string): WordsRead {
  return { text, told: false, reasons: [], unraised: new Map(), letters: new Set() }
}

/** Reads a picture and writes it in the format. `hands` is null where there is nobody to read XML: a picture is then taken only as the format has it. */
export function readSvg(svgText: string, wordsRead: (text: string) => WordsRead, hands: SvgHands | null): Imported | Unread {
  if (typeof svgText !== 'string') return 'empty'
  if (svgText.length > MAX_SOURCE) return 'too-big'
  const asItCame = svgText.replace(/^\uFEFF/, '')
  // Asked of the file as it came: a picture with a word was never one written for the format.
  const ready = alreadyArtwork(asItCame)
  const asItIs = (artwork: Artwork): Imported => ({ svg: serializeArtwork(artwork), problems: [], losses: [] })
  // A file written for the format means what the format says. So does any clean file when there is no DOM to
  // read it a second way with.
  if (ready && (ready.authored || hands === null)) return asItIs(ready.artwork)

  // Counted as it came, before any road reads its words: what the count refuses, no road makes a shape of.
  const broken = brokenBound(asItCame)
  if (broken) return broken
  if (hands === null) return 'empty'
  const laid = wordsRead(asItCame)
  const walked = laid.text !== asItCame
  // Counted before a parser is handed it: what a parser builds of a text is the browser's own work.
  const written = (walked ? brokenBound(laid.text) : null) ?? treeOfFile(laid.text, hands)
  // What the reader of words wrote is no picture: the file is read once more as it came, its words left out.
  const unwritten = walked && typeof written === 'string'
  const words = unwritten ? wordsLeft(asItCame) : laid
  const tree = unwritten ? treeOfFile(asItCame, hands) : written
  if (typeof tree === 'string') return ready ? asItIs(ready.artwork) : tree
  const drawn = drawnOf(tree, words, hands, ready ? (pieces) => sameReading(ready.artwork, pieces) : undefined)
  if (drawn === 'over-full') return drawn
  if (drawn === 'as-it-is') return asItIs((ready as { artwork: Artwork }).artwork)
  const { artwork, notes } = drawn
  // Nothing is left to make a shape of: because the reading stopped short, or because there never was.
  if (!artwork) return notes.has('complex') ? 'too-big' : 'empty'
  // What became of the words that a road read: drawn where a letter stands in the shape that is kept, else left out.
  const ofWords: NoteKind | null = words.told ? (notes.has('words') ? 'words' : 'text') : null
  if (ofWords) notes.add(ofWords)
  const kinds = kindsOf(notes)
  // What the reader of words said of single elements follows the note of the words.
  const told = (said: readonly NoteKind[]): string[] => said.flatMap((kind) => (kind === ofWords ? [NOTES[kind], ...words.reasons] : [NOTES[kind]]))
  return {
    svg: serializeArtwork(artwork),
    problems: told(kinds),
    losses: told(kinds.filter((kind) => LOSSES.includes(kind))),
  }
}

/** Why a picture was not read at all, each as the end of a sentence about it. */
export const UNREAD_SAYS: Readonly<Record<Exclude<Unread, 'empty' | 'too-big'>, string>> = {
  ...BOUND_BROKEN,
  'not-xml': 'it is not well-formed XML',
  'over-full': `one of its elements has more than ${MOST_ATTRIBUTES} attributes`,
}

/** The kinds of notes of a reading in the order they are said. */
const kindsOf = (notes: ReadonlySet<NoteKind>): NoteKind[] => (Object.keys(NOTES) as NoteKind[]).filter((kind) => notes.has(kind))

/** What a reading of a picture came to: the artwork as the strict parser reads it back, null where nothing can be drawn. */
interface Drawn {
  artwork: Artwork | null
  notes: Set<NoteKind>
  /** The steps it drew on the budget. */
  spent: number
}

/**
 * The one reading of a picture that a parser took: what it says of its rules and its names, the walk, and the
 * artwork that is made of what the walk found. `whole` is asked, once the walk is done, whether the picture stands
 * as it came; `asSent` keeps its own frame and gives it no plate.
 */
function drawnOf(tree: SvgTree, words: WordsRead, hands: SvgHands, whole?: (pieces: readonly Piece[]) => boolean, asSent = false): Drawn | 'over-full' | 'as-it-is' {
  const { root } = tree
  const notes = new Set<NoteKind>()
  const met = tree.elements
  // Asked of every element before anything goes through what it says. A picture with one that says too much is
  // refused whole: nothing of it is read, so nothing is drawn of half a group, a clip path or a gradient.
  if (met.some((el) => tooMany(el.attributes))) return 'over-full'
  // Belt and braces: none of this could run in a detached document, and none of it is ever copied, but a file
  // that carries it should be seen to have lost it. What could run or load something is passed over with all
  // that stands in it, and stays in the document: taking a node out is the document's work, which nothing counts.
  // This loop goes to every element of the document, the passed ones too, and draws nothing on the budget: the
  // count of the text, which the XML parser built the document of, bounds it.
  const passed = new Set<SvgElement>()
  const sheets: string[] = []
  const ids = new Map<string, SvgElement>()
  for (const el of met) {
    const tag = tagOf(el)
    const within = el.parentElement
    if (UNSAFE.has(tag) || (within !== null && passed.has(within))) {
      notes.add('scripts')
      passed.add(el)
      continue
    }
    if (saidBy(el).some(([name, value]) => /^on/i.test(name) || /^\s*javascript:/i.test(value))) notes.add('scripts')
    if (tag === 'style') sheets.push(ownText(el))
    const id = el.getAttribute('id')
    if (id && !ids.has(id)) ids.set(id, el)
  }

  const view = viewOf(root)
  const vw = view ? view.maxX - view.minX : 100
  const vh = view ? view.maxY - view.minY : 100
  const reading: Reading = {
    root,
    rules: [],
    ids,
    passed,
    viewport: { width: vw, height: vh, diagonal: Math.hypot(vw, vh) / Math.SQRT2 },
    words: words.unraised,
    letters: words.letters,
    pieces: [],
    notes,
    asSent,
    scale: asSent ? Math.max(vw, vh) / TARGET_SIDE : 1,
    finer: asSent && Math.max(vw, vh) < FEW_UNITS ? 1 : 0,
    colour: hands.colour,
    work: WORK_BUDGET,
    spent: 0,
    kept: {
      declared: new Map(),
      said: new Map(),
      outlines: new Map(),
      frames: new Map(),
      clips: new Map(),
      gradients: new Map(),
      stops: new Map(),
      paints: new Map(),
      colours: new Map(),
      standings: null,
      classes: new Map(),
      attributes: new Map(),
    },
  }
  // Reading a selector draws on the budget, so the sheets are read once there is one.
  for (const css of sheets) parseStyleSheet(css, reading)
  walk(root, { matrix: IDENTITY, style: INITIAL, opacity: 1, depth: 0, nested: 0, clips: [] }, reading)
  if (whole?.(reading.pieces)) return 'as-it-is'

  const artwork = compose(reading, view, root)
  // The last word belongs to the strict parser: what it reads back is what a shape will be made of.
  return { artwork: artwork && parseArtwork(serializeArtwork(artwork)).artwork, notes, spent: reading.spent }
}

/** The frame that a picture says: its viewBox, else its width and height; null where it says neither, or a share of a page. */
function viewOf(root: SvgElement): Box | null {
  const box = viewBoxOf(root)
  if (box) return { minX: box.x, minY: box.y, maxX: box.x + box.width, maxY: box.y + box.height }
  const said = ['width', 'height'].map((name) => root.getAttribute(name) ?? '%')
  if (said.some((side) => side.includes('%'))) return null
  const [width, height] = said.map((side) => length(side, 0))
  return width > 0 && height > 0 ? { minX: 0, minY: 0, maxX: width, maxY: height } : null
}

/* ------------------------------------------------------- a picture that is sent */

/** Elements by which a picture says what the format has no word for, wherever they stand. */
const OF_SVG = new Set(['use', 'style', 'symbol', 'clippath', 'mask', 'pattern', 'marker'])

/** What a group or a shape says that the format has no word for, with the values by which it says nothing. */
const SAID_IN_SVG: Readonly<Record<string, readonly string[]>> = {
  transform: [],
  'clip-path': ['none'],
  display: ['inline', 'block'],
  visibility: ['visible'],
  'fill-opacity': ['1'],
  'stroke-opacity': ['1'],
}

/** What passes from a group to a shape in it that does not say it itself. */
const HANDED_DOWN = new Set(['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule'])

/** The measures of a shape: plain numbers in the format, and lengths with a unit or a percent sign in SVG. */
const MEASURES = new Set(['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2'])
const PLAIN_MEASURE = /^[-+.\d eE]*$/

const NOTHING_HANDED: ReadonlySet<string> = new Set()

/** A colour as the format takes it: six or three hex digits, none, or a name of the picture's own. */
const isColourOfFormat = (value: string): boolean => sixDigits(value) !== null || /^(?:none|transparent|url\()/i.test(value)

/**
 * Whether a picture says something that SVG draws and the artwork format has no word for: the colour or the turn of a
 * group or of the picture itself, a style, a copy, a clip, a colour by its name, a measure with a unit. Only such a
 * picture is read as SVG; any other is what the format reads in it. A group that says nothing a shape in it takes
 * is no such saying. Every element is asked once.
 */
function saysMoreThanTheFormat({ root, elements }: SvgTree): boolean {
  const handed = new Map<SvgElement, ReadonlySet<string>>()
  for (const el of elements) {
    const tag = tagOf(el)
    if (OF_SVG.has(tag) || (tag === 'svg' && el !== root)) return true
    const group = el === root || GROUPS.has(tag)
    const drawn = DRAWABLE.has(tag)
    const stop = tag === 'stop'
    const above = (el.parentElement && handed.get(el.parentElement)) ?? NOTHING_HANDED
    handed.set(el, above)
    if (!group && !drawn && !stop) continue
    const own = new Map<string, string>()
    for (const [name, said] of saidBy(el)) {
      const value = said.trim()
      if (value !== '' && !inherits(value)) own.set(name.toLowerCase(), value)
    }
    for (const [name, value] of own) {
      if (name === 'style' && parseDeclarations(value).length > 0) return true
      if (stop) {
        if (name === 'stop-color' && !isColourOfFormat(value)) return true
        continue
      }
      if (Object.hasOwn(SAID_IN_SVG, name) && !SAID_IN_SVG[name].includes(value)) return true
      if (group && name === 'opacity' && value !== '1') return true
      if (drawn && (name === 'fill' || name === 'stroke') && !isColourOfFormat(value)) return true
      if (drawn && MEASURES.has(name) && !PLAIN_MEASURE.test(value)) return true
    }
    if (group && [...own.keys()].some((name) => HANDED_DOWN.has(name))) handed.set(el, new Set([...above, ...[...own.keys()].filter((name) => HANDED_DOWN.has(name))]))
    // How a line is drawn matters to a shape with a line.
    const line = !/^(?:none|transparent)$/i.test(own.get('stroke') ?? 'none')
    if (drawn) for (const name of above) if (!own.has(name) && (line || !name.startsWith('stroke-'))) return true
  }
  return false
}

/**
 * The steps that all the pictures of one batch may draw together: what two of the fullest draw, some thousands of icons,
 * or 16 million letters that are looked at and no more. A picture begins while some are left, and is then read as if it
 * were alone.
 */
const WORK_OF_BATCH = 2 * WORK_BUDGET

/** What is left of the steps of a batch. */
export interface SvgWork {
  left: number
}
export const svgWorkOfBatch = (): SvgWork => ({ left: WORK_OF_BATCH })

/** A sent picture that was read as SVG: in the format, what was left out or changed, and the words as the reading took them. Or why it came to nothing. */
export type SentSvg = { svg: string; problems: string[]; words: WordsRead } | { unread: Unread | 'spent'; problems: string[] }

/**
 * Reads the picture that an operation sends as SVG, where it says something that the artwork format has no word for;
 * null where the format says all there is to say of it. The picture keeps its frame and its units: its viewBox is the
 * size its sender gave it. It gets no plate, as no sent picture does. `work` is what is left of the batch: every text
 * draws on it for its letters before it is looked at, whatever comes of the look.
 */
export function readSentSvg(sent: string, wordsRead: (text: string) => WordsRead, hands: SvgHands, work: SvgWork): SentSvg | null {
  if (work.left <= 0) return { unread: 'spent', problems: [] }
  const text = sent.replace(/^\uFEFF/, '')
  work.left -= Math.ceil(text.length / LETTERS_A_STEP)
  const tree = brokenBound(text) ?? treeOfFile(text, hands)
  if (typeof tree === 'string') return { unread: tree, problems: [] }
  if (!saysMoreThanTheFormat(tree)) return null
  // A frame that no artwork has is the format's to refuse, in its own words.
  const view = viewOf(tree.root)
  const sides = view ? [view.maxX - view.minX, view.maxY - view.minY] : []
  if (sides.length === 0 || sides.some((side) => side < ART_LIMITS.minSize || side > ART_LIMITS.maxSize)) return null
  const laid = wordsRead(text)
  const written = laid.text === text ? tree : (brokenBound(laid.text) ?? treeOfFile(laid.text, hands))
  // What the reader of words wrote is no picture: the picture is read as it came, its words left out.
  const words = typeof written === 'string' ? wordsLeft(text) : laid
  const drawn = drawnOf(typeof written === 'string' ? tree : written, words, hands, undefined, true)
  work.left -= Math.ceil(laid.text.length / LETTERS_A_STEP)
  if (typeof drawn === 'string') return { unread: 'over-full', problems: [] }
  work.left -= drawn.spent
  // Whoever laid the words says what became of them.
  if (words === laid) drawn.notes.delete('words')
  const problems = kindsOf(drawn.notes).map((kind) => NOTES[kind])
  if (!drawn.artwork) return { unread: drawn.notes.has('complex') ? 'too-big' : 'empty', problems }
  return { svg: serializeArtwork(drawn.artwork), problems, words }
}
