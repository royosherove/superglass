/**
 * A MODEL TOO FINE TO KEEP IS MADE COARSER by gathering its corners (the well-known "vertex clustering"). A
 * grid of cells is laid over the longest side; every corner belongs to the cell it falls in. A triangle whose
 * corners fall in fewer than three cells has shrunk to a line or a point and is dropped; a triangle whose three
 * cells repeat another's is dropped. The grid starts fine and grows coarser by a step until no more triangles
 * are left than are kept. The model stays whole; small holes and thin pins may close.
 *
 * THE WORK IS BOUND. There are eleven grids at the most. Each is ONE walk over the triangles, and the walk stops
 * the moment it has found one triangle more than are kept, so its table never holds more. The grid that fits
 * is followed by one more walk, which lays each cell's corner at the mean of the corners that fell in it (the
 * middle of the cell would give steps, and steps are shaded as noise). Every table here is sized by the bound of
 * triangles kept, never by the file.
 *
 * WHERE A KEY LIES IN A TABLE IS THE MODEL'S OWN SECRET. The numbers that mix a key into its place are drawn anew
 * for every model. Were they written here, a file could be made whose triangles all take places in one stretch of
 * a table, and every look-up would walk that whole stretch. What is kept does not depend on them: it goes by the
 * order of the file.
 */
import { MODEL_LIMITS } from './limits'
import { standOf } from './stand'
import type { Triple } from './stand'
import type { StoodModel } from './stored'

const FINEST = 1024
const COARSER = 0.7
const PASSES = 11

/** The cells a side of each grid, finest first: 1,024 down to 29. */
export const GRIDS = Array.from({ length: PASSES }, (_, pass) => Math.round(FINEST * COARSER ** pass))

const KEPT = MODEL_LIMITS.trianglesKept
/** The places of the table of kept triangles and of the table of their cells, as powers of two: each over twice what it can hold, so a walk along it always meets an empty place. */
const TRIANGLE_BITS = 18
const CELL_BITS = 20

/** `passes` says how many grids it took, `steps` how many places of its tables it passed over because another key lay there. */
export type Coarsened = { ok: true; model: StoodModel; passes: number; steps: number } | { ok: false; why: 'empty' | 'too-fine' }

/** What one walk writes, made once and used by every grid. */
interface Tables {
  /** The cells of the three corners of each triangle left, in the order the file wound them. */
  cells: Int32Array
  /** The same three cells, lowest first, to tell a triangle that repeats another. */
  sorted: Int32Array
  /** Where a triangle left is found by its three cells: its number, or -1. */
  places: Int32Array
  /** Which triangle of the fine model each triangle left was: its colour is handed on. */
  sources: Int32Array
  /** Four odd numbers that mix a key into its place: three for a triangle's cells, one for a cell. */
  mix: Uint32Array
  /** The places passed over because another key lay there. */
  steps: number
}

function drawnMix(): Uint32Array {
  // Odd, so that multiplying by one loses nothing of a key.
  return crypto.getRandomValues(new Uint32Array(4)).map((number) => number | 1)
}

/** The cell a corner falls in, as one number: the lattice has 65,536 steps a side. */
function cellOf(corners: Uint16Array, at: number, grid: number): number {
  return ((corners[at] * grid) >>> 16) + grid * (((corners[at + 1] * grid) >>> 16) + grid * ((corners[at + 2] * grid) >>> 16))
}

/** One walk: how many triangles are left on this grid, written into the tables; null the moment there is one more than are kept. */
function leftOn(corners: Uint16Array, grid: number, tables: Tables): number | null {
  const { cells, sorted, places, sources, mix } = tables
  places.fill(-1)
  let left = 0
  for (let at = 0; at < corners.length; at += 9) {
    const a = cellOf(corners, at, grid)
    const b = cellOf(corners, at + 3, grid)
    const c = cellOf(corners, at + 6, grid)
    if (a === b || b === c || a === c) continue
    const low = Math.min(a, b, c)
    const high = Math.max(a, b, c)
    const middle = a + b + c - low - high
    const mixed = Math.imul(low, mix[0]) ^ Math.imul(middle, mix[1]) ^ Math.imul(high, mix[2])
    let place = Math.imul(mixed ^ (mixed >>> 15), 0x2c1b3c6d) >>> (32 - TRIANGLE_BITS)
    while (places[place] >= 0 && !(sorted[3 * places[place]] === low && sorted[3 * places[place] + 1] === middle && sorted[3 * places[place] + 2] === high)) {
      place = (place + 1) & ((1 << TRIANGLE_BITS) - 1)
      tables.steps++
    }
    if (places[place] >= 0) continue
    if (left === KEPT) return null
    places[place] = left
    sorted[3 * left] = low
    sorted[3 * left + 1] = middle
    sorted[3 * left + 2] = high
    cells[3 * left] = a
    cells[3 * left + 1] = b
    cells[3 * left + 2] = c
    sources[left] = at / 9
    left++
  }
  return left
}

/** The triangles left, each corner at the mean of all the corners that fell in its cell, standing again on the lattice. */
function gathered(fine: StoodModel, tables: Tables, left: number, grid: number): StoodModel | null {
  const { cells, sources, mix } = tables
  const used = 3 * left
  /** Each cell that a triangle left names, once, in the order it was met; `places` finds its number. */
  const cellAt = new Int32Array(used)
  const places = new Int32Array(1 << CELL_BITS).fill(-1)
  const placeOf = (cell: number): number => {
    let place = Math.imul(cell, mix[3]) >>> (32 - CELL_BITS)
    while (places[place] >= 0 && cellAt[places[place]] !== cell) {
      place = (place + 1) & ((1 << CELL_BITS) - 1)
      tables.steps++
    }
    return place
  }
  let known = 0
  for (let at = 0; at < used; at++) {
    const place = placeOf(cells[at])
    if (places[place] >= 0) continue
    cellAt[known] = cells[at]
    places[place] = known++
  }

  const sums = new Float64Array(3 * known)
  const members = new Uint32Array(known)
  const { corners, colours } = fine
  for (let at = 0; at < corners.length; at += 3) {
    const cell = places[placeOf(cellOf(corners, at, grid))]
    if (cell < 0) continue
    sums[3 * cell] += corners[at]
    sums[3 * cell + 1] += corners[at + 1]
    sums[3 * cell + 2] += corners[at + 2]
    members[cell]++
  }

  // Every known cell holds a corner of a triangle that was left, so no mean divides by nothing.
  const low: Triple = [Infinity, Infinity, Infinity]
  const high: Triple = [-Infinity, -Infinity, -Infinity]
  for (let at = 0; at < sums.length; at++) {
    const axis = at % 3
    const mean = (sums[at] /= members[(at - axis) / 3])
    if (mean < low[axis]) low[axis] = mean
    if (mean > high[axis]) high[axis] = mean
  }
  const stand = standOf(low, high, 'y')
  if (!stand) return null
  const coarse = new Uint16Array(3 * used)
  for (let at = 0; at < used; at++) {
    const cell = places[placeOf(cells[at])]
    stand.lay(sums[3 * cell], sums[3 * cell + 1], sums[3 * cell + 2], coarse, 3 * at)
  }
  const model = { corners: coarse, box: stand.box, had: fine.had }
  return colours ? { ...model, colours: Uint16Array.from(sources.subarray(0, left), (source) => colours[source]) } : model
}

/** A model of no more triangles than are kept, made of this one. */
export function coarsen(fine: StoodModel): Coarsened {
  const tables: Tables = { cells: new Int32Array(3 * KEPT), sorted: new Int32Array(3 * KEPT), places: new Int32Array(1 << TRIANGLE_BITS), sources: new Int32Array(KEPT), mix: drawnMix(), steps: 0 }
  for (let pass = 0; pass < GRIDS.length; pass++) {
    const left = leftOn(fine.corners, GRIDS[pass], tables)
    if (left === null) continue
    const model = left > 0 ? gathered(fine, tables, left, GRIDS[pass]) : null
    return model ? { ok: true, model, passes: pass + 1, steps: tables.steps } : { ok: false, why: 'empty' }
  }
  return { ok: false, why: 'too-fine' }
}
