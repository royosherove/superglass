import type { Rect2 } from '../model/geometry'
import { BERTH_SLACK, countSearchSteps } from './path'

/**
 * The lanes between the shapes of one list (the shapes of a layer, or of the two layers that a connector goes
 * between): the straight lines that a route is worth laying on, each kept as its free runs from wall to wall.
 * (The lanes that a drawing is divided into are another thing: `src/lanes`.)
 *
 * The lines are those that a search lays for a shape that it goes round (`gridAxis` of `path.ts`): on each
 * axis a stub away from both faces of the shape, and as near to both faces as a path may pass. A wall is the
 * room of a shape grown by that nearest distance. A run is a stretch of a line with no wall on it: it ends at
 * the first wall each way, and has no end where nothing stands in its way.
 *
 * Everything is made when it is first asked, and kept: the lines of an axis, the walls by where they stand
 * across it, the runs of one line. So the runs of a line that no question comes to are never made, and a
 * question asked again costs nothing. The work is counted in the search steps of `path.ts`: one for each line
 * of a shape laid, one for each place a wall is filed at, one for each wall that a line looks at, one for
 * each run made.
 *
 * One connector does not go round every shape of the list: not round its own two, which it leaves and arrives
 * at. It asks the runs of a line with those shapes set apart (`runsWithout`), and which lines stand for those
 * shapes alone (`linesOfAlone`). Such answers are one connector's and are not kept.
 */

/** `x`: the lines that stand at one x and run along z. `z`: those that stand at one z and run along x. */
export type LaneAxis = 'x' | 'z'

export interface LaneDistances {
  /** How far from a face of a shape its outer line lies: the straight piece between a shape and a first bend. */
  stub: number
  /** How near to a shape a path may pass: the inner line of a face lies there, and the shape's wall reaches as far. */
  berth: number
}

/** A stretch of a line that no wall stands on, by its two ends along the line. */
export interface Run {
  readonly from: number
  readonly to: number
}

/** A wall as the lines of one axis meet it. */
export interface Wall {
  /** Where it stands across the axis: a line strictly between the two runs into it. */
  lo: number
  hi: number
  /** What it takes of such a line, along the line. */
  from: number
  to: number
  /** The shape of the list that it is the wall of. */
  room: Rect2
}

/** What is kept for the lines of one axis: nothing until it is asked. */
interface Kept {
  lines: readonly number[] | null
  /** For each line, how many times a shape of the list lays it. */
  laid: readonly number[]
  walls: FiledWalls | null
  runs: Map<number, readonly Run[]>
}

/** The walls by the slabs across an axis that they reach into: a line looks at the walls of its own slab alone. */
interface FiledWalls {
  slab: number
  bySlab: Map<number, Wall[]>
}

/** Lines closer together than this are one line, as in a search's own grid. */
const SAME_LINE = 1e-6

/**
 * A wall is as wide as this many slabs, on average: so walls are filed at six places apiece at the most,
 * taken together, and a line looks at few walls beside those that it runs into.
 */
const SLABS_A_WALL = 4

/** A slab is never narrower than this, however thin the walls. */
const NARROWEST_SLAB = 1

const NO_WALLS: readonly Wall[] = []

/** Lanes are made from kept ones where no more rooms than this came and no more went: past it they are made anew. */
const FEW_ROOMS = 8

/** Telling which rooms of two lists differ costs a search step for this many rooms. */
const ROOMS_A_STEP = 16

/** The wall of a shape as the lines of `axis` meet it: its room grown by `reach` on every side. */
export function wallOf(room: Rect2, axis: LaneAxis, reach: number): Wall {
  return axis === 'x'
    ? { lo: room.minX - reach, hi: room.maxX + reach, from: room.minZ - reach, to: room.maxZ + reach, room }
    : { lo: room.minZ - reach, hi: room.maxZ + reach, from: room.minX - reach, to: room.maxX + reach, room }
}

function fileWalls(walls: readonly Wall[]): FiledWalls {
  let width = 0
  for (const wall of walls) width += wall.hi - wall.lo
  const slab = Math.max(NARROWEST_SLAB, width / Math.max(1, walls.length) / SLABS_A_WALL)
  const bySlab = new Map<number, Wall[]>()
  let filed = 0
  for (const wall of walls) {
    const last = Math.floor(wall.hi / slab)
    for (let at = Math.floor(wall.lo / slab); at <= last; at++) {
      const here = bySlab.get(at)
      if (here) here.push(wall)
      else bySlab.set(at, [wall])
      filed++
    }
  }
  countSearchSteps(filed)
  return { slab, bySlab }
}

/** The free runs of the line at `at`, in their order along it: with `apart`, as if the walls of those shapes did not stand. */
function freeRuns(walls: FiledWalls, at: number, apart: ReadonlySet<Rect2> | null): Run[] {
  const filed = walls.bySlab.get(Math.floor(at / walls.slab)) ?? NO_WALLS
  const inWay = filed
    .filter((wall) => wall.lo < at && at < wall.hi && !apart?.has(wall.room))
    .sort((a, b) => a.from - b.from)
  const runs: Run[] = []
  let free = -Infinity
  for (const wall of inWay) {
    if (wall.from > free) runs.push({ from: free, to: wall.from })
    free = Math.max(free, wall.to)
  }
  runs.push({ from: free, to: Infinity })
  countSearchSteps(filed.length + runs.length)
  return runs
}

/** The run of a list of runs in their order that the place `along` lies on, its two ends with it, or null where it lies on none. */
export function runOf(runs: readonly Run[], along: number): Run | null {
  let low = 0
  let high = runs.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (along < runs[middle].from) high = middle - 1
    else if (along > runs[middle].to) low = middle + 1
    else return runs[middle]
  }
  return null
}

/** The lanes of one list of shapes, for paths that keep one berth from them. */
export class Lanes {
  /** The distances that these lanes were made for. */
  readonly distances: LaneDistances
  private readonly rooms: readonly Rect2[]
  private readonly kept: Record<LaneAxis, Kept> = {
    x: { lines: null, laid: [], walls: null, runs: new Map() },
    z: { lines: null, laid: [], walls: null, runs: new Map() },
  }

  /** `rooms`: what each shape of the list takes on the plan, its name with it where that is written under it. */
  constructor(rooms: readonly Rect2[], distances: LaneDistances) {
    this.rooms = rooms
    this.distances = distances
  }

  /**
   * The lanes of another list of rooms at the same distances, made from these: the walls that are filed and
   * the runs that are made stay for the rooms that both lists hold, so that only the lines across a room that
   * came or went are worked out anew. A room is known by its object. Null where more than a few rooms differ.
   * The runs are those of lanes made anew, to the number; the lines of an axis are laid again when first asked.
   */
  after(rooms: readonly Rect2[]): Lanes | null {
    const was = new Set(this.rooms)
    const come = rooms.filter((room) => !was.has(room))
    if (come.length > FEW_ROOMS || this.rooms.length - (rooms.length - come.length) > FEW_ROOMS) return null
    const stay = new Set(rooms)
    const gone = this.rooms.filter((room) => !stay.has(room))
    countSearchSteps(Math.ceil((this.rooms.length + rooms.length) / ROOMS_A_STEP))
    const lanes = new Lanes(rooms, this.distances)
    for (const axis of ['x', 'z'] as const) {
      const { walls, runs } = this.kept[axis]
      if (!walls) continue
      const bySlab = new Map(walls.bySlab)
      const differ = [...gone, ...come].map((room) => this.wallOf(room, axis))
      for (const [index, wall] of differ.entries()) {
        const last = Math.floor(wall.hi / walls.slab)
        for (let at = Math.floor(wall.lo / walls.slab); at <= last; at++) {
          const here = bySlab.get(at) ?? NO_WALLS
          bySlab.set(at, index < gone.length ? here.filter((other) => other.room !== wall.room) : [...here, wall])
        }
      }
      countSearchSteps(differ.length)
      const kept = lanes.kept[axis]
      kept.walls = { slab: walls.slab, bySlab }
      // The runs of a line that none of those walls stands across are what they were.
      for (const [at, onLine] of runs) {
        if (!differ.some((wall) => wall.lo < at && at < wall.hi)) kept.runs.set(at, onLine)
      }
    }
    return lanes
  }

  /** Where a shape that takes `room` lays its four lines of an axis: a stub away from both faces, and as near to both as a path may pass. */
  linesOf(room: Rect2, axis: LaneAxis): [number, number, number, number] {
    const { stub, berth } = this.distances
    const [min, max] = axis === 'x' ? [room.minX, room.maxX] : [room.minZ, room.maxZ]
    return [min - stub, max + stub, min - berth, max + berth]
  }

  /** The wall that a shape which takes `room` is to the lines of an axis. */
  wallOf(room: Rect2, axis: LaneAxis): Wall {
    return wallOf(room, axis, Math.max(0, this.distances.berth - BERTH_SLACK))
  }

  /**
   * How a line at `value` stands among the lines of an axis: `'apart'` where it is one of them, `'none'` where
   * it is not, each only where no other line stands within two merges of it; `'close'` where one does. A line
   * that stands apart comes and goes alone: every other line stays what it is.
   */
  lineAt(axis: LaneAxis, value: number): 'apart' | 'none' | 'close' {
    const lines = this.lines(axis)
    let low = 0
    let high = lines.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (lines[middle] < value - 2 * SAME_LINE) low = middle + 1
      else high = middle
    }
    let stands = false
    for (let i = low; i < lines.length && lines[i] <= value + 2 * SAME_LINE; i++) {
      if (lines[i] !== value) return 'close'
      stands = true
    }
    return stands ? 'apart' : 'none'
  }

  /** Where the lines of an axis stand, sorted, each once: four for a shape, fewer where shapes stand in line. */
  lines(axis: LaneAxis): readonly number[] {
    const kept = this.kept[axis]
    if (!kept.lines) {
      const laid: number[] = []
      for (const room of this.rooms) laid.push(...this.linesOf(room, axis))
      countSearchSteps(laid.length)
      laid.sort((p, q) => p - q)
      const lines: number[] = []
      const times: number[] = []
      for (const value of laid) {
        if (lines.length === 0 || value - lines[lines.length - 1] > SAME_LINE) {
          lines.push(value)
          times.push(1)
        } else times[times.length - 1]++
      }
      kept.lines = lines
      kept.laid = times
    }
    return kept.lines
  }

  /**
   * The lines of an axis that no shape lays but those of `apart`, as they stand among `lines`: the lines that
   * are not there for a connector that does not go round those shapes. Every shape of `apart` is one of the
   * list: its lines are found by its numbers.
   */
  linesOfAlone(axis: LaneAxis, apart: ReadonlySet<Rect2>): Set<number> {
    const lines = this.lines(axis)
    const { laid } = this.kept[axis]
    const theirs = new Map<number, number>()
    for (const room of apart) {
      for (const value of this.linesOf(room, axis)) {
        // The line of a value is the last that does not stand after it.
        let low = 0
        let high = lines.length
        while (low < high) {
          const middle = (low + high) >> 1
          if (lines[middle] <= value) low = middle + 1
          else high = middle
        }
        theirs.set(low - 1, (theirs.get(low - 1) ?? 0) + 1)
      }
    }
    countSearchSteps(4 * apart.size)
    const alone = new Set<number>()
    for (const [line, times] of theirs) {
      if (times === laid[line]) alone.add(lines[line])
    }
    return alone
  }

  /** The free runs of the line of `axis` that stands at `at`, in their order along it: the same list at every asking. */
  runs(axis: LaneAxis, at: number): readonly Run[] {
    const kept = this.kept[axis]
    let runs = kept.runs.get(at)
    if (!runs) {
      runs = freeRuns(this.walls(axis), at, null)
      kept.runs.set(at, runs)
    }
    return runs
  }

  /**
   * The free runs of that line as if the shapes of `apart` were not in the list. A shape is known by the very
   * object that the list holds. Made anew at every asking and not kept.
   */
  runsWithout(axis: LaneAxis, at: number, apart: ReadonlySet<Rect2>): Run[] {
    return freeRuns(this.walls(axis), at, apart)
  }

  /** The free run of that line at the place `along` it, or null where a wall stands there. */
  runAt(axis: LaneAxis, at: number, along: number): Run | null {
    return runOf(this.runs(axis, at), along)
  }

  private walls(axis: LaneAxis): FiledWalls {
    const kept = this.kept[axis]
    if (!kept.walls) {
      kept.walls = fileWalls(this.rooms.map((room) => this.wallOf(room, axis)))
    }
    return kept.walls
  }
}
