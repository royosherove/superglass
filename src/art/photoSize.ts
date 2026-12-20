/*
 * The size that a photo says of itself in the first bytes of its `data:` address.
 *
 * A browser tells a photo by its bytes, whatever type its address names, and decodes it whole at the size those
 * bytes say. So whoever draws a picture that a drawing holds asks that size first (./imageText.ts), of the bytes
 * as a browser reads them out of the address. An address is megabytes long and the size stands in its head: the
 * bytes are made in one walk forward, as far as they are asked for, and handed to the one reader of a picture's
 * head (src/files/pictureSize.ts).
 */

import { typeOfBytes } from '../files/kinds'
import { sizeRead } from '../files/pictureSize'
import type { ByteReader, PictureSize } from '../files/pictureSize'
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

/** The six bits that a letter of base64 holds; none for any other letter. */
function sixBits(letter: number): number {
  if (letter >= 65 && letter <= 90) return letter - 65
  if (letter >= 97 && letter <= 122) return letter - 71
  if (letter >= 48 && letter <= 57) return letter + 4
  if (letter === 43) return 62
  return letter === 47 ? 63 : END
}

/**
 * The bytes that base64 holds, as a browser forgives it: its blanks are passed over, and it ends at an "=" and
 * at a letter that is none of its alphabet.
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

/**
 * The size that the photo of a `data:` address says in its first bytes, as a browser tells a photo: a PNG's, a
 * JPEG's, a GIF's, a WebP's, a BMP's and that of a file of boxes, whatever type the address names. Null where the bytes tell none, and
 * where the bound of letters cut them.
 * `from`: where the body of the address begins; `base64`: whether it is written so.
 */
export function sizeOfPhoto(address: string, from: number, base64: boolean): PictureSize | null {
  return photoRead(address, from, base64).size
}

/**
 * The same size, with how many letters of the address were looked at for it: whoever asks many addresses counts
 * them. A head that the bound of letters cut says no size: a browser reads on past the bound, and a GIF whose
 * bytes end before a frame would answer its screen for a frame that stands behind blanks without end.
 */
export function photoRead(address: string, from: number, base64: boolean): { size: PictureSize | null; looked: number } {
  const bytes = firstBytes(address, from, base64)
  const size = sizeRead(bytes.read)
  const looked = bytes.looked()
  return { size: looked < HEAD_LETTERS ? size : null, looked }
}

/**
 * True where the first bytes of a `data:` address are a JPEG's: a browser tells a photo by its bytes, whatever
 * type its address names. `from`: where the body of the address begins; `base64`: whether it is written so.
 */
export function beginsAsJpeg(address: string, from: number, base64: boolean): boolean {
  return typeOfBytes(firstBytes(address, from, base64).read(0, 3)) === 'image/jpeg'
}

/** The four bytes that a font's file begins with: WOFF, WOFF2, OpenType, TrueType in its two ways, and a collection. */
const FONT_MARKS = ['wOFF', 'wOF2', 'OTTO', '\0\x01\0\0', 'true', 'ttcf']

/** The four letters after a file's first four where the file is a row of boxes, as an AVIF is: the first four are then the length of its first box. */
const FIRST_BOX = 'ftyp'

/** True where those four letters stand in a file's first bytes from `at`. */
const lettersAt = (head: Uint8Array, at: number, letters: string): boolean => head.length >= at + 4 && [...letters].every((letter, n) => head[at + n] === letter.charCodeAt(0))

/**
 * True where the first bytes of a `data:` address are those of a file of boxes, as an AVIF is, whatever type the
 * address names. `from`: where the body of the address begins; `base64`: whether it is written so.
 */
export function beginsAsBoxes(address: string, from: number, base64: boolean): boolean {
  return lettersAt(firstBytes(address, from, base64).read(0, 8), 4, FIRST_BOX)
}

/**
 * True where the first bytes of a `data:` address are a font's: a browser makes no picture of such bytes,
 * wherever a style sheet names them. A file of boxes may begin with any four bytes, a font's among them, and is
 * no font. `from`: where the body of the address begins; `base64`: whether it is written so.
 */
export function beginsAsFont(address: string, from: number, base64: boolean): boolean {
  const head = firstBytes(address, from, base64).read(0, 8)
  return FONT_MARKS.some((mark) => lettersAt(head, 0, mark)) && !lettersAt(head, 4, FIRST_BOX)
}
