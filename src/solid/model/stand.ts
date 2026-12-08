/**
 * HOW A MODEL STANDS: with y up, its lowest point on y = 0, the middle of its base at the origin and its longest
 * side 1, on the lattice of the stored form. A file's own units are not kept: a part in microns and a statue in
 * metres arrive the same size, and neither can be too large to be written.
 *
 * A printer's file has Z up. It is turned about x, never mirrored: (x, y, z) becomes (x, z, -y), so what faced
 * the front of the bed faces the reader.
 *
 * Everything is reckoned in 64 bits from corners that are finite, so the spread of any file's 32-bit corners is
 * finite too; whoever reads a file refuses a corner that is not a number before it comes here.
 */
import type { ModelBox } from './index'
import { LATTICE, THINNEST } from './stored'

/** Three numbers along x, y and z. */
export type Triple = [number, number, number]

/** Which of a source's axes points up. */
export type Up = 'y' | 'z'

export interface Stand {
  box: ModelBox
  /** Lays one corner, given in its source's own axes, as three numbers of the lattice from `at`. */
  lay(x: number, y: number, z: number, corners: Uint16Array, at: number): void
}

/** How a model stands whose corners lie from `low` to `high` in its source's own axes; null where they are all one point. */
export function standOf(low: Triple, high: Triple, up: Up): Stand | null {
  // The source's own axis for the model's height and for its depth; the depth runs backwards where Z is up.
  const [tall, deep] = up === 'z' ? [2, 1] : [1, 2]
  const spread = (axis: number): number => high[axis] - low[axis]
  const longest = Math.max(spread(0), spread(1), spread(2))
  if (!(longest > 0)) return null
  const side = (axis: number): number => Math.max(spread(axis) / longest, THINNEST)
  const box: ModelBox = [side(0), side(deep), side(tall)]
  const steps = LATTICE / longest
  // A side that was padded has its corners in the middle of it; the height is not: a model stands on its base.
  const inset = (axis: number): number => ((side(axis) - spread(axis) / longest) / 2) * LATTICE
  const [insetX, insetDeep] = [inset(0), inset(deep)]
  const lay =
    up === 'z'
      ? (x: number, y: number, z: number, corners: Uint16Array, at: number): void => {
          corners[at] = Math.round((x - low[0]) * steps + insetX)
          corners[at + 1] = Math.round((z - low[2]) * steps)
          corners[at + 2] = Math.round((high[1] - y) * steps + insetDeep)
        }
      : (x: number, y: number, z: number, corners: Uint16Array, at: number): void => {
          corners[at] = Math.round((x - low[0]) * steps + insetX)
          corners[at + 1] = Math.round((y - low[1]) * steps)
          corners[at + 2] = Math.round((z - low[2]) * steps + insetDeep)
        }
  return { box, lay }
}
