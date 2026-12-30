import type { Color } from '../model/types'
import { fillBox } from './flatten'
import { keptRun, middleOf, RUN_LIMITS, runInBox, runKey, runSvg, sixDigits, stillTheMiddle } from './run'
import type { Run, RunStop } from './run'

/**
 * Artwork: a small picture a shape can be made of (the software-factory pack, and pictures people bring in).
 *
 * An artwork is a strict subset of SVG: a root <svg viewBox="0 0 W D"> whose direct children are simple filled
 * and stroked elements, listed back to front. From above (the 2D view and every export) it is drawn exactly as
 * the SVG; in 3D each filled element is extruded and the elements stand at increasing heights, so the artwork
 * becomes a layered relief. Elements marked data-role="body" take the shape's fill colour. An element marked
 * data-line="canvas" says that its line lies on the canvas beside the picture: a painter that knows its canvas
 * draws that line in the ink that reads there. Before the elements may stand one <defs> of gradients, and a fill
 * may name one of them (fill="url(#g1)"): the element then has the gradient's middle colour as its one fill, and
 * beside it how that fill runs (./run.ts).
 *
 * This file reads that format. It is deliberately not a general SVG parser: it keeps only what the format
 * allows and reports the rest, which also makes it safe to feed with files from anywhere.
 *
 * Safe means three things here, and every caller gets all three from `parseArtwork` and `serializeArtwork`:
 * - Nothing of the text as it came in survives except numbers, path letters and hex colours, so no script,
 *   event handler, style or reference can. The name of a gradient is not kept: the writer names each anew, g
 *   with a number.
 * - No text keeps the parser busy: it takes time in proportion to the length of the text (at most
 *   `ART_LIMITS.text` characters), whatever the text is made of. See `plainMarkup`. An element under a gradient
 *   that is said in its box is walked once over the points it flattens to, a bounded few for each curve.
 * - What is written is canonical: plain ASCII with no character that XML forbids, numbers to three decimals,
 *   and it reads back as exactly itself (`serializeArtwork(parseArtwork(text).artwork) === text` for any text
 *   `serializeArtwork` wrote).
 */

export type ArtTag = 'path' | 'rect' | 'circle' | 'ellipse' | 'polygon' | 'polyline' | 'line'
/** `mark` is what is drawn ON the body and takes a shape's mark colour (./mark.ts); a build that does not know it reads it as `detail`. */
export type ArtRole = 'body' | 'accent' | 'detail' | 'mark'

export interface ArtElement {
  tag: ArtTag
  /** Geometry attributes only (d, x, y, width, height, rx, ry, cx, cy, r, points, x1, y1, x2, y2). */
  geometry: Record<string, string>
  /** Fill colour, or null for no fill. */
  fill: Color | null
  /** How the fill runs from one colour to the next, where a gradient was kept; `fill` is then its middle colour. */
  run?: Run
  /** Stroke colour, or null for no stroke. */
  stroke: Color | null
  strokeWidth: number
  lineCap: 'butt' | 'round' | 'square'
  lineJoin: 'miter' | 'round' | 'bevel'
  fillRule: 'nonzero' | 'evenodd'
  /** 0..1 */
  opacity: number
  role: ArtRole
  /** Explicit height step in 3D (data-raise), or null to go by drawing order. */
  raise: number | null
  /**
   * Said of a line that lies on the canvas beside the picture, not on a fill of it (data-line="canvas"): the ink of
   * the canvas paints it (./painted.ts). A build that does not know the word says so and draws the line as written.
   */
  line?: 'canvas'
}

export interface Artwork {
  /** Footprint size in app units (the viewBox). */
  width: number
  depth: number
  elements: ArtElement[]
  /** Fill of the first body element: the colour a new shape made from this artwork starts with. */
  bodyFill: Color
  /** How tall the base stands in 3D for a new shape made from this artwork (the root's data-height), if it says. */
  height?: number
  /** Where the shape's name goes: under the shape (the default) or on its face (the root's data-label="face"). */
  label: 'below' | 'face'
}

export interface ParsedArtwork {
  /** Null when the text is not usable as artwork at all. */
  artwork: Artwork | null
  /** Everything that was dropped or repaired, in plain words. Empty for a clean file. */
  problems: string[]
}

const GEOMETRY: Record<ArtTag, readonly string[]> = {
  path: ['d'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  polygon: ['points'],
  polyline: ['points'],
  line: ['x1', 'y1', 'x2', 'y2'],
}

const PRESENTATION = new Set([
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'fill-rule',
  'opacity',
  'data-role',
  'data-raise',
  'data-line',
])

/** Attributes that carry no meaning for us and are dropped without comment. */
const IGNORED = new Set(['id', 'xmlns', 'xmlns:xlink', 'version', 'xml:space', 'data-name', 'aria-hidden', 'role'])

export const ART_LIMITS = {
  /**
   * Characters of artwork text, as it comes in and as it is written. The one limit for artwork wherever it
   * arrives from (a file, the clipboard, the API, a document): what `parseArtwork` accepts, a document keeps.
   */
  text: 300_000,
  /** A stricter count applies to the built-in pack (see its validator); this is what the app will accept at all. */
  elements: 60,
  pathData: 20_000,
  minSize: 8,
  maxSize: 2000,
  /** Largest data-raise. */
  raise: 5,
} as const

const NUMBERS_ONLY = /^[\s,\d.eE+-]*$/
const PATH_DATA = /^[\sMmLlHhVvCcSsQqTtAaZz,\d.eE+-]*$/

function colour(value: string | undefined, fallback: Color | null): { value: Color | null; ok: boolean } {
  if (value === undefined) return { value: fallback, ok: true }
  const v = value.trim().toLowerCase()
  if (v === 'none' || v === 'transparent') return { value: null, ok: true }
  const hex = sixDigits(v)
  return hex ? { value: hex, ok: true } : { value: fallback, ok: false }
}

/** A number as the format writes it: three decimals at most. What is read is rounded the way it will be written. */
function rounded(n: number): number {
  return Number(n.toFixed(3))
}

function number(value: string | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined) return fallback
  const v = Number.parseFloat(value)
  return Number.isFinite(v) ? rounded(Math.max(min, Math.min(max, v))) : fallback
}

/** A sentence for each attribute of an element that the format has no word for. */
function notOfTheFormat(tag: string, attrs: Record<string, string>, known: (name: string) => boolean): string[] {
  return Object.keys(attrs)
    .filter((name) => !known(name) && !IGNORED.has(name))
    .map((name) => `The "${name.slice(0, 30)}" attribute of a <${tag}> element is not part of the artwork format and was ignored.`)
}

function attributes(text: string): Record<string, string> {
  const out: Record<string, string> = Object.create(null) as Record<string, string>
  for (const m of text.matchAll(/([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const name = m[1].toLowerCase()
    if (!(name in out)) out[name] = m[2] ?? m[3] ?? ''
  }
  return out
}

/* ------------------------------------------------------------ gradients */

/** The elements that say a gradient, by their names in lower case, each with the name it is spoken of by. */
type GradientName = 'linearGradient' | 'radialGradient'
const GRADIENTS = new Map<string, GradientName>([
  ['lineargradient', 'linearGradient'],
  ['radialgradient', 'radialGradient'],
])

/** Whether an element of this name (in lower case) holds nothing that is drawn: a `<defs>` and a gradient. */
function holdsNoDrawing(name: string): boolean {
  return name === 'defs' || GRADIENTS.has(name)
}

/** What a gradient may say of itself, and a stop of itself, by attribute names in lower case. */
const GRADIENT_SAYS = new Set(['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'fx', 'fy', 'fr', 'gradientunits', 'gradienttransform', 'spreadmethod', 'href', 'xlink:href'])
const STOP_SAYS = new Set(['offset', 'stop-color', 'stop-opacity'])

const BLACK: Color = '#000000'
/** How many gradients a borrowed list of stops is followed through. */
const BORROWED_THROUGH = 5
const MIDDLE_USED = ' is not kept; its middle colour was used.'

/** Every sentence about gradients. Each is said once a picture, and one about a gradient only where a fill uses it. */
const RUN_SAYS = {
  radial: `A <radialGradient>${MIDDLE_USED}`,
  moved: `A gradient with a gradientTransform${MIDDLE_USED}`,
  spread: `A gradient with a spreadMethod${MIDDLE_USED}`,
  borrows: `A gradient that borrows from another (href)${MIDDLE_USED}`,
  ends: `A gradient whose x1, y1, x2 or y2 is not a number within ${RUN_LIMITS.reach}${MIDDLE_USED}`,
  noLength: `A gradient of no length${MIDDLE_USED}`,
  noBox: `A gradient across an element with no width or no height${MIDDLE_USED}`,
  stopsDropped: `A gradient keeps ${RUN_LIMITS.maxStops} colours; later ones were dropped.`,
  stopColour: 'A <stop> had a colour that is not a hex colour; black was used.',
  stopOpacity: 'A <stop> had a stop-opacity; it is read as opaque.',
  noStops: 'A gradient with no <stop> paints nothing.',
  borrowsFar: `A gradient that borrows its stops through more than ${BORROWED_THROUGH} others is not followed; it paints nothing.`,
  tooMany: `Only the first ${ART_LIMITS.elements} gradients were read.`,
  inside: 'A shape inside <defs> or a gradient is not drawn.',
} as const

/** The two ends of the line that a gradient runs along. */
type Line = Pick<Extract<Run, { kind: 'linear' }>, 'x1' | 'y1' | 'x2' | 'y2'>
const LINE_ENDS = ['x1', 'y1', 'x2', 'y2'] as const
const NO_LINE: Line = { x1: 0, y1: 0, x2: 0, y2: 0 }

/** A run as a gradient says it in the box of an element: its ends as fractions of the box, and its stops as they are kept. */
type SaidInBox = Line & Pick<Run, 'stops'>

/**
 * What a fill that names a gradient is painted with: one colour or none, and how it runs where that is kept. A
 * gradient in the picture's own units runs alike under every element (`run`); one in the box of its element
 * (`inBox`) runs by the box of each.
 */
interface Painted {
  fill: Color | null
  run?: Run
  inBox?: SaidInBox
  says: readonly string[]
}

/** A gradient as it is read. What it owes in sentences is said where a fill uses it: one that nothing uses says nothing. */
interface Gradient {
  /** Its own stops as they were read, no more of them than a run keeps. */
  stops: RunStop[]
  /** What is owed for its stops, by whichever gradient shows them: itself, or one that borrows them. */
  saysOfStops: string[]
  /** The gradient of this picture whose stops it shows while it has none of its own. */
  borrows: string | undefined
  /** Whether its ends are said in the box of each element that names it, as fractions, and not in the picture's own units. */
  inBox: boolean
  /** The line it runs along, where it says one that is kept. */
  line: Line
  /** Why it is one colour, where its own tag says so. */
  notKept: string | null
  /** What is owed for what its tag holds that the format has no word for. */
  says: string[]
  /** Worked out at its first use. */
  painted?: Painted
}

/** A number written plainly, with no unit and nothing after it; no number otherwise. It takes time by the length of the text. */
const PLAIN_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
function plainNumber(text: string): number {
  const said = text.trim()
  return PLAIN_NUMBER.test(said) ? Number(said) : Number.NaN
}

/** A plain number, or one with the percent sign after it, which is its hundredth; no number otherwise. */
function numberOrPercent(text: string): number {
  const said = text.trim()
  return said.endsWith('%') ? plainNumber(said.slice(0, -1)) / 100 : plainNumber(said)
}

/** Why a gradient is one colour by what its tag says: the first reason that holds, or null. */
function whyNotKept(said: GradientName, attrs: Record<string, string>): string | null {
  if (said === 'radialGradient') return RUN_SAYS.radial
  if (attrs.gradienttransform !== undefined) return RUN_SAYS.moved
  if (attrs.spreadmethod !== undefined && attrs.spreadmethod.trim() !== 'pad') return RUN_SAYS.spread
  if (attrs.href !== undefined || attrs['xlink:href'] !== undefined) return RUN_SAYS.borrows
  return null
}

function readGradient(said: GradientName, attrs: Record<string, string>, width: number): Gradient {
  let notKept = whyNotKept(said, attrs)
  let line = NO_LINE
  // Only the picture's own units are said by name: with no word of units, or any other, a gradient runs in the box of its element.
  const inBox = attrs.gradientunits?.trim() !== 'userSpaceOnUse'
  if (notKept === null) {
    // An end that is not said is SVG's own: nought, and for x2 the whole width, of the picture or of the box.
    const [whole, read] = inBox ? [1, numberOrPercent] : [width, plainNumber]
    const [x1, y1, x2, y2] = LINE_ENDS.map((end) => (attrs[end] === undefined ? (end === 'x2' ? whole : 0) : read(attrs[end])))
    // A fraction of a box is held to the reach once the box of an element has carried it into the picture.
    const reach = inBox ? Number.MAX_VALUE : RUN_LIMITS.reach
    if ([x1, y1, x2, y2].every((end) => Math.abs(end) <= reach)) line = { x1, y1, x2, y2 }
    else notKept = RUN_SAYS.ends
  }
  // Only a name of this picture is followed: an address is not.
  const lender = (attrs.href ?? attrs['xlink:href'])?.trim()
  return {
    stops: [],
    saysOfStops: [],
    borrows: lender?.startsWith('#') ? lender.slice(1) : undefined,
    inBox,
    line,
    notKept,
    says: notOfTheFormat(said, attrs, (name) => GRADIENT_SAYS.has(name)),
  }
}

/** Where a stop stands along its gradient, as a number or in percent; nought where it says neither, as SVG has it. */
function placeOf(said: string | undefined): number {
  const place = numberOrPercent(said ?? '')
  return Number.isFinite(place) ? place : 0
}

/** Gives a gradient the stop that a tag says. A stop past the last that a run keeps is not read. */
function takeStop(gradient: Gradient, inside: string): void {
  if (gradient.stops.length >= RUN_LIMITS.maxStops) {
    gradient.saysOfStops.push(RUN_SAYS.stopsDropped)
    return
  }
  const attrs = attributes(inside)
  const read = colour(attrs['stop-color'], BLACK)
  if (!read.ok || read.value === null) gradient.saysOfStops.push(RUN_SAYS.stopColour)
  if (attrs['stop-opacity'] !== undefined && plainNumber(attrs['stop-opacity']) !== 1) gradient.saysOfStops.push(RUN_SAYS.stopOpacity)
  gradient.saysOfStops.push(...notOfTheFormat('stop', attrs, (name) => STOP_SAYS.has(name)))
  gradient.stops.push({ offset: placeOf(attrs.offset), color: read.value ?? BLACK })
}

/** The gradients of a picture: the first of each name among those that are read, and the names of those that are not. */
interface Gradients {
  named: Map<string, Gradient>
  unread: Set<string>
}

/**
 * The gradients of a picture by their names, the first of a name. They are read before the elements, so that a
 * fill is tied to a gradient wherever in the picture it stands. No more are read than a picture has elements:
 * of a later one only the name is kept, so that a fill that names it can say why it is not that gradient.
 */
function gradientsOf(tags: readonly Tag[], width: number, problems: string[]): Gradients {
  const named = new Map<string, Gradient>()
  const unread = new Set<string>()
  // The gradients that are open around a tag, the innermost last; null stands for one that is not read.
  const open: Array<Gradient | null> = []
  let met = 0
  for (const tag of tags) {
    const said = GRADIENTS.get(tag.name)
    if (!said) {
      const owner = open[open.length - 1]
      if (tag.name === 'stop' && !tag.ends && owner) takeStop(owner, tag.inside)
      continue
    }
    if (tag.ends) {
      open.pop()
      continue
    }
    met++
    if (met === ART_LIMITS.elements + 1) problems.push(RUN_SAYS.tooMany)
    let gradient: Gradient | null = null
    if (met <= ART_LIMITS.elements) {
      const attrs = attributes(tag.inside)
      gradient = readGradient(said, attrs, width)
      if (attrs.id && !named.has(attrs.id)) named.set(attrs.id, gradient)
    } else {
      const { id } = attributes(tag.inside)
      if (id) unread.add(id)
    }
    if (!tag.endsItself) open.push(gradient)
  }
  return { named, unread }
}

/**
 * Whether a run, as `keptRun` holds it, is one that a picture keeps: along a line of some length, through two
 * colours or more. The reader and the writer both ask here, so that what is written reads back as itself.
 */
function isKept(run: Run): boolean {
  return run.kind === 'linear' && run.stops.length >= RUN_LIMITS.minStops && (run.x1 !== run.x2 || run.y1 !== run.y2)
}

function paintOf(gradient: Gradient, named: ReadonlyMap<string, Gradient>): Painted {
  // The gradients that were asked for stops, this one first: a ring of borrowing ends where it comes to one of them again.
  const asked = [gradient]
  let lender = gradient
  let tooFar = false
  while (lender.stops.length === 0 && lender.borrows !== undefined) {
    const next = named.get(lender.borrows)
    if (!next || asked.includes(next)) break
    if (asked.length > BORROWED_THROUGH) {
      tooFar = true
      break
    }
    asked.push(next)
    lender = next
  }
  // SVG paints nothing for a gradient of no stops; stops that are further away than is followed are not found.
  if (lender.stops.length === 0) return { fill: null, says: [...gradient.says, tooFar ? RUN_SAYS.borrowsFar : RUN_SAYS.noStops] }
  const run = keptRun({ kind: 'linear', ...gradient.line, stops: lender.stops })
  const fill = middleOf(run)
  const says = [...gradient.says, ...lender.saysOfStops]
  if (gradient.notKept !== null) return { fill, says: [gradient.notKept, ...says] }
  // A gradient of one stop is that colour, exactly.
  if (run.stops.length < RUN_LIMITS.minStops) return { fill, says }
  if (gradient.inBox) return { fill, inBox: { ...gradient.line, stops: run.stops }, says }
  // A gradient of no length is not what SVG paints for it.
  return isKept(run) ? { fill, run, says } : { fill, says: [RUN_SAYS.noLength, ...says] }
}

/**
 * A gradient of the box under one element: the run in the picture's own units as it is kept, or the sentence of
 * why the element is one colour.
 */
function runAcross(said: SaidInBox, tag: ArtTag, geometry: Readonly<Record<string, string>>): { run: Run } | { not: string } {
  const box = fillBox(tag, geometry)
  if (box === null) return { not: RUN_SAYS.noBox }
  const worked = runInBox(said, box)
  if (worked === null) return { not: RUN_SAYS.ends }
  const run = keptRun(worked)
  return isKept(run) ? { run } : { not: RUN_SAYS.noLength }
}

/** A fill that names something of its picture, `url(#name)` with the name bare or in quotes, and what is written after it. */
const NAMES = /^url\(\s*(?:#([^\s"')]+)|"#([^"]+)"|'#([^']+)')\s*\)(.*)$/is
function nameIn(fill: string | undefined): { name: string; after: string } | null {
  const found = fill === undefined ? null : NAMES.exec(fill.trim())
  return found ? { name: found[1] ?? found[2] ?? found[3], after: found[4].trim() } : null
}

/* ------------------------------------------------------------ the one walk */

/**
 * Whitespace other than a space, a tab and a line feed: form feed, vertical tab, carriage return, no-break
 * space, the Unicode separators, the byte-order mark. The expressions below let all of it through inside path
 * data and point lists (it is `\s`), where some of it is illegal in XML and all of it means a plain space.
 */
const ODD_SPACE = /[^\S\n\t ]/g

/** `text` without every stretch from an `open` to the next `close` after it. An `open` that is never closed stays. */
export function without(text: string, open: RegExp, close: string): string {
  let kept = ''
  let from = 0
  open.lastIndex = 0
  for (let found = open.exec(text); found; found = open.exec(text)) {
    const end = text.indexOf(close, found.index + found[0].length)
    if (end < 0) break
    kept += text.slice(from, found.index)
    from = end + close.length
    open.lastIndex = from
  }
  return from === 0 ? text : kept + text.slice(from)
}

/** A name, and the quoted value that follows it if one does: what `attributes` takes for an attribute. */
const ATTRIBUTE = /([A-Za-z_:][-A-Za-z0-9_:.]*)(?:\s*=\s*(?:"[^"]*"|'[^']*'))?/y
const TAG_NAME = /[A-Za-z][A-Za-z0-9:-]*/y
const TAG_REST = /[^<>]*/y

function isWordCharacter(character: string | undefined): boolean {
  return character !== undefined && /\w/.test(character)
}

/** The attributes in the inside of a tag, each written as it was and set apart by a space: ` a="1" b='2'`. */
function plainAttributes(inside: string): string {
  let out = ''
  let at = 0
  while (at < inside.length) {
    ATTRIBUTE.lastIndex = at
    const found = ATTRIBUTE.exec(inside)
    if (!found) {
      at++
      continue
    }
    // A name with no quoted value after it is no attribute to the reader. It is stepped over whole.
    if (found[0].length > found[1].length) out += ` ${found[0]}`
    at = ATTRIBUTE.lastIndex
  }
  return out
}

/**
 * Artwork text boiled down to what `readArtwork` finds in it: the `<svg>` tag and the tags after it, each with
 * its attributes, where a `<defs>` and a gradient end, and nothing in between.
 *
 * `readArtwork` picks tags and attributes out of the text with regular expressions. Over text that almost
 * matches, those start again from every character: 300 KB of the letter "a" inside a tag keeps them busy for
 * most of a minute, and a file from anywhere must not be able to freeze the app like that. So the picking is
 * done here first, in one walk over the text, and the expressions are handed text in which everything they
 * look for is found at the first attempt.
 *
 * Nothing is decided here about what is artwork. This finds exactly what the expressions find (the tests
 * compare the two on text of every kind), so the verdict on the result is the verdict on the original: which
 * elements there are, which are refused, what is wrong with them.
 */
export function plainMarkup(text: string): string {
  // As the reader does, in its order: comments, processing instructions and the document type go first.
  const source = without(without(without(text, /<!--/g, '-->'), /<\?/g, '?>'), /<!doctype/gi, '>')

  // The root is the first "<svg" that is closed at all; its inside runs to the first ">" whatever comes before.
  const root = /<svg\b/i.exec(source)
  const rootEnd = root ? source.indexOf('>', root.index) : -1
  if (!root || rootEnd < 0) return ''
  // A "<" inside a value of the root would be mistaken for the start of a tag (or a comment) in what is written
  // here. No value the reader takes from the root means anything with one in it, with "?" in its place or not.
  const tags = [`<svg${plainAttributes(source.slice(root.index + 4, rootEnd)).replace(/</g, '?')}>`]

  let at = rootEnd + 1
  for (let open = source.indexOf('<', at); open >= 0; open = source.indexOf('<', at)) {
    at = open + 1
    const ends = source[at] === '/'
    const nameStart = ends ? at + 1 : at
    TAG_NAME.lastIndex = nameStart
    if (!TAG_NAME.exec(source)) continue
    // The name ends on a word boundary: the reader gives up characters from its end until it does.
    let nameEnd = TAG_NAME.lastIndex
    while (nameEnd > nameStart && isWordCharacter(source[nameEnd - 1]) === isWordCharacter(source[nameEnd])) nameEnd--
    if (nameEnd === nameStart) continue
    TAG_REST.lastIndex = nameEnd
    TAG_REST.exec(source)
    const end = TAG_REST.lastIndex
    // Not closed before the next tag opens (or the text ends): not a tag. The walk goes on from that "<".
    if (source[end] !== '>') {
      at = end
      continue
    }
    const name = source.slice(nameStart, nameEnd)
    // The reader asks where one of these ends, by its own tag or by the "/" of the tag that began it, and of no other.
    const endTold = holdsNoDrawing(name.toLowerCase())
    if (ends) {
      if (endTold) tags.push(`</${name}>`)
    } else {
      // A name that ends in "-" or ":" only reads back as itself with a word character after it.
      const boundary = isWordCharacter(name[name.length - 1]) ? '' : '_'
      tags.push(`<${name}${boundary}${plainAttributes(source.slice(nameEnd, end))}${endTold && source[end - 1] === '/' ? '/' : ''}>`)
    }
    at = end + 1
  }
  // Nothing between the tags: what is handed on is then never much longer than what came in.
  return tags.join('')
}

/** Said of a picture of which nothing is left to draw. */
export const NOTHING_DRAWN = 'There is nothing to draw in the artwork.'

/** What is said of a `<text>` element that reaches the reader: the format keeps the outlines of letters, and where they are made. */
const TEXT_IGNORED =
  '<text> is not part of the artwork format and was ignored: artwork keeps a word as paths of its letters. A picture sent as "artSvg" with addShape or updateShape has the words of its <text> elements laid out as such paths.'

/** One tag of the text: its name in lower case, what stands in it after the name, whether it ends an element (`</a>`) and whether it ends itself (`<a/>`). */
interface Tag {
  name: string
  inside: string
  ends: boolean
  endsItself: boolean
}

function tagsOf(body: string): Tag[] {
  return Array.from(body.matchAll(/<(\/?)([A-Za-z][A-Za-z0-9:-]*)\b([^<>]*?)(\/?)>/g), (m) => ({ name: m[2].toLowerCase(), inside: m[3], ends: m[1] === '/', endsItself: m[4] === '/' }))
}

/**
 * Reads artwork from SVG text. Anything outside the format is dropped and reported in `problems`;
 * `artwork` is null only when nothing usable is left (no root, no viewBox, no elements).
 *
 * This is the way in for artwork from anywhere: it takes time in proportion to the length of the text and no
 * more, whatever the text holds, and refuses text longer than `ART_LIMITS.text`.
 */
export function parseArtwork(text: string): ParsedArtwork {
  if (typeof text !== 'string' || text.length > ART_LIMITS.text) {
    return { artwork: null, problems: ['The artwork is not text of a sensible size.'] }
  }
  return readArtwork(plainMarkup(text.replace(ODD_SPACE, ' ')))
}

/**
 * The reading itself, by regular expressions. Only for text that `plainMarkup` has been over: on anything else
 * it finds the same things but may take minutes to. Exported for the tests that hold `plainMarkup` to it.
 */
export function readArtwork(text: string): ParsedArtwork {
  const problems: string[] = []
  const source = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '')

  const root = /<svg\b([^>]*)>/i.exec(source)
  if (!root) return { artwork: null, problems: ['There is no <svg> element.'] }
  const rootAttrs = attributes(root[1])
  const box = (rootAttrs.viewbox ?? '').trim().split(/[\s,]+/).map(Number)
  let width = box[2]
  let depth = box[3]
  if (box.length !== 4 || !box.every(Number.isFinite)) {
    // No usable viewBox: fall back to width / height, which many files have instead.
    width = Number.parseFloat(rootAttrs.width ?? '')
    depth = Number.parseFloat(rootAttrs.height ?? '')
    if (!(width > 0) || !(depth > 0)) return { artwork: null, problems: ['The <svg> element has no usable viewBox.'] }
    problems.push('The <svg> element has no viewBox; its width and height were used.')
  } else if (box[0] !== 0 || box[1] !== 0) {
    problems.push('The viewBox does not start at 0 0; the artwork may be drawn off-centre.')
  }
  // Held to the limits as it will be written, so that what is written is within them too.
  width = rounded(width)
  depth = rounded(depth)
  if (!(width >= ART_LIMITS.minSize && width <= ART_LIMITS.maxSize && depth >= ART_LIMITS.minSize && depth <= ART_LIMITS.maxSize)) {
    return { artwork: null, problems: [`The artwork must be between ${ART_LIMITS.minSize} and ${ART_LIMITS.maxSize} units on each side.`] }
  }

  const tags = tagsOf(source.slice(root.index + root[0].length))
  const gradients = gradientsOf(tags, width, problems)
  const elements: ArtElement[] = []
  const refused = new Set<string>()
  const saidOfRuns = new Set<string>()
  // The gradients whose sentences are said: a gradient speaks once, however many elements name it.
  const spoken = new Set<Painted>()
  const sayOnce = (sentence: string): void => {
    if (saidOfRuns.has(sentence)) return
    saidOfRuns.add(sentence)
    problems.push(sentence)
  }
  // How many `<defs>` and gradients are open around a tag: inside one, nothing is drawn.
  let held = 0
  for (const { name: tag, inside, ends, endsItself } of tags) {
    if (holdsNoDrawing(tag)) {
      if (ends) held = Math.max(0, held - 1)
      else if (!endsItself) held++
      continue
    }
    if (ends) continue
    if (!Object.hasOwn(GEOMETRY, tag)) {
      if (tag !== 'svg' && !(tag === 'stop' && held > 0)) refused.add(tag)
      continue
    }
    if (held > 0) {
      sayOnce(RUN_SAYS.inside)
      continue
    }
    if (elements.length >= ART_LIMITS.elements) {
      problems.push(`Only the first ${ART_LIMITS.elements} elements were kept.`)
      break
    }
    const attrs = attributes(inside)
    const artTag = tag as ArtTag
    const geometry: Record<string, string> = {}
    let sound = true
    let long = ''
    for (const name of GEOMETRY[artTag]) {
      const value = attrs[name]
      if (value === undefined) continue
      const allowed = name === 'd' ? PATH_DATA : NUMBERS_ONLY
      if (!allowed.test(value) || value.length > ART_LIMITS.pathData) {
        sound = false
        if (value.length > ART_LIMITS.pathData) long = name
        break
      }
      // One plain space wherever there was whitespace: it only ever separates numbers, and a line break or a
      // tab inside an attribute would not survive a real XML parser as itself.
      geometry[name] = value.trim().replace(/\s+/g, ' ')
    }
    if (!sound) {
      problems.push(long ? `A <${tag}> element was dropped: its "${long}" has more than ${ART_LIMITS.pathData} characters.` : `A <${tag}> element had geometry that could not be read and was dropped.`)
      continue
    }
    problems.push(...notOfTheFormat(tag, attrs, (name) => GEOMETRY[artTag].includes(name) || PRESENTATION.has(name)))
    const open = artTag === 'line' || artTag === 'polyline'
    // A fill may name a gradient of the picture; an open shape has no fill to run.
    const named = open ? null : nameIn(attrs.fill)
    const gradient = named ? gradients.named.get(named.name) : undefined
    const painted = gradient ? (gradient.painted ??= paintOf(gradient, gradients.named)) : undefined
    // A name that is no gradient of this picture gives way to the colour written after it, as SVG has it; so
    // does the name of a gradient that was not read, which says so.
    const notRead = named !== null && !gradient && gradients.unread.has(named.name)
    const fill = painted ? { value: painted.fill, ok: true } : colour(named ? named.after : attrs.fill, BLACK)
    const stroke = colour(attrs.stroke, null)
    if (painted && !spoken.has(painted)) {
      spoken.add(painted)
      painted.says.forEach(sayOnce)
    }
    let run = painted?.run
    if (painted?.inBox) {
      const across = runAcross(painted.inBox, artTag, geometry)
      if ('run' in across) run = across.run
      else sayOnce(across.not)
    }
    if (notRead) {
      problems.push(`A <${tag}> element had a fill that names a gradient past the first ${ART_LIMITS.elements}, which was not read; ${fill.ok ? 'the colour after it' : 'black'} was used.`)
    } else if (!fill.ok) {
      problems.push(`A <${tag}> element had a fill that is not a hex colour; black was used.`)
    }
    if (!stroke.ok) problems.push(`A <${tag}> element had a stroke that is not a hex colour; it has no stroke.`)
    const said = attrs['data-role']
    const role = said === 'body' || said === 'accent' || said === 'mark' ? said : 'detail'
    const raise = attrs['data-raise'] === undefined ? null : Math.round(number(attrs['data-raise'], 0, 0, ART_LIMITS.raise))
    const cap = attrs['stroke-linecap']
    const join = attrs['stroke-linejoin']
    const element: ArtElement = {
      tag: artTag,
      geometry,
      // Open shapes are marks, never masses.
      fill: open ? null : fill.value,
      stroke: stroke.value,
      strokeWidth: stroke.value ? number(attrs['stroke-width'], 1, 0.1, 100) : 0,
      lineCap: cap === 'butt' || cap === 'square' ? cap : 'round',
      lineJoin: join === 'miter' || join === 'bevel' ? join : 'round',
      fillRule: attrs['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero',
      opacity: number(attrs.opacity, 1, 0, 1),
      role,
      raise,
    }
    if (element.fill === null && element.stroke === null) continue // draws nothing
    if (element.stroke && attrs['data-line'] === 'canvas') element.line = 'canvas'
    if (run) element.run = run
    elements.push(element)
  }
  for (const tag of refused) problems.push(tag === 'text' ? TEXT_IGNORED : `<${tag.slice(0, 30)}> is not part of the artwork format and was ignored.`)
  if (elements.length === 0) return { artwork: null, problems: [...problems, NOTHING_DRAWN] }

  // Something has to take the shape's colour: without a marked body, the largest-looking candidate is the first fill.
  if (!elements.some((e) => e.role === 'body' && e.fill)) {
    const first = elements.find((e) => e.fill)
    if (first) first.role = 'body'
  }
  const bodyFill = elements.find((e) => e.role === 'body' && e.fill)?.fill ?? '#8a94a6'
  const artwork: Artwork = { width, depth, elements, bodyFill, label: rootAttrs['data-label'] === 'face' ? 'face' : 'below' }
  const height = Number.parseFloat(rootAttrs['data-height'] ?? '')
  if (Number.isFinite(height)) artwork.height = rounded(Math.max(1, Math.min(400, height)))
  return { artwork, problems }
}

/**
 * What the root of an artwork says as the app writes it out (`serializeArtwork`), in that order. Whoever holds a
 * picture from outside to the format lets its root say these and nothing else (./check.ts).
 */
export const ROOT_SAYS = ['xmlns', 'viewBox', 'data-height', 'data-label'] as const

/**
 * The artwork as canonical SVG text: exactly the format, nothing else. Safe to store and to put in a page.
 * Reading the text back and writing it again gives the same text, in one pass.
 */
export function serializeArtwork(art: Artwork): string {
  const f = (n: number) => rounded(n).toString()
  // The gradients that are written, each once, by its key: the number in its name is its place by first use.
  const numbers = new Map<string, number>()
  const defs: string[] = []
  const fillOf = (e: ArtElement): string => {
    if (!e.fill) return 'none'
    const run = e.run && keptRun(e.run)
    // A colour of the person's over a run, and a run that the reader would not keep, are written as one colour.
    if (!run || !isKept(run) || !stillTheMiddle(e.fill, run)) return e.fill
    const key = runKey(run)
    let n = numbers.get(key)
    if (n === undefined) {
      n = numbers.size + 1
      numbers.set(key, n)
      defs.push(`    ${runSvg(run, n)}\n`)
    }
    return `url(#g${n})`
  }
  const lines = art.elements.map((e) => {
    const parts: string[] = []
    for (const name of GEOMETRY[e.tag]) if (e.geometry[name] !== undefined) parts.push(`${name}="${e.geometry[name]}"`)
    parts.push(`fill="${fillOf(e)}"`)
    if (e.stroke) {
      parts.push(`stroke="${e.stroke}"`, `stroke-width="${f(e.strokeWidth)}"`, `stroke-linecap="${e.lineCap}"`, `stroke-linejoin="${e.lineJoin}"`)
    }
    if (e.fillRule === 'evenodd') parts.push('fill-rule="evenodd"')
    // Judged as it would be written: an opacity that rounds to 1 is 1, and is left out like any other.
    if (rounded(e.opacity) < 1) parts.push(`opacity="${f(e.opacity)}"`)
    if (e.role !== 'detail') parts.push(`data-role="${e.role}"`)
    if (e.raise !== null) parts.push(`data-raise="${e.raise}"`)
    if (e.stroke && e.line === 'canvas') parts.push('data-line="canvas"')
    return `  <${e.tag} ${parts.join(' ')}/>`
  })
  const height = (art.height !== undefined ? ` data-height="${f(art.height)}"` : '') + (art.label === 'face' ? ' data-label="face"' : '')
  const head = defs.length > 0 ? `  <defs>\n${defs.join('')}  </defs>\n` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(art.width)} ${f(art.depth)}"${height}>\n${head}${lines.join('\n')}\n</svg>\n`
}
