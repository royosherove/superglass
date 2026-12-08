/**
 * THE HEADER OF A PLY FILE: lines of plain text from the word `ply` to the line `end_header`. It says which of
 * three forms the rows after it take (text, or binary in either byte order) and names the file's elements in the
 * order their rows follow: for each its name, how many rows it has, and the properties of one row. A property is
 * one number of eight types, or a list: a count, then that many numbers.
 *
 * The header is walked by lines over its bytes, and each word is held against this file's own words: no text is
 * made of what a stranger wrote. It must end within its first 65,536 bytes. It is refused, not read slowly, where
 * it does not; where a line or a type is none that a PLY has; and where an element has rows and no property:
 * such rows hold no bytes, so no length of a file could bear their count out.
 */
import { isBlank, isLineEnd, LINE_FEED } from './bytes'

/** The bytes of a header at the most, the end of its last line among them. */
export const HEADER_BYTES = 65_536
/** The corners of one face at the most. */
export const FACE_CORNERS = 255
/** The digits of an element's count at the most: any more and 64 bits no longer hold the count exactly. */
const COUNT_DIGITS = 15
/** The words of a line that are told apart: a `property list` line has five, and a remark may have any number. */
const WORDS_TOLD = 6

const lettersOf = (word: string): number[] => Array.from(word, (letter) => letter.charCodeAt(0))

const PLY = lettersOf('ply')
const FORMAT = lettersOf('format')
const COMMENT = lettersOf('comment')
const OBJ_INFO = lettersOf('obj_info')
const ELEMENT = lettersOf('element')
const PROPERTY = lettersOf('property')
const LIST = lettersOf('list')
const END_HEADER = lettersOf('end_header')
const VERTEX = lettersOf('vertex')
const FACE = lettersOf('face')
const NOUGHT = 0x30

/** The three forms, in the order of `FORMS`. */
export const TEXT = 0
export const LITTLE_ENDIAN = 1
const FORMS = ['ascii', 'binary_little_endian', 'binary_big_endian'].map(lettersOf)
/** The one version of the form that there is. */
const VERSION = lettersOf('1.0')
const NO_FORM = -1

/** The eight types of a number, by both of their names, and the bytes each takes in a binary file. The last two are floats. */
const TYPE_NAMES = ['char', 'uchar', 'short', 'ushort', 'int', 'uint', 'float', 'double'].map(lettersOf)
const TYPE_NAMES_BY_SIZE = ['int8', 'uint8', 'int16', 'uint16', 'int32', 'uint32', 'float32', 'float64'].map(lettersOf)
export const TYPE_BYTES = [1, 1, 2, 2, 4, 4, 4, 8]
/** The largest number of each type that is no float. */
const TYPE_MOST = [127, 255, 32_767, 65_535, 2_147_483_647, 4_294_967_295]
const FIRST_FLOAT = 6

/** What the reader takes of a property: a coordinate or a colour (its place among a row's numbers), a face's corners, or nothing. */
export const X = 0
export const Y = 1
export const Z = 2
export const RED = 3
export const GREEN = 4
export const BLUE = 5
export const CORNERS = 6
export const NOTHING = -1
const NUMBER_ROLES = ['x', 'y', 'z', 'red', 'green', 'blue'].map(lettersOf)
const CORNER_LISTS = ['vertex_indices', 'vertex_index'].map(lettersOf)

export interface Property {
  role: number
  /** The type of its number, or of each entry of its list. */
  type: number
  /** The type of the count that a list begins with; -1 where the property is one number. */
  counted: number
}

export interface Element {
  /** The rows the header says it has. */
  count: number
  properties: Property[]
}

export interface Header {
  form: number
  /** Every element, in the order its rows follow. */
  elements: Element[]
  vertex: Element | null
  face: Element | null
  /** Where the rows begin: the byte after the header's last line. */
  body: number
}

export const isFloat = (type: number): boolean => type >= FIRST_FLOAT

/** Whether a file's first bytes are the word `ply` on a line of its own, as every PLY file begins. */
export function beginsAsPly(bytes: Uint8Array): boolean {
  return bytes.length > PLY.length && PLY.every((letter, at) => bytes[at] === letter) && isLineEnd(bytes[PLY.length])
}

/** Whether the bytes from `from` to `to` are exactly this word. */
function isWord(bytes: Uint8Array, from: number, to: number, word: readonly number[]): boolean {
  return to - from === word.length && word.every((letter, at) => bytes[from + at] === letter)
}

/** Which of these words the bytes from `from` to `to` are; -1 where none. */
function whichOf(words: readonly number[][], bytes: Uint8Array, from: number, to: number): number {
  return words.findIndex((word) => isWord(bytes, from, to, word))
}

function typeNamed(bytes: Uint8Array, from: number, to: number): number {
  const type = whichOf(TYPE_NAMES, bytes, from, to)
  return type >= 0 ? type : whichOf(TYPE_NAMES_BY_SIZE, bytes, from, to)
}

/** A count written in digits alone; -1 where it is anything else, or longer than a count may be. */
function countOf(bytes: Uint8Array, from: number, to: number): number {
  if (to === from || to - from > COUNT_DIGITS) return -1
  let count = 0
  for (let at = from; at < to; at++) {
    const digit = bytes[at] - NOUGHT
    if (digit < 0 || digit > 9) return -1
    count = 10 * count + digit
  }
  return count
}

/** Where the first words of a line begin and end, two numbers a word: `WORDS_TOLD` of them at the most. */
function wordsOf(bytes: Uint8Array, from: number, to: number): number[] {
  const words: number[] = []
  const parts = (byte: number): boolean => isBlank(byte) || isLineEnd(byte)
  for (let at = from; at < to && words.length < 2 * WORDS_TOLD; ) {
    while (at < to && parts(bytes[at])) at++
    const begins = at
    while (at < to && !parts(bytes[at])) at++
    if (at > begins) words.push(begins, at)
  }
  return words
}

const hasRole = (element: Element, role: number): boolean => element.properties.some((property) => property.role === role)

/** The property that a line of `property` and its words names, for the element in hand; null where the line names none. */
function propertyOf(bytes: Uint8Array, words: number[], header: Header, element: Element): Property | null {
  const told = words.length / 2
  const [nameFrom, nameTo] = words.slice(-2)
  if (told === 3) {
    const type = typeNamed(bytes, words[2], words[3])
    const named = element === header.vertex || element === header.face ? whichOf(NUMBER_ROLES, bytes, nameFrom, nameTo) : NOTHING
    // A face has colours and no place of its own; and of two properties of one name the first is the one read.
    const role = (element === header.face && named < RED) || hasRole(element, named) ? NOTHING : named
    return type < 0 ? null : { role, type, counted: -1 }
  }
  if (told !== 5 || !isWord(bytes, words[2], words[3], LIST)) return null
  const counted = typeNamed(bytes, words[4], words[5])
  const type = typeNamed(bytes, words[6], words[7])
  if (counted < 0 || isFloat(counted) || type < 0) return null
  const corners = element === header.face && whichOf(CORNER_LISTS, bytes, nameFrom, nameTo) >= 0 && !hasRole(element, CORNERS)
  // A corner names a vertex by its number: a list of floats names none.
  if (corners && isFloat(type)) return null
  return { role: corners ? CORNERS : NOTHING, type, counted }
}

/** Whether a header that came to its end can be read: it names its form, a vertex has its three coordinates, and no element has rows that hold nothing. */
function isWhole(header: Header): boolean {
  const { vertex } = header
  if (header.form === NO_FORM) return false
  if (vertex && ![X, Y, Z].every((axis) => hasRole(vertex, axis))) return false
  return header.elements.every((element) => element.count === 0 || element.properties.length > 0)
}

/** The lines of a header after its first that hold a word, each by the places of its first words and by where the next line begins; they end where a line has no end in these bytes. */
function* linesOf(bytes: Uint8Array): Generator<{ words: number[]; next: number }> {
  // A line ends with a line feed, also after a carriage return; in a file that has no line feed there, with the carriage return.
  const ender = bytes[PLY.length] === LINE_FEED || bytes[PLY.length + 1] === LINE_FEED ? LINE_FEED : bytes[PLY.length]
  for (let line = PLY.length; line < bytes.length; ) {
    const end = bytes.indexOf(ender, line)
    if (end < 0) return
    const words = wordsOf(bytes, line, end)
    line = end + 1
    if (words.length > 0) yield { words, next: line }
  }
}

/** Where the line `end_header` ends in a file's first bytes, whatever the lines before it say; 0 where they hold no such line. */
export function headerEnd(bytes: Uint8Array): number {
  if (!beginsAsPly(bytes)) return 0
  for (const { words, next } of linesOf(bytes)) if (isWord(bytes, words[0], words[1], END_HEADER)) return next
  return 0
}

/** The header that a file's first bytes hold; null where they hold none that can be read. */
export function headerOf(bytes: Uint8Array): Header | null {
  if (!beginsAsPly(bytes)) return null
  const header: Header = { form: NO_FORM, elements: [], vertex: null, face: null, body: 0 }
  let element: Element | null = null
  for (const { words, next } of linesOf(bytes)) {
    const first = (word: readonly number[]): boolean => isWord(bytes, words[0], words[1], word)
    if (first(END_HEADER)) {
      header.body = next
      return isWhole(header) ? header : null
    }
    if (first(COMMENT) || first(OBJ_INFO)) continue
    if (first(FORMAT) && words.length === 6 && header.form === NO_FORM && isWord(bytes, words[4], words[5], VERSION)) {
      header.form = whichOf(FORMS, bytes, words[2], words[3])
      if (header.form === NO_FORM) return null
    } else if (first(ELEMENT) && words.length === 6) {
      element = { count: countOf(bytes, words[4], words[5]), properties: [] }
      if (element.count < 0) return null
      const [vertex, face] = [isWord(bytes, words[2], words[3], VERTEX), isWord(bytes, words[2], words[3], FACE)]
      // A second element of the same name is not one more model: the file is not read.
      if ((vertex && header.vertex) || (face && header.face)) return null
      if (vertex) header.vertex = element
      if (face) header.face = element
      header.elements.push(element)
    } else if (first(PROPERTY) && element) {
      const property = propertyOf(bytes, words, header, element)
      if (!property) return null
      element.properties.push(property)
    } else return null
  }
  return null
}

/** The bytes of one row in a binary file, where every row of the element has as many: -1 where a row holds a list. */
export function rowBytesOf(element: Element): number {
  if (element.properties.some((property) => property.counted >= 0)) return -1
  return element.properties.reduce((bytes, property) => bytes + TYPE_BYTES[property.type], 0)
}

/** The fewest bytes one row can take: in a binary file its numbers and the counts of its lists; in text two a number, a digit and what parts it from the next. */
function leastRowOf(form: number, element: Element): number {
  if (form === TEXT) return 2 * element.properties.length
  return element.properties.reduce((bytes, property) => bytes + TYPE_BYTES[property.counted >= 0 ? property.counted : property.type], 0)
}

/** The fewest bytes that all the rows this header counts can take: what its counts are held against before a row is read. */
export function leastBytesOf(header: Header): number {
  const bytes = header.elements.reduce((sum, element) => sum + element.count * leastRowOf(header.form, element), 0)
  // The last number of a text file may end with the file.
  return header.form === TEXT ? Math.max(0, bytes - 1) : bytes
}

/** Whether every row of an element has a colour: its red, its green and its blue. */
export const hasColours = (element: Element): boolean => [RED, GREEN, BLUE].every((role) => hasRole(element, role))

/** What a colour of this role is multiplied by to be a share of 255: a float is a share of 1, any other number a share of the largest its type holds. */
export function shareOf(element: Element, role: number): number {
  const type = element.properties.find((property) => property.role === role)?.type
  if (type === undefined) return 0
  return isFloat(type) ? 255 : 255 / TYPE_MOST[type]
}
