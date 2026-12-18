import type { Color } from '../model/types'

/**
 * Artwork: a small picture a shape can be made of (the software-factory pack, and pictures people bring in).
 *
 * An artwork is a strict subset of SVG: a root <svg viewBox="0 0 W D"> whose direct children are simple filled
 * and stroked elements, listed back to front. From above (the 2D view and every export) it is drawn exactly as
 * the SVG; in 3D each filled element is extruded and the elements stand at increasing heights, so the artwork
 * becomes a layered relief. Elements marked data-role="body" take the shape's fill colour. An element marked
 * data-line="canvas" says that its line lies on the canvas beside the picture: a painter that knows its canvas
 * draws that line in the ink that reads there.
 *
 * This file reads that format. It is deliberately not a general SVG parser: it keeps only what the format
 * allows and reports the rest, which also makes it safe to feed with files from anywhere.
 *
 * Safe means three things here, and every caller gets all three from `parseArtwork` and `serializeArtwork`:
 * - Nothing of the text as it came in survives except numbers, path letters and hex colours, so no script,
 *   event handler, style or reference can.
 * - No text keeps the parser busy: it takes time in proportion to the length of the text (at most
 *   `ART_LIMITS.text` characters), whatever the text is made of. See `plainMarkup`.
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

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const NUMBERS_ONLY = /^[\s,\d.eE+-]*$/
const PATH_DATA = /^[\sMmLlHhVvCcSsQqTtAaZz,\d.eE+-]*$/

function colour(value: string | undefined, fallback: Color | null): { value: Color | null; ok: boolean } {
  if (value === undefined) return { value: fallback, ok: true }
  const v = value.trim().toLowerCase()
  if (v === 'none' || v === 'transparent') return { value: null, ok: true }
  if (HEX.test(v)) {
    const hex = v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v
    return { value: hex, ok: true }
  }
  return { value: fallback, ok: false }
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

function attributes(text: string): Record<string, string> {
  const out: Record<string, string> = Object.create(null) as Record<string, string>
  for (const m of text.matchAll(/([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const name = m[1].toLowerCase()
    if (!(name in out)) out[name] = m[2] ?? m[3] ?? ''
  }
  return out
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
 * its attributes, and nothing in between.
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
    TAG_NAME.lastIndex = at
    if (!TAG_NAME.exec(source)) continue
    // The name ends on a word boundary: the reader gives up characters from its end until it does.
    let nameEnd = TAG_NAME.lastIndex
    while (nameEnd > at && isWordCharacter(source[nameEnd - 1]) === isWordCharacter(source[nameEnd])) nameEnd--
    if (nameEnd === at) continue
    TAG_REST.lastIndex = nameEnd
    TAG_REST.exec(source)
    const end = TAG_REST.lastIndex
    // Not closed before the next tag opens (or the text ends): not a tag. The walk goes on from that "<".
    if (source[end] !== '>') {
      at = end
      continue
    }
    const name = source.slice(at, nameEnd)
    // A name that ends in "-" or ":" only reads back as itself with a word character after it.
    const boundary = isWordCharacter(name[name.length - 1]) ? '' : '_'
    tags.push(`<${name}${boundary}${plainAttributes(source.slice(nameEnd, end))}>`)
    at = end + 1
  }
  // Nothing between the tags: what is handed on is then never much longer than what came in.
  return tags.join('')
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

  const body = source.slice(root.index + root[0].length)
  const elements: ArtElement[] = []
  const refused = new Set<string>()
  for (const m of body.matchAll(/<([A-Za-z][A-Za-z0-9:-]*)\b([^<>]*?)\/?>/g)) {
    const tag = m[1].toLowerCase()
    if (!Object.hasOwn(GEOMETRY, tag)) {
      if (tag !== 'svg') refused.add(tag)
      continue
    }
    if (elements.length >= ART_LIMITS.elements) {
      problems.push(`Only the first ${ART_LIMITS.elements} elements were kept.`)
      break
    }
    const attrs = attributes(m[2])
    const artTag = tag as ArtTag
    const geometry: Record<string, string> = {}
    let sound = true
    for (const name of GEOMETRY[artTag]) {
      const value = attrs[name]
      if (value === undefined) continue
      const allowed = name === 'd' ? PATH_DATA : NUMBERS_ONLY
      if (!allowed.test(value) || value.length > ART_LIMITS.pathData) {
        sound = false
        break
      }
      // One plain space wherever there was whitespace: it only ever separates numbers, and a line break or a
      // tab inside an attribute would not survive a real XML parser as itself.
      geometry[name] = value.trim().replace(/\s+/g, ' ')
    }
    if (!sound) {
      problems.push(`A <${tag}> element had geometry that could not be read and was dropped.`)
      continue
    }
    for (const name of Object.keys(attrs)) {
      if (GEOMETRY[artTag].includes(name) || PRESENTATION.has(name) || IGNORED.has(name)) continue
      problems.push(`The "${name.slice(0, 30)}" attribute of a <${tag}> element is not part of the artwork format and was ignored.`)
    }
    const fill = colour(attrs.fill, '#000000')
    const stroke = colour(attrs.stroke, null)
    if (!fill.ok) problems.push(`A <${tag}> element had a fill that is not a hex colour; black was used.`)
    if (!stroke.ok) problems.push(`A <${tag}> element had a stroke that is not a hex colour; it has no stroke.`)
    const open = artTag === 'line' || artTag === 'polyline'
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
    elements.push(element)
  }
  for (const tag of refused) problems.push(`<${tag.slice(0, 30)}> is not part of the artwork format and was ignored.`)
  if (elements.length === 0) return { artwork: null, problems: [...problems, 'There is nothing to draw in the artwork.'] }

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
  const lines = art.elements.map((e) => {
    const parts: string[] = []
    for (const name of GEOMETRY[e.tag]) if (e.geometry[name] !== undefined) parts.push(`${name}="${e.geometry[name]}"`)
    parts.push(`fill="${e.fill ?? 'none'}"`)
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
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(art.width)} ${f(art.depth)}"${height}>\n${lines.join('\n')}\n</svg>\n`
}
