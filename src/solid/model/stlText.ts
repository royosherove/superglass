/**
 * A TEXT STL, walked a byte at a time and never held: lines, of which those that begin with the word `vertex`
 * give a corner (three numbers), and every three corners are a triangle. Every other line is passed over, so a
 * file with no `endsolid`, with several solids or with a program's own remarks is read all the same.
 *
 * The file is walked twice by slices, as a binary one is: once for its box and the count of its corners, which is
 * held against the bound of reading as each corner is met, and once to lay the corners on the lattice of the
 * stored form. What goes from one slice to the next is the walk's own state, a handful of numbers: a number, a
 * word or a line may lie across the edge of two slices, and a line that never ends is walked, not gathered.
 *
 * No text is made of the file's bytes and no pattern is run over them. A number is read by this folder's own
 * small reader and rounded to 32 bits, as a binary STL's are: so the spread of a file's corners is always finite.
 */
import { isBlank, isLineEnd, LINE_FEED, small, walked } from './bytes'
import { Decimal } from './decimal'
import { MODEL_LIMITS } from './limits'
import { standOf } from './stand'
import type { Triple } from './stand'
import type { StlRead } from './stl'

/** The word that a corner's line begins with, in small letters. */
const VERTEX = [0x76, 0x65, 0x72, 0x74, 0x65, 0x78]
const MOST_CORNERS = 3 * MODEL_LIMITS.trianglesRead
/** What closes the last line of a file that ends without a line end. */
const LAST_LINE_END = new Uint8Array([LINE_FEED])

/** Where the walk stands in a line. */
const LINE_START = 0
/** In the line's first word, which is `vertex` as far as it goes. */
const WORD = 1
/** After the whole word `vertex`: a blank makes the line a corner's. */
const WORD_END = 2
/** Among the blanks before a number of a corner. */
const GAP = 3
const NUMBER = 4
/** In what is passed over, up to the line's end. */
const REST = 5

/** Why a walk stopped before the file's end. */
type Stopped = 'not-finite' | 'too-many' | 'cut-short'

/** The corners of a text STL, found in its bytes as they come, a slice at a time. */
class Corners {
  /** The corners found so far. */
  found = 0
  private state = LINE_START
  /** The letters of `vertex` that the line's first word has matched. */
  private letters = 0
  /** The numbers read of the corner in hand, and the first two of them. */
  private numbers = 0
  private x = 0
  private y = 0
  private readonly number = new Decimal()
  private readonly lay: (x: number, y: number, z: number, corner: number) => void

  constructor(lay: (x: number, y: number, z: number, corner: number) => void) {
    this.lay = lay
  }

  /** Walks the next bytes of the file; says why where they refuse it. */
  take(bytes: Uint8Array): Stopped | null {
    for (let at = 0; at < bytes.length; at++) {
      const byte = bytes[at]
      if (this.state === REST) {
        // Most of a file is passed over: this is the walk's shortest step.
        while (at < bytes.length && !isLineEnd(bytes[at])) at++
        if (at < bytes.length) this.state = LINE_START
      } else if (this.state === NUMBER) {
        if (isBlank(byte) || isLineEnd(byte)) {
          const stopped = this.numberEnds(isLineEnd(byte))
          if (stopped) return stopped
        } else if (!this.number.take(byte)) return 'not-finite'
      } else if (this.state === GAP) {
        if (isLineEnd(byte)) return 'not-finite'
        if (!isBlank(byte)) {
          this.number.begin()
          if (!this.number.take(byte)) return 'not-finite'
          this.state = NUMBER
        }
      } else if (this.state === LINE_START) {
        if (isBlank(byte) || isLineEnd(byte)) continue
        this.letters = 0
        this.state = this.inWord(byte)
      } else if (this.state === WORD) {
        this.state = this.inWord(byte)
      } else {
        if (isLineEnd(byte)) return 'not-finite'
        this.numbers = 0
        this.state = isBlank(byte) ? GAP : REST
      }
    }
    return null
  }

  /** The file has ended. A corner's line that ends with it is whole where its three numbers are; one that is not was cut. */
  end(): Stopped | null {
    const stopped = this.take(LAST_LINE_END)
    if (stopped === 'not-finite') return 'cut-short'
    return stopped ?? (this.found % 3 === 0 ? null : 'cut-short')
  }

  /** Where the walk stands after one more character of a line's first word. */
  private inWord(byte: number): number {
    if (small(byte) !== VERTEX[this.letters]) return isLineEnd(byte) ? LINE_START : REST
    return ++this.letters === VERTEX.length ? WORD_END : WORD
  }

  /** A number of the corner in hand has ended, at a blank or at the line's end. */
  private numberEnds(withTheLine: boolean): Stopped | null {
    const value = this.number.value()
    if (!Number.isFinite(value)) return 'not-finite'
    if (this.numbers === 0) this.x = value
    else if (this.numbers === 1) this.y = value
    if (++this.numbers < 3) {
      this.state = GAP
      return withTheLine ? 'not-finite' : null
    }
    if (this.found === MOST_CORNERS) return 'too-many'
    this.lay(this.x, this.y, value, this.found++)
    this.state = withTheLine ? LINE_START : REST
    return null
  }
}

export async function readTextStl(file: Blob): Promise<StlRead> {
  // A file longer than is read is not walked at all, so its triangles are not counted.
  if (file.size > MODEL_LIMITS.bytesRead) return { ok: false, why: 'too-many' }
  const low: Triple = [Infinity, Infinity, Infinity]
  const high: Triple = [-Infinity, -Infinity, -Infinity]
  const widen = (value: number, axis: number): void => {
    if (value < low[axis]) low[axis] = value
    if (value > high[axis]) high[axis] = value
  }
  const counted = new Corners((x, y, z) => {
    widen(x, 0)
    widen(y, 1)
    widen(z, 2)
  })
  const stopped = await walked(file, counted)
  if (stopped) return { ok: false, why: stopped }
  const stand = counted.found > 0 ? standOf(low, high, 'z') : null
  if (!stand) return { ok: false, why: 'empty' }

  const corners = new Uint16Array(3 * counted.found)
  const laid = new Corners((x, y, z, corner) => stand.lay(x, y, z, corners, 3 * corner))
  // The same bytes give the same corners: a file that is another at its second walk is not a model to keep.
  if ((await walked(file, laid)) !== null || laid.found !== counted.found) return { ok: false, why: 'failed' }
  return { ok: true, model: { corners, box: stand.box, had: counted.found / 3 } }
}
