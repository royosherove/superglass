import { footprintBounds, footprintCorners, pointInFootprint } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { STEPS_OF_A_CROSSING, STEPS_TO_ASK, STEPS_TO_LOOK, STEPS_TO_PASS, stepsOf } from './bound'
import type { Steps } from './bound'

/**
 * Which zones of one diagram are trust boundaries, how they nest, and which of them a shape stands in. Read
 * from the drawing alone, on the plan: where a line runs and how high a layer stands count for nothing, so the
 * answer is the same flat and with each boundary on a layer of its own.
 *
 * What it costs: each boundary keeps the one nearest boundary round it, and the list of all round a shape is
 * made only where it is asked. Boundaries that only nest or stand apart are found through grids of the plan,
 * one for the boundaries of about one size, and one for the lanes of about one length and one width, so a
 * drawing twice as large takes about twice the work and an asking looks into no more grids than there are
 * such sizes. A boundary that a few others touch or overlap keeps
 * those with its chain and asks them too; where they are many, it is asked of every boundary that shares its
 * squares of the grid, once for each shape: the boundaries that hold a shape are kept for the reading. Every
 * step is counted, and a reading that passes its bound stops (`Steps`).
 */

/**
 * The concepts whose zones are trust boundaries: the pack Threat modelling's own and the Architecture pack's.
 * Not every zone: a legend, a region and a frame round a group are zones too. Any other zone becomes a
 * boundary when it is turned into one of these.
 */
export const BOUNDARY_CONCEPTS: readonly string[] = ['threat-trust-boundary', 'boundary']

export function isBoundary(shape: NodeItem): boolean {
  return shape.kind === 'zone' && shape.concept !== undefined && BOUNDARY_CONCEPTS.includes(shape.concept)
}

export interface Boundaries {
  /** What was read as a trust boundary, the outermost first. */
  readonly all: readonly ID[]
  /**
   * The boundaries a shape stands in, the outermost first; none where it stands in no boundary or is not
   * there. A shape stands in the boundaries of its own layer that hold its centre and in every boundary round
   * those; a boundary stands in the boundaries its whole outline lies within, on whatever layer each stands.
   */
  around(shape: ID): readonly ID[]
  /** The boundary a shape stands next inside: the last of `around`, found without listing the others; none where it stands in no boundary. */
  innermost(shape: ID): ID | undefined
  /**
   * What lies between two shapes: the boundaries that hold the first and not the second, the innermost first,
   * and those that hold the second and not the first, the outermost first. A boundary holds itself here: a
   * line drawn to its frame ends in it.
   */
  between(first: ID, second: ID): { left: readonly ID[]; entered: readonly ID[] }
}

/** A boundary by its place among all, the larger first: the smaller number is the larger boundary. */
type Rank = number
const NONE: Rank = -1

/** What is asked of a boundary again and again, worked out once. */
interface Outline {
  zone: NodeItem
  area: number
  corners: readonly Vec2[]
  /** The box round its corners, a hair wider: a point that the zone holds lies in it whatever the rounding. */
  box: Rect2
}

/**
 * The boundaries whose boxes are of about one size, each in the squares of the plan that its box meets (four
 * at the most), in the order of their ranks. A box whose two sides are far apart is a lane: its squares are
 * about as narrow as it is, so that only a few lanes side by side share one. Any other box has squares as
 * wide as its longer side. Two squares may share a list: that costs reads, never an answer.
 */
interface Grid {
  /** How wide and how deep one square is: no less than each box across and down, and less than twice the widest and the deepest. */
  wide: number
  deep: number
  squares: Map<number, Rank[]>
  /** The same, apart for each layer: a shape is held by boundaries of its own layer alone. */
  squaresOfLayer: Map<number, Rank[]>
}

/** Where a shape or a boundary stands: the smallest boundary that holds it, and whether the boundaries that hold it are that one and the chain of nearest ones above it. */
interface Standing {
  innermost: Rank
  chained: boolean
}

const SMALLEST_SIDE = -20
export const LARGEST_SIDE = 1000
/** A grid serves a box that is no wider than its squares, but for the rounding. */
const NEARLY = 1 - 1e-6
const SQUARES_ACROSS = 3
/** A box whose two sides are so many sizes apart is a lane: one side is over a hundred times the other. */
const LANE = 8
/** The squares of lanes are of every fourth size across and down: lanes of many lengths and widths share a few grids, and no more than sixteen lanes side by side share a square. */
const LANE_SIZES = 4
const laneSize = (size: number): number => Math.ceil(size / LANE_SIZES) * LANE_SIZES
/** More than the sizes a side can have: the two sizes of a grid make one number. */
const SIZES_APART = 2048
/** How many boundaries that touch a chain are kept with it. */
const MOST_TOUCHERS = 16
const NO_ONE: readonly Rank[] = []

export const sideFor = (length: number): number => Math.max(SMALLEST_SIDE, Math.ceil(Math.log2(length)))
/** A number from nought to under one by the generator of the system: no number that a run hands out tells the next. */
const drawn = (): number => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
/**
 * The key of a square of a grid, made anew with three odd numbers that one run alone knows: the squares of a
 * drawing cannot be chosen so that a Map keeps their keys in one chain. Two squares may have one key: they
 * share a list.
 */
export function squareKeys(chance: () => number = drawn): (x: number, z: number, layer?: number) => number {
  const [across, down, storey] = [0, 1, 2].map(() => 2 ** 26 + 2 * Math.floor(chance() * 2 ** 25) + 1)
  return (x, z, layer = 0) => x * across + z * down + layer * storey
}
export const squareKey = squareKeys()
const boxesMeet = (a: Rect2, b: Rect2): boolean => a.minX <= b.maxX && b.minX <= a.maxX && a.minZ <= b.maxZ && b.minZ <= a.maxZ

function outlineOf(zone: NodeItem): Outline {
  const tight = footprintBounds(zone)
  const hair = 1e-9 * Math.max(1, Math.abs(tight.minX), Math.abs(tight.maxX), Math.abs(tight.minZ), Math.abs(tight.maxZ))
  const box = { minX: tight.minX - hair, maxX: tight.maxX + hair, minZ: tight.minZ - hair, maxZ: tight.maxZ + hair }
  return { zone, area: zone.size.width * zone.size.depth, corners: footprintCorners(zone), box }
}

/**
 * Whether a boundary's whole outline lies within a larger one's. Only a larger one: two boundaries of one
 * outline, or two that cover each other's centre, must not each stand in the other.
 */
function liesWithin(inner: Outline, outer: Outline): boolean {
  return outer.area > inner.area && inner.corners.every((corner) => pointInFootprint(outer.zone, corner))
}

/** The squares of a grid that a box meets, as keys. */
function squaresMeeting(grid: Grid, box: Rect2, layer?: number): number[] {
  const [fromX, toX] = [Math.floor(box.minX / grid.wide), Math.floor(box.maxX / grid.wide)]
  const [fromZ, toZ] = [Math.floor(box.minZ / grid.deep), Math.floor(box.maxZ / grid.deep)]
  const keys: number[] = []
  // Counted, not only compared: far out on the plan a square and the next are one number.
  for (let x = fromX, across = 0; x <= toX && across < SQUARES_ACROSS; x += 1, across += 1) {
    for (let z = fromZ, down = 0; z <= toZ && down < SQUARES_ACROSS; z += 1, down += 1) keys.push(squareKey(x, z, layer))
  }
  return keys
}

/** The boundaries of a list that are not in another: each list names its boundaries once, the larger first. */
function without(list: readonly Rank[], other: readonly Rank[]): Rank[] {
  const kept: Rank[] = []
  let at = 0
  for (const one of list) {
    while (at < other.length && other[at] < one) at += 1
    if (other[at] !== one) kept.push(one)
  }
  return kept
}

export function boundariesOf(content: Pick<DiagramContent, 'nodes'>, steps: Steps = stepsOf()): Boundaries {
  // The larger first (two of one area as the file has them): every list below keeps this order, so its outermost comes first.
  const found = Object.values(content.nodes)
    .filter(isBoundary)
    .map(outlineOf)
    .sort((a, b) => b.area - a.area)
  const rankOf = new Map<ID, Rank>(found.map((one, rank) => [one.zone.id, rank]))
  const idOf = (rank: Rank): ID => found[rank].zone.id

  const grids = new Map<number, Grid>()
  /** The boundaries whose box no grid can keep (a side that is no number, or too long): every asking walks them. */
  const loose: Rank[] = []
  const layers = new Map<ID, number>()
  const nearest = new Int32Array(found.length).fill(NONE)
  const chained = new Uint8Array(found.length)
  const UNKNOWN = -2
  const depths = new Int32Array(found.length).fill(UNKNOWN)

  const never = (): boolean => false
  /** What the walk in hand found of each boundary it asked: a boundary that stands in several lists is asked once. */
  const asked = new Int32Array(found.length)
  let [heldNot, held] = [0, 1]
  /**
   * Walks each list from its smallest boundary to the first that holds (`whole`: to its end) and answers the
   * holders, the larger first, and the boundaries met on the way that touch without holding (no more of them
   * than tells that they are too many to keep). A boundary that `apart` tells from what is asked by its box
   * alone is passed: it holds nothing of it and touches nothing.
   */
  const walk = (lists: readonly Rank[][], under: Rank, holds: (larger: Rank) => boolean, touches: (larger: Rank) => boolean, whole: boolean, apart: (larger: Rank) => boolean = never): { holders: Rank[]; touchers: Rank[] } => {
    const holders: Rank[] = []
    const touchers: Rank[] = []
    heldNot += 2
    held += 2
    for (const list of lists) {
      for (let at = list.length - 1; at >= 0; at -= 1) {
        const larger = list[at]
        if (apart(larger)) {
          steps.take(STEPS_TO_PASS)
          continue
        }
        steps.take(STEPS_TO_ASK)
        if (larger >= under || asked[larger] === heldNot) continue
        if (asked[larger] !== held) {
          asked[larger] = holds(larger) ? held : heldNot
          if (asked[larger] === heldNot) {
            if (touchers.length <= MOST_TOUCHERS && touches(larger)) touchers.push(larger)
            continue
          }
          holders.push(larger)
        }
        if (!whole) break
      }
    }
    return { holders: holders.sort((a, b) => a - b), touchers }
  }
  const gridFor = ({ box }: Outline): Grid | null => {
    const [across, down] = [sideFor(box.maxX - box.minX), sideFor(box.maxZ - box.minZ)]
    const longer = Math.max(across, down)
    if (!Object.values(box).every(Number.isFinite) || longer > LARGEST_SIDE) return null
    const [wide, deep] = longer - Math.min(across, down) < LANE ? [longer, longer] : [laneSize(across), laneSize(down)]
    const sizes = wide * SIZES_APART + deep
    const grid = grids.get(sizes) ?? { wide: 2 ** wide, deep: 2 ** deep, squares: new Map(), squaresOfLayer: new Map() }
    grids.set(sizes, grid)
    return grid
  }
  /** Adds the lists that are kept in some squares; each square that is looked up is counted, kept or not. */
  const gather = (lists: Rank[][], squares: Map<number, Rank[]>, keys: readonly number[]): void => {
    steps.take(STEPS_TO_LOOK * keys.length)
    for (const key of keys) {
      const list = squares.get(key)
      if (list) lists.push(list)
    }
  }
  const keep = (squares: Map<number, Rank[]>, keys: readonly number[], rank: Rank): void => {
    for (const key of keys) {
      const list = squares.get(key)
      if (list) list.push(rank)
      else squares.set(key, [rank])
    }
  }

  /** Every list that can name a boundary round this one: those of the grids whose squares are no smaller than its box. */
  const listsRound = (one: Outline): Rank[][] => {
    const lists = [loose]
    const [wide, deep] = [(one.box.maxX - one.box.minX) * NEARLY, (one.box.maxZ - one.box.minZ) * NEARLY]
    for (const grid of grids.values()) if (grid.wide >= wide && grid.deep >= deep) gather(lists, grid.squares, squaresMeeting(grid, one.box))
    return lists
  }
  /** The lists of each shape that was asked: a shape looks into the grids once, however often it is asked. */
  const listsOfShape = new Map<ID, Rank[][]>()
  /** Every list that can name a boundary that holds this shape's centre on its own layer. */
  const listsOver = (shape: NodeItem): Rank[][] => {
    const known = listsOfShape.get(shape.id)
    if (known) return known
    const { x, z } = shape.position
    const layer = layers.get(shape.layerId)
    const lists = [loose]
    const point = { minX: x, maxX: x, minZ: z, maxZ: z }
    if (layer !== undefined) for (const grid of grids.values()) gather(lists, grid.squaresOfLayer, squaresMeeting(grid, point, layer))
    listsOfShape.set(shape.id, lists)
    return lists
  }
  const holdersRound = (rank: Rank, whole: boolean): { holders: Rank[]; touchers: Rank[] } => {
    const one = found[rank]
    return walk(listsRound(one), rank, (larger) => liesWithin(one, found[larger]), whole ? never : (larger) => boxesMeet(one.box, found[larger].box), whole)
  }
  const holdsCentreOf =
    (shape: NodeItem) =>
    (larger: Rank): boolean =>
      found[larger].zone.layerId === shape.layerId && pointInFootprint(found[larger].zone, shape.position)
  /** A boundary whose box does not hold the centre of a shape holds no part of the shape: four comparisons tell it. */
  const boxApartFrom =
    ({ position: { x, z } }: NodeItem) =>
    (larger: Rank): boolean => {
      const { box } = found[larger]
      return x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ
    }
  const holdersOver = (shape: NodeItem, whole: boolean): Rank[] => walk(listsOver(shape), found.length, holdsCentreOf(shape), never, whole, boxApartFrom(shape)).holders

  /**
   * For a boundary that is read as a chain: the boundaries that touch it, or one of the chain above it,
   * without holding the one they touch. No other boundary outside the chain can hold what stands in it.
   */
  const touching: (readonly Rank[])[] = []
  /**
   * Whether the first holders of each list, the larger first, say all: the smallest of them and the chain of
   * nearest boundaries above it are then every boundary that holds. So it is where the smallest is itself so
   * read, the others hold it, and none of the boundaries that touch its chain holds this one too.
   */
  const sayAll = (holders: readonly Rank[], alsoHeldBy: (toucher: Rank) => boolean): boolean => {
    const innermost = holders.at(-1) ?? NONE
    if (innermost === NONE) return true
    return chained[innermost] === 1 && holders.every((one) => one === innermost || liesWithin(found[innermost], found[one])) && !touching[innermost].some(alsoHeldBy)
  }

  found.forEach((one, rank) => {
    const { holders, touchers } = holdersRound(rank, false)
    const innermost = holders.at(-1) ?? NONE
    const above = innermost === NONE ? NO_ONE : touching[innermost]
    nearest[rank] = innermost
    if (touchers.length > 0) steps.take(touchers.length + above.length)
    touching[rank] = touchers.length === 0 ? above : [...new Set([...touchers, ...above])]
    chained[rank] = touching[rank].length <= MOST_TOUCHERS && sayAll(holders, (toucher) => liesWithin(one, found[toucher])) ? 1 : 0
    const grid = gridFor(one)
    if (!grid) {
      loose.push(rank)
      return
    }
    const layer = layers.get(one.zone.layerId) ?? layers.size + 1
    layers.set(one.zone.layerId, layer)
    keep(grid.squares, squaresMeeting(grid, one.box), rank)
    keep(grid.squaresOfLayer, squaresMeeting(grid, one.box, layer), rank)
  })

  /** A boundary and the nearest ones above it, the outermost first. */
  const chainFrom = (innermost: Rank): Rank[] => {
    const chain: Rank[] = []
    for (let at = innermost; at !== NONE; at = nearest[at]) chain.push(at)
    steps.take(chain.length)
    return chain.reverse()
  }
  const round = new Map<Rank, Rank[]>()
  /** Every boundary round a boundary, the outermost first. */
  const roundOf = (rank: Rank): Rank[] => {
    if (chained[rank] === 1) return chainFrom(nearest[rank])
    const known = round.get(rank) ?? holdersRound(rank, true).holders
    round.set(rank, known)
    return known
  }

  const standings = new Map<ID, Standing>()
  const standingOf = (id: ID): Standing => {
    const known = standings.get(id)
    if (known) return known
    const rank = rankOf.get(id)
    // An id may be any word: the drawing's own entries alone are asked.
    const shape = rank === undefined && Object.hasOwn(content.nodes, id) ? content.nodes[id] : null
    const holders = shape ? holdersOver(shape, false) : []
    const standing = rank !== undefined ? { innermost: rank, chained: chained[rank] === 1 } : { innermost: holders.at(-1) ?? NONE, chained: shape === null || sayAll(holders, holdsCentreOf(shape)) }
    standings.set(id, standing)
    return standing
  }
  /** What holds each shape that is not read as a chain: asked once, however many flows end at the shape. */
  const heldBy = new Map<ID, Rank[]>()
  /** Every boundary that holds a shape, the outermost first; a boundary holds itself. */
  const holding = (id: ID): Rank[] => {
    const { innermost, chained: asChain } = standingOf(id)
    if (asChain) return chainFrom(innermost)
    const rank = rankOf.get(id)
    if (rank !== undefined) return [...roundOf(rank), rank]
    const known = heldBy.get(id)
    if (known) return known
    const all = new Set<Rank>()
    for (const holder of holdersOver(content.nodes[id], true)) {
      const round = roundOf(holder)
      steps.take(round.length + 1)
      all.add(holder)
      for (const one of round) all.add(one)
    }
    const answer = [...all].sort((a, b) => a - b)
    heldBy.set(id, answer)
    return answer
  }

  /** How many boundaries stand round one that is read as a chain; none round it is 0. Walked, not called again and again: a chain may be as long as the drawing. */
  const depthOf = (rank: Rank): number => {
    if (rank === NONE) return -1
    const above: Rank[] = []
    let at = rank
    for (; at !== NONE && depths[at] === UNKNOWN; at = nearest[at]) above.push(at)
    let depth = at === NONE ? -1 : depths[at]
    for (let back = above.length - 1; back >= 0; back -= 1) depths[above[back]] = depth += 1
    return depths[rank]
  }

  /** What a flow crosses, by the ids: counted before it is listed. */
  const crossed = (left: readonly Rank[], entered: readonly Rank[]): { left: ID[]; entered: ID[] } => {
    steps.take(STEPS_OF_A_CROSSING * (left.length + entered.length))
    return { left: left.map(idOf), entered: entered.map(idOf) }
  }

  const around = new Map<ID, readonly ID[]>()
  return {
    all: found.map((one) => one.zone.id),
    around(shape) {
      const known = around.get(shape)
      if (known) return known
      const rank = rankOf.get(shape)
      const answer = (rank === undefined ? holding(shape) : roundOf(rank)).map(idOf)
      around.set(shape, answer)
      return answer
    },
    innermost(shape) {
      const rank = rankOf.get(shape)
      const next = rank === undefined ? standingOf(shape).innermost : nearest[rank]
      return next === NONE ? undefined : idOf(next)
    },
    between(first, second) {
      const [began, ended] = [standingOf(first), standingOf(second)]
      if (!began.chained || !ended.chained) {
        const [leaves, ends] = [holding(first), holding(second)]
        steps.take(leaves.length + ends.length)
        return crossed(without(leaves, ends).reverse(), without(ends, leaves))
      }
      // Two chains meet where they are one: up from the deeper end, a step at a time, until both stand on the same boundary.
      const [left, entered]: [Rank[], Rank[]] = [[], []]
      let [from, to] = [began.innermost, ended.innermost]
      while (from !== to) {
        steps.take(1)
        if (depthOf(from) >= depthOf(to)) {
          left.push(from)
          from = nearest[from]
        } else {
          entered.push(to)
          to = nearest[to]
        }
      }
      return crossed(left, entered.reverse())
    },
  }
}
