/**
 * A TEXT FILE OF LINES, handed on a line at a time as the file's own bytes. A line is read where it lies in its
 * slice, or gathered where it lies across the edge of two; it is 16,384 bytes at the most. A longer one is handed
 * on by its first bytes and said to be CUT, so that whoever takes it knows that it did not see the line whole
 * and can refuse the file: nothing of a file is dropped without a word. Nothing of a file is ever held but one
 * line of it.
 *
 * A line that ends in a backslash goes on in the next line where whoever takes the lines says so: the two are
 * handed on as one line, a blank where the backslash stood, and that line too is 16,384 bytes at the most.
 */
import { holdsWord, isBlank, isLineEnd, LINE_FEED, SPACE } from './bytes'
import type { Walk } from './bytes'
import type { Decimal } from './decimal'
import type { Triple } from './stand'

/** The bytes of a line at the most: an honest face of 255 corners, each three numbers of ten digits, is about half of them. */
export const LINE_BYTES = 16_384
/** The bytes of a byte-order mark, which some programs write before a text. */
const MARK = [0xef, 0xbb, 0xbf]
const BACKSLASH = 0x5c

/**
 * What is made of one line that says something: it lies in `bytes` from `from` to `to`, the blanks at its two ends
 * left out. `cut`: the line is longer than a line may be, and these are its first bytes alone. Says why where it
 * refuses the file.
 */
export type TakeLine<Why> = (bytes: Uint8Array, from: number, to: number, cut: boolean) => Why | null

/**
 * Whether a line that ends in a backslash goes on in the next line: it lies in `bytes` from `from`, its first byte
 * that is no blank, to `to`. Asked once of a line, where its first part ends.
 */
export type GoesOn = (bytes: Uint8Array, from: number, to: number) => boolean

/** Where the word that begins at `from` ends: at the next blank, or with the line. */
export function wordEnd(bytes: Uint8Array, from: number, to: number): number {
  let at = from
  while (at < to && !isBlank(bytes[at])) at++
  return at
}

/** Where the next word begins: past the blanks from `from`. */
export function pastBlanks(bytes: Uint8Array, from: number, to: number): number {
  let at = from
  while (at < to && isBlank(bytes[at])) at++
  return at
}

/** Whether the word from `from` to `to` is this one, in either case of letters; `word` is its small letters. */
export function isWord(bytes: Uint8Array, from: number, to: number, word: readonly number[]): boolean {
  return to - from === word.length && holdsWord(bytes, from, word)
}

/** The number that is written from `from` to `to`, rounded to 32 bits; not a number where those bytes are none. */
function numberAt(bytes: Uint8Array, from: number, to: number, number: Decimal): number {
  number.begin()
  for (let at = from; at < to; at++) if (!number.take(bytes[at])) return Number.NaN
  return number.value()
}

/** The first three numbers that are written from `from`, into `into`; false where they are not three finite numbers. What follows them is not read. */
export function threeAt(bytes: Uint8Array, from: number, to: number, number: Decimal, into: Triple): boolean {
  let at = from
  for (let nth = 0; nth < 3; nth++) {
    const end = wordEnd(bytes, at, to)
    into[nth] = numberAt(bytes, at, end, number)
    if (!Number.isFinite(into[nth])) return false
    at = pastBlanks(bytes, end, to)
  }
  return true
}

export class Lines<Why> implements Walk<Why> {
  private readonly line: TakeLine<Why>
  private readonly goesOn: GoesOn
  /** The beginning of a line that lies across the edge of two slices, or that goes on in the next line. */
  private readonly held = new Uint8Array(LINE_BYTES)
  private length = 0
  /** The line in hand is longer than a line may be. */
  private over = false
  private begun = false
  /** The line in hand goes on after a backslash. */
  private going = false
  /** A carriage return has just ended a part of such a line: the line feed that may follow it ends no line. */
  private fed = false

  /** `goesOn`: which lines go on in the next after a backslash: none, where it is not given. */
  constructor(line: TakeLine<Why>, goesOn: GoesOn = () => false) {
    this.line = line
    this.goesOn = goesOn
  }

  take(bytes: Uint8Array): Why | null {
    let from = this.begun || !MARK.every((byte, n) => bytes[n] === byte) ? 0 : MARK.length
    this.begun = true
    for (let at = from; at < bytes.length; at++) {
      if (!isLineEnd(bytes[at])) continue
      // A line that lies whole in this slice, with nothing held before it and no backslash at its end, is said where it lies.
      const plain = this.length === 0 && !this.over && at - from <= LINE_BYTES && (at === from || bytes[at - 1] !== BACKSLASH)
      const stopped = plain ? this.said(bytes, from, at, false) : this.ends(bytes, from, at)
      if (stopped !== null) return stopped
      from = at + 1
    }
    if (from < bytes.length) this.fed = false
    this.hold(bytes, from, bytes.length)
    return null
  }

  /** The file has ended: its last line needs no line end, and goes on in no other. */
  end(): Why | null {
    return this.said(this.held, 0, this.length, this.over)
  }

  /** Keeps the beginning of a line whose end lies in the next slice: its first bytes, as many as a line may have. */
  private hold(bytes: Uint8Array, from: number, to: number): void {
    const kept = Math.min(to - from, LINE_BYTES - this.length)
    this.held.set(bytes.subarray(from, from + kept), this.length)
    this.length += kept
    if (kept < to - from) this.over = true
  }

  /** A line ends at `to`: what is made of it, where it says something; nothing yet, where it goes on in the next line. */
  private ends(bytes: Uint8Array, from: number, to: number): Why | null {
    // A carriage return and the line feed after it are one line end.
    const feed = this.fed && to === from && bytes[to] === LINE_FEED
    this.fed = false
    if (feed) return null
    const inSlice = this.length === 0 && !this.over
    if (!inSlice) this.hold(bytes, from, to)
    const line = inSlice ? bytes : this.held
    const begin = inSlice ? from : 0
    const end = inSlice ? to : this.length
    const cut = this.over || end - begin > LINE_BYTES
    if (!cut && end > begin && line[end - 1] === BACKSLASH && (this.going || this.goesOn(line, pastBlanks(line, begin, end), end))) {
      // The two are one line: this part is held, a blank where its backslash stood, and the next is gathered onto it.
      if (inSlice) this.hold(bytes, from, to)
      this.held[this.length - 1] = SPACE
      this.going = true
      this.fed = bytes[to] !== LINE_FEED
      return null
    }
    const stopped = this.said(line, begin, Math.min(end, begin + LINE_BYTES), cut)
    this.length = 0
    this.over = false
    this.going = false
    return stopped
  }

  private said(bytes: Uint8Array, from: number, to: number, cut: boolean): Why | null {
    const first = pastBlanks(bytes, from, to)
    let last = to
    while (last > first && isBlank(bytes[last - 1])) last--
    return last > first ? this.line(bytes, first, last, cut) : null
  }
}
