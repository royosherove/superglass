import { GLYPH_GRID, glyphNodes } from '../glyphs'
import type { GlyphNode } from '../glyphs'
import type { ConceptSpec } from '../model/defaults'
import type { ShapeKind } from '../model/types'

/**
 * A tile made at run time for a concept no theme has drawn: the silhouette of its basic shape in its colour, a
 * line inside it and its glyph, as artwork text in the format of parse.ts (docs/design/ai-factory-spec.md, 7.2).
 *
 * It is what `packArtwork` (registry.ts) answers with, last, for a concept that has a glyph and no picture: the
 * theme's own file comes first, then the `tiles` picture of the concept. A concept with no glyph, and a zone,
 * never get here: they stay the basic shapes they are.
 *
 * `scripts/gen-tiles.mjs` writes this same drawing to files, to be checked and looked at, and loads this file to
 * do it. So the file leans on the glyphs and on nothing else: the catalogue is imported as a type only (it is
 * the catalogue that imports this file), and the little a tile needs to know of a basic shape, its silhouette
 * and its usual colour, is in the table below.
 *
 * The tiles of a set that is made from a grammar are drawn in ./frames.ts, which loads with the first grammar
 * and never with the app: it takes the outlines, the line, the colours and the way a sign and a number are
 * written from here (the foot of this file), so that there is one maker of tiles and not two.
 */

/** The outlines a tile can have: one for each basic shape that has a silhouette of its own. */
type Silhouette = 'square' | 'diamond' | 'hexagon' | 'circle' | 'can' | 'cloud' | 'capsule' | 'figure'

interface Outline {
  /** The footprint of the tile: its viewBox. */
  width: number
  depth: number
  /** How tall the tile's base stands in 3D. */
  height: number
  /** The silhouette, as path data. The line along it is 2 wide and keeps inside the footprint. */
  body: string
  /** The line inside the silhouette, as path data. */
  inner: string
  /** Where the glyph goes: the middle, and the side, of the square its grid is drawn in. */
  glyph: { x: number; y: number; size: number }
}

/**
 * The silhouettes, drawn once. Each is about a hundred units across, as the Icon tiles are, reaches all four
 * sides of its footprint, and has a line inside it, 7 units in from its edge (a can has the near rim of its lid
 * there, and a figure has the line on its shoulders only). The rounded corners of the diamond and of the
 * hexagon, and the places where the three lobes of the cloud meet, were worked out and are written here as
 * numbers. Each lobe is drawn as two arcs that meet at its outermost point: an arc of about half a turn would
 * move with the rounding of its ends.
 */
const OUTLINES: Readonly<Record<Silhouette, Outline>> = {
  square: {
    width: 96,
    depth: 96,
    height: 18,
    body: 'M19 1H77A18 18 0 0 1 95 19V77A18 18 0 0 1 77 95H19A18 18 0 0 1 1 77V19A18 18 0 0 1 19 1Z',
    inner: 'M19 8H77A11 11 0 0 1 88 19V77A11 11 0 0 1 77 88H19A11 11 0 0 1 8 77V19A11 11 0 0 1 19 8Z',
    glyph: { x: 48, y: 48, size: 48 },
  },
  diamond: {
    width: 104,
    depth: 104,
    height: 16,
    body: 'M44.93 3.93A10 10 0 0 1 59.07 3.93L100.07 44.93A10 10 0 0 1 100.07 59.07L59.07 100.07A10 10 0 0 1 44.93 100.07L3.93 59.07A10 10 0 0 1 3.93 44.93Z',
    inner: 'M48.46 10.29A5 5 0 0 1 55.54 10.29L93.71 48.46A5 5 0 0 1 93.71 55.54L55.54 93.71A5 5 0 0 1 48.46 93.71L10.29 55.54A5 5 0 0 1 10.29 48.46Z',
    glyph: { x: 52, y: 52, size: 44 },
  },
  hexagon: {
    width: 108,
    depth: 96,
    height: 20,
    body: 'M25.37 5.33A9 9 0 0 1 33.07 1L74.93 1A9 9 0 0 1 82.63 5.33L105.69 43.33A9 9 0 0 1 105.69 52.67L82.63 90.67A9 9 0 0 1 74.93 95L33.07 95A9 9 0 0 1 25.37 90.67L2.31 52.67A9 9 0 0 1 2.31 43.33Z',
    inner: 'M30.77 9.92A4 4 0 0 1 34.19 8L73.81 8A4 4 0 0 1 77.23 9.92L99.08 45.92A4 4 0 0 1 99.08 50.08L77.23 86.08A4 4 0 0 1 73.81 88L34.19 88A4 4 0 0 1 30.77 86.08L8.92 50.08A4 4 0 0 1 8.92 45.92Z',
    glyph: { x: 54, y: 48, size: 46 },
  },
  circle: {
    width: 96,
    depth: 96,
    height: 16,
    body: 'M1 48A47 47 0 1 1 95 48A47 47 0 1 1 1 48Z',
    inner: 'M8 48A40 40 0 1 1 88 48A40 40 0 1 1 8 48Z',
    glyph: { x: 48, y: 48, size: 46 },
  },
  // A can seen from the front. Its inner line is the near rim of its lid, which is what makes it a can.
  can: {
    width: 88,
    depth: 104,
    height: 24,
    body: 'M1 15A43 14 0 0 1 87 15V89A43 14 0 0 1 1 89Z',
    inner: 'M2.2 15A41.8 13.6 0 0 0 85.8 15',
    glyph: { x: 44, y: 62, size: 44 },
  },
  cloud: {
    width: 116,
    depth: 84,
    height: 22,
    body: 'M23 83A22 22 0 0 1 1 61A22 22 0 0 1 18.09 39.55A36 36 0 0 1 54 1A36 36 0 0 1 89.95 35.02A24 24 0 0 1 115 59A24 24 0 0 1 91 83Z',
    inner: 'M23 76A15 15 0 0 1 8 61A15 15 0 0 1 26.58 46.43A29 29 0 0 1 54 8A29 29 0 0 1 81.99 44.58A17 17 0 0 1 108 59A17 17 0 0 1 91 76Z',
    glyph: { x: 55, y: 49, size: 44 },
  },
  capsule: {
    width: 124,
    depth: 72,
    height: 20,
    body: 'M36 1H88A35 35 0 0 1 88 71H36A35 35 0 0 1 36 1Z',
    inner: 'M36 8H88A28 28 0 0 1 88 64H36A28 28 0 0 1 36 8Z',
    glyph: { x: 62, y: 36, size: 40 },
  },
  // Head and shoulders, as one body in two parts. The line and the glyph are on the shoulders.
  figure: {
    width: 96,
    depth: 112,
    height: 14,
    body: 'M30 19A18 18 0 1 1 66 19A18 18 0 1 1 30 19ZM1 102V76A34 34 0 0 1 35 42H61A34 34 0 0 1 95 76V102A9 9 0 0 1 86 111H10A9 9 0 0 1 1 102Z',
    inner: 'M8 102V76A27 27 0 0 1 35 49H61A27 27 0 0 1 88 76V102A2 2 0 0 1 86 104H10A2 2 0 0 1 8 102Z',
    glyph: { x: 48, y: 78, size: 38 },
  },
}

/**
 * What a tile takes from the basic shape of its concept: its silhouette, and the colour a concept has when it
 * names none of its own (the fill of the kind in `KINDS`, src/model/defaults.ts: a test holds the two together).
 * A kind with no silhouette of its own is a rounded square. A zone has no tile: it stays a region.
 */
const SHAPES: Readonly<Record<Exclude<ShapeKind, 'zone'>, { silhouette: Silhouette; fill: string }>> = {
  roundedBox: { silhouette: 'square', fill: '#ffffff' },
  box: { silhouette: 'square', fill: '#dfe5ee' },
  diamond: { silhouette: 'diamond', fill: '#2fc55e' },
  ellipse: { silhouette: 'circle', fill: '#45b6ff' },
  hexagon: { silhouette: 'hexagon', fill: '#1fc8b8' },
  parallelogram: { silhouette: 'square', fill: '#1d1f24' },
  cloud: { silhouette: 'cloud', fill: '#2fc55e' },
  cylinder: { silhouette: 'can', fill: '#3d6dff' },
  pipe: { silhouette: 'capsule', fill: '#ff9a3d' },
  person: { silhouette: 'figure', fill: '#ff6b3d' },
  actor: { silhouette: 'figure', fill: '#ff9a3d' },
  note: { silhouette: 'square', fill: '#ffd23f' },
  text: { silhouette: 'square', fill: '#ffffff' },
  image: { silhouette: 'square', fill: '#ffffff' },
  art: { silhouette: 'square', fill: '#8a94a6' },
}

/** The two inks of the Icon tiles. The glyph of a tile is drawn in the one that stands out more from its body. */
const DARK_INK = '#141b2d'
const LIGHT_INK = '#ffffff'

/**
 * The line along the silhouette and the line inside it are darker shades of the body, whatever ink the glyph is
 * drawn in: a dark line under a white glyph on a slate or a red body, as the Icon tiles drawn by hand have it
 * ("Agent console", "Kill switch"). Only a body nearly as dark as the dark ink itself, on which a darker line
 * could not be seen, has them as lighter shades (as "Secrets" has): one that stands out from the dark ink by
 * less than this. The Icon tiles draw the line the same way, all but one of them: darker on their bodies from
 * 2.17 up, lighter on those up to 2.06.
 */
const DARKER_LINES_FROM = 2.1

/** The ink a body's lines are shades of: the dark one, or the light one on a body too dark to show a darker line. */
function lineShade(fill: string): string {
  return contrast(fill, DARK_INK) >= DARKER_LINES_FROM ? DARK_INK : LIGHT_INK
}

/**
 * The line along a tile's silhouette for a body colour ("#rrggbb"): what a tile made here is drawn with, and
 * what a picture repainted in a person's colours takes along its body (./painted.ts).
 */
export function tileLine(fill: string): string {
  return mix(fill, lineShade(fill), EDGE_SHARE)
}

/** How far the line along the silhouette, and the line inside it, go from the body's colour towards that ink. */
const EDGE_SHARE = 0.45
const INNER_SHARE = 0.28
const EDGE_WIDTH = 2
const INNER_WIDTH = 1.6
/** How wide a glyph's line is, in units of its own grid (a glyph is designed for 2; a tile takes it a little bolder). */
const GLYPH_LINE = 2.2

/** The most text a tile may be: what `scripts/art-check.mjs` allows a picture of a pack. A glyph that would take it past this is left out. */
const TILE_LIMIT = 12_000

const ROUND = 'stroke-linecap="round" stroke-linejoin="round"'

/**
 * The tile of a concept, as artwork text, or null for a concept that gets none: a zone, and a concept with no
 * glyph. The same text for the same concept, every time.
 *
 * A glyph the glyph set does not have, an empty id among them, gives the tile without one, never null. So does
 * an id the glyph set answers with something that is no list of elements.
 *
 * The text is written as `serializeArtwork` (parse.ts) writes artwork, so it is read with no problem and reads
 * back as exactly itself.
 */
export function fallbackTile(concept: ConceptSpec): string | null {
  if (concept.kind === 'zone' || concept.glyph === undefined) return null
  const shape = SHAPES[concept.kind]
  const outline = OUTLINES[shape.silhouette]
  const fill = hexColour(concept.style?.fill) ?? shape.fill
  const ink = contrast(fill, LIGHT_INK) > contrast(fill, DARK_INK) ? LIGHT_INK : DARK_INK
  const lines = [
    `  <path d="${outline.body}" fill="${fill}" stroke="${tileLine(fill)}" stroke-width="${EDGE_WIDTH}" ${ROUND} data-role="body" data-raise="0"/>`,
    `  <path d="${outline.inner}" fill="none" stroke="${mix(fill, lineShade(fill), INNER_SHARE)}" stroke-width="${INNER_WIDTH}" ${ROUND}/>`,
  ]
  const text = (): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${outline.width} ${outline.depth}" data-height="${outline.height}">\n${lines.join('\n')}\n</svg>\n`
  const bare = text()
  const glyph = glyphPath(concept.glyph, outline.glyph)
  if (!glyph) return bare
  const scale = outline.glyph.size / GLYPH_GRID
  // The glyph is the tile's mark: a person's mark colour paints it (./mark.ts), and the inner line stays the tile's.
  lines.push(`  <path d="${glyph}" fill="none" stroke="${ink}" stroke-width="${written(GLYPH_LINE * scale)}" ${ROUND} data-role="mark"/>`)
  const whole = text()
  return whole.length <= TILE_LIMIT ? whole : bare
}

/* ------------------------------------------------------------------ colours */

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** A colour as the artwork format writes it ("#rrggbb", lower case), or null when it is not a hex colour. */
function hexColour(value: string | undefined): string | null {
  if (value === undefined || !HEX.test(value)) return null
  const hex = value.toLowerCase()
  return hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex
}

function channels(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** The colour that lies `share` of the way from one colour to another. */
function mix(from: string, to: string, share: number): string {
  const a = channels(from)
  const b = channels(to)
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * share).toString(16).padStart(2, '0')).join('')}`
}

/** How light a colour is, from 0 to 1 (its relative luminance). */
function lightness(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** How well two colours are told apart, from 1 (not at all) to 21 (black on white). */
function contrast(a: string, b: string): number {
  const la = lightness(a)
  const lb = lightness(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/* -------------------------------------------------------------------- glyph */

/**
 * One step of a line: the letter of a path command, always the absolute one, and its numbers. `M`, `L`, `C` and
 * `Q` take points (x, y, x, y …); `A` takes the two radii, the turn, the two flags and the point it ends at;
 * `Z` takes nothing.
 */
interface Step {
  letter: 'M' | 'L' | 'C' | 'Q' | 'A' | 'Z'
  values: number[]
}

/** A number to the two decimals artwork is written with: plenty for a picture a hundred units across. */
function rounded(n: number): number {
  return Number(n.toFixed(2))
}

function written(n: number): string {
  return rounded(n).toString()
}

/**
 * The glyph as the path data of ONE path, in the tile's own coordinates: every element of the glyph, moved and
 * scaled from its grid into the square at `at`. The artwork format has no group and no transform, so each
 * number is worked out here, the radii of arcs included. Empty when the glyph set has no such glyph, or nothing
 * of it can be drawn.
 */
function glyphPath(id: string, at: Outline['glyph']): string {
  // A glyph is a list of elements, and anything else the glyph set answers with is no glyph: looked up in a
  // plain object, the name of something every object has ("constructor", "toString") finds that thing.
  const found = glyphNodes(id)
  return signPath(Array.isArray(found) ? found : [], at)
}

/** The elements of a glyph as the path data of ONE path in a tile's own coordinates: see `glyphPath`. */
function signPath(nodes: readonly GlyphNode[], at: Outline['glyph']): string {
  const scale = at.size / GLYPH_GRID
  const left = at.x - at.size / 2
  const top = at.y - at.size / 2
  let d = ''
  for (const node of nodes) {
    const steps = stepsOf(node)
    // An element that cannot be read is left out: the rest of the glyph is still drawn.
    if (!steps || !steps.every((step) => step.values.every(Number.isFinite))) continue
    // Where the line is, and where the stretch it is on began, on the grid: an arc starts from where the line is.
    let x = 0
    let y = 0
    let startX = 0
    let startY = 0
    for (const { letter, values } of steps) {
      if (letter === 'Z') {
        d += 'Z'
        x = startX
        y = startY
        continue
      }
      const toX = values[values.length - 2]
      const toY = values[values.length - 1]
      if (letter === 'A') d += arcWritten(x, y, values, left, top, scale)
      else d += letter + values.map((value, i) => written((i % 2 === 0 ? left : top) + value * scale)).join(' ')
      x = toX
      y = toY
      if (letter === 'M') {
        startX = x
        startY = y
      }
    }
  }
  return d
}

/**
 * An arc of the glyph, from where the line is on the grid, written in the tile.
 *
 * Its two ends are written to two decimals, like every point. Its radii are not simply scaled: an arc is fixed
 * by its ends and its radii together, and the nearer it is to half a turn, the further a hair's difference
 * between the two moves its middle (a half turn 30 across whose radius is written 0.005 too long bulges by 0.4).
 * So the radii are worked out again from the ends as they are written, to keep the middle of the arc as far from
 * the line between its ends as the glyph has it, and are written to four decimals, cut and never rounded up: a
 * radius a hair too short for its ends is a half turn exactly, which is what it was.
 */
function arcWritten(fromX: number, fromY: number, values: readonly number[], left: number, top: number, scale: number): string {
  const [rx, ry, turn, large, sweep, toX, toY] = values
  const x0 = rounded(left + fromX * scale)
  const y0 = rounded(top + fromY * scale)
  const x1 = rounded(left + toX * scale)
  const y1 = rounded(top + toY * scale)
  // No radius, or nowhere to go: a straight line, as path data has it.
  if (!(rx > 0) || !(ry > 0) || (x0 === x1 && y0 === y1)) return `L${x1} ${y1}`
  // Lengths as the arc's own ellipse sees them: turned back, and stretched until the ellipse is a circle of radius rx.
  const angle = (turn * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const stretch = rx / ry
  const length = (dx: number, dy: number): number => Math.hypot(cos * dx + sin * dy, (cos * dy - sin * dx) * stretch)
  // How far the middle of that circle is from the line between the ends, on the grid: nothing for a half turn,
  // and for radii too short to reach from end to end, which path data takes as a half turn.
  const rise = Math.sqrt(Math.max(0, rx * rx - (length(toX - fromX, toY - fromY) / 2) ** 2))
  const radius = Math.hypot(rise * scale, length(x1 - x0, y1 - y0) / 2)
  const cut = (n: number): string => (Math.floor(n * 1e4 + 1e-6) / 1e4).toString()
  return `A${cut(radius)} ${cut(radius / stretch)} ${written(turn)} ${large} ${sweep} ${x1} ${y1}`
}

function numberOf(value: string | undefined): number {
  return value === undefined ? 0 : Number(value)
}

/** One element of a glyph as steps on the glyph's own grid, or null when it is not something that can be drawn. */
function stepsOf([tag, attrs]: GlyphNode): Step[] | null {
  switch (tag) {
    case 'path':
      return attrs.d === undefined ? null : pathSteps(attrs.d)
    case 'circle':
      return ellipseSteps(numberOf(attrs.cx), numberOf(attrs.cy), numberOf(attrs.r), numberOf(attrs.r))
    case 'ellipse':
      return ellipseSteps(numberOf(attrs.cx), numberOf(attrs.cy), numberOf(attrs.rx), numberOf(attrs.ry))
    case 'rect':
      return rectSteps(attrs)
    case 'line':
      return [
        { letter: 'M', values: [numberOf(attrs.x1), numberOf(attrs.y1)] },
        { letter: 'L', values: [numberOf(attrs.x2), numberOf(attrs.y2)] },
      ]
    case 'polyline':
    case 'polygon': {
      const numbers = (attrs.points ?? '').trim().split(/[\s,]+/).map(Number)
      if (numbers.length < 4 || numbers.length % 2 !== 0) return null
      const steps: Step[] = []
      for (let i = 0; i < numbers.length; i += 2) steps.push({ letter: i === 0 ? 'M' : 'L', values: [numbers[i], numbers[i + 1]] })
      if (tag === 'polygon') steps.push({ letter: 'Z', values: [] })
      return steps
    }
    default:
      return null
  }
}

/** A whole ellipse, as two half turns. (A dot that is filled is smaller than its line is wide: the line alone covers it.) */
function ellipseSteps(cx: number, cy: number, rx: number, ry: number): Step[] | null {
  if (!(rx > 0) || !(ry > 0)) return null
  return [
    { letter: 'M', values: [cx - rx, cy] },
    { letter: 'A', values: [rx, ry, 0, 1, 1, cx + rx, cy] },
    { letter: 'A', values: [rx, ry, 0, 1, 1, cx - rx, cy] },
    { letter: 'Z', values: [] },
  ]
}

function rectSteps(attrs: Readonly<Record<string, string>>): Step[] | null {
  const x = numberOf(attrs.x)
  const y = numberOf(attrs.y)
  const width = numberOf(attrs.width)
  const height = numberOf(attrs.height)
  if (!(width > 0) || !(height > 0)) return null
  // One radius stands for both when only one is given, and neither is more than half its side.
  const given = (value: string | undefined, other: string | undefined): number => Math.max(0, numberOf(value ?? other))
  const rx = Math.min(given(attrs.rx, attrs.ry), width / 2)
  const ry = Math.min(given(attrs.ry, attrs.rx), height / 2)
  const right = x + width
  const bottom = y + height
  if (!(rx > 0) || !(ry > 0)) {
    return [
      { letter: 'M', values: [x, y] },
      { letter: 'L', values: [right, y] },
      { letter: 'L', values: [right, bottom] },
      { letter: 'L', values: [x, bottom] },
      { letter: 'Z', values: [] },
    ]
  }
  const corner = (toX: number, toY: number): Step => ({ letter: 'A', values: [rx, ry, 0, 0, 1, toX, toY] })
  return [
    { letter: 'M', values: [x + rx, y] },
    { letter: 'L', values: [right - rx, y] },
    corner(right, y + ry),
    { letter: 'L', values: [right, bottom - ry] },
    corner(right - rx, bottom),
    { letter: 'L', values: [x + rx, bottom] },
    corner(x, bottom - ry),
    { letter: 'L', values: [x, y + ry] },
    corner(x + rx, y),
    { letter: 'Z', values: [] },
  ]
}

/** A control point of a curve, and whether the curve was a cubic or a quadratic one. */
interface Bend {
  letter: 'C' | 'Q'
  x: number
  y: number
}

/** How many numbers each path command is followed by. */
const TAKES: Readonly<Record<string, number>> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y
const GAP = /[\s,]*/y

/**
 * Path data as steps in absolute coordinates: relative commands, `H`, `V`, `S` and `T` are worked out, so that
 * what is left can be moved and scaled number by number, and joined to the steps of another element. Null when
 * the text is not path data.
 *
 * It reads path data as glyphs write it, which is as short as it can be: numbers that run into each other
 * ("1.5.5", "0-3"), a command's numbers given several times over, and the two flags of an arc with nothing
 * between them and the next number.
 */
function pathSteps(d: string): Step[] | null {
  const steps: Step[] = []
  let at = 0
  /** Where the line is, and where the stretch it is on began. */
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  /** The last control point of the curve before, which `S` (after a cubic) and `T` (after a quadratic) mirror. */
  let bend: Bend | null = null

  const gap = (): void => {
    GAP.lastIndex = at
    GAP.exec(d)
    at = GAP.lastIndex
  }
  const number = (): number | null => {
    gap()
    NUMBER.lastIndex = at
    const found = NUMBER.exec(d)
    if (!found) return null
    at = NUMBER.lastIndex
    return Number(found[0])
  }
  const flag = (): number | null => {
    gap()
    const character = d[at]
    if (character !== '0' && character !== '1') return null
    at++
    return Number(character)
  }

  for (gap(); at < d.length; gap()) {
    const command = d[at++]
    const letter = command.toUpperCase()
    const takes = TAKES[letter]
    if (takes === undefined) return null
    const relative = command !== letter
    if (letter === 'Z') {
      steps.push({ letter: 'Z', values: [] })
      x = startX
      y = startY
      bend = null
      continue
    }
    // A command's numbers may be given any number of times over; at least once.
    for (let round = 0; ; round++) {
      const v: number[] = []
      for (let i = 0; i < takes; i++) {
        const value = letter === 'A' && (i === 3 || i === 4) ? flag() : number()
        if (value === null) {
          if (i === 0 && round > 0) break
          return null
        }
        v.push(value)
      }
      if (v.length < takes) break
      const dx = relative ? x : 0
      const dy = relative ? y : 0
      let mirrored: Bend | null = null
      switch (letter) {
        case 'M':
          x = v[0] + dx
          y = v[1] + dy
          // Further points after a move are lines.
          if (round === 0) {
            startX = x
            startY = y
            steps.push({ letter: 'M', values: [x, y] })
          } else steps.push({ letter: 'L', values: [x, y] })
          break
        case 'L':
          x = v[0] + dx
          y = v[1] + dy
          steps.push({ letter: 'L', values: [x, y] })
          break
        case 'H':
          x = v[0] + dx
          steps.push({ letter: 'L', values: [x, y] })
          break
        case 'V':
          y = v[0] + dy
          steps.push({ letter: 'L', values: [x, y] })
          break
        case 'C':
        case 'S': {
          // `S` gives no first control point: it is the last one of the cubic before, mirrored in where the line
          // is (and where the line is, after anything else).
          const given = letter === 'C' ? 2 : 0
          const x1: number = given ? v[0] + dx : bend?.letter === 'C' ? 2 * x - bend.x : x
          const y1: number = given ? v[1] + dy : bend?.letter === 'C' ? 2 * y - bend.y : y
          const x2 = v[given] + dx
          const y2 = v[given + 1] + dy
          x = v[given + 2] + dx
          y = v[given + 3] + dy
          steps.push({ letter: 'C', values: [x1, y1, x2, y2, x, y] })
          mirrored = { letter: 'C', x: x2, y: y2 }
          break
        }
        case 'Q':
        case 'T': {
          // `T` gives no control point: it is the one of the quadratic before, mirrored the same way.
          const given = letter === 'Q' ? 2 : 0
          const x1: number = given ? v[0] + dx : bend?.letter === 'Q' ? 2 * x - bend.x : x
          const y1: number = given ? v[1] + dy : bend?.letter === 'Q' ? 2 * y - bend.y : y
          x = v[given] + dx
          y = v[given + 1] + dy
          steps.push({ letter: 'Q', values: [x1, y1, x, y] })
          mirrored = { letter: 'Q', x: x1, y: y1 }
          break
        }
        default:
          // An arc: its radii are lengths, its turn and flags are as they are, and it ends at a point.
          x = v[5] + dx
          y = v[6] + dy
          steps.push({ letter: 'A', values: [Math.abs(v[0]), Math.abs(v[1]), v[2], v[3], v[4], x, y] })
      }
      bend = mirrored
    }
  }
  // A line begins with a move: anything else is not a line that can be joined to the others.
  return steps.length > 0 && steps[0].letter === 'M' ? steps : null
}

/* ------------------------------------------------- what a framed tile shares with a tile */

// For ./frames.ts alone: the outlines, how a sign is written as one path, how a colour is mixed and told apart,
// how a number is written, and the line a tile is drawn with. Nothing here is drawn for a grammar.
export { contrast as colourContrast, GLYPH_LINE as TILE_GLYPH_LINE, mix as mixColours, OUTLINES as TILE_OUTLINES, ROUND as TILE_ROUND, signPath, written as tileNumber }
export type { Outline as TileOutline }
