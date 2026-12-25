import type { Rect2 } from '../model/geometry'
import type { Vec2 } from '../model/types'

export function ceilTo(value: number, grid: number): number {
  // "+ 0" turns a negative zero into a plain one.
  return Math.ceil(value / grid - 1e-9) * grid + 0
}

/**
 * What a search tells of its work, one unit a thing done: a footprint read, a spot tried, a cell of the net laid
 * or asked, a rectangle held against a spot.
 */
export type SpotWork = 'footprint' | 'spot' | 'cell' | 'rectangle'

/** Counts the work of the searches for a free spot, as they do it. */
export type SpotsTold = (units: number, work: SpotWork) => void

/** The footprints of a layer, asked for the next free spot. */
export interface SpotsOfALayer {
  /** The next free spot for a shape so wide and so deep: rows of five from the top-left of what is already there. */
  next(width: number, depth: number, grid: number, told: SpotsTold): Vec2
  /** A footprint that came to stand on the layer. */
  join(footprint: Rect2): void
  /**
   * Whether these are the footprints kept, each as it was and in their order: asked of the footprints that stand
   * on the layer after an operation that may have moved one. Where they are, it tells the walk, one unit a
   * footprint; where they are not, the spots made anew from them tell it.
   */
  keeps(footprints: readonly Rect2[], told: SpotsTold): boolean
}

/** How far a new shape stays from every footprint. */
const margin = 20
/** How many spots a row has. */
const COLUMNS = 5
/** The side of a cell of the net that keeps footprints: about two shapes wide. */
const CELL = 400
/** A footprint that touches more cells than this stands beside the net: laying it would cost more than holding it against a spot. */
const LAID_AT_MOST = 16
/** Of a spot that touches more cells than this the net says nothing: it is held against every footprint. */
const ASKED_AT_MOST = 64
/** Wider than any drawing a file holds: two cells of such a drawing never share a number. */
const CELLS_ACROSS = 2 ** 21
/** The net reaches this many cells either way from nought: the number of a cell within is a whole number. */
const CELLS_FAR = 2 ** 31

/** The walk holds a shape at a spot against this many footprints for each unit that the net then tells of that spot. */
const WALKED_FOR_ONE_OF_THE_NET = 4
/** The walk stays this many units of the net ahead at a spot: asking the net of a spot costs about that much before its first answer. */
const AHEAD_OF_THE_NET = 32
/** The walk holds a shape against this many footprints for each cell that is then laid: a cell laid takes the time of some hundred of them. */
const WALKED_FOR_A_CELL = 4096
/** The walk holds a shape against this many footprints in the loop of the spots itself. */
const HELD_AT_FIRST = 32
/** The net holds a shape against this many of its neighbours before the walk pays for the next. */
const NEIGHBOURS_AT_ONCE = 8
/** The walk tells its spots and rectangles once it has this many to tell, and when the search ends. */
const TOLD_AT_ONCE = 4096

/**
 * The cells of the net that a rectangle touches, each by a number, or null where it touches more than `most`,
 * lies beyond the net, or has a side that is no number or lies the wrong way round. A cell is counted from the
 * first, so that a side too large for a step of one to move it still ends the walk.
 */
function cellsOf(own: Rect2, most: number): number[] | null {
  const fromX = Math.floor(own.minX / CELL)
  const fromZ = Math.floor(own.minZ / CELL)
  const moreX = Math.floor(own.maxX / CELL) - fromX
  const moreZ = Math.floor(own.maxZ / CELL) - fromZ
  if (!(moreX >= 0 && moreZ >= 0 && (moreX + 1) * (moreZ + 1) <= most && Math.abs(fromX) < CELLS_FAR && Math.abs(fromZ) < CELLS_FAR)) return null
  const cells: number[] = []
  for (let x = 0; x <= moreX; x++) for (let z = 0; z <= moreZ; z++) cells.push((fromX + x) * CELLS_ACROSS + fromZ + z)
  return cells
}

/** Whether a footprint stands too near a rectangle: the one expression that every search asks. */
const tooNear = (r: Rect2, t: Rect2): boolean => r.minX < t.maxX + margin && r.maxX + margin > t.minX && r.minZ < t.maxZ + margin && r.maxZ + margin > t.minZ

/** Whether one of these footprints stands too near a rectangle: held against it in their order up to the first that does, each one told. */
function nearOne(r: Rect2, held: readonly Rect2[], told: SpotsTold): boolean {
  const first = held.findIndex((t) => tooNear(r, t))
  told(first < 0 ? held.length : first + 1, 'rectangle')
  return first >= 0
}

/**
 * The footprints of a layer, with the place where the search of each lattice of spots ended: while footprints
 * only come (`join`), every spot before that place stays taken, and the next shape of the lattice goes on from
 * there; so too after another operation, where the layer still holds the footprints kept (`keeps`).
 *
 * A search goes from spot to spot, and two ways settle a spot. The walk holds the shape there against every
 * footprint in their order. The net keeps the footprints by the cells that they touch and holds the shape against
 * its neighbours alone. The walk goes first and the net only where the walk has paid for it: a footprint is laid
 * into the net once the walks of its searches have held `WALKED_FOR_A_CELL` footprints for each of its cells (those
 * of one footprint are free in every search), and the net tells a unit of a spot once the walk has held
 * `WALKED_FOR_ONE_OF_THE_NET` footprints there. So a search tells at most a quarter more than the walk alone, and
 * a few cells; where the walk is short nothing is laid. Whether two rectangles are too near is one expression, so
 * both ways find the same place.
 */
export function spotsOfALayer(footprints: readonly Rect2[], read: SpotsTold): SpotsOfALayer {
  const all: Rect2[] = []
  const beside: Rect2[] = []
  const net = new Map<number, Rect2[]>()
  // How many of `all` lie in the net or beside it, and the cells of the next one once they are known: null where it stands beside the net.
  let laid = 0
  let coming: { cells: number[] | null } | undefined
  // What the walks of the searches have held and no cell was laid for yet.
  let forCells = 0
  const ended = new Map<string, number>()
  // As Math.min over all of them: a side that is no number makes them no number.
  const least = { x: Infinity, z: Infinity }

  const join = (t: Rect2): void => {
    all.push(t)
    least.x = Math.min(least.x, t.minX)
    least.z = Math.min(least.z, t.minZ)
  }
  /** Lays footprints into the cells that they touch, each cell told, or beside the net, while the walk has paid for the next one. */
  const lays = (told: SpotsTold): void => {
    for (; laid < all.length; laid++, coming = undefined) {
      coming ??= { cells: cellsOf(all[laid], LAID_AT_MOST) }
      const { cells } = coming
      const cost = WALKED_FOR_A_CELL * Math.max(1, cells?.length ?? 0)
      if (forCells < cost) return
      forCells -= cost
      if (!cells) beside.push(all[laid])
      for (const cell of cells ?? []) {
        const held = net.get(cell)
        if (held) held.push(all[laid])
        else net.set(cell, [all[laid]])
      }
      told(cells?.length ?? 0, 'cell')
    }
  }
  for (const footprint of footprints) join(footprint)
  read(footprints.length, 'footprint')

  return {
    join,
    keeps(footprints, told) {
      // A side that is no number equals nothing: such a layer is read anew.
      const kept = footprints.length === all.length && footprints.every((t, nth) => t.minX === all[nth].minX && t.maxX === all[nth].maxX && t.minZ === all[nth].minZ && t.maxZ === all[nth].maxZ)
      if (kept) told(footprints.length, 'footprint')
      return kept
    },
    next(width, depth, grid, told) {
      const origin = all.length === 0 ? { x: 0, z: 0 } : { x: ceilTo(least.x + width / 2, grid), z: ceilTo(least.z + depth / 2, grid) }
      const stepX = ceilTo(Math.max(width, 160) + 60, grid)
      const stepZ = ceilTo(Math.max(depth, 80) + 60, grid)
      const spot = (column: number, row: number): Vec2 => ({ x: origin.x + column * stepX, z: origin.z + row * stepZ })
      /** The shape at a spot. */
      const shapeAt = (column: number, row: number): Rect2 => {
        const x = origin.x + column * stepX
        const z = origin.z + row * stepZ
        return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 }
      }
      const lattice = [origin.x, origin.z, stepX, stepZ, width, depth].join()

      // The cells of one footprint are free in every search.
      forCells += WALKED_FOR_A_CELL * LAID_AT_MOST
      // The shape at the spot of the search, how many footprints the walk has held against it, and what the net has told of it.
      let r: Rect2
      let held = 0
      let byNet = 0
      // What the walk has done and not told yet.
      const untold = { spot: 0, rectangle: 0 }
      const tells = (): void => {
        told(untold.spot, 'spot')
        told(untold.rectangle, 'rectangle')
        untold.spot = 0
        untold.rectangle = 0
      }
      /** The walk holds the shape against the footprints in their order until it has held `upTo` of them: whether one stands too near, undefined while some are left. */
      const walks = (upTo: number): boolean | undefined => {
        // The shape and the place of the walk are kept at hand while it goes: this loop is where a long search spends its time.
        const shape = r
        const until = Math.min(all.length, upTo)
        let nth = held
        while (nth < until && !tooNear(shape, all[nth])) nth++
        const near = nth < until
        const more = nth - held + (near ? 1 : 0)
        held = nth
        forCells += more
        untold.rectangle += more
        return near || (nth < all.length ? undefined : false)
      }
      /** The walk goes on until it has paid for its lead and for `more` units of the net at this spot. */
      const paysFor = (more: number): boolean | undefined => walks(WALKED_FOR_ONE_OF_THE_NET * (AHEAD_OF_THE_NET + byNet + more))
      const asks: SpotsTold = (units, work) => {
        byNet += units
        told(units, work)
      }
      /** Whether a footprint stands too near the shape: the walk says it, or the net where every footprint is laid and the walk has paid for each of its steps. */
      const taken = (): boolean => {
        if (laid < all.length) return walks(all.length) === true
        const byWalk = paysFor(beside.length)
        if (byWalk !== undefined) return byWalk
        if (nearOne(r, beside, asks)) return true
        // A footprint that stands within the margin in the next cell is found: the cells asked are those of the spot widened by it.
        const cells = cellsOf({ minX: r.minX - margin, maxX: r.maxX + margin, minZ: r.minZ - margin, maxZ: r.maxZ + margin }, ASKED_AT_MOST)
        // The net says nothing of this spot: the walk settles it alone.
        if (!cells) return walks(all.length) === true
        const beforeCells = paysFor(cells.length)
        if (beforeCells !== undefined) return beforeCells
        const lists = cells.flatMap((cell) => net.get(cell) ?? [])
        asks(cells.length, 'cell')
        // The net holds the shape against its neighbours a few at a time, each few paid for by the walk.
        for (let from = 0; from < lists.length; from += NEIGHBOURS_AT_ONCE) {
          const few = lists.slice(from, from + NEIGHBOURS_AT_ONCE)
          const meanwhile = paysFor(few.length)
          if (meanwhile !== undefined) return meanwhile
          if (nearOne(r, few, asks)) return true
        }
        return false
      }

      const from = ended.get(lattice) ?? 0
      // The spots go along a row and then down to the next: the column and the row are counted, not divided out for each spot.
      for (let at = from, column = from % COLUMNS, row = Math.floor(from / COLUMNS); ; at++, column = column + 1 === COLUMNS ? 0 : column + 1, row += column === 0 ? 1 : 0) {
        if (laid < all.length) lays(told)
        const shape = shapeAt(column, row)
        // The first footprints are held here, without a call: at one of them most spots of a long search end.
        const first = Math.min(all.length, HELD_AT_FIRST)
        let nth = 0
        while (nth < first && !tooNear(shape, all[nth])) nth++
        const near = nth < first
        untold.spot++
        untold.rectangle += nth + (near ? 1 : 0)
        forCells += nth + (near ? 1 : 0)
        r = shape
        held = nth
        byNet = 0
        const free = !near && !taken()
        if (free || untold.spot + untold.rectangle >= TOLD_AT_ONCE) tells()
        if (free) {
          // The spot itself is asked again by the next shape: the one that takes it may stand otherwise in the end.
          ended.set(lattice, at)
          return spot(column, row)
        }
      }
    },
  }
}
