/**
 * THE MATERIALS OF AN OBJ, its `.mtl` file: of each `newmtl <name>` the one colour `Kd r g b`, three numbers from
 * 0 to 1; a material without such a line has no colour. No other line is read. A `map_` line names a picture: it
 * is never read, and no picture is ever looked for. No line goes on in the next: one that ends in a backslash
 * ends there, as the name of a folder does.
 *
 * A material's name is not held. It is met by a number made of its bytes, and the numbers are kept in their order,
 * so a file cannot choose names that make the looking slow: every look is twelve steps at the most. Two names
 * that make one number take one colour.
 */
import { isBlank, SPACE, walked, wordOf } from './bytes'
import { Decimal } from './decimal'
import { isWord, Lines, pastBlanks, threeAt, wordEnd } from './lines'
import type { Triple } from './stand'
import { packedColour } from './stored'

/** The bytes of a `.mtl` that are read. */
export const MTL_BYTES = 1_048_576
/** The materials of one file, and the bytes of a material's name. */
const MATERIALS = 4096
const NAME_BYTES = 255
/** What a face with no material, or with a material that has no colour, is painted in where its model is painted. */
export const GREY = packedColour(128, 128, 128)
/** Where a material's colour is kept, while it has none: no colour is under nought. */
const NO_COLOUR = -1

const NEWMTL = wordOf('newmtl')
const KD = wordOf('kd')
/** The two numbers of the hash that makes a name's number (FNV-1a, 32 bits). */
const HASH_FROM = 0x811c9dc5
const HASH_BY = 0x01000193

/** The number a material's name is met by: 32 bits made of its bytes, each run of blanks inside it taken as one space. */
export function nameNumber(bytes: Uint8Array, from: number, to: number): number {
  let number = HASH_FROM
  for (let at = from; at < to; at++) {
    const blank = isBlank(bytes[at])
    if (blank && isBlank(bytes[at - 1])) continue
    number = Math.imul(number ^ (blank ? SPACE : bytes[at]), HASH_BY)
  }
  return number >>> 0
}

export interface Materials {
  /** The colour of the material whose name makes this number; null where the file has none of that name, or none that has a colour. */
  colourOf(name: number): number | null
}

/** Reads the materials of a `.mtl`, which is as long as the bound of reading left it. */
export async function readMtl(file: Blob): Promise<Materials> {
  const names = new Uint32Array(MATERIALS)
  const colours = new Int32Array(MATERIALS)
  let count = 0
  /** Whether the lines in hand are of a material that is kept. */
  let kept = false
  const number = new Decimal()
  const colour: Triple = [0, 0, 0]
  await walked(
    file,
    new Lines<never>((bytes, from, to, cut) => {
      const end = wordEnd(bytes, from, to)
      const rest = pastBlanks(bytes, end, to)
      // A line that was not seen whole names no material and gives no colour.
      if (isWord(bytes, from, end, NEWMTL)) {
        kept = !cut && count < MATERIALS && rest < to && to - rest <= NAME_BYTES
        if (kept) {
          names[count] = nameNumber(bytes, rest, to)
          colours[count++] = NO_COLOUR
        }
      } else if (kept && !cut && isWord(bytes, from, end, KD) && threeAt(bytes, rest, to, number, colour) && colour.every((part) => part >= 0 && part <= 1)) {
        // A colour that is not three numbers from 0 to 1 (the name of a spectral file, say) leaves the material as it is.
        colours[count - 1] = packedColour(255 * colour[0], 255 * colour[1], 255 * colour[2])
      }
      return null
    }),
  )
  // In the order of their numbers; of two materials of one name the later one stands first, as it is the one a program would use.
  const order = Array.from({ length: count }, (_, at) => at).sort((a, b) => names[a] - names[b] || b - a)
  return {
    colourOf(name) {
      let [low, high] = [0, count]
      while (low < high) {
        const middle = (low + high) >> 1
        if (names[order[middle]] < name) low = middle + 1
        else high = middle
      }
      return low < count && names[order[low]] === name && colours[order[low]] !== NO_COLOUR ? colours[order[low]] : null
    },
  }
}
