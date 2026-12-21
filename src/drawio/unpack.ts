/**
 * WHAT A PAGE IN THE COMPRESSED FORM UNPACKS TO. draw.io writes such a page as the text of its cells in
 * percent-encoding, as a raw deflate stream, in base64. Here it is turned back piece by piece: so many letters of
 * base64 become a piece of the stream, the platform unpacks the stream, and what it hands is taken out of its
 * percent-encoding into one slice that is handed on. Nothing of the page's length is held, and the unpacking is
 * given up at the bound of what a page may unpack to.
 *
 * And what an SVG picture that carries a drawing holds of it (`drawingOf`, at the end of this file).
 */
import { contentOf, tagAfter } from './inPicture'
import type { NotFound } from './inPicture'
import { DRAWIO_LIMITS } from './limits'

/** How an unpacking ended: all of the page was handed on; or why it was not. */
export type Unpacked = 'whole' | 'damaged' | 'unpacksTooLarge' | 'noUnpacking'

/** What a byte of the words is worth in base64, and the three that are no letter of it. */
const BLANK = 64
const PADDING = 65
const NO_LETTER = 66
const WORTH = new Uint8Array(256).fill(NO_LETTER)
for (const [first, count, worth] of [
  [0x41, 26, 0],
  [0x61, 26, 26],
  [0x30, 10, 52],
  [0x2b, 1, 62],
  [0x2f, 1, 63],
]) for (let at = 0; at < count; at++) WORTH[first + at] = worth + at
for (const blank of [0x09, 0x0a, 0x0d, 0x20]) WORTH[blank] = BLANK
WORTH[0x3d] = PADDING

/**
 * The bytes that words in base64 stand for, a piece at a time. Blanks and line breaks between the letters are
 * stepped over; padding stands only after the last letter. It ends with whether the words were base64 to their end.
 */
function* piecesOf(words: Uint8Array): Generator<Uint8Array<ArrayBuffer>, boolean, void> {
  let piece = new Uint8Array(DRAWIO_LIMITS.packedPiece)
  let filled = 0
  let group = 0
  let letters = 0
  let padding = 0
  for (let at = 0; at < words.length; at++) {
    const worth = WORTH[words[at]]
    if (worth === BLANK) continue
    if (worth === PADDING) padding++
    else if (worth === NO_LETTER || padding > 0) return false
    else {
      group = (group << 6) | worth
      if (++letters < 4) continue
      piece[filled++] = group >> 16
      piece[filled++] = (group >> 8) & 0xff
      piece[filled++] = group & 0xff
      group = 0
      letters = 0
      if (filled + 3 > piece.length) {
        yield piece.subarray(0, filled)
        piece = new Uint8Array(DRAWIO_LIMITS.packedPiece)
        filled = 0
      }
    }
  }
  // A last group of two letters is one byte and of three letters two; one letter alone is none.
  if (letters === 1 || padding > (letters === 0 ? 0 : 4 - letters)) return false
  const last = group << (6 * (4 - letters))
  if (letters > 1) piece[filled++] = last >> 16
  if (letters > 2) piece[filled++] = (last >> 8) & 0xff
  if (filled > 0) yield piece.subarray(0, filled)
  return true
}

const PERCENT = 0x25

/** What a byte is worth as a digit in sixteens; -1 where it is none. */
function digitOf(byte: number): number {
  const letter = byte | 0x20
  return byte >= 0x30 && byte <= 0x39 ? byte - 0x30 : letter >= 0x61 && letter <= 0x66 ? letter - 0x57 : -1
}

/**
 * A text out of its percent-encoding, as it arrives: a percent sign and its two digits are the byte that they
 * name, any other byte is itself. What is carried from one piece to the next is the percent sign in hand.
 */
class PercentText {
  private readonly hand: (slice: Uint8Array) => boolean
  private readonly slice = new Uint8Array(DRAWIO_LIMITS.slice)
  /** Of a percent sign in hand, how many of its two digits have come, and what they are worth: -1 where none is in hand. */
  private digits = -1
  private worth = 0

  constructor(hand: (slice: Uint8Array) => boolean) {
    this.hand = hand
  }

  /** Takes the next bytes of the text and hands on what they stand for, a slice at a time. False where a percent sign has no two digits, or the text was refused where it was handed. */
  take(bytes: Uint8Array): boolean {
    let filled = 0
    for (let at = 0; at < bytes.length; at++) {
      const byte = bytes[at]
      if (this.digits < 0) {
        if (byte === PERCENT) {
          this.digits = 0
          this.worth = 0
          continue
        }
        this.slice[filled++] = byte
      } else {
        const digit = digitOf(byte)
        if (digit < 0) return false
        this.worth = 16 * this.worth + digit
        if (++this.digits < 2) continue
        this.digits = -1
        this.slice[filled++] = this.worth
      }
      if (filled === this.slice.length) {
        if (!this.hand(this.slice)) return false
        filled = 0
      }
    }
    return filled === 0 || this.hand(this.slice.subarray(0, filled))
  }

  /** No percent sign waits for its digits. */
  whole(): boolean {
    return this.digits < 0
  }
}

/** The unpacking of the platform; nothing where it has none of a raw deflate stream. */
function unpacking(): DecompressionStream | null {
  try {
    return new DecompressionStream('deflate-raw')
  } catch {
    return null
  }
}

/** Writes the stream that the words stand for, a piece at a time, each when the one before was taken. Whether the words were base64 and the stream took them to their end. */
async function fed(writer: WritableStreamDefaultWriter<BufferSource>, words: Uint8Array): Promise<boolean> {
  try {
    const pieces = piecesOf(words)
    let next = pieces.next()
    for (; !next.done; next = pieces.next()) await writer.write(next.value)
    await (next.value ? writer.close() : writer.abort())
    return next.value
  } catch {
    return false
  }
}

/** The bytes that pages may still unpack to: the pages of one file share one. */
export interface UnpackingRoom {
  bytes: number
}

/** The room of a file of which nothing is unpacked yet. */
export const unpackingRoom = (): UnpackingRoom => ({ bytes: DRAWIO_LIMITS.unpackedBytes })

/**
 * Unpacks the words of a page in the compressed form and hands what they unpack to, out of its percent-encoding,
 * to `hand`, a slice at a time, until `hand` answers false. It never throws, and answers how the unpacking ended.
 * Given up once the stream has made more bytes than `room` has: what was read of it by then is that room and one
 * read more. What it made is taken from `room`.
 */
export async function unpack(words: Uint8Array, hand: (slice: Uint8Array) => boolean, room: UnpackingRoom): Promise<Unpacked> {
  const stream = unpacking()
  if (!stream) return 'noUnpacking'
  const writer = stream.writable.getWriter()
  const reader = stream.readable.getReader()
  const text = new PercentText(hand)
  const feeding = fed(writer, words)
  let ended: Unpacked = 'whole'
  try {
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      room.bytes -= next.value.length
      if (room.bytes < 0) ended = 'unpacksTooLarge'
      else if (!text.take(next.value)) ended = 'damaged'
      if (ended !== 'whole') break
    }
  } catch {
    ended = 'damaged'
  }
  if (ended !== 'whole') {
    // Whoever feeds the stream waits for a reader: without one it is told to stop.
    await reader.cancel().catch(() => {})
    await writer.abort().catch(() => {})
  }
  const taken = await feeding
  return ended === 'whole' && !(taken && text.whole()) ? 'damaged' : ended
}

/**
 * THE DRAWING THAT AN SVG PICTURE CARRIES. draw.io may save a drawing as a picture whose own element carries the
 * whole file in its attribute `content` (`inPicture.ts`). Only that attribute is found: nothing else of the
 * picture is read, drawn or kept. Why no drawing was taken out, each by a word of its own: the picture is larger
 * than is read; its first element is not the svg element; a doctype with a bracketed part stands before it; its
 * opening tag is not written as XML writes one; the tag has no such attribute; the tag or the value does not
 * close; the value holds an escape that is none of XML's five and no numbered one that is read, or a `<` that is
 * not escaped; the value is empty.
 */
export type NoDrawing = 'pictureTooLarge' | 'noSvgFirst' | 'doctypeDeclares' | 'tagNotRead' | 'noDrawingInside' | 'notClosed' | 'valueNotRead' | 'emptyDrawing'

/** What was taken out of a picture: the bytes of a draw.io file, or why none. */
export type DrawingOut = { bytes: Uint8Array } | { refused: NoDrawing }

/** Why the walk of the opening tag did not come to the attribute, as a word of refusal. */
const NOT_FOUND: Record<NotFound, NoDrawing> = {
  noSvg: 'noSvgFirst',
  declares: 'doctypeDeclares',
  broken: 'tagNotRead',
  none: 'noDrawingInside',
  open: 'notClosed',
}

const AMPERSAND = 0x26
const SEMICOLON = 0x3b
const HASH = 0x23
const SMALL_X = 0x78
const LESS = 0x3c

/** The five escapes that XML itself has, and the byte that each stands for. */
const NAMED: ReadonlyArray<readonly [name: string, byte: number]> = [
  ['lt', LESS],
  ['gt', 0x3e],
  ['amp', AMPERSAND],
  ['quot', 0x22],
  ['apos', 0x27],
]

/** The most letters of an escape between its ampersand and its semicolon: the last character as a number fits in both writings. */
const ESCAPE_LETTERS = 8

/** Whether a numbered escape may give this character: one that XML allows and that is no control but a tab, a line feed or a carriage return. */
const isRead = (point: number): boolean =>
  point === 0x09 || point === 0x0a || point === 0x0d || (point >= 0x20 && point <= 0x7e) || (point >= 0xa0 && point <= 0xd7ff) || (point >= 0xe000 && point <= 0xfffd) || (point >= 0x10000 && point <= 0x10ffff)

/** Whether the letters from `from` to before `to` are this name. */
function isNamed(bytes: Uint8Array, from: number, to: number, name: string): boolean {
  if (name.length !== to - from) return false
  for (let at = 0; at < name.length; at++) if (bytes[from + at] !== name.charCodeAt(at)) return false
  return true
}

/** The character that the letters of an escape name, from `from` to before `to`; -1 where they name none that is read. */
function pointOf(bytes: Uint8Array, from: number, to: number): number {
  if (bytes[from] !== HASH) return NAMED.find(([name]) => isNamed(bytes, from, to, name))?.[1] ?? -1
  const sixteens = bytes[from + 1] === SMALL_X
  const radix = sixteens ? 16 : 10
  let point = -1
  for (let at = from + (sixteens ? 2 : 1); at < to; at++) {
    const digit = digitOf(bytes[at])
    if (digit < 0 || digit >= radix) return -1
    point = Math.max(point, 0) * radix + digit
  }
  return isRead(point) ? point : -1
}

/** Writes a character as its bytes of UTF-8 from `at` on, and answers the place after them. */
function characterInto(out: Uint8Array, at: number, point: number): number {
  if (point < 0x80) out[at++] = point
  else if (point < 0x800) {
    out[at++] = 0xc0 | (point >> 6)
    out[at++] = 0x80 | (point & 0x3f)
  } else if (point < 0x10000) {
    out[at++] = 0xe0 | (point >> 12)
    out[at++] = 0x80 | ((point >> 6) & 0x3f)
    out[at++] = 0x80 | (point & 0x3f)
  } else {
    out[at++] = 0xf0 | (point >> 18)
    out[at++] = 0x80 | ((point >> 12) & 0x3f)
    out[at++] = 0x80 | ((point >> 6) & 0x3f)
    out[at++] = 0x80 | (point & 0x3f)
  }
  return at
}

/**
 * Takes the drawing out of an SVG picture that carries one: the value of the attribute, out of the escapes of
 * XML, as bytes. Pure, and it never throws. A picture that is larger than is read is refused before a byte of it
 * is looked at; the bytes are read by their place, each a few times at the most; nothing is made before the end
 * of the value and of the opening tag is found, and what is made is as long as the value at the most, since no
 * escape is shorter than the bytes it stands for. A numbered escape is read as the reader of draw.io files reads one.
 */
export function drawingOf(picture: Uint8Array): DrawingOut {
  if (picture.length > DRAWIO_LIMITS.pictureBytes) return { refused: 'pictureTooLarge' }
  const place = contentOf(picture)
  if (!place.found) return { refused: NOT_FOUND[place.why] }
  let end = place.value
  while (end < picture.length && picture[end] !== place.quote) end++
  if (end >= picture.length) return { refused: 'notClosed' }
  const rest = tagAfter(picture, end + 1)
  if (rest !== 'none') return { refused: NOT_FOUND[rest] }
  if (end === place.value) return { refused: 'emptyDrawing' }
  const out = new Uint8Array(end - place.value)
  let filled = 0
  for (let at = place.value; at < end; at++) {
    const byte = picture[at]
    if (byte === LESS) return { refused: 'valueNotRead' }
    if (byte !== AMPERSAND) {
      out[filled++] = byte
      continue
    }
    // An escape ends at a semicolon after its letters, of which the longest has so many.
    let closes = at + 1
    while (closes < end && closes - at <= ESCAPE_LETTERS && picture[closes] !== SEMICOLON) closes++
    const point = closes < end && picture[closes] === SEMICOLON ? pointOf(picture, at + 1, closes) : -1
    if (point < 0) return { refused: 'valueNotRead' }
    filled = characterInto(out, filled, point)
    at = closes
  }
  return { bytes: out.subarray(0, filled) }
}
