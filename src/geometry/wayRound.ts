import type { Rect2 } from '../model/geometry'
import type { Vec2 } from '../model/types'
import { runOf, wallOf } from './lanes'
import type { LaneAxis, Lanes, Run, Wall } from './lanes'
import { BERTH_SLACK, countSearchSteps, MIDDLE_BONUS, planClearance, samePlanPoint, STUB_WEIGHT, TIGHT_SLACK } from './path'
import type { OrthogonalOptions, PlanEnd } from './path'

/**
 * Which way round: the way of one connector among all the shapes of its list at once, walked over the lanes
 * of that list (`lanes.ts`).
 *
 * The walk goes from run to run, not from point to point. Its first run is the free stretch straight ahead
 * of the start, its goal the free stretch straight ahead of the goal. Every run that crosses a run is one
 * bend further, so the runs are taken up in the order of their bends, and the first that crosses the goal's
 * stretch says how many bends the way has: no way has fewer.
 *
 * Among the ways of that many bends it answers the one that costs least as a search of `path.ts` reckons a
 * path: the shortest, and of equally short ones the one that turns a stub away from its two shapes and runs
 * down the middle of the gap between them. So every run keeps every corner that leads onto it from a run one
 * bend earlier, each with the least that a way costs up to it, and the walk ends when the runs one bend
 * before the goal's stretch are all known.
 *
 * A connector that may take any of several sides of its two shapes is one walk, not one for each pair of
 * sides: every side that it may leave by is a first stretch, every side that it may arrive at a goal's
 * stretch, and a run that two sides lead to is taken up once. A side may pay for being taken, in bends; the
 * runs are then taken up in the order of the bends and of what their side paid.
 *
 * A connector does not meet the shapes as the kept lanes hold them. Its own two shapes are walls at their
 * own distance, open along the straight piece that leaves each; the name under one of them is a wall that it
 * may run right along; the shapes set apart are no walls. The lines that such a wall or shape stands on are
 * reckoned for this one walk, every other line is read from the kept runs. The kept lines that stand for the
 * shapes set apart alone are not the walk's: it has the lines that a search lays for its own, through its two
 * ends, a stub from its own shapes and from their names, the middle of the gap between its shapes.
 *
 * The walk goes from both ends in turns. From the sides to arrive at it takes up runs too, and keeps of each
 * no more than how many bends lie after it. The walk from the starts takes up its first stretches and the
 * runs across them alone, so a way of three bends or fewer costs what it costs from one end; from there,
 * whichever of the two has taken fewer steps takes up its next run. Where the walk from the goals has no run
 * left and the two have not met, the goal is walled in and there is no way: that costs the pocket round the
 * goal and as much again, not the layer. Once the two have met, the walk from the starts takes up only what
 * can lead to a run that the other knows with few enough bends after it. The answer is the walk's from the
 * starts alone: its corners, its costs and its ties.
 *
 * A way may keep one of several distances from the shapes that it goes round: the lanes of each are asked in
 * their order, the next only where the one before leaves no way.
 *
 * The work is counted in the search steps of `path.ts`. The walk's own steps are one for each run taken up,
 * one for each line that a run is held against, one for each corner kept, one for each wall of its own that
 * a reckoned line looks at: the same for the same question whatever was asked of the lanes before, and never
 * more than the most that the walk is given. Past that it stops and knows nothing. What the lanes count for
 * making what they keep comes on top, once.
 *
 * One who keeps an answer can have what the walk asked of the lanes written down (`AskedOfLanes`): the
 * stretches in which it asked which lines stand, and the runs that it was answered. Among shapes that change
 * none of those answers the walk takes up the same runs and answers the same. Two kinds of run are written
 * down more narrowly, by the fewest bends that the walk ended with. A run whose runs across it are never taken
 * up: a run across it counts only where it arrives, on a line in the stretch of a goal, or where the walk from
 * the goals knows its line; a line anywhere else across it gives a run that neither arrives nor leads on. And,
 * in a walk from the starts alone, a run one bend before those: a new line across it counts where it arrives
 * or where its own run reaches the stretch of a goal, for only there can a run across it arrive (`reaching`).
 * Of a run that leads no further than to a goal, and of the first stretch of a side, only the part counts
 * that lies between the place it was asked at and the goals: a wall on the rest of it changes nothing.
 * Where the goals are walled in at every distance there is no way whatever the walk from the starts meets:
 * only the stretches of the sides and what the walk from the goals asked are written down.
 */

/** What one connector asks between two ends on sides that are said. */
export interface WayAsked {
  /** Where the way begins: it leaves along `dir`. */
  from: PlanEnd
  /** Where it ends: it arrives against `dir`. */
  to: PlanEnd
  /** The shapes of the lanes that it does not go round, by their objects there: its own two, and those that stand over one of them. */
  apart: ReadonlySet<Rect2>
  /** The names written under its own shapes: it may run right along one and never through it. */
  names: readonly Rect2[]
}

/** One side that an end of a connector may take. */
export interface SideAsked {
  /** The end on that side. */
  end: PlanEnd
  /** What the side pays on top of its way, in bends: a way by it is no better than a way of that many bends more by a side that pays nothing. */
  pays: number
}

/** What one connector asks whose two ends may each take one of several sides. */
export interface SidesAsked {
  /** The sides that it may leave by, all of one shape, and those that it may arrive at, all of one shape: in the order that ties fall in. */
  from: readonly SideAsked[]
  to: readonly SideAsked[]
  /** The pair of sides that a tie falls to before every other, by their places in `from` and `to`. */
  facing?: readonly [number, number]
  apart: ReadonlySet<Rect2>
  names: readonly Rect2[]
}

/** The sides that a connector takes, by their places in what was asked, and its way between them. */
export interface WayOverSides {
  from: number
  to: number
  way: Vec2[]
}

/** What a walk says of the way that it was asked. */
export interface Walked<Way> {
  /** The way: null where the lanes leave none at any of their distances, and where the walk stopped. */
  way: Way | null
  /** True where the walk came to the most steps that it may take before it knew: it says nothing of the way then. */
  stopped: boolean
  /** The lanes that the way was found on, by their place among those asked: -1 with no way. */
  on: number
  /** The steps of its own that the walk took. */
  steps: number
}

/** What a walk asked of the lanes of one distance about the lines of one axis. */
export interface AskedOnAxis {
  /** The stretches across the axis in which it asked which lines stand: the low end and the high one, two numbers apiece. */
  across: number[]
  /**
   * The runs that it was answered, each as far as it counts: where the line stands and the two ends along it,
   * three numbers apiece. Where a wall stood at the place asked, that place twice.
   */
  runs: number[]
  /**
   * The stretches across the axis in which a line that comes or goes counts only where its run reaches the
   * stretch of a goal: the place along the line at which its run is asked, then the low end and the high one,
   * three numbers apiece.
   */
  reaching: number[]
  /** The stretches of the goals that lie on lines of the axis, along those lines: two numbers apiece. */
  goals: number[]
}

/** What a walk asked of the lanes, for one who keeps its answer: the walk fills it. */
export interface AskedOfLanes {
  /** For the lanes of each distance that the walk came to, in their order. */
  lanes: Array<Record<LaneAxis, AskedOnAxis>>
  /** How many runs are written down narrowly: a line that comes to stand across one of them adds a step or two to the same walk. */
  narrowed: number
  /** The steps that the same walk could take more before its bound, however the lines across those runs fall: negative where it stopped. */
  spare: number
}

const ACROSS: Record<LaneAxis, LaneAxis> = { x: 'z', z: 'x' }

/** What a walk over the lanes of one distance writes down of what it asked. */
class Notes {
  readonly asked: Record<LaneAxis, AskedOnAxis> = {
    x: { across: [], runs: [], reaching: [], goals: [] },
    z: { across: [], runs: [], reaching: [], goals: [] },
  }
  /** The stretches of the sides, and what the walk from the goals asked: all that counts where the goals are walled in. */
  readonly ofGoals: Record<LaneAxis, AskedOnAxis> = {
    x: { across: [], runs: [], reaching: [], goals: [] },
    z: { across: [], runs: [], reaching: [], goals: [] },
  }
  /** True where the walk from the goals took up every run that leads to a goal and met no run of the walk from the starts. */
  walledIn = false
  narrowed = 0
  /** The lines across the narrowly written runs that gave no corner: each may give one among other shapes. */
  loose = 0
  private readonly written = new Set<Run>()
  /** Along the lines of each axis, from where to where the goals lie: the ends of their stretches on such lines, and the lines of those that stand across. */
  private readonly goalsAlong: Record<LaneAxis, [number, number]> = { x: [Infinity, -Infinity], z: [Infinity, -Infinity] }

  /** The stretch of a side that the walk may arrive at. */
  goal({ axis, at, from, to }: Stretch): void {
    this.asked[axis].goals.push(from, to)
    const [along, across] = [this.goalsAlong[axis], this.goalsAlong[ACROSS[axis]]]
    this.goalsAlong[axis] = [Math.min(along[0], from), Math.max(along[1], to)]
    this.goalsAlong[ACROSS[axis]] = [Math.min(across[0], at), Math.max(across[1], at)]
  }

  /** The same for a run that leads no further than to a goal: written from the place asked as far as the goals lie. */
  runToGoals(axis: LaneAxis, at: number, along: number, run: Run | null): void {
    const [low, high] = this.goalsAlong[axis]
    const [from, to] = run ? [Math.max(run.from, Math.min(along, low)), Math.min(run.to, Math.max(along, high))] : [along, along]
    if (!run || (from === run.from && to === run.to)) this.run(axis, at, along, run)
    else this.asked[axis].runs.push(at, from, to)
  }

  /** The walk asked which lines of `axis` stand from `from` to `to`. */
  lines(axis: LaneAxis, from: number, to: number): void {
    if (from <= to) this.asked[axis].across.push(from, to)
  }

  /** What the walk from the goals asked, and of a side: the lines of a stretch where it asked for them, and a run that it was answered. */
  ofGoalsToo(axis: LaneAxis, at: number, along: number, run: Run | null, across: Stretch | null = null): void {
    if (across) {
      this.lines(axis, across.from, across.to)
      this.ofGoals[axis].across.push(across.from, across.to)
      return
    }
    this.run(axis, at, along, run)
    this.ofGoals[axis].runs.push(at, run ? run.from : along, run ? run.to : along)
  }

  /** Lines of `axis` from `from` to `to` count only where their run at the place `along` them reaches the stretch of a goal. */
  reaching(axis: LaneAxis, along: number, from: number, to: number): void {
    this.asked[axis].reaching.push(along, from, to)
  }

  /** The walk asked the run of the line of `axis` at `at` at the place `along` it, and was answered `run`: a run is written once. */
  run(axis: LaneAxis, at: number, along: number, run: Run | null): void {
    if (!run) this.asked[axis].runs.push(at, along, along)
    else if (!this.written.has(run)) {
      this.written.add(run)
      this.asked[axis].runs.push(at, run.from, run.to)
    }
  }
}

/** Thrown where a walk would take a step past the most that it may. */
class PastItsBound extends Error {}

/** The steps that one walk takes of its own, held against the most that it may take. */
class Steps {
  taken = 0
  private readonly most: number

  constructor(most: number) {
    this.most = most
  }

  /** Counts `steps` more: none of them where that would go past the most. */
  take(steps: number): void {
    if (this.taken + steps > this.most) throw new PastItsBound()
    this.taken += steps
  }
}

/** Lines closer together than this are one. */
const SAME = 1e-6

/** Ways whose costs are closer together than this cost the same: the tie falls by the order of their sides. */
const SAME_COST = 1e-6

/** Counts of bends closer together than this are one count. */
const SAME_BENDS = 1e-9

/** The straight piece ahead of an end: the line that it lies on, where the end stands along it, and which way it looks. */
interface Stub {
  axis: LaneAxis
  at: number
  along: number
  ahead: 1 | -1
  /** Where the face of its shape that looks that way stands along the line. */
  face: number
}

/** A wall of the connector's own as the lines of one axis meet it, with the stubs that stay free in it. */
interface OwnWall extends Wall {
  stubs: readonly Stub[]
}

/** A stretch of a line. */
interface Stretch {
  axis: LaneAxis
  at: number
  from: number
  to: number
}

/** A stretch that the walk has come to. */
interface Leg extends Stretch {
  /** How many bends lie before it, with what the side that the way left by pays. */
  bends: number
  /** What a unit of length costs on it: a little less down the middle of the gap between the two shapes. */
  weight: number
  /** The corners that lead onto it from the legs one bend earlier: none for a first stretch. */
  onto: Corner[]
  /** The side that it is the first stretch of, or null. */
  start: Side | null
}

/** A side that the way may leave by or arrive at: its place in what was asked, its straight piece, the free stretch ahead of it. */
interface Side {
  place: number
  point: Vec2
  stub: Stub
  pays: number
  stretch: Leg
}

/** A corner where a way turns onto a leg: the leg that it comes along, and the least that a way costs up to it. */
interface Corner {
  from: Leg
  cost: number
  /** The corner onto `from` that a way of that cost comes by: null where `from` is a first stretch. */
  before: Corner | null
  /** The side that such a way left by. */
  start: Side
}

/** The least that a way costs up to a place on a leg, and the corner onto the leg that it comes by. */
interface Reached {
  cost: number
  by: Corner | null
}

function stubOf(end: PlanEnd): Stub {
  const { point, dir, rect } = end
  if (Math.abs(dir.x) >= Math.abs(dir.z)) {
    return { axis: 'z', at: point.z, along: point.x, ahead: dir.x >= 0 ? 1 : -1, face: dir.x >= 0 ? rect.maxX : rect.minX }
  }
  return { axis: 'x', at: point.x, along: point.z, ahead: dir.z >= 0 ? 1 : -1, face: dir.z >= 0 ? rect.maxZ : rect.minZ }
}

/** What a first or last bend at `along` the stub's line pays for not standing a stub away from the face of its shape. */
function stubCost(stub: Stub, along: number, options: OrthogonalOptions): number {
  return STUB_WEIGHT * Math.abs((along - stub.face) * stub.ahead - options.stub)
}

function faces(rect: Rect2, axis: LaneAxis): [number, number] {
  return axis === 'x' ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ]
}

/** What a wall takes of the line at `at`: all that it covers, but for the stubs of its own that lie on that line. */
function takenBy(wall: OwnWall, axis: LaneAxis, at: number): [number, number] {
  let { from, to } = wall
  for (const stub of wall.stubs) {
    if (stub.axis !== axis || Math.abs(stub.at - at) >= SAME) continue
    if (stub.ahead > 0) to = Math.min(to, stub.along)
    else from = Math.max(from, stub.along)
  }
  return [from, to]
}

/** The runs that are left of `runs` with the stretches of `cuts` taken out: both in their order along the line. */
function cutOut(runs: readonly Run[], cuts: ReadonlyArray<[number, number]>): Run[] {
  const left: Run[] = []
  for (const run of runs) {
    let free = run.from
    for (const [from, to] of cuts) {
      if (to <= free || from >= run.to) continue
      if (from > free) left.push({ from: free, to: from })
      free = to
    }
    if (free < run.to) left.push({ from: free, to: run.to })
  }
  return left
}

/** The first place of the sorted `lines` that is not before `value`. */
function firstFrom(lines: readonly number[], value: number): number {
  let low = 0
  let high = lines.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (lines[middle] < value) low = middle + 1
    else high = middle
  }
  return low
}

/** The lanes as one connector finds them. */
class OwnLanes {
  private readonly lanes: Lanes
  private readonly apart: ReadonlySet<Rect2>
  private readonly walls: Record<LaneAxis, OwnWall[]> = { x: [], z: [] }
  /** Across each axis, where a line is reckoned for this connector: where a wall of its own or of a shape set apart stands. */
  private readonly reckoned: Record<LaneAxis, Array<[number, number]>> = { x: [], z: [] }
  private readonly ownLines: Record<LaneAxis, number[]> = { x: [], z: [] }
  /** The kept lines that stand for the shapes set apart alone: a search lays no such line for a shape that it does not go round. */
  private readonly notLaid: Record<LaneAxis, Set<number>>
  /** The line down the middle of the gap between the two shapes, on the axes that they stand apart on. */
  private readonly middle: Record<LaneAxis, number | null> = { x: null, z: null }
  private readonly runs: Record<LaneAxis, Map<number, Run[]>> = { x: new Map(), z: new Map() }
  private readonly steps: Steps
  /** Where the walk writes down what it asks: null for a walk whose answer nobody keeps. */
  readonly notes: Notes | null

  /** `leave` and `arrive`: the ends that the way may leave by, all of one shape, and those that it may arrive at, all of one shape. */
  constructor(lanes: Lanes, leave: readonly PlanEnd[], arrive: readonly PlanEnd[], asked: Pick<WayAsked, 'apart' | 'names'>, options: OrthogonalOptions, steps: Steps, notes: Notes | null) {
    this.lanes = lanes
    this.steps = steps
    this.notes = notes
    this.apart = asked.apart
    this.notLaid = { x: lanes.linesOfAlone('x', asked.apart), z: lanes.linesOfAlone('z', asked.apart) }
    const { names } = asked
    const [from, to] = [leave[0], arrive[0]]
    const [leaving, arriving] = [leave.map(stubOf), arrive.map(stubOf)]
    const ends: Array<[Rect2, Stub[]]> =
      from.rect === to.rect ? [[from.rect, [...leaving, ...arriving]]] : [[from.rect, leaving], [to.rect, arriving]]
    const clearance = Math.max(0, planClearance(from.rect, to.rect, options.minStub) - BERTH_SLACK)
    const { berth } = lanes.distances
    for (const axis of ['x', 'z'] as const) {
      const walls = this.walls[axis]
      const lines = this.ownLines[axis]
      for (const [rect, stubs] of ends) {
        walls.push({ ...wallOf(rect, axis, clearance), stubs })
        const [min, max] = faces(rect, axis)
        lines.push(min - options.stub, max + options.stub)
      }
      for (const name of names) {
        walls.push({ ...wallOf(name, axis, -TIGHT_SLACK), stubs: [] })
        const [min, max] = faces(name, axis)
        lines.push(min - options.stub, max + options.stub, min - berth, max + berth)
      }
      for (const end of [...leave, ...arrive]) lines.push(axis === 'x' ? end.point.x : end.point.z)
      const [[fromMin, fromMax], [toMin, toMax]] = [faces(from.rect, axis), faces(to.rect, axis)]
      if (toMin > fromMax) this.middle[axis] = (fromMax + toMin) / 2
      else if (fromMin > toMax) this.middle[axis] = (toMax + fromMin) / 2
      const middle = this.middle[axis]
      if (middle !== null) lines.push(middle)
      lines.sort((p, q) => p - q)
      this.reckoned[axis] = walls.map((wall): [number, number] => [wall.lo, wall.hi])
      for (const room of asked.apart) {
        const [min, max] = faces(room, axis)
        this.reckoned[axis].push([min - berth, max + berth])
      }
    }
  }

  /** A side with the free stretch straight ahead of its end, or null where a wall stands on the end itself. */
  side(asked: SideAsked, place: number): Side | null {
    const stub = stubOf(asked.end)
    const run = this.runAt(stub.axis, stub.at, stub.along)
    if (!run) {
      this.notes?.ofGoalsToo(stub.axis, stub.at, stub.along, null)
      return null
    }
    const [from, to] = stub.ahead > 0 ? [stub.along, run.to] : [run.from, stub.along]
    this.notes?.ofGoalsToo(stub.axis, stub.at, stub.along, { from, to })
    return { place, point: asked.end.point, stub, pays: asked.pays, stretch: this.leg(stub.axis, stub.at, { from, to }, asked.pays) }
  }

  /** The leg that a run of a line is, `bends` bends on. */
  leg(axis: LaneAxis, at: number, run: Run, bends: number): Leg {
    const middle = this.middle[axis]
    const weight = middle !== null && Math.abs(middle - at) < SAME ? 1 - MIDDLE_BONUS : 1
    return { axis, at, from: run.from, to: run.to, bends, weight, onto: [], start: null }
  }

  /** The lines of `axis` that stand in a stretch across it: the kept ones in their order, then the connector's own. */
  linesIn(axis: LaneAxis, from: number, to: number): number[] {
    const found: number[] = []
    const notLaid = this.notLaid[axis]
    for (const lines of [this.lanes.lines(axis), this.ownLines[axis]]) {
      const kept = lines !== this.ownLines[axis]
      for (let i = firstFrom(lines, from); i < lines.length && lines[i] <= to; i++) {
        if (!kept || !notLaid.has(lines[i])) found.push(lines[i])
      }
    }
    return found
  }

  /** The free run of a line at the place `along` it, as this connector finds it, or null where a wall stands there. */
  runAt(axis: LaneAxis, at: number, along: number): Run | null {
    if (!this.reckoned[axis].some(([lo, hi]) => lo < at && at < hi)) return this.lanes.runAt(axis, at, along)
    let runs = this.runs[axis].get(at)
    if (!runs) {
      const cuts = this.walls[axis]
        .filter((wall) => wall.lo < at && at < wall.hi)
        .map((wall) => takenBy(wall, axis, at))
        .filter(([from, to]) => to > from)
        .sort((a, b) => a[0] - b[0])
      this.steps.take(this.walls[axis].length)
      runs = cutOut(this.lanes.runsWithout(axis, at, this.apart), cuts)
      this.runs[axis].set(at, runs)
    }
    return runOf(runs, along)
  }
}

/** True where a stretch and a goal's stretch cross: the way turns once more there and has arrived. */
function crosses(leg: Stretch, goal: Stretch): boolean {
  return leg.axis !== goal.axis && goal.from <= leg.at && leg.at <= goal.to && leg.from <= goal.at && goal.at <= leg.to
}

/**
 * What a way costs up to each place on a leg: the least over the corners that lead onto it, each with the
 * piece along the leg from there. On a first stretch, the piece from its end and what the first bend pays.
 * A corner that stands at the place itself counts only with `evenThere`: a way that turns there onto the line
 * that it came along has doubled back. No cost at all (`Infinity`) where no corner is left.
 */
function reachOn(leg: Leg, options: OrthogonalOptions): (along: number, evenThere?: boolean) => Reached {
  const { weight, start } = leg
  if (start) return (along) => ({ cost: weight * Math.abs(along - start.stub.along) + stubCost(start.stub, along, options), by: null })
  // A corner stands along this leg where the line of the leg that it comes along stands.
  const corners = [...leg.onto].sort((p, q) => p.from.at - q.from.at)
  const places = corners.map((corner) => corner.from.at)
  // The best corner to come from at or before each place, and at or after it.
  const fromLow: Corner[] = []
  const fromHigh: Corner[] = new Array<Corner>(corners.length)
  for (const corner of corners) {
    const best = fromLow[fromLow.length - 1]
    fromLow.push(best && best.cost - weight * best.from.at <= corner.cost - weight * corner.from.at ? best : corner)
  }
  for (let i = corners.length - 1; i >= 0; i--) {
    const best = fromHigh[i + 1]
    fromHigh[i] = best && best.cost + weight * best.from.at < corners[i].cost + weight * corners[i].from.at ? best : corners[i]
  }
  return (along, evenThere = false) => {
    const before = firstFrom(places, along)
    let after = before
    if (!evenThere) while (after < places.length && places[after] === along) after++
    const low = before > 0 ? fromLow[before - 1] : null
    const high = after < corners.length ? fromHigh[after] : null
    const lowCost = low ? low.cost + weight * (along - low.from.at) : Infinity
    const highCost = high ? high.cost + weight * (high.from.at - along) : Infinity
    return lowCost <= highCost ? { cost: lowCost, by: low } : { cost: highCost, by: high }
  }
}

/** A leg that crosses the stretch of a side to arrive at: the way turns once more there and has arrived. */
interface Arrival {
  leg: Leg
  goal: Side
}

/** The bends of a way that arrives so, with what its two sides pay. */
function bendsOf({ leg, goal }: Arrival): number {
  return leg.bends + 1 + goal.pays
}

/** A run that the walk from the sides to arrive at has come to. */
interface Back extends Stretch {
  /** How many bends lie after it on the way to a side, with what that side pays. */
  bends: number
}

/** Stretches that wait to be taken up: those of the fewest bends first, and of those the first that came. */
class Waiting<T extends { bends: number }> {
  private readonly byBends = new Map<number, T[]>()
  private inHand: T[] = []
  private taken = 0

  add(one: T): void {
    const others = this.byBends.get(one.bends)
    if (others) others.push(one)
    else this.byBends.set(one.bends, [one])
  }

  /** The bends of the next to be taken up: everything of fewer bends has been. `Infinity` where nothing waits. */
  lowest(): number {
    return this.taken < this.inHand.length ? this.inHand[this.taken].bends : Math.min(...this.byBends.keys())
  }

  /** Takes the next out: only where something waits. */
  next(): T {
    if (this.taken === this.inHand.length) {
      const bends = Math.min(...this.byBends.keys())
      this.inHand = this.byBends.get(bends)!
      this.byBends.delete(bends)
      this.taken = 0
    }
    return this.inHand[this.taken++]
  }
}

/** A leg of the walk from the starts that was held against every line across it: what each line answered at the leg, and how many of them gave no corner. */
interface HeldWhole {
  leg: Leg
  answered: Array<[number, Run | null]>
  loose: number
}

/** The stretches of one kind that are known, by their axis, their line and where their run begins. */
type Known<T> = Record<LaneAxis, Map<number, Map<number, T>>>

function knownAt<T>(known: Known<T>, axis: LaneAxis, at: number): Map<number, T> {
  let onLine = known[axis].get(at)
  if (!onLine) known[axis].set(at, (onLine = new Map()))
  return onLine
}

/**
 * The legs that cross a goal's stretch on a way with the fewest bends, what the sides pay counted in, each
 * with every corner that leads onto it: none where no run leads to a goal. A first stretch itself where it
 * crosses a goal's. `atMost`: the bends of a way that is known already, which the walk need not go past.
 * `fromBothEnds`: the walk from the goals takes its turns; without it the walk from the starts goes alone.
 */
function arrivals(own: OwnLanes, starts: readonly Side[], goals: readonly Side[], atMost: number, options: OrthogonalOptions, steps: Steps, fromBothEnds: boolean): Arrival[] {
  const found: Arrival[] = []
  // The bends of the best way that has arrived, and of the best that the two walks promise where they met: never more than the first.
  let fewest = atMost
  let met = atMost
  const arrive = (leg: Leg): void => {
    for (const goal of goals) {
      if (!crosses(leg, goal.stretch)) continue
      found.push({ leg, goal })
      fewest = Math.min(fewest, bendsOf({ leg, goal }))
      met = Math.min(met, fewest)
    }
  }
  const cheapestGoal = Math.min(...goals.map((goal) => goal.pays))
  const forward = new Waiting<Leg>()
  const back = new Waiting<Back>()
  const known: Known<Leg> = { x: new Map(), z: new Map() }
  const knownBack: Known<Back> = { x: new Map(), z: new Map() }
  const { notes } = own
  // The legs that were held against every line across them, with the runs that they were answered: written down once the fewest bends are known.
  const heldWhole: HeldWhole[] = []
  // What the legs that were held against the lines of the goals' stretches alone were answered: no run across such a leg is taken up.
  const heldClosing: Array<[LaneAxis, number, number, Run | null]> = []
  // The lines that the runs of the walk from the goals stand on, sorted: laid once the two have met, when that walk is over.
  const linesBack: Partial<Record<LaneAxis, number[]>> = {}
  for (const start of starts) {
    forward.add(start.stretch)
    arrive(start.stretch)
  }
  for (const goal of goals) back.add(goal.stretch)

  /** One run of the walk from the goals: the runs across it are one bend further from a goal. */
  const takeUpBack = (leg: Back): void => {
    const axis = ACROSS[leg.axis]
    const lines = own.linesIn(axis, leg.from, leg.to)
    notes?.ofGoalsToo(axis, leg.at, leg.at, null, leg)
    steps.take(1 + lines.length)
    for (const at of lines) {
      const run = own.runAt(axis, at, leg.at)
      notes?.ofGoalsToo(axis, at, leg.at, run)
      if (!run) continue
      const onLine = knownAt(knownBack, axis, at)
      if (onLine.has(run.from)) continue
      const next: Back = { axis, at, from: run.from, to: run.to, bends: leg.bends + 1 }
      onLine.set(run.from, next)
      back.add(next)
      for (const start of starts) {
        if (crosses(next, start.stretch)) met = Math.min(met, start.pays + 1 + next.bends)
      }
      const reached = known[axis].get(at)?.get(run.from)
      if (reached) met = Math.min(met, reached.bends + next.bends)
    }
  }

  const linesOfBack = (axis: LaneAxis, from: number, to: number): number[] => {
    let lines = linesBack[axis]
    if (!lines) {
      lines = linesBack[axis] = [...knownBack[axis].keys()].sort((p, q) => p - q)
      steps.take(lines.length)
    }
    const first = firstFrom(lines, from)
    let end = first
    while (end < lines.length && lines[end] <= to) end++
    return lines.slice(first, end)
  }

  /** One leg of the walk from the starts: `backLowest`, the bends of the next run that the walk from the goals would take up. */
  const takeUp = (leg: Leg, backLowest: number): void => {
    const { bends } = leg
    const axis = ACROSS[leg.axis]
    // Once a way is known that the next legs can only equal, they are held against the lines of the goals' stretches alone.
    const closing = (): Side[] | null =>
      bends + 2 + cheapestGoal < fewest - SAME_BENDS ? null : goals.filter((goal) => goal.stretch.axis === leg.axis && bends + 2 + goal.pays <= fewest + SAME_BENDS)
    // Once the two walks have met and the other knows every run with few enough bends after it, only such a run leads on.
    const joined = (): boolean => met - 1 - bends < backLowest + 1 - SAME_BENDS
    let wanted = closing()
    const byBack = !wanted && joined()
    const lines = wanted
      ? wanted.flatMap(({ stretch }) => own.linesIn(axis, Math.max(leg.from, stretch.from), Math.min(leg.to, stretch.to)))
      : byBack
        ? linesOfBack(axis, leg.from, leg.to)
        : own.linesIn(axis, leg.from, leg.to)
    const whole: HeldWhole | null = notes && !wanted && !byBack ? { leg, answered: [], loose: lines.length } : null
    if (whole) heldWhole.push(whole)
    const closingIn = notes && wanted ? heldClosing : null
    if (notes && wanted) for (const { stretch } of wanted) notes.lines(axis, Math.max(leg.from, stretch.from), Math.min(leg.to, stretch.to))
    const reach = reachOn(leg, options)
    steps.take(1 + lines.length)
    for (const at of lines) {
      const run = own.runAt(axis, at, leg.at)
      if (whole) whole.answered.push([at, run])
      else if (closingIn) closingIn.push([axis, at, leg.at, run])
      else notes?.run(axis, at, leg.at, run)
      wanted ??= closing()
      if (!run || (wanted && !wanted.some((goal) => crosses({ axis, at, from: run.from, to: run.to }, goal.stretch)))) continue
      const behind = knownBack[axis].get(at)?.get(run.from)
      if (!wanted && joined() && !(behind && bends + 1 + behind.bends <= met + SAME_BENDS)) continue
      const onLine = knownAt(known, axis, at)
      let next = onLine.get(run.from)
      // A leg that fewer bends lead to is no further on. A line that stands twice among the lines gives one corner.
      if (next && (next.bends !== bends + 1 || next.onto[next.onto.length - 1]?.from === leg)) continue
      const reached = reach(at)
      if (reached.cost === Infinity) continue
      steps.take(1)
      if (whole) whole.loose--
      if (behind) met = Math.min(met, bends + 1 + behind.bends)
      if (!next) {
        next = own.leg(axis, at, run, bends + 1)
        onLine.set(run.from, next)
        forward.add(next)
        arrive(next)
      }
      next.onto.push({ from: leg, cost: reached.cost, before: reached.by, start: reached.by?.start ?? leg.start! })
    }
  }

  let [spent, spentBack] = [0, 0]
  const cheapestStart = Math.min(...starts.map((start) => start.pays))
  for (;;) {
    const bends = forward.lowest()
    // A leg one bend on from these arrives with two bends more at the least: past the fewest, nothing is left to find.
    if (bends === Infinity || bends + 2 + cheapestGoal > fewest + SAME_BENDS) break
    const backLowest = back.lowest()
    const before = steps.taken
    // The walk from the goals has its turns once no way of three bends is left to find, until the two meet.
    if (fromBothEnds && met === Infinity && bends >= cheapestStart + 2 - SAME_BENDS) {
      // Every run that leads to a goal is known and none is one that leads from a start: the goals are walled in.
      if (backLowest === Infinity) {
        if (notes) notes.walledIn = true
        break
      }
      if (spentBack < spent) {
        takeUpBack(back.next())
        spentBack += steps.taken - before
        continue
      }
    }
    takeUp(forward.next(), backLowest)
    spent += steps.taken - before
  }
  if (notes) {
    const alone = knownBack.x.size + knownBack.z.size === 0
    // A run that is not taken up counts as far as the goals lie, unless the walk from the goals knows its line: that walk knows a run by where it begins.
    const leadsToGoals = (axis: LaneAxis, at: number, along: number, run: Run | null): void =>
      knownBack[axis].has(at) ? notes.run(axis, at, along, run) : notes.runToGoals(axis, at, along, run)
    for (const [axis, at, along, run] of heldClosing) leadsToGoals(axis, at, along, run)
    for (const { leg, answered, loose } of heldWhole) {
      const axis = ACROSS[leg.axis]
      // A run across this leg, and a run across that one, is taken up in its turn where a way by it could still have the fewest bends.
      const [ledOn, twice] = [3, 4].map((bends) => leg.bends + bends + cheapestGoal <= fewest + SAME_BENDS)
      if (twice || (ledOn && !alone)) {
        notes.lines(axis, leg.from, leg.to)
        for (const [at, run] of answered) notes.run(axis, at, leg.at, run)
        continue
      }
      const arriving = goals
        .filter((goal) => goal.stretch.axis === leg.axis)
        .map(({ stretch }): [number, number] => [Math.max(leg.from, stretch.from), Math.min(leg.to, stretch.to)])
      for (const [from, to] of arriving) notes.lines(axis, from, to)
      if (ledOn) {
        notes.reaching(axis, leg.at, leg.from, leg.to)
        for (const [at, run] of answered) notes.runToGoals(axis, at, leg.at, run)
        continue
      }
      for (const [at, run] of answered) {
        if (knownBack[axis].has(at) || arriving.some(([from, to]) => from <= at && at <= to)) leadsToGoals(axis, at, leg.at, run)
      }
      notes.narrowed++
      notes.loose += loose
    }
  }
  // The walk from the goals does not know a way that turns back along its own first stretch for what it is. Where the
  // two met on such a way they promised fewer bends than any way has, and the walk from the starts goes again, alone.
  if (fromBothEnds && met < fewest - SAME_BENDS) return arrivals(own, starts, goals, atMost, options, steps, false)
  return found.filter((arrival) => bendsOf(arrival) <= fewest + SAME_BENDS)
}

function cornerOf(a: Stretch, b: Stretch): Vec2 {
  return a.axis === 'x' ? { x: a.at, z: b.at } : { x: b.at, z: a.at }
}

/** A way that the walk has found, with what decides between it and another. */
interface Found {
  start: Side
  goal: Side
  bends: number
  cost: number
  /** The corners of the way from its last back to its first. */
  corners: () => Vec2[]
}

/** The sides and the way of `asked` over the lanes of one distance, or null where they leave none. */
function overLanes(lanes: Lanes, asked: SidesAsked, options: OrthogonalOptions, steps: Steps, notes: Notes | null): WayOverSides | null {
  const order = (start: Side, goal: Side): number =>
    asked.facing && asked.facing[0] === start.place && asked.facing[1] === goal.place ? -1 : start.place * asked.to.length + goal.place
  let best: Found | null = null
  const take = (found: Found): void => {
    if (best) {
      if (found.bends > best.bends + SAME_BENDS) return
      if (found.bends >= best.bends - SAME_BENDS) {
        const [before, after] = [order(found.start, found.goal), order(best.start, best.goal)]
        if (before === after ? found.cost >= best.cost : found.cost > best.cost + SAME_COST || (found.cost >= best.cost - SAME_COST && before > after)) return
      }
    }
    best = found
  }
  const answer = (): WayOverSides | null => {
    const found = best as Found | null
    if (!found) return null
    const way = [found.start.point]
    for (const corner of found.corners().reverse()) {
      if (!samePlanPoint(corner, way[way.length - 1])) way.push(corner)
    }
    if (way.length > 1 && samePlanPoint(way[way.length - 1], found.goal.point)) way.pop()
    way.push(found.goal.point)
    return { from: found.start.place, to: found.goal.place, way }
  }

  const own = new OwnLanes(lanes, asked.from.map((side) => side.end), asked.to.map((side) => side.end), asked, options, steps, notes)
  const sidesOf = (sides: readonly SideAsked[]): Side[] => sides.flatMap((side, place) => own.side(side, place) ?? [])
  const [starts, goals] = [sidesOf(asked.from), sidesOf(asked.to)]
  if (starts.length === 0 || goals.length === 0) return null
  if (notes) for (const goal of goals) notes.goal(goal.stretch)
  for (const start of starts) start.stretch.start = start
  // Two ends that look at each other along one line with nothing between them: no bend at all.
  for (const start of starts) {
    for (const goal of goals) {
      const [leaves, arrives] = [start.stub, goal.stub]
      const oneLine = leaves.axis === arrives.axis && Math.abs(leaves.at - arrives.at) < SAME && leaves.ahead === -arrives.ahead
      if (!oneLine || !(start.stretch.from <= arrives.along && arrives.along <= start.stretch.to)) continue
      take({ start, goal, bends: start.pays + goal.pays, cost: start.stretch.weight * Math.abs(arrives.along - leaves.along), corners: () => [] })
    }
  }
  const straight = best as Found | null
  for (const { leg, goal } of arrivals(own, starts, goals, straight ? straight.bends : Infinity, options, steps, true)) {
    // Up to the last corner, then the piece along the goal's stretch and what the last bend pays.
    const reached = reachOn(leg, options)(goal.stretch.at, true)
    const cost = reached.cost + (goal.stretch.weight * Math.abs(leg.at - goal.stub.along) + stubCost(goal.stub, leg.at, options))
    take({
      start: reached.by?.start ?? leg.start!,
      goal,
      bends: bendsOf({ leg, goal }),
      cost,
      corners: () => {
        const corners = [cornerOf(leg, goal.stretch)]
        let onto = leg
        for (let corner = reached.by; corner; corner = corner.before) {
          corners.push(cornerOf(corner.from, onto))
          onto = corner.from
        }
        return corners
      },
    })
  }
  return answer()
}

/**
 * The sides that a connector takes of those that it may, and the corner points of its way between them over
 * the lanes: the way with the fewest bends, what its two sides pay counted as bends, and of those the
 * shortest as a search reckons a path. Of ways that cost the same, the one whose pair of sides comes first:
 * the facing pair, then the pairs in the order of `from` and, for one side of `from`, of `to`.
 *
 * `lanes`: the lanes of the list of shapes at each distance that the way may keep from them, the widest
 * first. The way keeps the berth of the lanes that it was found on from every shape of the list that is not
 * set apart, and from its own two shapes the distance that a path of `options` keeps. `most`: the steps of
 * its own that the walk may take, over all the distances together. `into`: where the walk writes down what it
 * asked of the lanes; the way and the steps are the same with it and without.
 */
export function wayOverSides(lanes: readonly Lanes[], asked: SidesAsked, options: OrthogonalOptions, most: number, into?: AskedOfLanes): Walked<WayOverSides> {
  // Two ends that are one point: nothing lies between them. No pair of sides that pays as little has a better way.
  const least = Math.min(...asked.from.map((side) => side.pays)) + Math.min(...asked.to.map((side) => side.pays))
  for (const [i, from] of asked.from.entries()) {
    for (const [j, to] of asked.to.entries()) {
      if (!samePlanPoint(from.end.point, to.end.point) || from.pays + to.pays > least + SAME_BENDS) continue
      if (into) Object.assign(into, { lanes: [], narrowed: 0, spare: most })
      return { way: { from: i, to: j, way: [from.end.point, to.end.point] }, stopped: false, on: 0, steps: 0 }
    }
  }
  const steps = new Steps(most)
  const written: Notes[] = []
  let stopped = false
  try {
    for (const [on, kept] of lanes.entries()) {
      const notes = into ? new Notes() : null
      if (notes) written.push(notes)
      const way = overLanes(kept, asked, options, steps, notes)
      if (way) return { way, stopped, on, steps: steps.taken }
    }
    return { way: null, stopped, on: -1, steps: steps.taken }
  } catch (thrown) {
    if (!(thrown instanceof PastItsBound)) throw thrown
    stopped = true
    return { way: null, stopped, on: -1, steps: steps.taken }
  } finally {
    countSearchSteps(steps.taken)
    if (into) {
      // No way at any distance, the goals walled in at each: a walk that stops at its bound answers the same.
      const noWayIn = !stopped && written.length === lanes.length && written.every((notes) => notes.walledIn)
      into.lanes = written.map((notes) => (noWayIn ? notes.ofGoals : notes.asked))
      into.narrowed = noWayIn ? 0 : written.reduce((sum, notes) => sum + notes.narrowed, 0)
      into.spare = stopped ? -1 : noWayIn ? Infinity : most - steps.taken - written.reduce((sum, notes) => sum + notes.loose, 0)
    }
  }
}

/**
 * The corner points of the shortest way with the fewest bends from `asked.from` to `asked.to` over the lanes,
 * as `wayOverSides` walks them. Of ways that cost the same, the first that the walk came to.
 */
export function wayOfFewestBends(lanes: readonly Lanes[], asked: WayAsked, options: OrthogonalOptions, most: number): Walked<Vec2[]> {
  const sides: SidesAsked = { from: [{ end: asked.from, pays: 0 }], to: [{ end: asked.to, pays: 0 }], apart: asked.apart, names: asked.names }
  const walked = wayOverSides(lanes, sides, options, most)
  return { ...walked, way: walked.way?.way ?? null }
}
