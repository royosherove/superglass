import type { Color, Vec2 } from '../model/types'
import { flattenElement } from './flatten'
import { ART_LIMITS, parseArtwork, serializeArtwork } from './parse'
import type { ArtElement, Artwork } from './parse'

/**
 * A picture of ours drawn again by hand: an artwork in, an artwork out. Every fill turns pale and keeps its
 * rings (so a hole stays a hole), every line turns to ink, and the outline of a body is gone over twice, as a
 * hand goes over a line. A line that lies on the canvas beside the picture, not on a fill of it, is marked so
 * (`line`), and a painter draws it in the ink of its canvas. What comes out is a picture like any other: the
 * format of ./parse.ts, nothing more.
 *
 * Pure, and the pen is handed in: this file knows how a picture is taken apart and put together, not how a
 * line wobbles. It imports no colour helper either (the one formula it needs is `pale` below), so a script
 * that makes a set of pictures loads this file without the catalogue of shapes.
 */

/** The pen: cubics of 8 numbers each (x0 z0 x1 z1 x2 z2 x3 z3) in the picture's own units, x right and z down. */
export interface ArtPen {
  /** A closed ring, handed in clean. Pass 1 first; with two passes the second follows it. */
  ring(seedText: string, ring: readonly Vec2[], passes: 1 | 2, calm: number): Float64Array
  /** One free stroke from A to B. */
  stroke(seedText: string, ax: number, az: number, bx: number, bz: number, calm: number): Float64Array
}

export const FREEHAND_ART = {
  /** How far a fill goes toward white. */
  pale: 0.62,
  /** Every line. */
  ink: '#16181d',
  /** How calm the pen is asked to be for a body, and for everything else. */
  bodyCalm: 0.5,
  restCalm: 0.35,
  /** Decimals of a number as written. */
  digits: 1,
} as const

/** Where the redrawing stops: over a bound a thing is thinned, left exact or (a whole source) not drawn. */
export const FREEHAND_ART_BOUNDS = {
  /** Elements of a picture, as a set of pictures allows (./check.ts). */
  elements: 24,
  /** Points read of one ring; a longer one is thinned evenly. */
  points: 2048,
  /** Legs of one open line. */
  legs: 24,
  /** A point of an open line this near the line between its neighbours goes. */
  near: 0.5,
  /** Points of one element that are asked where they lie. */
  asked: 128,
} as const

const SCALE = 10 ** FREEHAND_ART.digits

function pale(fill: Color): Color {
  const value = Number.parseInt(fill.slice(1), 16)
  const part = (shift: number): string => {
    const v = (value >> shift) & 255
    return Math.round(v + (255 - v) * FREEHAND_ART.pale).toString(16).padStart(2, '0')
  }
  return `#${part(16)}${part(8)}${part(0)}`
}

/** A number in the steps it is written in (tenths), and such a number as text: never "-0". */
const steps = (n: number): number => Math.round(n * SCALE)
const said = (inSteps: number): string => (inSteps === 0 ? 0 : inSteps / SCALE).toString()
const written = (n: number): string => said(steps(n))

/** Twice the area a run of points encloses, with its sign (which way round it runs). */
function turn(xs: (i: number) => number, zs: (i: number) => number, count: number): number {
  let area = 0
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count
    area += xs(i) * zs(j) - xs(j) * zs(i)
  }
  return area
}

/** The same cubics drawn from their far end. */
function turned(cubics: Float64Array): Float64Array {
  const out = new Float64Array(cubics.length)
  const count = cubics.length / 8
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 4; k++) {
      out[i * 8 + k * 2] = cubics[(count - 1 - i) * 8 + (3 - k) * 2]
      out[i * 8 + k * 2 + 1] = cubics[(count - 1 - i) * 8 + (3 - k) * 2 + 1]
    }
  }
  return out
}

/** What a pen may answer: whole cubics of finite numbers, at least one. Anything else is no answer. */
function sound(cubics: Float64Array): boolean {
  if (cubics.length === 0 || cubics.length % 8 !== 0) return false
  for (let i = 0; i < cubics.length; i++) if (!Number.isFinite(cubics[i])) return false
  return true
}

/**
 * Cubics as path data. `closed`: ONE closed stretch, with a straight piece wherever a cubic does not begin
 * where the one before ended (what a fill needs). Otherwise a new stroke begins there, and nothing is closed.
 * Each cubic is written from its own start ("c") or in the picture's units ("C"), whichever is shorter: the
 * numbers are whole tenths either way, so nothing drifts.
 */
function pathOf(cubics: Float64Array, closed: boolean): string {
  let d = ''
  let x = Number.NaN
  let z = Number.NaN
  let letter = ''
  for (let i = 0; i < cubics.length; i += 8) {
    const n = Array.from(cubics.subarray(i, i + 8), steps)
    if (n[0] !== x || n[1] !== z) {
      d += `${i === 0 || !closed ? 'M' : 'L'}${said(n[0])} ${said(n[1])}`
      letter = ''
    }
    const there = n.slice(2).map(said).join(' ')
    const from = n.slice(2).map((v, k) => said(v - n[k % 2])).join(' ')
    const use = from.length < there.length ? 'c' : 'C'
    d += `${letter === use ? ' ' : use}${use === 'c' ? from : there}`
    letter = use
    x = n[6]
    z = n[7]
  }
  return closed ? `${d}Z` : d
}

/** Whether a stroke is so short that all of it is written as one point. */
function isPoint(cubics: Float64Array): boolean {
  for (let i = 2; i < cubics.length; i++) if (steps(cubics[i]) !== steps(cubics[i % 2])) return false
  return true
}

/** A dot: a stroke of one step, so that it is still a line to whoever reads the path (a line of no length is nothing). */
function dot(at: Vec2): string {
  return `M${written(at.x)} ${written(at.z)}L${said(steps(at.x) + 1)} ${written(at.z)}`
}

/** A run of points as it is, in straight pieces: what stands where the pen has no answer. */
function exactPath(run: readonly Vec2[], closed: boolean): string {
  return `M${run.map((p) => `${written(p.x)} ${written(p.z)}`).join('L')}${closed ? 'Z' : ''}`
}

/** At most `points` points of a ring, taken evenly. */
function readOf(points: ReadonlyArray<{ x: number; y: number }>): Vec2[] {
  const most = FREEHAND_ART_BOUNDS.points
  const count = Math.min(points.length, most)
  const run: Vec2[] = []
  for (let i = 0; i < count; i++) {
    const p = points[points.length <= most ? i : Math.floor((i * points.length) / most)]
    run.push({ x: p.x, z: p.y })
  }
  return run
}

/** Whether P lies within `near` of the straight piece from A to B. */
function isNear(p: Vec2, a: Vec2, b: Vec2, near: number): boolean {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const span = dx * dx + dz * dz
  const t = span === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / span))
  const ox = p.x - a.x - t * dx
  const oz = p.z - a.z - t * dz
  return ox * ox + oz * oz <= near * near
}

/**
 * An open line with the points that say nothing left out: a point goes when it, and every point that went
 * since the last one kept, lies within `near` of the line from that one to its next neighbour. So the line
 * that is left is never further than `near` from the line that came, however finely a curve was cut.
 */
function thinned(run: readonly Vec2[], near: number): Vec2[] {
  const kept = [run[0]]
  let from = 0
  for (let i = 1; i < run.length - 1; i++) {
    let goes = true
    for (let j = from + 1; j <= i && goes; j++) goes = isNear(run[j], run[from], run[i + 1], near)
    if (goes) continue
    kept.push(run[i])
    from = i
  }
  kept.push(run[run.length - 1])
  return kept
}

/** The legs of an open line: thinned, and thinned more coarsely until there are few enough. */
function legsOf(run: readonly Vec2[]): Vec2[] {
  let near: number = FREEHAND_ART_BOUNDS.near
  let legs = thinned(run, near)
  // Twenty doublings pass the largest picture there is, and then two points are left.
  for (let round = 0; round < 20 && legs.length - 1 > FREEHAND_ART_BOUNDS.legs; round++) {
    near *= 2
    legs = thinned(run, near)
  }
  return legs.length - 1 > FREEHAND_ART_BOUNDS.legs ? [run[0], run[run.length - 1]] : legs
}

type Rings = ReturnType<typeof flattenElement>

/** Whether P lies in the fill of an element by its rings: inside an odd count of them, so a hole is outside. */
function inFill(rings: Rings, x: number, y: number): boolean {
  let within = false
  for (const { points } of rings) {
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i]
      const b = points[j]
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) within = !within
    }
  }
  return within
}

/**
 * Whether the line along `rings` lies on the canvas: at least half of the points asked lie on no fill that is
 * drawn `under` it. The outline of a body does, eyes on a face do not, and a body that stands on another does not.
 */
function liesOnCanvas(rings: Rings, under: readonly Rings[]): boolean {
  const points = rings.flatMap((ring) => ring.points)
  const count = Math.min(points.length, FREEHAND_ART_BOUNDS.asked)
  let beside = 0
  for (let i = 0; i < count; i++) {
    const p = points[Math.floor((i * points.length) / count)]
    if (!under.some((fill) => inFill(fill, p.x, p.y))) beside++
  }
  return count > 0 && beside * 2 >= count
}

interface Drawn {
  /** Path data of the element by hand, or null where it is left exact. */
  d: string | null
  /** Path data of the second pass over its rings, if one was asked and there is one. */
  over: string
}

/** An element with a fill: all its rings, each one closed stretch of the pen's first pass. */
function fillByHand(e: ArtElement, seed: string, pen: ArtPen, calm: number, twice: boolean): Drawn | null {
  let d = ''
  let over = ''
  let rings = 0
  flattenElement(e.tag, e.geometry).forEach((ring, r) => {
    if (ring.points.length < 3) return
    rings++
    const run = readOf(ring.points)
    const text = `${seed}|${r}`
    let first = pen.ring(text, run, 1, calm)
    if (!sound(first)) {
      d += exactPath(run, true)
      return
    }
    // A hole under the nonzero rule is a ring that runs the other way: the way round is the source's, whatever the pen does.
    const count = first.length / 8
    const was = turn((i) => run[i].x, (i) => run[i].z, run.length)
    const is = turn((i) => first[i * 8], (i) => first[i * 8 + 1], count)
    const back = was * is < 0
    if (back) first = turned(first)
    d += pathOf(first, true)
    if (!twice) return
    const both = pen.ring(text, run, 2, calm)
    if (both.length <= count * 8 || !sound(both)) return
    over += pathOf(both.subarray(count * 8), false)
  })
  if (rings === 0) return null
  return { d: d.length <= ART_LIMITS.pathData ? d : null, over: over.length <= ART_LIMITS.pathData ? over : '' }
}

/** An element with a line alone: a closed run is the pen's first pass of a ring, an open run is thinned and each leg one stroke. */
function lineByHand(e: ArtElement, seed: string, pen: ArtPen, calm: number): Drawn | null {
  let d = ''
  let runs = 0
  flattenElement(e.tag, e.geometry).forEach((ring, r) => {
    if (ring.points.length < 2) return
    runs++
    const run = readOf(ring.points)
    const text = `${seed}|${r}`
    if (ring.closed && run.length >= 3) {
      const first = pen.ring(text, run, 1, calm)
      d += sound(first) ? pathOf(first, false) : exactPath(run, true)
      return
    }
    const legs = legsOf(run)
    for (let k = 0; k + 1 < legs.length; k++) {
      const a = legs[k]
      const b = legs[k + 1]
      const stroke = pen.stroke(`${text}|${k}`, a.x, a.z, b.x, b.z, calm)
      if (steps(a.x) === steps(b.x) && steps(a.z) === steps(b.z) && (!sound(stroke) || isPoint(stroke))) d += dot(a)
      else d += sound(stroke) ? pathOf(stroke, false) : exactPath([a, b], false)
    }
  })
  if (runs === 0) return null
  return { d: d.length <= ART_LIMITS.pathData ? d : null, over: '' }
}

/**
 * The picture `source` drawn again by `pen`, or null where there is nothing to draw it from: a source with no
 * filled body, one of more elements than a set's picture may hold, or one that does not read back clean (and a
 * picture that would come out longer than the format reads).
 *
 * Element by element, in the source's order:
 * - An element with a fill stays one path with all its rings and its fill rule. Its fill is the source's, made
 *   pale; its line, where it had one, is the ink at the width it had; its role and its raise are kept.
 * - A line that lies on the canvas says so (`line`), and so does the second pass of such a body. Where a line
 *   lies is read from the source's exact outlines, never from the pen's.
 * - The line of a body is gone over once more where `second` holds: a path with a line and no fill, right
 *   after the body. Where the picture would then hold too many elements, the second passes are one path at
 *   its end, or none.
 * - An element with a line alone is one path of strokes in the ink, at its own width, in its own role.
 * - The root keeps its box, its height and where its name goes.
 *
 * `seedText` names the picture (the id of its concept); every ring is asked with `<seedText>|<element>|<ring>`
 * and every leg of an open line with `|<leg>` after that. The same source, text and pen give the same picture.
 */
export function freehandArtwork(source: Artwork, seedText: string, pen: ArtPen, second = true): Artwork | null {
  if (!source.elements.some((e) => e.role === 'body' && e.fill)) return null
  if (source.elements.length > FREEHAND_ART_BOUNDS.elements) return null
  // Read as it would be written: what the format refuses or repairs is no source, and every colour and number is canonical.
  const read = parseArtwork(serializeArtwork(source))
  if (!read.artwork || read.problems.length > 0 || read.artwork.elements.length !== source.elements.length) return null

  const elements: ArtElement[] = []
  const overs: Array<{ after: ArtElement; d: string; width: number }> = []
  const under: Rings[] = []
  read.artwork.elements.forEach((e, index) => {
    const body = e.role === 'body'
    const calm = body ? FREEHAND_ART.bodyCalm : FREEHAND_ART.restCalm
    const seed = `${seedText}|${index}`
    const drawn = e.fill ? fillByHand(e, seed, pen, calm, second && body && e.stroke !== null) : lineByHand(e, seed, pen, calm)
    if (!drawn) return // it draws nothing in the source either
    const rings = flattenElement(e.tag, e.geometry)
    const beside = e.stroke !== null && liesOnCanvas(rings, under)
    if (e.fill) under.push(rings)
    const element: ArtElement = {
      ...e,
      tag: drawn.d === null ? e.tag : 'path',
      geometry: drawn.d === null ? { ...e.geometry } : { d: drawn.d },
      fill: e.fill ? pale(e.fill) : null,
      stroke: e.stroke ? FREEHAND_ART.ink : null,
      lineCap: 'round',
      lineJoin: e.stroke ? 'bevel' : 'round',
    }
    if (beside) element.line = 'canvas'
    else delete element.line
    elements.push(element)
    if (drawn.over) overs.push({ after: element, d: drawn.over, width: e.strokeWidth })
  })

  const bodyFill = elements.find((e) => e.role === 'body' && e.fill)?.fill
  if (!bodyFill) return null

  const over = (d: string, width: number, beside: boolean): ArtElement => ({
    tag: 'path',
    geometry: { d },
    fill: null,
    stroke: FREEHAND_ART.ink,
    strokeWidth: width,
    lineCap: 'round',
    lineJoin: 'bevel',
    fillRule: 'nonzero',
    opacity: 1,
    role: 'detail',
    raise: null,
    ...(beside ? { line: 'canvas' as const } : {}),
  })
  let all = elements
  if (elements.length + overs.length <= FREEHAND_ART_BOUNDS.elements) {
    all = elements.flatMap((e) => {
      const mine = overs.find((o) => o.after === e)
      return mine ? [e, over(mine.d, mine.width, e.line === 'canvas')] : [e]
    })
  } else if (elements.length < FREEHAND_ART_BOUNDS.elements) {
    let d = ''
    for (const o of overs) if (d.length + o.d.length <= ART_LIMITS.pathData) d += o.d
    // One path has one ink: the light one only where every body it goes over stands on the canvas.
    if (d) all = [...elements, over(d, overs[0].width, overs.every((o) => o.after.line === 'canvas'))]
  }

  const picture: Artwork = { width: read.artwork.width, depth: read.artwork.depth, elements: all, bodyFill, label: read.artwork.label }
  if (read.artwork.height !== undefined) picture.height = read.artwork.height
  // Each path is within what the format reads; all of them together must be too, or the picture would not read back.
  return serializeArtwork(picture).length <= ART_LIMITS.text ? picture : null
}
