/**
 * THE ROWS OF A PLY FILE, walked by slices so that the file is never held whole. One element's rows are walked
 * from the byte where they begin. As each row ends, its coordinates, its colours and the corners of its face are
 * handed on; everything else a row holds is passed over by its size.
 *
 * ONE SLICE IS IN HAND AT A TIME, for the whole file: an element's rows begin in the slice where the rows before
 * them ended, so a walk asks for each byte of the file once, however many elements the header names.
 *
 * A BINARY row is stepped through number by number. A new slice is taken in hand at the very number that the
 * one in hand does not hold whole: so a row, a list or a number may lie across the edge of two slices, and
 * nothing is carried from one to the next. A list that is not a face's corners is passed over in one step, by
 * its count times the size of its entries.
 *
 * A TEXT row is ONE LINE of numbers, parted by blanks: its first number begins a line and no other number does,
 * so a row that lost a number is refused and never borrows one from the next line. A coordinate or a colour is
 * read by this folder's reader of a number; a count and a corner are whole numbers, read here digit by digit; a
 * number that nothing takes is passed over unread. What goes from one slice to the next is a few numbers of
 * state, never text.
 *
 * Both end with the file: rows that its bytes do not hold are cut short. Whoever calls has held the header's
 * counts against the file's length, and every row takes a byte at the least, so no walk is longer than the file.
 */
import { isBlank, isLineEnd } from './bytes'
import { Decimal } from './decimal'
import { SLICE_BYTES } from './limits'
import { BLUE, CORNERS, FACE_CORNERS, LITTLE_ENDIAN, rowBytesOf, TEXT, TYPE_BYTES } from './plyHeader'
import type { Element, Header } from './plyHeader'

/** What is handed on of one row. */
export interface Row {
  /** The row's coordinates and colours, each at the place of its role. */
  numbers: Float64Array
  /** The vertices that a face names, in the face's order, and how many they are. */
  corners: Uint32Array
  cornerCount: number
}

/** Why a walk stopped before its last row. */
export type Stopped = 'cut-short' | 'not-finite' | 'too-many' | 'not-ply' | 'failed'

/** Takes the row that has just ended, by its number; says why where it refuses the file. */
export type Take = (row: number) => Stopped | null

/** What a number of a text file is read as: a whole number (a list's count, a corner), a decimal, or nothing. */
const WHOLE = 0
const DECIMAL = 1
const PASSED_OVER = 2
/** The digits of a whole number of a text file at the most. */
const WHOLE_DIGITS = 10
const NOUGHT = 0x30
/** The largest number that names a vertex. */
const LARGEST_NAME = 0xffff_ffff
const NO_BYTES = new Uint8Array(0)

/** What parts one number of a text file from the next. */
const parts = (byte: number): boolean => isBlank(byte) || isLineEnd(byte)

/** How a number of each type is read from a slice, in the order of `TYPE_BYTES`. A double is rounded to 32 bits, as every number of a text file is. */
const READ: Array<(view: DataView, at: number, little: boolean) => number> = [
  (view, at) => view.getInt8(at),
  (view, at) => view.getUint8(at),
  (view, at, little) => view.getInt16(at, little),
  (view, at, little) => view.getUint16(at, little),
  (view, at, little) => view.getInt32(at, little),
  (view, at, little) => view.getUint32(at, little),
  (view, at, little) => view.getFloat32(at, little),
  (view, at, little) => Math.fround(view.getFloat64(at, little)),
]

export const emptyRow = (): Row => ({ numbers: new Float64Array(BLUE + 1), corners: new Uint32Array(FACE_CORNERS), cornerCount: 0 })

/** The slice of a file that is in hand: `SLICE_BYTES` of it at the most. */
export class InHand {
  /** The file's length. */
  readonly size: number
  /** The bytes in hand, and where in the file they begin and end. */
  bytes = NO_BYTES
  from = 0
  to = 0
  private view = new DataView(NO_BYTES.buffer)
  private readonly file: Blob

  constructor(file: Blob) {
    this.file = file
    this.size = file.size
  }

  holds(at: number, bytes: number): boolean {
    return at >= this.from && at + bytes <= this.to
  }

  /** Takes in hand the slice that begins at `at`; false where the file ends before these bytes do. */
  async take(at: number, bytes: number): Promise<boolean> {
    if (at + bytes > this.size) return false
    this.bytes = new Uint8Array(await this.file.slice(at, Math.min(this.size, at + SLICE_BYTES)).arrayBuffer())
    this.view = new DataView(this.bytes.buffer)
    this.from = at
    // What came is what is held: a file that gives fewer bytes than its length says ends there.
    this.to = at + this.bytes.length
    return this.holds(at, bytes)
  }

  number(at: number, type: number, little: boolean): number {
    return READ[type](this.view, at - this.from, little)
  }
}

async function binaryRows(hand: InHand, element: Element, from: number, little: boolean, row: Row, take: Take): Promise<number | Stopped> {
  let at = from
  for (let n = 0; n < element.count; n++) {
    for (const { role, type, counted } of element.properties) {
      const size = TYPE_BYTES[type]
      if (counted < 0) {
        if (role >= 0) {
          if (!hand.holds(at, size) && !(await hand.take(at, size))) return 'cut-short'
          row.numbers[role] = hand.number(at, type, little)
        }
        at += size
        continue
      }
      if (!hand.holds(at, TYPE_BYTES[counted]) && !(await hand.take(at, TYPE_BYTES[counted]))) return 'cut-short'
      const entries = hand.number(at, counted, little)
      at += TYPE_BYTES[counted]
      if (entries < 0) return 'not-ply'
      if (role === CORNERS) {
        if (entries > FACE_CORNERS) return 'not-ply'
        if (!hand.holds(at, entries * size) && !(await hand.take(at, entries * size))) return 'cut-short'
        for (let entry = 0; entry < entries; entry++) row.corners[entry] = hand.number(at + entry * size, type, little)
        row.cornerCount = entries
      }
      at += entries * size
    }
    if (at > hand.size) return 'cut-short'
    const stopped = take(n)
    if (stopped) return stopped
  }
  return at
}

/** The numbers of one element's rows as a text file gives them, one after another, each to its place in its row. */
class TextRows {
  /** The rows that have ended. */
  private rows = 0
  /** The property of the row in hand that the next number belongs to. */
  private property = 0
  /** The entries still to come of the list in hand: nought outside a list. */
  private entries = 0
  private inNumber = false
  /** What the number in hand is read as, and what it has come to where it is a whole number. */
  private kind = PASSED_OVER
  private whole = 0
  private digits = 0
  private readonly decimal = new Decimal()
  private readonly element: Element
  private readonly row: Row
  private readonly take: Take
  /** Whether a line has begun and no number of it has come yet. */
  private lineBegins: boolean

  constructor(element: Element, row: Row, take: Take, lineBegins: boolean) {
    this.element = element
    this.row = row
    this.take = take
    this.lineBegins = lineBegins
  }

  /** Walks these bytes of the file from `begin`: where in them the element's last row ended, -1 where its rows go on, or why the walk stopped. */
  walk(bytes: Uint8Array, begin: number): number | Stopped {
    const { length } = bytes
    for (let at = begin; at < length; ) {
      if (!this.inNumber) {
        for (; at < length && parts(bytes[at]); at++) if (isLineEnd(bytes[at])) this.lineBegins = true
        if (at === length) break
        // A row is a line: its first number begins one, and no other number does.
        if ((this.property === 0 && this.entries === 0) !== this.lineBegins) return 'not-ply'
        this.numberBegins()
      }
      // The number in hand, as far as these bytes hold it: each kind in a loop of its own, the walk's shortest steps.
      if (this.kind === PASSED_OVER) while (at < length && !parts(bytes[at])) at++
      else if (this.kind === DECIMAL) {
        while (at < length && !parts(bytes[at])) if (!this.decimal.take(bytes[at++])) return 'not-finite'
      } else while (at < length && !parts(bytes[at])) if (!this.digit(bytes[at++])) return 'not-ply'
      // A number that the slice cut goes on in the next.
      if (at === length) break
      const stopped = this.numberEnds()
      if (stopped) return stopped
      if (this.rows === this.element.count) return at
    }
    return -1
  }

  /** The file has ended, and the number in hand with it: rows that are still to come were cut. */
  end(): Stopped | null {
    const stopped = this.inNumber ? this.numberEnds() : null
    // A number that ends with the file and is none yet was cut, as the rows after it were.
    if (stopped === 'not-finite') return 'cut-short'
    return stopped ?? (this.rows === this.element.count ? null : 'cut-short')
  }

  private numberBegins(): void {
    const { role, counted } = this.element.properties[this.property]
    this.inNumber = true
    this.lineBegins = false
    if (this.entries > 0) this.kind = role === CORNERS ? WHOLE : PASSED_OVER
    else if (counted >= 0) this.kind = WHOLE
    else this.kind = role >= 0 ? DECIMAL : PASSED_OVER
    this.whole = 0
    this.digits = 0
    this.decimal.begin()
  }

  /** Takes the next digit of the whole number in hand; false where it is no digit, or one too many. */
  private digit(byte: number): boolean {
    const digit = byte - NOUGHT
    if (digit < 0 || digit > 9 || ++this.digits > WHOLE_DIGITS) return false
    this.whole = 10 * this.whole + digit
    return true
  }

  private numberEnds(): Stopped | null {
    this.inNumber = false
    const { role, counted } = this.element.properties[this.property]
    if (this.entries > 0) {
      if (role === CORNERS) {
        if (this.whole > LARGEST_NAME) return 'not-ply'
        this.row.corners[this.row.cornerCount++] = this.whole
      }
      if (--this.entries > 0) return null
    } else if (counted >= 0) {
      if (role === CORNERS && this.whole > FACE_CORNERS) return 'not-ply'
      if (role === CORNERS) this.row.cornerCount = 0
      this.entries = this.whole
      if (this.entries > 0) return null
    } else if (role >= 0) {
      const value = this.decimal.value()
      if (!Number.isFinite(value)) return 'not-finite'
      this.row.numbers[role] = value
    }
    if (++this.property < this.element.properties.length) return null
    this.property = 0
    return this.take(this.rows++)
  }
}

async function textRows(hand: InHand, element: Element, from: number, lineBegins: boolean, row: Row, take: Take): Promise<number | Stopped> {
  const rows = new TextRows(element, row, take, lineBegins)
  for (let at = from; at < hand.size; at = hand.to) {
    if (!hand.holds(at, 1) && !(await hand.take(at, 1))) break
    const ended = rows.walk(hand.bytes, at - hand.from)
    if (typeof ended === 'string') return ended
    if (ended >= 0) return hand.from + ended
  }
  return rows.end() ?? hand.size
}

/** Walks the rows of one element from the byte where they begin: where its last row ended, or why the walk stopped. */
export async function rowsOf(hand: InHand, header: Header, element: Element, from: number, row: Row, take: Take): Promise<number | Stopped> {
  if (element.count === 0) return from
  // The rows of a text file begin a line where the header's last line ended; every later element begins where the rows before it ended.
  if (header.form === TEXT) return textRows(hand, element, from, from === header.body, row, take)
  return binaryRows(hand, element, from, header.form === LITTLE_ENDIAN, row, take)
}

/** Passes over the rows of an element that is not read: in one step where its rows are all of one size, else by the counts of its lists. */
export async function passedOver(hand: InHand, header: Header, element: Element, from: number, row: Row): Promise<number | Stopped> {
  const rowBytes = header.form === TEXT ? -1 : rowBytesOf(element)
  if (rowBytes < 0) return rowsOf(hand, header, element, from, row, () => null)
  const to = from + element.count * rowBytes
  return to > hand.size ? 'cut-short' : to
}
