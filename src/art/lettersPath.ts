/**
 * The letters of one `<text>` element of a picture, laid out as paths.
 *
 * The artwork format keeps no text (./parse.ts): what is kept of a word is the outline of its letters, as path
 * data in the units of the picture, made from the table of the outlines of the monospace font. An element is
 * cut into paths between its letters by their count, so that every path has room in the format wherever the
 * letters stand, and the same words are cut alike in every picture. Two signs that would read as one region
 * in relief where they share a path (two underscores side by side) stand in paths of their own. Nothing of the
 * element survives but numbers, the four path letters of the table and a hex colour: the words are kept nowhere,
 * no attribute is copied, and a sentence about the element repeats nothing of it.
 *
 * What is read, and nothing else:
 * - The words: printable ASCII (U+0020 to U+007E). White space (a space, a tab, a line break) in a run is one
 *   space and none at the ends, so the words stand on one line. The five named entities of XML are read. A
 *   character reference by its number, any other entity, a CDATA section, a child element or any other character
 *   leaves the whole element out.
 * - `x`, `y` and `font-size`, one plain number each; `fill`, a hex colour; `text-anchor` and `font-weight`, each
 *   from a closed list; `data-role` and `data-raise` as the parser reads them of any element. Every path of
 *   an element says one raise: the one that the element says, or the low raise of letters. Around a value
 *   only the white space of the words is taken. One of them that is said and is not sound leaves the element
 *   out. Every other attribute is said once and never read.
 *
 * The width of the words is their count times the advance of the font times the font size: nothing is measured
 * on a canvas or by a font of the machine. A letter whose outline reaches outside the frame of the picture is
 * left out and said. Where a group moves the letters, whoever reads the groups hands their move in: a letter is
 * held to the frame at the place where the group sets it, and its path is written as the element puts it.
 *
 * The words are walked once and no further than the first letter past the bound, so the time is in proportion
 * to the length of what was sent, whatever it is made of.
 */

import { MONO_OUTLINES } from '../assets/fonts/dejavu-sans-mono/monoOutlines'
import type { Color } from '../model/types'
import { flattenPath, toRegions } from './flatten'
import { ART_LIMITS } from './parse'
import type { ArtRole } from './parse'
import { sixDigits } from './run'

export const LETTERS_LIMITS = {
  /** Letters of one element, counted after its white space is folded. */
  element: 40,
  /** Letters of all the elements of one picture. */
  picture: 200,
  /**
   * Letters of one path. The longest sign of the table is 1,285 characters of path where every number has the
   * seven of the largest picture, so this many of it stay within `ART_LIMITS.pathData`.
   */
  path: 15,
  /** The least font size, in units of the picture; the most is the depth of the picture. */
  leastSize: 4,
  /** The font size of an element that says none: what SVG calls medium. */
  unsaidSize: 16,
  /** How far from the corner of the picture `x` and `y` may lie, either way. */
  place: ART_LIMITS.maxSize,
  /** Letters of one picture that are laid out and then not kept: past this many, no further element is laid out. */
  unkept: 200,
} as const

/**
 * How many steps the letters of an element that says no raise stand above the highest part of the picture
 * before them: the least at which letters stand out in 3D. Without a raise the relief sets an element as
 * high as its place in the picture, which would give each path of a word a height of its own.
 */
export const LETTERS_RAISE = 1

/** A `<text>` element as it was sent. */
export interface TextSaid {
  /** Its attributes by their names in lower case. */
  readonly attrs: Readonly<Record<string, string>>
  /** What stands between its opening and its closing tag. */
  readonly inside: string
}

/** The frame of the picture, in its units. */
export interface LettersFrame {
  readonly width: number
  readonly depth: number
}

/** Where a point that an element draws stands in the picture once the groups around the element have moved it. */
export type Moved = (x: number, y: number) => { x: number; y: number }

/** The letters of an element as a path. */
export interface LaidLetters {
  /**
   * The letters in the order of the words, as the path data of one path or more in the units of the picture: M,
   * L, Q, Z and numbers alone. A hole runs against the ring around it. No letter is cut in two.
   */
  readonly paths: readonly string[]
  readonly fill: Color
  readonly role: ArtRole
  /** The raise that the element says, null where it says none: `pathElements` then gives its paths one. */
  readonly raise: number | null
  /** How many letters the element has, the ones left out at the frame too: what counts towards the bound of a picture. */
  readonly letters: number
  /** What was sent and not drawn, a fixed sentence each. */
  readonly said: readonly string[]
}

/** An element that is left out, with the one sentence of its reason. */
export interface LettersRefused {
  readonly refused: string
  /** How many letters were laid out before the element was left out; unsaid where it was refused at its words or its values. */
  readonly letters?: number
}

const LEFT_OUT = 'A <text> element was left out: '

export const LETTERS_SAY = {
  child: `${LEFT_OUT}it holds another element, and only plain words are read.`,
  cdata: `${LEFT_OUT}it holds a CDATA section, and only plain words are read.`,
  comment: `${LEFT_OUT}it holds a comment, and only plain words are read.`,
  instruction: `${LEFT_OUT}it holds a processing instruction, and only plain words are read.`,
  declaration: `${LEFT_OUT}it holds a declaration, and only plain words are read.`,
  reference: `${LEFT_OUT}it holds a character reference by number; of the entities only amp, lt, gt, quot and apos are read.`,
  entity: `${LEFT_OUT}it holds an entity other than amp, lt, gt, quot and apos.`,
  outside: `${LEFT_OUT}it holds a character outside printable ASCII.`,
  empty: `${LEFT_OUT}it has no letters.`,
  long: `${LEFT_OUT}it has more than ${LETTERS_LIMITS.element} letters.`,
  picture: `${LEFT_OUT}a picture takes ${LETTERS_LIMITS.picture} letters at the most.`,
  before: `${LEFT_OUT}the count of the letters before it in the picture is not a number of 0 or more.`,
  number: `${LEFT_OUT}x, y and font-size are one plain number each.`,
  place: `${LEFT_OUT}x and y lie between -${LETTERS_LIMITS.place} and ${LETTERS_LIMITS.place}.`,
  size: `${LEFT_OUT}font-size lies between ${LETTERS_LIMITS.leastSize} and the depth of the picture.`,
  fill: `${LEFT_OUT}its fill is not a hex colour.`,
  anchor: `${LEFT_OUT}text-anchor is start, middle or end.`,
  weight: `${LEFT_OUT}font-weight is normal, bold, 400 or 700.`,
  frame: `${LEFT_OUT}none of its letters lies inside the frame of the picture.`,
  noFrame: `${LEFT_OUT}the frame of the picture is not between 0 and ${ART_LIMITS.maxSize} units on each side.`,
  cut: 'Letters of a <text> element that reach outside the frame of the picture were left out.',
  unread: 'Attributes of a <text> element other than x, y, font-size, fill, text-anchor, font-weight, data-role and data-raise are not read.',
} as const

const READ = new Set(['x', 'y', 'font-size', 'fill', 'text-anchor', 'font-weight', 'data-role', 'data-raise'])

const ENTITIES: ReadonlyArray<readonly [string, string]> = [
  ['&amp;', '&'],
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&apos;', "'"],
]

/** How far the words go from `x`, as a share of their width, by where they are anchored. */
const ANCHORS: Readonly<Record<string, number>> = { start: 0, middle: 0.5, end: 1 }

const CUTS: Readonly<Record<string, 'regular' | 'bold'>> = { normal: 'regular', '400': 'regular', bold: 'bold', '700': 'bold' }

/** One number without an exponent or a unit: a list of places, one for each letter, is none. */
const ONE_NUMBER = /^[+-]?(?:\d{1,7}(?:\.\d{0,7})?|\.\d{1,7})$/

/** One step of a sign of the table: its letter and the numbers behind it. */
const STEP = /([MLQZ])([^MLQZ]*)/g

const BLACK: Color = '#000000'

const refused = (sentence: string): LettersRefused => ({ refused: sentence })

function isWhiteSpace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d
}

/** The sentence for what begins with a `<` among the words, by what it is. */
function notWords(inside: string, at: number): string {
  if (inside.startsWith('<!--', at)) return LETTERS_SAY.comment
  if (inside.startsWith('<?', at)) return LETTERS_SAY.instruction
  if (inside.slice(at, at + 9).toUpperCase() === '<![CDATA[') return LETTERS_SAY.cdata
  return inside.startsWith('<!', at) ? LETTERS_SAY.declaration : LETTERS_SAY.child
}

/** The words of an element on one line, or why the element is left out. Stops at the first letter past the bound. */
function wordsOf(inside: string): string | LettersRefused {
  let words = ''
  let gap = false
  let at = 0
  while (at < inside.length) {
    const code = inside.charCodeAt(at)
    if (isWhiteSpace(code)) {
      gap = true
      at += 1
      continue
    }
    let sign: string
    if (code === 0x3c) return refused(notWords(inside, at))
    if (code === 0x26) {
      if (inside.charCodeAt(at + 1) === 0x23) return refused(LETTERS_SAY.reference)
      const entity = ENTITIES.find(([written]) => inside.startsWith(written, at))
      if (!entity) return refused(LETTERS_SAY.entity)
      sign = entity[1]
      at += entity[0].length
    } else if (code < 0x20 || code > 0x7e) {
      return refused(LETTERS_SAY.outside)
    } else {
      sign = String.fromCharCode(code)
      at += 1
    }
    words += gap && words !== '' ? ` ${sign}` : sign
    gap = false
    if (words.length > LETTERS_LIMITS.element) return refused(LETTERS_SAY.long)
  }
  return words === '' ? refused(LETTERS_SAY.empty) : words
}

/** A value without the white space of the words around it. Any other white space stays, and the value is then not sound. */
function bare(said: string): string {
  let from = 0
  let to = said.length
  while (from < to && isWhiteSpace(said.charCodeAt(from))) from++
  while (to > from && isWhiteSpace(said.charCodeAt(to - 1))) to--
  return said.slice(from, to)
}

/** One plain number as it was said, `unsaid` where nothing was, and null where what was said is no such number. */
function oneNumber(said: string | undefined, unsaid: number): number | null {
  if (said === undefined) return unsaid
  const text = bare(said)
  return ONE_NUMBER.test(text) ? Number(text) : null
}

/** A word of a closed list as it was said, the first of the list where nothing was, and undefined for any other word. */
function oneOf<T>(list: Readonly<Record<string, T>>, said: string | undefined, unsaid: string): T | undefined {
  const word = said === undefined ? unsaid : bare(said)
  return Object.hasOwn(list, word) ? list[word] : undefined
}

/** A hex colour as it was said, black where nothing was, and null where what was said is none. */
function hexOf(said: string | undefined): Color | null {
  if (said === undefined) return BLACK
  const text = bare(said)
  return text === text.trim() ? sixDigits(text) : null
}

/** `data-raise` as the parser reads it of any element: held to its range, rounded as it is written, then to a whole step. */
function raiseOf(said: string | undefined): number | null {
  if (said === undefined) return null
  const raise = Number.parseFloat(said)
  return Number.isFinite(raise) ? Math.round(Number(Math.max(0, Math.min(ART_LIMITS.raise, raise)).toFixed(3))) : 0
}

/** A number as the path writes it: two decimals at the most. */
function rounded(n: number): number {
  return Number(n.toFixed(2))
}

/** The box around the points of a sign, in units of the font; null for a sign without ink. */
interface SignBox {
  left: number
  right: number
  low: number
  high: number
}

interface PlacedSign {
  /** Its path data at its place. */
  d: string
  /** Whether every point of it lies inside the frame. */
  inside: boolean
  box: SignBox | null
}

/** Whether a place lies on a side of the frame, as closely as the path writes places. A place that is no number does not. */
const within = (place: number, side: number): boolean => rounded(place) >= 0 && rounded(place) <= side

/** One sign of the table moved to its place. */
function signAt(sign: string, left: number, base: number, scale: number, frame: LettersFrame, moved?: Moved): PlacedSign {
  let d = ''
  let inside = true
  let box: SignBox | null = null
  for (const [, letter, numbers] of sign.matchAll(STEP)) {
    const said = numbers.trim()
    const units = said === '' ? [] : said.split(' ').map(Number)
    const points: string[] = []
    for (let at = 0; at < units.length; at += 2) {
      const [across, up] = [units[at], units[at + 1]]
      box = box ? { left: Math.min(box.left, across), right: Math.max(box.right, across), low: Math.min(box.low, up), high: Math.max(box.high, up) } : { left: across, right: across, low: up, high: up }
      const x = rounded(left + across * scale)
      const y = rounded(base - up * scale)
      const seen = moved ? moved(x, y) : { x, y }
      if (!(within(seen.x, frame.width) && within(seen.y, frame.depth))) inside = false
      points.push(`${x} ${y}`)
    }
    d += letter + points.join(' ')
  }
  return { d, inside, box }
}

const regionsOf = (d: string): number => toRegions(flattenPath(d), 'nonzero').length

/**
 * Whether a sign right after another would lose a region in relief if the two shared a path: the relief asks of
 * each ring whether its first point lies in another, and a point on the edge of a neighbour counts as inside.
 * Asked in units of the font, of signs whose boxes touch alone, so the answer never moves with the place.
 */
function wouldMerge(before: string, sign: string, advance: number, boxes: readonly [SignBox | null, SignBox | null]): boolean {
  const [first, second] = boxes
  if (!first || !second || first.right < advance + second.left || first.low > second.high || second.low > first.high) return false
  const open: LettersFrame = { width: Number.POSITIVE_INFINITY, depth: Number.POSITIVE_INFINITY }
  const [one, other] = [signAt(before, 0, 0, 1, open).d, signAt(sign, advance, 0, 1, open).d]
  return regionsOf(one + other) < regionsOf(one) + regionsOf(other)
}

/** Whether a side of the frame is one that the parser takes: the room of a path is reckoned by its longest number. */
function isSide(units: number): boolean {
  return units > 0 && units <= ART_LIMITS.maxSize
}

/**
 * The letters of one `<text>` element as paths, or the one sentence that says why the element is left out.
 * `lettersBefore` is how many letters the elements before it in the picture have; `moved` is what the groups
 * around it do to its place, where they do anything.
 */
export function lettersPath(text: TextSaid, frame: LettersFrame, lettersBefore = 0, moved?: Moved): LaidLetters | LettersRefused {
  if (!isSide(frame.width) || !isSide(frame.depth)) return refused(LETTERS_SAY.noFrame)
  if (!(Number.isFinite(lettersBefore) && lettersBefore >= 0)) return refused(LETTERS_SAY.before)
  const words = wordsOf(text.inside)
  if (typeof words !== 'string') return words
  if (lettersBefore + words.length > LETTERS_LIMITS.picture) return refused(LETTERS_SAY.picture)

  const { attrs } = text
  const x = oneNumber(attrs.x, 0)
  const y = oneNumber(attrs.y, 0)
  const size = oneNumber(attrs['font-size'], LETTERS_LIMITS.unsaidSize)
  if (x === null || y === null || size === null) return refused(LETTERS_SAY.number)
  if (Math.abs(x) > LETTERS_LIMITS.place || Math.abs(y) > LETTERS_LIMITS.place) return refused(LETTERS_SAY.place)
  if (size < LETTERS_LIMITS.leastSize || size > frame.depth) return refused(LETTERS_SAY.size)
  const fill = hexOf(attrs.fill)
  if (fill === null) return refused(LETTERS_SAY.fill)
  const anchor = oneOf(ANCHORS, attrs['text-anchor'], 'start')
  if (anchor === undefined) return refused(LETTERS_SAY.anchor)
  const cut = oneOf(CUTS, attrs['font-weight'], 'normal')
  if (cut === undefined) return refused(LETTERS_SAY.weight)

  const { advance, signs } = MONO_OUTLINES[cut]
  const scale = size / MONO_OUTLINES.unitsPerEm
  const step = advance * scale
  const left = x - anchor * words.length * step
  const paths: string[] = []
  let d = ''
  /** How many letters the open path has, the ones left out at the frame too. */
  let held = 0
  let boxBefore: SignBox | null = null
  let leftOut = false
  const close = (): void => {
    if (d !== '') paths.push(d)
    d = ''
    held = 0
  }
  for (let at = 0; at < words.length; at++) {
    const sign = signAt(signs[words[at]], left + at * step, y, scale, frame, moved)
    if (held === LETTERS_LIMITS.path || (at > 0 && wouldMerge(signs[words[at - 1]], signs[words[at]], advance, [boxBefore, sign.box]))) close()
    if (sign.inside) d += sign.d
    else leftOut = true
    held += 1
    boxBefore = sign.box
  }
  close()
  if (paths.length === 0) return { refused: LETTERS_SAY.frame, letters: words.length }

  const said: string[] = []
  if (leftOut) said.push(LETTERS_SAY.cut)
  if (Object.keys(attrs).some((name) => !READ.has(name))) said.push(LETTERS_SAY.unread)
  const role = attrs['data-role']
  return {
    paths,
    fill,
    role: role === 'body' || role === 'accent' || role === 'mark' ? role : 'detail',
    raise: raiseOf(attrs['data-raise']),
    letters: words.length,
    said,
  }
}

/**
 * The paths of the letters as elements of the artwork format: what `parseArtwork` reads in the place of the text.
 * Every path says one raise, so a word is one height in 3D. Where the element says none, `highest` is asked
 * for the highest raise of the parts of the picture before it (0 on a bare plate), and the letters stand
 * `LETTERS_RAISE` above it, within the format.
 */
export function pathElements(laid: LaidLetters, highest: () => number = () => 0): string {
  const role = laid.role === 'detail' ? '' : ` data-role="${laid.role}"`
  const raise = laid.raise ?? Math.min(ART_LIMITS.raise, highest() + LETTERS_RAISE)
  return laid.paths.map((d) => `<path d="${d}" fill="${laid.fill}"${role} data-raise="${raise}"/>`).join('')
}
