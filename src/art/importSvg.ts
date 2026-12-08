import { shortcutLabel } from '../commands/registry'
import { saidName, shapeNameOf } from '../drop/words'
import type { NewNodeInput } from '../model/defaults'
import { snap } from '../model/geometry'
import { layerById, layerElevation } from '../model/layers'
import type { Color } from '../model/types'
import { stagePoint } from '../scene/bridge'
import { offerAsPicture } from '../scene/overlay/asPicture'
import { landingSpot } from '../scene/overlay/landing'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { flattenElement, pointInRing, ringArea, toRegions } from './flatten'
import type { Point, Ring } from './flatten'
import { mendXml } from './mendXml'
import { ART_LIMITS, parseArtwork, serializeArtwork, without } from './parse'
import type { ArtElement, ArtRole, ArtTag, Artwork } from './parse'
import { classNames, LETTERS_A_STEP, MOST, readSelectors, selects, standings } from './selectors'
import { notRead, notReadBecause } from './imageText'
import { brokenBound, TEXT_BOUNDS, type TextBound } from './textCount'
import type { Asked, Selector, Standing } from './selectors'

/**
 * Bring your own picture: any SVG file (an icon, a logo, a drawing) becomes artwork a shape can be made of.
 *
 * The artwork format (parse.ts) is a strict, flat subset of SVG. Files from drawing tools are nothing like it:
 * they nest groups with transforms, style things through classes, reuse parts with <use>, paint with gradients.
 * `importSvgArtwork` reads such a file and writes the same picture in the format: every drawable element with
 * its transforms applied and its colours resolved, fitted to a shape-sized box, with the biggest filled mass
 * marked as the body (the part that takes the shape's colour) and the heights of the relief worked out from
 * what lies on what.
 *
 * SAFETY. The file is foreign and may be hostile. Its text is counted (`textCount.ts`), then parsed by the
 * browser's XML parser, and by no other, into a detached, inert document (nothing in it runs or loads) and never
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
/** Artwork that is already in the format keeps its size when it is shape-sized; icons and posters are refitted. */
const KEEP_SIZE = { min: 48, max: 480 }
/** Room left around line art that is put on a plate. */
const PLATE_MARGIN = 13
/** Source text longer than this is not read. */
const MAX_SOURCE = 5_000_000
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
const MOST_ATTRIBUTES = 256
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
type Matrix = readonly [number, number, number, number, number, number]

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** The transform that applies `n` first and `m` after it. */
function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}

function apply(m: Matrix, x: number, y: number): Point {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }
}

/** How much a transform scales lengths, on average. */
function scaleOf(m: Matrix): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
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

const NAMED =
  'aliceblue:f0f8ff,antiquewhite:faebd7,aqua:00ffff,aquamarine:7fffd4,azure:f0ffff,beige:f5f5dc,bisque:ffe4c4,black:000000,' +
  'blanchedalmond:ffebcd,blue:0000ff,blueviolet:8a2be2,brown:a52a2a,burlywood:deb887,cadetblue:5f9ea0,chartreuse:7fff00,' +
  'chocolate:d2691e,coral:ff7f50,cornflowerblue:6495ed,cornsilk:fff8dc,crimson:dc143c,cyan:00ffff,darkblue:00008b,' +
  'darkcyan:008b8b,darkgoldenrod:b8860b,darkgray:a9a9a9,darkgreen:006400,darkgrey:a9a9a9,darkkhaki:bdb76b,' +
  'darkmagenta:8b008b,darkolivegreen:556b2f,darkorange:ff8c00,darkorchid:9932cc,darkred:8b0000,darksalmon:e9967a,' +
  'darkseagreen:8fbc8f,darkslateblue:483d8b,darkslategray:2f4f4f,darkslategrey:2f4f4f,darkturquoise:00ced1,' +
  'darkviolet:9400d3,deeppink:ff1493,deepskyblue:00bfff,dimgray:696969,dimgrey:696969,dodgerblue:1e90ff,' +
  'firebrick:b22222,floralwhite:fffaf0,forestgreen:228b22,fuchsia:ff00ff,gainsboro:dcdcdc,ghostwhite:f8f8ff,gold:ffd700,' +
  'goldenrod:daa520,gray:808080,green:008000,greenyellow:adff2f,grey:808080,honeydew:f0fff0,hotpink:ff69b4,' +
  'indianred:cd5c5c,indigo:4b0082,ivory:fffff0,khaki:f0e68c,lavender:e6e6fa,lavenderblush:fff0f5,lawngreen:7cfc00,' +
  'lemonchiffon:fffacd,lightblue:add8e6,lightcoral:f08080,lightcyan:e0ffff,lightgoldenrodyellow:fafad2,lightgray:d3d3d3,' +
  'lightgreen:90ee90,lightgrey:d3d3d3,lightpink:ffb6c1,lightsalmon:ffa07a,lightseagreen:20b2aa,lightskyblue:87cefa,' +
  'lightslategray:778899,lightslategrey:778899,lightsteelblue:b0c4de,lightyellow:ffffe0,lime:00ff00,limegreen:32cd32,' +
  'linen:faf0e6,magenta:ff00ff,maroon:800000,mediumaquamarine:66cdaa,mediumblue:0000cd,mediumorchid:ba55d3,' +
  'mediumpurple:9370db,mediumseagreen:3cb371,mediumslateblue:7b68ee,mediumspringgreen:00fa9a,mediumturquoise:48d1cc,' +
  'mediumvioletred:c71585,midnightblue:191970,mintcream:f5fffa,mistyrose:ffe4e1,moccasin:ffe4b5,navajowhite:ffdead,' +
  'navy:000080,oldlace:fdf5e6,olive:808000,olivedrab:6b8e23,orange:ffa500,orangered:ff4500,orchid:da70d6,' +
  'palegoldenrod:eee8aa,palegreen:98fb98,paleturquoise:afeeee,palevioletred:db7093,papayawhip:ffefd5,peachpuff:ffdab9,' +
  'peru:cd853f,pink:ffc0cb,plum:dda0dd,powderblue:b0e0e6,purple:800080,rebeccapurple:663399,red:ff0000,rosybrown:bc8f8f,' +
  'royalblue:4169e1,saddlebrown:8b4513,salmon:fa8072,sandybrown:f4a460,seagreen:2e8b57,seashell:fff5ee,sienna:a0522d,' +
  'silver:c0c0c0,skyblue:87ceeb,slateblue:6a5acd,slategray:708090,slategrey:708090,snow:fffafa,springgreen:00ff7f,' +
  'steelblue:4682b4,tan:d2b48c,teal:008080,thistle:d8bfd8,tomato:ff6347,turquoise:40e0d0,violet:ee82ee,wheat:f5deb3,' +
  'white:ffffff,whitesmoke:f5f5f5,yellow:ffff00,yellowgreen:9acd32'

let namedColours: Map<string, string> | null = null

function named(name: string): string | undefined {
  namedColours ??= new Map(NAMED.split(',').map((entry) => entry.split(':') as [string, string]))
  return namedColours.get(name)
}

interface Paint {
  /** `#rrggbb` */
  color: Color
  /** 0..1 */
  alpha: number
}

function hex2(v: number): string {
  return Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')
}

function rgb(r: number, g: number, b: number, alpha = 1): Paint {
  return { color: `#${hex2(r)}${hex2(g)}${hex2(b)}`, alpha: clamp(alpha, 0, 1) }
}

/** An opacity as CSS writes it: a number or a percentage. */
function alphaValue(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback
  const n = Number.parseFloat(value)
  if (!Number.isFinite(n)) return fallback
  return clamp(value.trim().endsWith('%') ? n / 100 : n, 0, 1)
}

function hsl(h: number, s: number, l: number, alpha: number): Paint {
  const hue = (((h % 360) + 360) % 360) / 60
  const chroma = (1 - Math.abs(2 * l - 1)) * s
  const x = chroma * (1 - Math.abs((hue % 2) - 1))
  const [r, g, b] = hue < 1 ? [chroma, x, 0] : hue < 2 ? [x, chroma, 0] : hue < 3 ? [0, chroma, x] : hue < 4 ? [0, x, chroma] : hue < 5 ? [x, 0, chroma] : [chroma, 0, x]
  const m = l - chroma / 2
  return rgb((r + m) * 255, (g + m) * 255, (b + m) * 255, alpha)
}

let canvasProbe: CanvasRenderingContext2D | null | undefined

/**
 * What the browser makes of a colour this file does not read itself (lab(), oklch(), color-mix()…): it is asked
 * to paint one pixel with it, and the pixel is read back. Null outside a browser, or when it is no colour at all.
 */
function browserColour(value: string): Paint | null {
  if (canvasProbe === undefined) {
    canvasProbe = null
    try {
      // jsdom has a canvas element that cannot draw, and says so loudly.
      if (typeof document !== 'undefined' && !/jsdom/i.test(globalThis.navigator?.userAgent ?? 'jsdom')) {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1
        canvasProbe = canvas.getContext('2d', { willReadFrequently: true })
      }
    } catch {
      canvasProbe = null
    }
  }
  const probe = canvasProbe
  if (!probe) return null
  try {
    // An invalid value leaves the previous one in place, so ask twice with different ones.
    probe.fillStyle = '#000000'
    probe.fillStyle = value
    const first = probe.fillStyle
    probe.fillStyle = '#ffffff'
    probe.fillStyle = value
    if (typeof first !== 'string' || probe.fillStyle !== first) return null
    probe.clearRect(0, 0, 1, 1)
    probe.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data
    return rgb(r, g, b, a / 255)
  } catch {
    return null
  }
}

/** A CSS colour as `#rrggbb` plus alpha, or null when it is not a colour this importer can read. */
export function parseCssColour(value: string, viaBrowser = true): Paint | null {
  const v = value.trim().toLowerCase()
  if (v === 'transparent') return { color: '#000000', alpha: 0 }
  const hex = /^#([0-9a-f]{3,8})$/.exec(v)
  if (hex) {
    const h = hex[1]
    if (h.length === 3 || h.length === 4) {
      const [r, g, b, a] = [...h].map((ch) => Number.parseInt(ch + ch, 16))
      return rgb(r, g, b, a === undefined ? 1 : a / 255)
    }
    if (h.length === 6 || h.length === 8) {
      const a = h.length === 8 ? Number.parseInt(h.slice(6), 16) / 255 : 1
      return rgb(Number.parseInt(h.slice(0, 2), 16), Number.parseInt(h.slice(2, 4), 16), Number.parseInt(h.slice(4, 6), 16), a)
    }
    return null
  }
  const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(v)
  if (fn) {
    const parts = fn[2].split(/[\s,/]+/).filter(Boolean)
    if (parts.length < 3) return null
    const alpha = alphaValue(parts[3], 1)
    if (fn[1].startsWith('rgb')) {
      const channel = (part: string) => (part.endsWith('%') ? (Number.parseFloat(part) / 100) * 255 : Number.parseFloat(part))
      const [r, g, b] = parts.slice(0, 3).map(channel)
      return [r, g, b].every(Number.isFinite) ? rgb(r, g, b, alpha) : null
    }
    const h = Number.parseFloat(parts[0]) * (parts[0].endsWith('turn') ? 360 : parts[0].endsWith('rad') ? 180 / Math.PI : 1)
    const s = Number.parseFloat(parts[1]) / 100
    const l = Number.parseFloat(parts[2]) / 100
    return [h, s, l].every(Number.isFinite) ? hsl(h, clamp(s, 0, 1), clamp(l, 0, 1), alpha) : null
  }
  const name = named(v)
  if (name) return { color: `#${name}`, alpha: 1 }
  return viaBrowser ? browserColour(value) : null
}

function luminance(color: Color): number {
  const channel = (i: number) => Number.parseInt(color.slice(i, i + 2), 16) / 255
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/* ------------------------------------------------------------------- paths */

/** Path data reduced to absolute moves, lines and Bézier curves: all of which stay what they are under any affine transform. */
type Seg =
  | { c: 'M' | 'L'; x: number; y: number }
  | { c: 'Q'; x1: number; y1: number; x: number; y: number }
  | { c: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { c: 'Z' }

/** An elliptical arc as cubic curves (a quarter turn or less each), ending exactly on (x, y). */
function arcToCubics(x0: number, y0: number, rx: number, ry: number, rotation: number, large: boolean, sweep: boolean, x: number, y: number): Seg[] {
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
function ownText(el: Element): string {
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
function standingOf(el: Element, reading: Reading): Standing | undefined {
  if (reading.kept.standings === null) {
    reading.kept.standings = standings(reading.root, reading.passed)
    afford(reading, Math.floor(reading.kept.standings.size / LETTERS_A_STEP))
  }
  return reading.kept.standings.get(el)
}

/** True for more attributes than the reader goes through. Only their number is asked, which costs nothing. */
const tooMany = (said: NamedNodeMap): boolean => said.length > MOST_ATTRIBUTES

/**
 * All that the element says, as pairs of a name and a value. Asked by its names: an engine that is taken
 * through the list by its places builds a node for each attribute, at several times the cost.
 */
const saidBy = (el: Element): [string, string][] => el.getAttributeNames().map((name) => [name, el.getAttribute(name) ?? ''])

const NO_CLASSES: ReadonlySet<string> = new Set()

/** The element's classes, split once: the split draws on the budget by the letters it goes through. */
function classesOf(el: Element, reading: Reading): ReadonlySet<string> {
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
function attributesOf(el: Element, reading: Reading): ReadonlyMap<string, string> {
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
function declared(el: Element, reading: Reading): ReadonlyMap<string, string> {
  return kept(reading.kept.declared, el, () => cascade(el, reading))
}

/** The sayings about an element, each laid over the ones it overrules: the last one laid for a property stands. */
function cascade(el: Element, reading: Reading): Map<string, string> {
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
type NoteKind = 'scripts' | 'text' | 'images' | 'gradients' | 'clipping' | 'external' | 'colour' | 'styles' | 'complex' | 'capped' | 'cropped' | 'simplified' | 'plate'

const NOTES: Record<NoteKind, string> = {
  scripts: 'Scripts and embedded web content were removed.',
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
  plate: 'The picture is line art, so it was put on a plate that takes the shape colour.',
}

/** The notes worth telling the person who dropped the file: parts of the picture that are simply gone. */
const LOSSES: readonly NoteKind[] = ['text', 'images', 'gradients', 'external', 'styles', 'complex', 'capped']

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
  root: Element
  rules: Rule[]
  ids: Map<string, Element>
  /** What could run or load something, and all that stands in it: passed over wherever the reading comes to it. */
  passed: ReadonlySet<Element>
  viewport: Viewport
  pieces: Piece[]
  notes: Set<NoteKind>
  /** Steps of the budget still to draw; below zero once more was asked for than was left. */
  work: number
  kept: Kept
}

/** What is read once and kept for the rest of a reading, so that a copy made with <use> reads nothing again. */
interface Kept {
  declared: Map<Element, Map<string, string>>
  said: Map<Element, Said>
  outlines: Map<Element, Outline | null>
  frames: Map<Element, Frame>
  clips: Map<Element, ClipSource | null>
  gradients: Map<Element, Paint | null>
  stops: Map<Element, Stop>
  /** By the value of the fill or stroke. */
  paints: Map<string, Painted>
  /** By the value of `color`: the colour that `currentColor` stands for. */
  colours: Map<string, Paint | undefined>
  /** Made when the first selector asks where an element stands: most pictures have none that does. */
  standings: Map<Element, Standing> | null
  classes: Map<Element, ReadonlySet<string>>
  /** For the elements that a selector asked for an id or an attribute. */
  attributes: Map<Element, ReadonlyMap<string, string>>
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
    reading.work = -1
    reading.notes.add('complex')
    return false
  }
  reading.work -= steps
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
function tagOf(el: Element): string {
  return el.localName.length > LONGEST_TAG ? '' : el.localName.toLowerCase()
}

function viewBoxOf(el: Element): { x: number; y: number; width: number; height: number } | null {
  const v = numbers(el.getAttribute('viewBox') ?? el.getAttribute('viewbox') ?? '')
  return v.length === 4 && v.every(Number.isFinite) && v[2] > 0 && v[3] > 0 ? { x: v[0], y: v[1], width: v[2], height: v[3] } : null
}

function hrefOf(el: Element): string {
  return (el.getAttribute('href') ?? el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? el.getAttribute('xlink:href') ?? '').trim()
}

/** The transform that fits a viewBox into a width × height area, centred, keeping its proportions. */
function fitViewBox(box: { x: number; y: number; width: number; height: number }, width: number, height: number): Matrix {
  const s = Math.min(width / box.width, height / box.height)
  return [s, 0, 0, s, (width - box.width * s) / 2 - box.x * s, (height - box.height * s) / 2 - box.y * s]
}

function shapeOf(el: Element, tag: string, view: Viewport): Shape | null {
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

function stopOf(stop: Element, reading: Reading): Stop {
  return kept(reading.kept.stops, stop, () => {
    const own = declared(stop, reading)
    const raw = stop.getAttribute('offset') ?? '0'
    const paint = parseCssColour(own.get('stop-color') ?? 'black') ?? { color: '#000000', alpha: 1 }
    return {
      offset: raw.trim().endsWith('%') ? Number.parseFloat(raw) / 100 : Number.parseFloat(raw) || 0,
      color: paint.color,
      alpha: paint.alpha * alphaValue(own.get('stop-opacity'), 1),
    }
  })
}

/** The colour of a gradient at its middle: a colour that really is in it, which a first stop often is not. */
function gradientColour(gradient: Element, reading: Reading, hops = 0): Paint | null {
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
  const after = read.findIndex((s) => s.offset >= 0.5)
  if (after <= 0) {
    const only = after === 0 ? read[0] : read[read.length - 1]
    return { color: only.color, alpha: only.alpha }
  }
  const a = read[after - 1]
  const b = read[after]
  const t = b.offset > a.offset ? (0.5 - a.offset) / (b.offset - a.offset) : 0
  const channel = (i: number) => {
    const from = Number.parseInt(a.color.slice(i, i + 2), 16)
    const to = Number.parseInt(b.color.slice(i, i + 2), 16)
    return from + (to - from) * t
  }
  return rgb(channel(1), channel(3), channel(5), a.alpha + (b.alpha - a.alpha) * t)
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
  return parseCssColour(v) ?? undefined
}

/**
 * A fill or stroke value as one flat colour, or null for no paint. A value is read once, and so is a colour that
 * `currentColor` stands for: every copy is painted alike, and a value is not read again for each colour.
 */
function resolvePaint(value: string, current: string, reading: Reading, fallback: Paint | null): Paint | null {
  let paint = kept(reading.kept.paints, value, () => paintOf(value, reading))
  if (paint === CURRENT_COLOUR) paint = kept(reading.kept.colours, current, () => parseCssColour(current) ?? undefined)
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
}

function outlineOf(el: Element, tag: string, reading: Reading): Outline | null {
  return kept(reading.kept.outlines, el, () => {
    const shape = shapeOf(el, tag, reading.viewport)
    if (!shape) return null
    const role = el.getAttribute('data-role')
    const raise = Number.parseFloat(el.getAttribute('data-raise') ?? '')
    return {
      shape,
      cost: drawingCost(shape),
      role: role === 'body' || role === 'accent' ? role : null,
      raise: Number.isFinite(raise) ? Math.round(clamp(raise, 0, ART_LIMITS.raise)) : null,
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
  // Every copy is composed by itself.
  if (!afford(reading, outline.cost)) return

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
function clipOutline(target: Element | null, matrix: Matrix, reading: Reading): Clip | null {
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
function clipSource(target: Element, reading: Reading): ClipSource | null {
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
function clipPathNamed(value: string, reading: Reading): Element | null {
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
  clip: Element | null | undefined
}

function saidOf(el: Element, reading: Reading): Said {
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
  copies: Element | undefined
  /** For a <use>: what it copies is kept in another file. */
  elsewhere: boolean
  x: number
  y: number
  /** Null where the element does not say. */
  width: number | null
  height: number | null
  box: ReturnType<typeof viewBoxOf>
}

function frameOf(el: Element, reading: Reading): Frame {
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

function walk(el: Element, scope: Scope, reading: Reading): void {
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

/** The <svg> element that the browser's XML parser makes of a text; null where it refuses the text, or where the text's top element is no picture. */
function pictureOf(parser: DOMParser, text: string): Element | null {
  try {
    const xml = parser.parseFromString(text, 'image/svg+xml')
    const top = xml.documentElement
    return top && tagOf(top) === 'svg' && xml.getElementsByTagName('parsererror').length === 0 ? top : null
  } catch {
    return null
  }
}

/**
 * The <svg> element of a file, in a document that is detached from the page and cannot run or load anything;
 * null where there is no parser to ask.
 *
 * The text goes to the browser's XML parser and to no other: that parser builds what the text shows, which the
 * caller has counted. An unescaped "&", a prefix nobody declared, a web page around the picture: the reader
 * mends such a text itself (`mendXml.ts`), counts the mended text and asks the XML parser once more. An HTML
 * parser would forgive all of that and more, but it copies and nests elements by rules of its own, which no
 * count of the text binds.
 */
function parseSvgDocument(text: string): Element | TextBound | 'not-xml' | null {
  if (typeof DOMParser === 'undefined') return null
  const parser = new DOMParser()
  const asWritten = pictureOf(parser, text)
  if (asWritten) return asWritten
  const mended = mendXml(text, MAX_SOURCE)
  if (mended === null) return 'not-xml'
  return brokenBound(mended) ?? pictureOf(parser, mended) ?? 'not-xml'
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
    parts.push(`${points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p.x, 1)} ${fmt(p.y, 1)}`).join(' ')}${ring.closed ? ' Z' : ''}`)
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
  const point = (p: Point, i: number) => `${i === 0 ? 'M' : 'L'} ${fmt(p.x, 2)} ${fmt(p.y, 2)}`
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
    const d = simplifiedPath(rings, tolerance, reading)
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

/** Builds the artwork from the pieces that were read: the fit, the body, the heights, the plate under line art. */
function compose(reading: Reading, view: Box | null, root: Element): Artwork | null {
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
  const plate = marks.length > 0 && (mass === 0 || (loose > ink * 0.35 && loose > mass * 0.15))
  if (plate) {
    limit(ART_LIMITS.elements - 1)
    notes.add('plate')
  }

  let content: Box | null = null
  for (const p of placed) content = union(content, p.box)
  if (content && frame0) content = intersection(content, frame0) ?? content
  if (!content) return null
  const margin = plate ? PLATE_MARGIN : 0
  const longest = Math.max(content.maxX - content.minX, content.maxY - content.minY)
  if (!(longest > 0)) return null
  const k = (TARGET_SIDE - margin * 2) / longest
  const width = Math.max(MIN_SIDE, (content.maxX - content.minX) * k + margin * 2)
  const depth = Math.max(MIN_SIDE, (content.maxY - content.minY) * k + margin * 2)
  // Centred, which only matters when a side had to be padded up to the minimum.
  const offsetX = (width - (content.maxX - content.minX) * k) / 2 - content.minX * k
  const offsetY = (depth - (content.maxY - content.minY) * k) / 2 - content.minY * k
  const fit = multiply([k, 0, 0, k, offsetX, offsetY], first)

  const filled = placed.filter((p) => p.piece.fill)
  const ownBody = filled.some((p) => p.piece.role === 'body')
  const ownRaise = placed.some((p) => p.piece.raise !== null)
  const largest = filled.reduce<Placed | null>((best, p) => (!best || p.weight > best.weight ? p : best), null)
  // The plate is one more level under everything else. Stacked deeper than the format can say, the picture is
  // left to its drawing order.
  let levels = ownRaise ? null : stackLevels(filled, reading)
  if (levels && plate) levels = levels.map((level) => level + 1)
  if (levels?.some((level) => level > ART_LIMITS.raise)) levels = null

  const elements: ArtElement[] = []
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
    let { tag, geometry } = place(piece.shape, multiply(fit, piece.matrix), 2)
    // Judged by the geometry alone: an outline that straddles the frame by half its width is no reason to cut.
    const reach = edge && boxOf(p.rings.flatMap((r) => r.points))
    if (edge && reach) {
      const slack = 0.05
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
    if (piece.fill && levels) raise = levels[filled.indexOf(p)]
    elements.push({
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
    })
  }
  const artwork: Artwork = {
    width: Number(width.toFixed(2)),
    depth: Number(depth.toFixed(2)),
    elements: trim(elements, reading),
    bodyFill: MID_COLOUR,
    label: root.getAttribute('data-label') === 'face' ? 'face' : 'below',
  }
  const height = Number.parseFloat(root.getAttribute('data-height') ?? '')
  if (Number.isFinite(height)) artwork.height = clamp(height, 1, 400)
  fitText(artwork, reading)
  // A plate that nothing stands on is no picture, and neither is nothing at all.
  if (artwork.elements.length === (plate ? 1 : 0)) return null
  artwork.bodyFill = artwork.elements.find((e) => e.role === 'body' && e.fill)?.fill ?? MID_COLOUR
  return artwork
}

/* --------------------------------------------------------------- importing */

/** Root attributes that change nothing about how the picture is drawn. */
const HARMLESS_ROOT = /^(xmlns(:.*)?|viewbox|width|height|version|id|class|x|y|preserveaspectratio|baseprofile|xml:space|xml:lang|role|focusable|enable-background|aria-.*|data-.*)$/

/**
 * The text as artwork when it already is artwork: the strict parser has nothing to say about it, nothing the
 * strict parser overlooks (inherited paint on the root, path data only a browser reads right) is in play, and
 * it is the size of a shape or says by its own markers that it was made for the format (`authored`).
 */
function alreadyArtwork(text: string): { artwork: Artwork; authored: boolean } | null {
  const { artwork, problems } = parseArtwork(text)
  if (!artwork || problems.length > 0) return null
  const source = without(text, /<!--/g, '-->')
  const root = /<svg\b([^>]*)>/i.exec(source)
  if (!root) return null
  // A name is taken whole, with "=" after it or without: no letter of it is read as the start of another name.
  for (const m of root[1].matchAll(/([A-Za-z_:][-A-Za-z0-9_:.]*)(\s*=)?/g)) {
    if (m[2] && !HARMLESS_ROOT.test(m[1].toLowerCase())) return null
  }
  if (artwork.elements.some((e) => e.tag === 'path' && !parsePath(e.geometry.d ?? '').plain)) return null
  const authored = /\bdata-(role|raise|height|label)\s*=/.test(source)
  const longest = Math.max(artwork.width, artwork.depth)
  return authored || (longest >= KEEP_SIZE.min && longest <= KEEP_SIZE.max) ? { artwork, authored } : null
}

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

interface Imported {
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
type Unread = Extract<ArtworkFailure, 'empty' | 'too-big' | 'not-xml'> | 'over-full' | TextBound

function readSvg(svgText: string): Imported | Unread {
  if (typeof svgText !== 'string') return 'empty'
  if (svgText.length > MAX_SOURCE) return 'too-big'
  const text = svgText.replace(/^\uFEFF/, '')
  const ready = alreadyArtwork(text)
  const asItIs = (artwork: Artwork): Imported => ({ svg: serializeArtwork(artwork), problems: [], losses: [] })
  // A file written for the format means what the format says. So does any clean file when there is no DOM to
  // read it a second way with.
  if (ready && (ready.authored || typeof DOMParser === 'undefined')) return asItIs(ready.artwork)

  // Counted before a parser is handed it: what a parser builds of a text is the browser's own work.
  const broken = brokenBound(text)
  if (broken) return broken
  const root = parseSvgDocument(text)
  if (root === null || typeof root === 'string') return ready ? asItIs(ready.artwork) : (root ?? 'empty')
  const notes = new Set<NoteKind>()
  /** Nothing is left to make a shape of: because the reading stopped short, or because there never was. */
  const nothing = (): Unread => (notes.has('complex') ? 'too-big' : 'empty')
  const met = [root, ...Array.from(root.querySelectorAll('*'))]
  // Asked of every element before anything goes through what it says. A picture with one that says too much is
  // refused whole: nothing of it is read, so nothing is drawn of half a group, a clip path or a gradient.
  if (met.some((el) => tooMany(el.attributes))) return 'over-full'
  // Belt and braces: none of this could run in a detached document, and none of it is ever copied, but a file
  // that carries it should be seen to have lost it. What could run or load something is passed over with all
  // that stands in it, and stays in the document: taking a node out is the document's work, which nothing counts.
  // This loop goes to every element of the document, the passed ones too, and draws nothing on the budget: the
  // count of the text, which the XML parser built the document of, bounds it.
  const passed = new Set<Element>()
  const sheets: string[] = []
  const ids = new Map<string, Element>()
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

  const box = viewBoxOf(root)
  const widthAttr = root.getAttribute('width')
  const heightAttr = root.getAttribute('height')
  const sized = !/%/.test(widthAttr ?? '%') && !/%/.test(heightAttr ?? '%')
  const width = sized ? length(widthAttr, 0) : 0
  const height = sized ? length(heightAttr, 0) : 0
  const view: Box | null = box
    ? { minX: box.x, minY: box.y, maxX: box.x + box.width, maxY: box.y + box.height }
    : width > 0 && height > 0
      ? { minX: 0, minY: 0, maxX: width, maxY: height }
      : null
  const vw = view ? view.maxX - view.minX : 100
  const vh = view ? view.maxY - view.minY : 100
  const reading: Reading = {
    root,
    rules: [],
    ids,
    passed,
    viewport: { width: vw, height: vh, diagonal: Math.hypot(vw, vh) / Math.SQRT2 },
    pieces: [],
    notes,
    work: WORK_BUDGET,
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
  if (ready && sameReading(ready.artwork, reading.pieces)) return asItIs(ready.artwork)

  const artwork = compose(reading, view, root)
  if (!artwork) return nothing()
  // The last word belongs to the strict parser: what it reads back is what a shape will be made of.
  const check = parseArtwork(serializeArtwork(artwork))
  if (!check.artwork) return nothing()
  const kinds = (Object.keys(NOTES) as NoteKind[]).filter((kind) => notes.has(kind))
  return {
    svg: serializeArtwork(check.artwork),
    problems: kinds.map((kind) => NOTES[kind]),
    losses: kinds.filter((kind) => LOSSES.includes(kind)).map((kind) => NOTES[kind]),
  }
}

/**
 * Turns any SVG picture into artwork a shape can be made of.
 *
 * A file that is already in the artwork format passes straight through. Anything else is redrawn in the
 * format: transforms applied, styles and colours resolved, <use> expanded, what a clip-path hides cut away
 * (when the clip is one outline without dents: a frame, a circle, a rounded box), text and embedded images
 * dropped, the picture fitted into a box about 120 units on its longer side, the largest filled mass marked as
 * the body.
 *
 * @returns canonical artwork text and what was left out or changed on the way (in plain words), or null when
 * the file has nothing a shape could be made of, or is refused. The text always passes `parseArtwork` without
 * problems.
 */
export async function importSvgArtwork(svgText: string): Promise<{ svg: string; problems: string[] } | null> {
  const imported = readSvg(svgText)
  return typeof imported === 'string' ? null : { svg: imported.svg, problems: imported.problems }
}

/* ------------------------------------------------------------ adding shapes */

function say(message: string, tone: 'info' | 'error'): void {
  const ui = useUI.getState()
  // The same sentence twice in a row (several files with the same trouble) is said once.
  if (!ui.toasts.some((t) => t.message === message)) ui.toast(message, tone)
}

function keyHint(commandId: string): string {
  const label = shortcutLabel(commandId)
  return label ? ` (${label})` : ''
}

/**
 * Adds a shape made of the given artwork (text in the artwork format) on the active layer and selects it.
 * It lands at `at` (default: under the pointer, else the middle of the stage) when that spot is free, and on
 * the nearest free spot otherwise.
 * Returns the new shape's id, or null when the active layer cannot take shapes (a toast says why).
 */
export function addArtworkShape(artSvg: string, options: { label?: string; at?: { x: number; z: number } } = {}): string | null {
  const { doc } = useDoc.getState()
  const ui = useUI.getState()
  const layer = layerById(doc, ui.activeLayerId)
  if (!layer) return null
  // A hidden or locked layer would swallow the shape without a trace. Same words as the insert commands use.
  const name = layer.name.trim() || 'This layer'
  if (!layer.visible) {
    say(`${name} is hidden. Show it${keyHint('layer.toggleVisible')} to add shapes to it.`, 'error')
    return null
  }
  if (layer.locked) {
    say(`${name} is locked. Unlock it${keyHint('layer.toggleLock')} to add shapes to it.`, 'error')
    return null
  }
  const asked = options.at ?? stagePoint(layerElevation(doc, layer.id)) ?? { x: 0, z: 0 }
  const grid = doc.settings.snapToGrid ? doc.settings.gridSize : 0
  const input: NewNodeInput = { layerId: layer.id, artSvg, label: options.label ?? '' }
  const spot = landingSpot(input, { x: snap(asked.x, grid), z: snap(asked.z, grid) })
  const id = useDoc.getState().addNode({ ...input, x: spot.x, z: spot.z })
  if (ui.tool !== 'select') ui.setTool('select')
  ui.select({ nodeIds: [id] })
  return id
}

/** Why a file did not become a shape. */
export type ArtworkFailure =
  /** Too large to read. */
  | 'too-big'
  /** Its text asks a browser's parser for more than the reader hands one. A flat picture would hand it the same text. */
  | 'unparsed'
  /** Its text is not well-formed XML, and not for the everyday faults that the reader mends. A flat picture is read as XML too. */
  | 'not-xml'
  /** The file could not be read at all. */
  | 'unreadable'
  /** It is not an SVG picture. */
  | 'not-svg'
  /** An SVG with nothing a shape could be made of (only text or embedded photos, say). */
  | 'empty'
  /** The active layer cannot take shapes; that has been said in a toast already. */
  | 'layer'

export type ArtworkOutcome = { id: string } | { failure: ArtworkFailure; message: string }

/**
 * Reads an SVG file, turns it into artwork and adds a shape made of it on the active layer, selected.
 * Says nothing when it fails: the outcome carries the words, for callers that have something better to do than
 * show them (a dropped SVG that cannot be a shape is still added as a flat picture). A picture that is not whole
 * in its shape is told what is missing, and offered as a flat picture instead (`asPicture.ts`).
 */
export async function artworkShapeFromFile(file: Blob, at?: { x: number; z: number }): Promise<ArtworkOutcome> {
  const name = typeof File !== 'undefined' && file instanceof File ? file.name : ''
  const what = saidName(name, 'That picture')
  const asImage = `add it as an image instead${keyHint('insert.image')}`
  const tooBig: ArtworkOutcome = { failure: 'too-big', message: `${what} is too big to turn into a shape. Simplify it in a drawing tool, or ${asImage}.` }
  if (file.size > MAX_SOURCE) return tooBig
  let text: string
  try {
    text = await file.text()
  } catch {
    return { failure: 'unreadable', message: `${what} could not be read. Try saving it again from the tool that made it.` }
  }
  if (!/<svg[\s>]/i.test(text)) {
    return { failure: 'not-svg', message: `${what} is not an SVG picture. Shapes are made from SVG files; for any other picture, ${asImage}.` }
  }
  const imported = readSvg(text)
  // More than is read of a picture, and nothing of what was read can stand: said as of a file that is too large to read.
  if (imported === 'too-big') return tooBig
  if (imported === 'empty') {
    return {
      failure: 'empty',
      message: `${what} has no shapes to build from: it needs filled or outlined shapes, and text and photos do not count. To keep it as it is, ${asImage}.`,
    }
  }
  if (imported === 'not-xml') {
    return { failure: 'not-xml', message: notReadBecause(what, 'it is not well-formed XML', 'plain') }
  }
  // Refused on the road of a file that is too big, for a reason of its own: a caller that adds such a file as a
  // flat picture still does.
  if (imported === 'over-full') {
    const why = `one of its elements has more than ${MOST_ATTRIBUTES} attributes`
    return { failure: 'too-big', message: `${what} cannot be turned into a shape: ${why}. To keep it as it is, ${asImage}.` }
  }
  // Not offered as an image: a browser reads an image of this kind with the parser that the text was kept from.
  if (typeof imported === 'string') {
    return { failure: 'unparsed', message: notRead(what, imported) }
  }
  const id = addArtworkShape(imported.svg, { label: shapeNameOf(name), at })
  if (!id) return { failure: 'layer', message: '' }
  if (imported.losses.length > 0) {
    say(imported.losses.join(' '), 'info')
    offerAsPicture({ file, shape: id })
  }
  return { id }
}

/**
 * Reads an SVG file, turns it into artwork and adds a shape made of it on the active layer, selected.
 *
 * @param at where to put it on the active layer; defaults to under the pointer, else the middle of the stage.
 *   When something is already there it lands on the nearest free spot instead.
 * @returns the new shape's id, or null when the file could not be used (a toast says why)
 */
export async function addArtworkFromFile(file: Blob, at?: { x: number; z: number }): Promise<string | null> {
  const outcome = await artworkShapeFromFile(file, at)
  if ('id' in outcome) return outcome.id
  if (outcome.message) say(outcome.message, 'error')
  return null
}
