/*
 * The size that a photo says of itself in the first bytes of its `data:` address.
 *
 * A browser tells a photo by its bytes, whatever type its address names, and decodes it whole at the size those
 * bytes say. So whoever draws a picture that a drawing holds asks that size first (./imageText.ts), of the bytes
 * as a browser reads them out of the address. An address is megabytes long and the size stands in its head: the
 * bytes are made in one walk forward, as far as they are asked for, and handed to the one reader of a picture's
 * head (src/files/pictureSize.ts). What they say is of the bytes alone, so it is read once and kept by the
 * letters it was read off (`headOf`, ./keptByLooked.ts): every asker below answers out of the kept reading,
 * whatever bound it then asks of it, and the address itself is held by no reading.
 */

import { typeOfBytes } from '../files/kinds'
import { kindRead, saidRead } from '../files/pictureSize'
import type { ByteReader, PictureSaid, PictureSize } from '../files/pictureSize'
import { keptByLooked } from './keptByLooked'
import type { ReadOfLetters } from './keptByLooked'
import { hex } from './paintCount'

/** As much of a photo's beginning as is read in search of its size: a JPEG's stands after what the camera wrote. */
export const HEAD_BYTES = 1024 * 1024

/** The most letters of an address that are looked at for those bytes: four hold three bytes in base64, and a "%" with two digits one. */
export const HEAD_LETTERS = 4 * HEAD_BYTES

/** What a walk answers at its end, where a byte would stand. */
const END = -1

const TAB = 9
const LINE_FEED = 10
const FORM_FEED = 12
const RETURN = 13
const SPACE = 32
const HASH = 35
const PERCENT = 37
const ASCII = 0x80

const utf8 = new TextEncoder()

/**
 * The bytes of the body of an address, one at each call, as a browser's reader of addresses leaves them: its
 * tabs and line breaks taken out, a letter beyond ASCII as its UTF-8 bytes, and nothing from a "#" on. `from`:
 * where the body begins.
 */
function written(address: string, from: number): { next: () => number; looked: () => number } {
  const end = Math.min(address.length, from + HEAD_LETTERS)
  let at = from
  // The bytes of one letter beyond ASCII that are still to be answered, the next of them last.
  const waiting: number[] = []
  const next = (): number => {
    const next = waiting.pop()
    if (next !== undefined) return next
    while (at < end) {
      const unit = address.charCodeAt(at)
      at += 1
      if (unit === TAB || unit === LINE_FEED || unit === RETURN) continue
      if (unit === HASH) break
      if (unit < ASCII) return unit
      // A letter beyond ASCII, with its second half where it is written in two.
      const letter = String.fromCodePoint(address.codePointAt(at - 1) ?? unit)
      at += letter.length - 1
      waiting.push(...utf8.encode(letter).reverse())
      return waiting.pop() ?? END
    }
    at = end
    return END
  }
  return { next, looked: () => at - from }
}

/** The bytes that a browser makes of those: a "%" with two hexadecimal digits is the byte they name, any other "%" itself. */
function unescaped(next: () => number): () => number {
  // What was read beyond a "%" that names no byte, the next of it last.
  const ahead: number[] = []
  const read = (): number => ahead.pop() ?? next()
  return () => {
    const first = read()
    if (first !== PERCENT) return first
    const high = read()
    const low = high === END ? END : read()
    if (hex(high) >= 0 && hex(low) >= 0) return hex(high) * 16 + hex(low)
    if (low !== END) ahead.push(low)
    if (high !== END) ahead.push(high)
    return PERCENT
  }
}

const PLUS = 43
const MINUS = 45
const SLASH = 47
const UNDERSCORE = 95

/**
 * The six bits that a letter of base64 holds, in either of its alphabets: a "-" holds what a "+" does and a "_"
 * what a "/" does. None for any other letter.
 */
function sixBits(letter: number): number {
  if (letter >= 65 && letter <= 90) return letter - 65
  if (letter >= 97 && letter <= 122) return letter - 71
  if (letter >= 48 && letter <= 57) return letter + 4
  if (letter === PLUS || letter === MINUS) return 62
  return letter === SLASH || letter === UNDERSCORE ? 63 : END
}

/**
 * The bytes that base64 holds, as the most forgiving reader reads it: its blanks are passed over, it is read in
 * the alphabet of addresses too ("-" and "_"), so that the size of a photo is asked whichever browser decodes
 * it, and it ends at an "=" and at a letter that is none of its alphabets.
 */
function ofBase64(next: () => number): () => number {
  let held = 0
  let bits = 0
  return () => {
    while (bits < 8) {
      const letter = next()
      if (letter === TAB || letter === LINE_FEED || letter === FORM_FEED || letter === RETURN || letter === SPACE) continue
      const six = sixBits(letter)
      if (six === END) return END
      held = ((held << 6) | six) & 0xfff
      bits += 6
    }
    bits -= 8
    return (held >> bits) & 0xff
  }
}

/**
 * A reader of the first bytes of the picture in a `data:` address: made as far as they are asked for, kept for
 * a second look, and none beyond the head. `looked`: how many letters of the address were looked at for them.
 */
function firstBytes(address: string, from: number, base64: boolean): { read: ByteReader; looked: () => number } {
  const letters = written(address, from)
  const next = base64 ? ofBase64(unescaped(letters.next)) : unescaped(letters.next)
  let made = new Uint8Array(64)
  let length = 0
  let ended = false
  const read: ByteReader = (offset, count) => {
    const to = Math.min(offset + count, HEAD_BYTES)
    while (length < to && !ended) {
      const byte = next()
      ended = byte === END
      if (ended) break
      if (length === made.length) {
        const larger = new Uint8Array(made.length * 2)
        larger.set(made)
        made = larger
      }
      made[length] = byte
      length += 1
    }
    return made.subarray(Math.min(offset, length), Math.min(to, length))
  }
  return { read, looked: letters.looked }
}

/** What the first bytes of the picture in a `data:` address say, read once. */
interface Head {
  /** The size with the largest frame; null where the bytes tell none, and where the bound of letters cut them. */
  said: PictureSaid | null
  /** How many letters of the address were looked at for it. */
  looked: number
  /** The first eight bytes, which tell what kind of file it is. */
  begins: Uint8Array
}

/**
 * How many addresses keep what their first bytes say, and how many bytes those addresses count together
 * (./keptByLooked.ts). The addresses: a drawing of two hundred picture shapes, or two hundred and fifty
 * selected shapes that each name an explanation of four pictures, is asked without one address being read
 * twice; what is kept beside an address is a few numbers. The bytes: sixty-four million letters of addresses,
 * so that the pictures of the largest file of a drawing are kept together. The letters: what the readings hold
 * themselves, the letters that each was read off, together: twice as many as the largest file of a drawing
 * has, so that the readings of one drawing are kept together whatever its pictures are. A PNG and a JPEG are
 * read off their first tens or thousands of letters; a photograph that is a file of boxes, as an AVIF is, is
 * read to its end, and its reading holds as many letters as its address has, as far as a head is read. Twice:
 * an address behind a broken word of base64 is asked a second way, as it is written out (./imageText.ts), and
 * keeps a reading for each way, each of its letters at the most. Past any of the bounds the address that was
 * asked longest ago goes first, and is read again when it is asked.
 */
export const KEPT_HEADS = { addresses: 1_024, bytes: 128_000_000, letters: 64 * 1024 * 1024 } as const

/**
 * What an address counts among the kept readings: two bytes a letter, the most that the page's memory holds of
 * it, whatever its letters are. The count of the page's memory (./counted.ts) reads an address to its first
 * letter past Latin-1, a plain one whole, and a reading looks at a head alone: its keeping looks at no letter.
 */
const bytesOf = (address: string): number => 2 * address.length

/**
 * What the first bytes of the picture in a `data:` address say, read off the address, and how many letters the
 * reading rests on: those that the size was sought in, those of the first eight bytes, and one more, since the
 * second half of a letter that is written in two is read where the walk ends on its first.
 */
function headRead(address: string, from: number, base64: boolean): ReadOfLetters<Head> {
  const bytes = firstBytes(address, from, base64)
  const said = saidRead(bytes.read)
  const looked = bytes.looked()
  // A copy: the bytes that were made for the reading are let go with it.
  const answer: Head = { said: looked < HEAD_LETTERS ? said : null, looked, begins: bytes.read(0, 8).slice() }
  return { answer, looked: bytes.looked() + 1 }
}

/**
 * What the first bytes of the picture in a `data:` address say: read at the first asking, and found again by
 * the letters it was read off at every later one. A head that the bound of letters cut says nothing: a browser
 * reads on past the bound, and a GIF whose bytes end before a frame would answer its screen for a frame that
 * stands behind blanks without end. `from`: where the body of the address begins; `base64`: whether it is written so.
 */
const headOf = keptByLooked(headRead, { addresses: KEPT_HEADS.addresses, counted: KEPT_HEADS.bytes, letters: KEPT_HEADS.letters }, bytesOf)

/**
 * Lets every kept reading go. Asked where a drawing is let go, its tab closed or itself replaced on the stage
 * with no tab to stay in: the kept addresses are those of its pictures, megabytes each, and go with it; a
 * picture that is asked after that is read at its first asking.
 */
export function forgetPhotoHeads(): void {
  headOf.empty()
}

/** How many addresses keep a reading, and how many bytes they count together. */
export function photoHeadsKept(): { addresses: number; counted: number } {
  const { addresses, counted } = headOf.holds()
  return { addresses, counted }
}

/** How many letters the kept readings hold themselves: those they were read off, and none of what follows them in an address. */
export const photoLettersKept = (): number => headOf.holds().letters

/**
 * The size that the photo of a `data:` address says in its first bytes, as a browser tells a photo: a PNG's, a
 * JPEG's, a GIF's, a WebP's, a BMP's and that of a file of boxes, whatever type the address names. Null where the bytes tell none, and
 * where the bound of letters cut them.
 * `from`: where the body of the address begins; `base64`: whether it is written so.
 */
export function sizeOfPhoto(address: string, from: number, base64: boolean): PictureSize | null {
  return photoRead(address, from, base64).said?.size ?? null
}

/**
 * What those first bytes say, the size with the largest frame that a bound is asked of, and how many letters of
 * the address were looked at for it when it was read: whoever asks many addresses counts them, alike at the
 * first asking and at a later one. `countedAlready`: the address is asked a second way, and counts among the
 * kept readings under its first.
 */
export function photoRead(address: string, from: number, base64: boolean, countedAlready = false): { said: PictureSaid | null; looked: number } {
  const { said, looked } = headOf(address, from, base64, countedAlready)
  return { said, looked }
}

/** The four bytes that a font's file begins with: WOFF, WOFF2, OpenType, TrueType in its two ways, and a collection. */
const FONT_MARKS = ['wOFF', 'wOF2', 'OTTO', '\0\x01\0\0', 'true', 'ttcf']

/** The four letters after a file's first four where the file is a row of boxes, as an AVIF is: the first four are then the length of its first box. */
const FIRST_BOX = 'ftyp'

/** True where those four letters stand in a file's first bytes from `at`. */
const lettersAt = (head: Uint8Array, at: number, letters: string): boolean => head.length >= at + 4 && [...letters].every((letter, n) => head[at + n] === letter.charCodeAt(0))

/** True where a file's first bytes are a JPEG's. */
const isJpeg = (head: Uint8Array): boolean => typeOfBytes(head.subarray(0, 3)) === 'image/jpeg'

/** True where a file's first bytes are those of a file of boxes. */
const isBoxes = (head: Uint8Array): boolean => lettersAt(head, 4, FIRST_BOX)

/**
 * True where a file's first bytes are those of a file of boxes and can be no text's: the first byte, the head of
 * the first box's length, is nought, as it is for every first box of under sixteen megabytes. No text holds that
 * byte, where the four letters alone may stand in one: an SVG text may begin "<!--ftyp".
 */
const isBoxesAndNoText = (head: Uint8Array): boolean => isBoxes(head) && head[0] === 0

/** True where a file's first bytes are a GIF's, as the reader of sizes tells one. */
const isGif = (head: Uint8Array): boolean => kindRead(head) === 'gif'

/**
 * True where a file's first bytes are a JPEG's, a GIF's or those of a file of boxes: the kinds whose size is
 * asked of their bytes before a browser is handed them. A browser may answer a JPEG and a file of boxes smaller
 * than it decodes them, and it decodes the first frame of a GIF at whatever size the frame says, behind however
 * many blocks: such a file whose first bytes say no size is handed to no browser. `underSvgType`: the bytes came
 * under the type of an SVG picture, where a text is what the type says: they are then those of a file of boxes
 * only where no text can begin so (`isBoxesAndNoText`).
 */
export function sizeIsAskedOfBytes(head: Uint8Array, underSvgType = false): boolean {
  return isJpeg(head) || isGif(head) || (underSvgType ? isBoxesAndNoText(head) : isBoxes(head))
}

/**
 * True where the first bytes of a `data:` address are of a kind whose size is asked of its bytes
 * (`sizeIsAskedOfBytes`): a browser tells a photo by its bytes, whatever type its address names. `from`: where
 * the body of the address begins; `base64`: whether it is written so; `underSvgType`: whether the address names
 * the type of an SVG picture; `countedAlready`: as `photoRead` takes it.
 */
export function sizeIsAskedOfHead(address: string, from: number, base64: boolean, underSvgType = false, countedAlready = false): boolean {
  return sizeIsAskedOfBytes(headOf(address, from, base64, countedAlready).begins, underSvgType)
}

/**
 * True where the first bytes of a `data:` address are a font's: a browser makes no picture of such bytes,
 * wherever a style sheet names them. A file of boxes may begin with any four bytes, a font's among them, and is
 * no font. `from`: where the body of the address begins; `base64`: whether it is written so.
 */
export function beginsAsFont(address: string, from: number, base64: boolean): boolean {
  const head = headOf(address, from, base64).begins
  return FONT_MARKS.some((mark) => lettersAt(head, 0, mark)) && !isBoxes(head)
}
