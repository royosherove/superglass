import { describe, expect, it } from 'vitest'
import type { Rect2 } from '../model/geometry'
import type { Vec2 } from '../model/types'
import { Lanes } from './lanes'
import { orthogonalPath, planClearance, planPathNear } from './path'
import type { Obstacles, PlanEnd } from './path'
import { seeded } from './testing/sankeysByHand'
import { bare, box, inRows, named, overlap, stepsOf, strewnApart, strewnOver } from './testing/strewnFields'
import type { FieldShape as Shape } from './testing/strewnFields'
import { wayOfFewestBends, wayOverSides } from './wayRound'
import type { AskedOfLanes, SidesAsked, Walked, WayAsked, WayOverSides } from './wayRound'

const OPTIONS = { stub: 28, minStub: 14 }
/** The two distances that a path of today keeps from the shapes that it goes round: the usual one, and the squeeze. */
const BERTHS = [OPTIONS.minStub, 2] as const
/** What a row that holds no bound gives the walk: all the steps that it wants. */
const UNBOUNDED = Infinity

type SideName = 'n' | 's' | 'e' | 'w'
const SIDES: readonly SideName[] = ['n', 's', 'e', 'w']
const NORMAL: Record<SideName, Vec2> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } }

/** An end on a side of a shape, `along` it from its low corner (the middle unless said). Under a name it stands on the lower edge of the room. */
function end(shape: Shape, side: SideName, along = 0.5): PlanEnd {
  const rect = side === 's' ? shape.room : shape.rect
  const dir = NORMAL[side]
  const x = dir.x === 0 ? rect.minX + (rect.maxX - rect.minX) * along : dir.x > 0 ? rect.maxX : rect.minX
  const z = dir.z === 0 ? rect.minZ + (rect.maxZ - rect.minZ) * along : dir.z > 0 ? rect.maxZ : rect.minZ
  return { point: { x, z }, dir, rect }
}

/** One connector among the shapes of a list, as today's search and as the walk are asked about it. */
interface Connector {
  a: PlanEnd
  b: PlanEnd
  /** The rooms that it goes round: not its own two, and not those of shapes that stand over one of them. */
  round: Rect2[]
  names: Rect2[]
  obstacles: Obstacles
  asked: WayAsked
}

function connector(shapes: readonly Shape[], from: Shape, to: Shape, a: PlanEnd, b: PlanEnd): Connector {
  const goesRound = (shape: Shape): boolean =>
    shape !== from && shape !== to && !overlap(shape.rect, from.rect) && !overlap(shape.rect, to.rect)
  const round = shapes.filter(goesRound).map((shape) => shape.room)
  const names = [from, to].flatMap((shape) => (shape.name ? [shape.name] : []))
  return {
    a,
    b,
    round,
    names,
    obstacles: {
      inWay: (points, berth) => [
        ...names.filter((name) => planPathNear(points, name)),
        ...round.filter((room) => planPathNear(points, room, berth)),
      ],
      tight: (rect) => names.includes(rect),
    },
    asked: { from: a, to: b, apart: new Set(shapes.filter((shape) => !goesRound(shape)).map((shape) => shape.room)), names },
  }
}

function lanesOf(shapes: readonly Shape[], berth: number): Lanes {
  return new Lanes(shapes.map((shape) => shape.room), { stub: OPTIONS.stub, berth })
}

/**
 * The bends of a path as a search counts them: its corners, and one more for each end that it turns on. (Two
 * shapes that stand over each other have no distance to keep, and a path may then turn on the very face that
 * it leaves: a bend that is no corner point.)
 */
function bends(path: readonly Vec2[], { a, b }: { a: PlanEnd; b: PlanEnd }): number {
  const last = path.length - 1
  const out = (path[1].x - path[0].x) * a.dir.x + (path[1].z - path[0].z) * a.dir.z
  const into = (path[last].x - path[last - 1].x) * b.dir.x + (path[last].z - path[last - 1].z) * b.dir.z
  return path.length - 2 + (Math.abs(out) < 1e-9 ? 1 : 0) + (Math.abs(into) < 1e-9 ? 1 : 0)
}

function lengthOf(path: readonly Vec2[]): number {
  return path.reduce((sum, p, i) => (i === 0 ? 0 : sum + Math.abs(p.x - path[i - 1].x) + Math.abs(p.z - path[i - 1].z)), 0)
}

/** True where two paths have the same corner points, each within a millionth. */
function samePoints(a: readonly Vec2[], b: readonly Vec2[]): boolean {
  return a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i].x) < 1e-6 && Math.abs(p.z - b[i].z) < 1e-6)
}

function squareLegs(path: readonly Vec2[]): boolean {
  return path.every((p, i) => {
    if (i === 0) return true
    const [dx, dz] = [Math.abs(p.x - path[i - 1].x), Math.abs(p.z - path[i - 1].z)]
    return Math.min(dx, dz) < 1e-6 && Math.max(dx, dz) > 1e-6
  })
}

/** True when the path keeps the distance of today's search from its own two shapes: each may be neared along its own straight piece alone. */
function keepsFromOwn(path: readonly Vec2[], { a, b }: Connector): boolean {
  const clearance = planClearance(a.rect, b.rect, OPTIONS.minStub)
  if (a.rect === b.rect) return !planPathNear(path.slice(1, -1), a.rect, clearance)
  return !planPathNear(path.slice(1), a.rect, clearance) && !planPathNear(path.slice(0, -1), b.rect, clearance)
}

/** Holds that `way` is a way of the connector: square legs from end to end, out along one end and in against the other, clear of every wall. */
function expectWay(way: readonly Vec2[], asked: Connector, berth: number): void {
  const { a, b } = asked
  expect(way[0]).toEqual(a.point)
  expect(way[way.length - 1]).toEqual(b.point)
  expect(squareLegs(way), 'legs along the axes').toBe(true)
  const out = { x: way[1].x - way[0].x, z: way[1].z - way[0].z }
  const last = way.length - 1
  const into = { x: way[last].x - way[last - 1].x, z: way[last].z - way[last - 1].z }
  expect(out.x * a.dir.x + out.z * a.dir.z, 'never leaves into its shape').toBeGreaterThanOrEqual(0)
  expect(into.x * b.dir.x + into.z * b.dir.z, 'never arrives out of its shape').toBeLessThanOrEqual(0)
  expect(asked.round.filter((room) => planPathNear(way, room, berth)), 'shapes nearer than the berth').toEqual([])
  expect(asked.names.filter((name) => planPathNear(way, name)), 'names passed through').toEqual([])
  expect(keepsFromOwn(way, asked), 'keeps its distance from its own two shapes').toBe(true)
}

/** The walk's answer on lanes of the usual berth, held to be a way; null where there is none. */
function walked(shapes: readonly Shape[], asked: Connector, berth: number = OPTIONS.minStub): Vec2[] | null {
  const { way } = wayOfFewestBends([lanesOf(shapes, berth)], asked.asked, OPTIONS, UNBOUNDED)
  if (way) expectWay(way, asked, berth)
  return way
}

describe('the way with the fewest bends between two shapes that stand alone', () => {
  const left = bare(box(0, 0, 100, 60))

  it('is one straight piece between two ends that look at each other along one line', () => {
    const right = bare(box(400, 0, 100, 60))
    const asked = connector([left, right], left, right, end(left, 'e'), end(right, 'w'))
    expect(walked([left, right], asked)).toEqual([asked.a.point, asked.b.point])
  })

  it('has one bend between ends at right angles', () => {
    const below = bare(box(400, 300, 100, 60))
    const asked = connector([left, below], left, below, end(left, 'e'), end(below, 'n'))
    expect(walked([left, below], asked)).toEqual([asked.a.point, { x: 450, z: 30 }, asked.b.point])
  })

  it('has two bends between ends that look at each other off one line, and between ends that look the same way', () => {
    const lower = bare(box(400, 200, 100, 60))
    const shapes = [left, lower]
    const [facing, sameWay] = [end(lower, 'w'), end(lower, 'e')].map((b) => connector(shapes, left, lower, end(left, 'e'), b))
    expect(bends(walked(shapes, facing)!, facing)).toBe(2)
    expect(bends(walked(shapes, sameWay)!, sameWay)).toBe(2)
  })

  it('goes round its own shape to an end that looks away from it: never through, never back along its first piece', () => {
    const right = bare(box(400, 0, 100, 60))
    const shapes = [left, right]
    const asked = connector(shapes, left, right, end(left, 'w'), end(right, 'e'))
    expect(bends(walked(shapes, asked)!, asked)).toBe(4)
    expect(bends(orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles), asked)).toBe(4)
  })

  it('goes from one side of a shape round to another side of it: both ends leave the one wall', () => {
    const asked = connector([left], left, left, end(left, 'e'), end(left, 'n'))
    expect(bends(walked([left], asked)!, asked)).toBe(3)
    expect(bends(orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles), asked)).toBe(3)
  })

  it('is the two ends alone where they are one point', () => {
    const touching = bare(box(100, 0, 100, 60))
    const asked = connector([left, touching], left, touching, end(left, 'e'), end(touching, 'w'))
    expect(wayOfFewestBends([lanesOf([left, touching], 14)], asked.asked, OPTIONS, UNBOUNDED).way).toEqual([asked.a.point, asked.b.point])
  })
})

describe('the way with the fewest bends among other shapes', () => {
  const left = bare(box(0, 0, 100, 60))
  const right = bare(box(600, 0, 100, 60))

  it('goes round a box that stands on the straight line, with four bends, as today', () => {
    const between = bare(box(300, -40, 100, 140))
    const shapes = [left, right, between]
    const asked = connector(shapes, left, right, end(left, 'e'), end(right, 'w'))
    expect(bends(walked(shapes, asked)!, asked)).toBe(4)
    expect(bends(orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles), asked)).toBe(4)
  })

  // A ring of boxes round the goal: a lid, a floor, a west wall, and an east wall in two parts.
  const ring = [box(480, -140, 360, 40), box(480, 160, 360, 40), box(480, -140, 40, 340), box(800, -140, 40, 80)]
  const eastWallBelow = (from: number): Rect2 => box(800, from, 40, 200 - from)

  it('finds the one gap in a ring of boxes round the goal, with as many bends as that takes', () => {
    // The gap is in the far wall: over the ring, down, back in through the gap, and round the shape to its west side.
    const shapes = [left, right, ...[...ring, eastWallBelow(20)].map(bare)]
    const asked = connector(shapes, left, right, end(left, 'e'), end(right, 'w'))
    expect(bends(walked(shapes, asked)!, asked)).toBe(6)
  })

  it('is none where the ring is whole', () => {
    const shapes = [left, right, ...[...ring, eastWallBelow(-60)].map(bare)]
    expect(walked(shapes, connector(shapes, left, right, end(left, 'e'), end(right, 'w')))).toBeNull()
  })

  it('is none where a shape that it goes round stands on its very end', () => {
    const lid = bare(box(110, -200, 60, 400))
    const shapes = [left, right, lid]
    expect(walked(shapes, connector(shapes, left, right, end(left, 'e'), end(right, 'w')))).toBeNull()
  })
})

describe('what one connector does not go round as the others do', () => {
  it('passes between its own two shapes where they stand closer than two berths: each is a wall at half the gap', () => {
    const upper = bare(box(0, 0, 100, 60))
    const lower = bare(box(60, 70, 100, 60))
    const shapes = [upper, lower]
    const asked = connector(shapes, upper, lower, end(upper, 's', 0.2), end(lower, 'n', 0.8))
    expect(walked(shapes, asked)).toEqual([asked.a.point, { x: 20, z: 65 }, { x: 140, z: 65 }, asked.b.point])
  })

  it('keeps the usual distance from its own shapes on lanes of the squeeze', () => {
    const left = bare(box(0, 0, 100, 60))
    const right = bare(box(400, 0, 100, 60))
    const shapes = [left, right]
    const asked = connector(shapes, left, right, end(left, 'n'), end(right, 'w'))
    const way = walked(shapes, asked, 2)!
    expect(bends(way, asked)).toBe(3)
    expect(way[1].z).toBeLessThanOrEqual(-OPTIONS.minStub)
  })

  it('runs through a shape that stands over one of its ends, which the walk is told to set apart', () => {
    const left = bare(box(0, 0, 100, 60))
    const right = bare(box(600, 0, 100, 60))
    const over = bare(box(80, -20, 120, 100))
    const shapes = [left, right, over]
    const asked = connector(shapes, left, right, end(left, 'e'), end(right, 'w'))
    expect(asked.asked.apart.has(over.room)).toBe(true)
    expect(walked(shapes, asked)).toEqual([asked.a.point, asked.b.point])
    const notApart = { ...asked.asked, apart: new Set([left.room, right.room]) }
    expect(wayOfFewestBends([lanesOf(shapes, 14)], notApart, OPTIONS, UNBOUNDED).way).toBeNull()
  })

  it('never turns back along the face that it leaves, where its two shapes stand over each other and have no distance to keep', () => {
    // The end stands on a corner of its shape, and the goal's stretch crosses the line of its face behind it.
    // A box a berth above shuts every short way but that one: the way goes all round, as today's does.
    const first = bare(box(0, 0, 100, 60))
    const second = bare(box(-80, 40, 100, 60))
    const shapes = [first, second, bare(box(-200, -300, 400, 286))]
    const asked = connector(shapes, first, second, end(first, 'e', 0), end(second, 'n', 0.3))
    expect(bends(walked(shapes, asked)!, asked)).toBe(5)
    expect(bends(orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles), asked)).toBe(5)
  })

  it('may turn on the very end where its two shapes stand over each other: a bend that is no corner point', () => {
    // A box a berth ahead of the end leaves no room to turn but on the face itself. The shortest way then
    // runs down the face that it leaves and along the face that it arrives at, with a turn on both ends.
    const first = bare(box(0, 0, 100, 60))
    const second = bare(box(-80, 40, 100, 60))
    const shapes = [first, second, bare(box(114, -100, 60, 260))]
    const asked = connector(shapes, first, second, end(first, 'e'), end(second, 's'))
    const way = walked(shapes, asked)!
    expect(way).toEqual([asked.a.point, { x: 100, z: 100 }, asked.b.point])
    expect(bends(way, asked)).toBe(3)
    // A search of today may leave by a turn on its end and never arrives by one: as many bends, a longer path.
    const today = orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles)
    expect(today).toEqual([asked.a.point, { x: 100, z: 128 }, { x: -30, z: 128 }, asked.b.point])
    expect(bends(today, asked)).toBe(3)
    // And the other way about.
    const back = connector(shapes, second, first, asked.b, asked.a)
    expect(walked(shapes, back)).toEqual([back.a.point, { x: 100, z: 100 }, back.b.point])
  })

  it('goes round the name under its own shape, a berth away, where it would pass through it without the name', () => {
    // The name reaches from x = -40 to 140 under a shape that ends at 100.
    const top = named(box(0, 0, 100, 60), 180)
    const under = bare(box(-200, 300, 100, 60))
    const asked = connector([top, under], top, under, end(top, 'e'), end(under, 'e'))
    expect(walked([top, under], asked)).toEqual([asked.a.point, { x: 154, z: 30 }, { x: 154, z: 330 }, asked.b.point])
    const nameless = bare(top.rect)
    const plain = connector([nameless, under], nameless, under, end(nameless, 'e'), end(under, 'e'))
    expect(walked([nameless, under], plain)![1].x).toBeLessThan(140)
  })

  it('leaves from the very edge of a name: the name is a wall only inside', () => {
    const top = named(box(0, 0, 100, 60), 80)
    const below = bare(box(0, 300, 100, 60))
    // An end of the shape's own bounds that stands under the name, on its lower edge.
    const a: PlanEnd = { point: { x: 50, z: top.name!.maxZ }, dir: NORMAL.s, rect: top.rect }
    const asked = connector([top, below], top, below, a, end(below, 'n'))
    expect(walked([top, below], asked)).toEqual([a.point, asked.b.point])
  })
})

describe('the shortest of the ways with the fewest bends', () => {
  const left = bare(box(0, 0, 100, 60))
  const below = bare(box(0, 200, 100, 60))

  /** Holds that the walk answers the path of today, corner point for corner point. */
  function expectTodaysPath(shapes: readonly Shape[], asked: Connector): Vec2[] {
    const today = orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles)
    const way = walked(shapes, asked)!
    expect(way.map(({ x, z }) => [x, z]), 'the corner points of today').toEqual(today.map(({ x, z }) => [expect.closeTo(x, 6), expect.closeTo(z, 6)]))
    return way
  }

  it('turns a stub away from its two shapes between ends that look the same way, as today', () => {
    const shapes = [left, below]
    const asked = connector(shapes, left, below, end(left, 'e'), end(below, 'e'))
    expect(expectTodaysPath(shapes, asked)).toEqual([asked.a.point, { x: 128, z: 30 }, { x: 128, z: 230 }, asked.b.point])
  })

  it('runs down the middle of the gap between ends that look at each other off one line, as today', () => {
    const lower = bare(box(400, 100, 100, 60))
    const shapes = [left, lower]
    const asked = connector(shapes, left, lower, end(left, 'e'), end(lower, 'w'))
    expect(expectTodaysPath(shapes, asked)).toEqual([asked.a.point, { x: 250, z: 30 }, { x: 250, z: 130 }, asked.b.point])
  })

  it('goes round its own shape a stub away to an end that looks away from it: as long as today, over the two shapes or under them', () => {
    const right = bare(box(400, 0, 100, 60))
    const shapes = [left, right]
    const asked = connector(shapes, left, right, end(left, 'w'), end(right, 'e'))
    const way = walked(shapes, asked)!
    // Over and under cost the same: the walk answers the first that it came to, today's search the other.
    expect(way).toEqual([asked.a.point, { x: -28, z: 30 }, { x: -28, z: -28 }, { x: 528, z: -28 }, { x: 528, z: 30 }, asked.b.point])
    const today = orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles)
    expect(today[2]).toEqual({ x: -28, z: 88 })
    expect(lengthOf(way)).toBeCloseTo(lengthOf(today), 6)
  })

  it('goes round a box on its nearer side, a berth from it and a stub from its own shapes, as today', () => {
    const right = bare(box(600, 0, 100, 60))
    // The box reaches 50 above the straight line and 90 below it.
    const shapes = [left, right, bare(box(300, -20, 100, 140))]
    const asked = connector(shapes, left, right, end(left, 'e'), end(right, 'w'))
    expect(expectTodaysPath(shapes, asked)).toEqual([
      asked.a.point,
      { x: 128, z: 30 },
      { x: 128, z: -34 },
      { x: 572, z: -34 },
      { x: 572, z: 30 },
      asked.b.point,
    ])
  })

  it('takes the shorter side round a row of boxes whichever it comes to first', () => {
    // Above the straight line the row ends 70 up, below it 400 down: both ways have four bends.
    const right = bare(box(600, 0, 100, 60))
    const row = [bare(box(300, -40, 100, 100)), bare(box(300, 60, 100, 370))]
    for (const shapes of [[left, right, ...row], [left, right, ...[...row].reverse()]]) {
      const asked = connector(shapes, left, right, end(left, 'e'), end(right, 'w'))
      expect(expectTodaysPath(shapes, asked)[2].z).toBe(-54)
    }
  })

  it('turns nearer its own shape than a stub on a line that a shape out of its way lays there: shorter than today', () => {
    // The far box lays a line a berth before its face, 20 from the faces that the way leaves and arrives at.
    const shapes = [left, below, bare(box(134, 600, 100, 60))]
    const asked = connector(shapes, left, below, end(left, 'e'), end(below, 'e'))
    expect(walked(shapes, asked)).toEqual([asked.a.point, { x: 120, z: 30 }, { x: 120, z: 230 }, asked.b.point])
    // A search of today lays no line for a shape that is not in its way.
    expect(orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles)[1].x).toBe(128)
  })

  it('lays no line for its own two shapes but a stub away: the lanes hold them a berth away too', () => {
    const shapes = [left, below]
    expect(lanesOf(shapes, 14).lines('x')).toContain(114)
    const asked = connector(shapes, left, below, end(left, 'e'), end(below, 'e'))
    expect(walked(shapes, asked)![1].x).toBe(128)
  })
})

/* ------------------------------------------------------------------------------------- all the sides at once */

/** The four sides of a shape in the order that a tie between pairs of sides falls in. */
const TIE_ORDER: readonly SideName[] = ['e', 's', 'w', 'n']
/** What the side under a name pays, in bends. */
const UNDER_A_NAME = 1.5

/** A connector between two shapes that may take any side of each, at its middle: what the side under a name pays, and the pair of sides that face each other. */
interface FreeEnds {
  from: Shape
  to: Shape
  pays: (shape: Shape, side: SideName) => number
  facing: [SideName, SideName]
  asked: SidesAsked
}

function freeEnds(shapes: readonly Shape[], from: Shape, to: Shape, pays: FreeEnds['pays'] = (shape, side) => (shape.name && side === 's' ? UNDER_A_NAME : 0)): FreeEnds {
  const [dx, dz] = [to.rect.minX + to.rect.maxX - from.rect.minX - from.rect.maxX, to.rect.minZ + to.rect.maxZ - from.rect.minZ - from.rect.maxZ]
  const facing: [SideName, SideName] = Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? ['e', 'w'] : ['w', 'e']) : dz >= 0 ? ['s', 'n'] : ['n', 's']
  const sidesOf = (shape: Shape) => TIE_ORDER.map((side) => ({ end: end(shape, side), pays: pays(shape, side) }))
  const { apart, names } = connector(shapes, from, to, end(from, 'e'), end(to, 'e')).asked
  const asked: SidesAsked = { from: sidesOf(from), to: sidesOf(to), facing: [TIE_ORDER.indexOf(facing[0]), TIE_ORDER.indexOf(facing[1])], apart, names }
  return { from, to, pays, facing, asked }
}

/** The connector between the two sides that an answer took. */
function taken(shapes: readonly Shape[], free: FreeEnds, answer: WayOverSides): Connector {
  return connector(shapes, free.from, free.to, free.asked.from[answer.from].end, free.asked.to[answer.to].end)
}

/** The walk's answer over all the sides, on lanes of a berth, held to be a way between the sides that it says: those sides by their letters. */
function walkedOver(shapes: readonly Shape[], free: FreeEnds, berth: number = OPTIONS.minStub): { sides: string; way: Vec2[] } | null {
  const answer = wayOverSides([lanesOf(shapes, berth)], free.asked, OPTIONS, UNBOUNDED).way
  if (!answer) return null
  expectWay(answer.way, taken(shapes, free, answer), berth)
  return { sides: TIE_ORDER[answer.from] + TIE_ORDER[answer.to], way: answer.way }
}

describe('the way over all the sides that two free ends may take', () => {
  const left = bare(box(0, 0, 100, 60))
  const right = bare(box(600, 0, 100, 60))

  it('is the straight piece between the facing sides where nothing stands between', () => {
    const shapes = [left, right]
    expect(walkedOver(shapes, freeEnds(shapes, left, right))).toEqual({ sides: 'ew', way: [{ x: 100, z: 30 }, { x: 600, z: 30 }] })
  })

  it('leaves the facing sides for a pair with fewer bends where a box stands between them', () => {
    // Round the box between the facing sides: four bends. Over it or under it from side to side: two.
    const shapes = [left, right, bare(box(300, -20, 100, 140))]
    const over = walkedOver(shapes, freeEnds(shapes, left, right))!
    expect(over.sides).toBe('nn')
    expect(over.way).toEqual([{ x: 50, z: 0 }, { x: 50, z: -34 }, { x: 650, z: -34 }, { x: 650, z: 0 }])
  })

  it('gives a tie to the pair of sides that comes first: e, s, w, n', () => {
    // The box reaches as far above the two shapes as below them: over and under cost the same.
    const shapes = [left, right, bare(box(300, -40, 100, 140))]
    expect(walkedOver(shapes, freeEnds(shapes, left, right))!.sides).toBe('ss')
    const turned = [...shapes].reverse()
    expect(walkedOver(turned, freeEnds(turned, left, right))!.sides).toBe('ss')
  })

  it('gives a tie to the facing pair before every other', () => {
    // Two squares corner to corner, a box on the corner of either L: the Z from east to west and the Z from south to north are as long.
    const square = bare(box(0, 0, 100, 100))
    const lower = bare(box(300, 300, 100, 100))
    const shapes = [square, lower, bare(box(320, 20, 60, 60)), bare(box(20, 320, 60, 60))]
    const free = freeEnds(shapes, square, lower)
    expect(walkedOver(shapes, free)!.sides).toBe('ew')
    expect(walkedOver(shapes, { ...free, asked: { ...free.asked, facing: [1, 3] } })!.sides).toBe('sn')
    expect(walkedOver(shapes, { ...free, asked: { ...free.asked, facing: undefined } })!.sides).toBe('ew')
  })

  it('counts what a side pays as bends: the side under a name is left where it pays more than the bends that it saves', () => {
    // Straight down from under the name: no bend. The best of the other sides is a U of two bends, east to east.
    const top = named(box(0, 0, 100, 60), 80)
    const under = bare(box(0, 400, 100, 60))
    const shapes = [top, under]
    expect(walkedOver(shapes, freeEnds(shapes, top, under))!.sides).toBe('sn')
    for (const paid of [2.5, 100]) {
      expect(walkedOver(shapes, freeEnds(shapes, top, under, (shape, side) => (shape === top && side === 's' ? paid : 0)))!.sides).toBe('ee')
    }
  })

  it('leaves out a side that a box stands on, and is none where a box stands on every side of one shape', () => {
    const lid = bare(box(110, -200, 60, 400))
    const shapes = [left, right, lid]
    expect(walkedOver(shapes, freeEnds(shapes, left, right))!.sides[0]).not.toBe('e')
    const shut = [left, right, lid, bare(box(-70, -200, 60, 400)), bare(box(-200, -70, 500, 60)), bare(box(-200, 70, 500, 60))]
    expect(walkedOver(shut, freeEnds(shut, left, right))).toBeNull()
  })

  it('is the two ends alone where two sides meet in one point', () => {
    const touching = bare(box(100, 0, 100, 60))
    const shapes = [left, touching]
    const answer = wayOverSides([lanesOf(shapes, 14)], freeEnds(shapes, left, touching).asked, OPTIONS, UNBOUNDED).way!
    expect(TIE_ORDER[answer.from] + TIE_ORDER[answer.to]).toBe('ew')
    expect(answer.way).toEqual([{ x: 100, z: 30 }, { x: 100, z: 30 }])
  })

  it('costs fewer steps than a walk for each of the sixteen pairs of sides', () => {
    const shapes = [left, right, bare(box(300, -20, 100, 140))]
    const free = freeEnds(shapes, left, right)
    const one = stepsOf(() => wayOverSides([lanesOf(shapes, 14)], free.asked, OPTIONS, UNBOUNDED))
    const lanes = [lanesOf(shapes, 14)]
    const sixteen = stepsOf(() => {
      for (const from of free.asked.from) {
        for (const to of free.asked.to) wayOfFewestBends(lanes, { from: from.end, to: to.end, apart: free.asked.apart, names: free.asked.names }, OPTIONS, UNBOUNDED)
      }
    })
    expect(one).toBeGreaterThan(0)
    expect(one).toBeLessThan(sixteen)
  })
})

describe('what the walk costs', () => {
  const left = bare(box(0, 0, 100, 60))
  const right = bare(box(600, 0, 100, 60))
  const shapes = [left, right, bare(box(300, -40, 100, 140))]
  const asked = connector(shapes, left, right, end(left, 'e'), end(right, 'w'))

  it('counts its steps: fewer for a way that the two first stretches make than for a way round a box', () => {
    const round = stepsOf(() => wayOfFewestBends([lanesOf(shapes, 14)], asked.asked, OPTIONS, UNBOUNDED))
    const elbow = connector(shapes, left, right, end(left, 'n'), end(right, 'n'))
    const crossing = stepsOf(() => wayOfFewestBends([lanesOf(shapes, 14)], elbow.asked, OPTIONS, UNBOUNDED))
    expect(crossing).toBeGreaterThan(0)
    expect(crossing).toBeLessThan(round)
  })

  it('costs less on lanes that an earlier walk asked: the kept runs are not made again', () => {
    const lanes = [lanesOf(shapes, 14)]
    const first = stepsOf(() => wayOfFewestBends(lanes, asked.asked, OPTIONS, UNBOUNDED))
    const second = stepsOf(() => wayOfFewestBends(lanes, asked.asked, OPTIONS, UNBOUNDED))
    expect(second).toBeLessThan(first)
    expect(stepsOf(() => wayOfFewestBends(lanes, asked.asked, OPTIONS, UNBOUNDED))).toBe(second)
  })
})

/* ------------------------------------------------------------------- both ends, two distances, a bound */

/** Sixty boxes edge to edge round a square of fourteen by fourteen of them, its corner at the origin: `gap` units stay open in the middle of the east wall. */
function ringOfSixty(gap: number): Shape[] {
  const boxes: Shape[] = []
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 16; j++) {
      const inside = i > 0 && i < 15 && j > 0 && j < 15
      if (!inside) boxes.push(bare(box(i * 60, j * 60, 60, i === 15 && j === 8 ? 60 - gap : 60)))
    }
  }
  return boxes
}

/** The lanes of a list of shapes at the two distances of today, the usual one first. */
function lanesAtBoth(shapes: readonly Shape[]): Lanes[] {
  return BERTHS.map((berth) => lanesOf(shapes, berth))
}

describe('the walk from both ends, at two distances, under a bound', () => {
  // The goal in the middle of the ring, the start outside it to the west: the gap is in the far wall.
  const start = bare(box(-500, 420, 100, 60))
  const goal = bare(box(430, 450, 100, 60))
  const ringed = (gap: number, start: Shape, others: readonly Shape[] = []): { shapes: Shape[]; asked: Connector } => {
    const shapes = [start, goal, ...ringOfSixty(gap), ...others]
    return { shapes, asked: connector(shapes, start, goal, end(start, 'e'), end(goal, 'w')) }
  }
  const walk = (lanes: readonly Lanes[], { asked }: Connector, most: number = UNBOUNDED): Walked<Vec2[]> => wayOfFewestBends(lanes, asked, OPTIONS, most)

  it('goes clear round a ring of sixty boxes to its one gap, where the search of today ends through a box', () => {
    const { shapes, asked } = ringed(40, start)
    const today = orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles)
    expect(asked.obstacles.inWay(today, 0).length).toBeGreaterThan(0)
    const round = walk(lanesAtBoth(shapes), asked)
    expect(round).toMatchObject({ stopped: false, on: 0 })
    expectWay(round.way!, asked, OPTIONS.minStub)
    expect({ bends: bends(round.way!, asked), steps: round.steps }).toEqual({ bends: 6, steps: 4_049 })
  })

  it('asks at the squeeze where the usual distance leaves no way, and says which of the two it kept', () => {
    // A gap of twelve units: too narrow for two usual distances, wide enough for two squeezes.
    const { shapes, asked } = ringed(12, start)
    const wide = walk([lanesOf(shapes, OPTIONS.minStub)], asked)
    expect(wide).toMatchObject({ way: null, stopped: false, on: -1 })
    const squeezed = walk([lanesOf(shapes, 2)], asked)
    expectWay(squeezed.way!, asked, 2)
    expect(walk(lanesAtBoth(shapes), asked)).toEqual({ way: squeezed.way, stopped: false, on: 1, steps: wide.steps + squeezed.steps })
  })

  it('knows a walled-in goal by its pocket at both distances: beside a sheet of 750 shapes for fewer steps than a way through a gap takes', () => {
    const sheet = inRows(750, 50).map((shape) => bare(box(shape.rect.minX + 2000, shape.rect.minZ, 120, 60)))
    const alone = ringed(0, start)
    const far = ringed(0, sheet[749], sheet.slice(0, 749))
    const [pocket, beside] = [walk(lanesAtBoth(alone.shapes), alone.asked), walk(lanesAtBoth(far.shapes), far.asked)]
    expect(pocket).toMatchObject({ way: null, stopped: false, on: -1 })
    expect(beside).toMatchObject({ way: null, stopped: false, on: -1 })
    // The way to the same goal through a gap in the ring crosses the sheet: that there is none is known for fewer steps.
    const open = ringed(40, sheet[749], sheet.slice(0, 749))
    const through = walk(lanesAtBoth(open.shapes), open.asked)
    expect({ pocket: pocket.steps, beside: beside.steps, through: through.steps }).toEqual({ pocket: 9_981, beside: 35_363, through: 59_278 })
    expect(beside.steps).toBeLessThan(through.steps)
  })

  it('says that no pair of sides has a way where the goal is walled in at both distances, for the steps of the pocket and no more', () => {
    const { shapes } = ringed(0, start)
    const none = wayOverSides(lanesAtBoth(shapes), freeEnds(shapes, start, goal).asked, OPTIONS, UNBOUNDED)
    expect(none).toEqual({ way: null, stopped: false, on: -1, steps: 11_227 })
  })

  it('stops at the most steps that it may take and says so: with all its steps it has its way, with one fewer it knows nothing', () => {
    const { shapes, asked } = ringed(40, start)
    const lanes = lanesAtBoth(shapes)
    const whole = walk(lanes, asked)
    expect(walk(lanes, asked, whole.steps)).toEqual(whole)
    for (const most of [whole.steps - 1, Math.floor(whole.steps / 2), 1, 0]) {
      const stopped = walk(lanes, asked, most)
      expect(stopped).toMatchObject({ way: null, stopped: true, on: -1 })
      expect(stopped.steps).toBeLessThanOrEqual(most)
    }
  })

  it('takes the same steps of its own for the same question: asked again, asked after other questions, asked first on lanes of their own', () => {
    const { shapes, asked } = ringed(12, start)
    const others = [connector(shapes, goal, start, end(goal, 'n'), end(start, 's')), connector(shapes, start, shapes[40], end(start, 'n'), end(shapes[40], 'e'))]
    const lanes = lanesAtBoth(shapes)
    let first: Walked<Vec2[]> | null = null
    const made = stepsOf(() => (first = walk(lanes, asked)))
    const kept = stepsOf(() => expect(walk(lanes, asked)).toEqual(first))
    for (const other of others) walk(lanes, other)
    expect(walk(lanes, asked)).toEqual(first)
    const later = lanesAtBoth(shapes)
    for (const other of others) walk(later, other)
    expect(walk(later, asked)).toEqual(first)
    // The sum of all the steps is another thing: what the lanes keep is made at the first asking alone.
    expect(kept).toBeLessThan(made)
  })

  it('writes down what it asked of the lanes where it is told to, and answers the same way in the same steps', () => {
    for (const gap of [0, 12, 40]) {
      const { shapes } = ringed(gap, start)
      const { asked } = freeEnds(shapes, start, goal)
      const plain = wayOverSides(lanesAtBoth(shapes), asked, OPTIONS, UNBOUNDED)
      const written: AskedOfLanes = { lanes: [], narrowed: 0, spare: 0 }
      expect(wayOverSides(lanesAtBoth(shapes), asked, OPTIONS, UNBOUNDED, written), `a gap of ${gap}`).toEqual(plain)
      // The lanes of each distance that the walk came to, with the runs that it was answered on both axes.
      expect(written.lanes.length).toBe(plain.way ? plain.on + 1 : BERTHS.length)
      for (const onAxes of written.lanes) expect(onAxes.x.runs.length + onAxes.z.runs.length).toBeGreaterThan(0)
      expect(written.spare).toBeLessThanOrEqual(UNBOUNDED - plain.steps)
    }
    // A walk that stops at its bound says so: nothing of what it wrote counts.
    const { shapes } = ringed(40, start)
    const stopped: AskedOfLanes = { lanes: [], narrowed: 0, spare: 0 }
    expect(wayOverSides(lanesAtBoth(shapes), freeEnds(shapes, start, goal).asked, OPTIONS, 100, stopped).stopped).toBe(true)
    expect(stopped.spare).toBeLessThan(0)
  })

  it('crosses an open sheet of 750 shapes to a far goal for a pinned count of steps', () => {
    const sheet = inRows(750, 50)
    const asked = connector(sheet, sheet[0], sheet[749], end(sheet[0], 'e'), end(sheet[749], 'w'))
    const lanes = lanesAtBoth(sheet)
    let across: Walked<Vec2[]> | null = null
    const withLanes = stepsOf(() => (across = walk(lanes, asked)))
    expectWay(across!.way!, asked, OPTIONS.minStub)
    expect({ bends: bends(across!.way!, asked), steps: across!.steps, withLanes }).toEqual({ bends: 4, steps: 1_278, withLanes: 17_363 })
  })
})

/* ------------------------------------------------------------------------------------- uneven fields */

/** What became of the seeded connectors of a field. */
interface Tally {
  /** Today's path ends clear at the usual berth, and at the squeeze alone: held against the walk on lanes of that berth. */
  heldAt14: number
  heldAt2: number
  /** Of those held, the ones where the walk's way has another count of bends than today's path. */
  otherBends: number
  /** The bends of today's paths that were held, and of the walk's ways: the same sum where none differs. */
  bendsToday: number
  bendsWalked: number
  /** Of those held, the ones where the walk's way is longer than today's path by more than a millionth, and shorter. */
  longer: number
  shorter: number
  /** Of those held, the ones where the walk's way is today's path, corner point for corner point. */
  theSameWay: number
  /** Today's path is no way of the walk, each kind by its count (see the row). */
  slanted: number
  nearItsOwn: number
  throughAShape: number
  nearerThan2: number
  /** The search steps of today's paths that were held, and of the walk's ways with the lanes that they made. */
  stepsToday: number
  stepsWalked: number
}

/** Asks `connectors` seeded connectors between two shapes of the field, sides and places along them seeded, of today's search and of the walk. */
function tallyOf(shapes: readonly Shape[], connectors: number, seed: number): Tally {
  const random = seeded(seed)
  const pick = (): Shape => shapes[Math.floor(random() * shapes.length)]
  const lanes = new Map(BERTHS.map((berth) => [berth, lanesOf(shapes, berth)]))
  const tally: Tally = {
    heldAt14: 0,
    heldAt2: 0,
    otherBends: 0,
    bendsToday: 0,
    bendsWalked: 0,
    longer: 0,
    shorter: 0,
    theSameWay: 0,
    slanted: 0,
    nearItsOwn: 0,
    throughAShape: 0,
    nearerThan2: 0,
    stepsToday: 0,
    stepsWalked: 0,
  }
  for (let asked = 0; asked < connectors; ) {
    const [from, to] = [pick(), pick()]
    const [a, b] = [end(from, SIDES[Math.floor(random() * 4)], random()), end(to, SIDES[Math.floor(random() * 4)], random())]
    if (from === to) continue
    asked++
    const one = connector(shapes, from, to, a, b)
    let today: Vec2[] = []
    const stepsToday = stepsOf(() => (today = orthogonalPath(a, b, OPTIONS, one.obstacles)))
    if (!squareLegs(today)) tally.slanted++
    else if (!keepsFromOwn(today, one)) tally.nearItsOwn++
    else if (one.obstacles.inWay(today, 0).length > 0) tally.throughAShape++
    else {
      const berth = BERTHS.find((distance) => one.obstacles.inWay(today, distance).length === 0)
      if (berth === undefined) {
        tally.nearerThan2++
        continue
      }
      let way: Vec2[] | null = null
      tally.stepsWalked += stepsOf(() => (way = wayOfFewestBends([lanes.get(berth)!], one.asked, OPTIONS, UNBOUNDED).way))
      tally.stepsToday += stepsToday
      if (berth === 2) tally.heldAt2++
      else tally.heldAt14++
      expect(way, `a way where today's path ends clear (connector ${asked})`).not.toBeNull()
      expectWay(way!, one, berth)
      tally.bendsToday += bends(today, one)
      tally.bendsWalked += bends(way!, one)
      if (bends(way!, one) !== bends(today, one)) tally.otherBends++
      const further = lengthOf(way!) - lengthOf(today)
      if (further > 1e-6) tally.longer++
      if (further < -1e-6) tally.shorter++
      if (samePoints(way!, today)) tally.theSameWay++
    }
  }
  return tally
}

describe('the walk beside the path of today on uneven fields', () => {
  /**
   * Seeded connectors between two shapes of a field. Where today's path ends clear of every shape it is held
   * against the walk on lanes of the berth at which it is clear: the walk's way is a way, with the same count
   * of bends, and never longer. It is shorter where it turns nearer one of its own two shapes than a stub, on
   * a line of a shape that today's path had no cause to go round; of the rest, some are today's path corner
   * point for corner point and the others as long another way. Four kinds of path of today are no way of the
   * walk and are counted, not held: one slanted piece between two ends that look at each other within half a
   * unit; a path that comes nearer one of its
   * own two shapes than a search among walls lets it (the Z of two ends that look at each other is laid
   * without a look at them, and so is the path of the second search, without walls); a path that ends
   * through a shape; a path that was never searched and passes a shape nearer than the squeeze.
   */
  const kinds = (slanted: number, nearItsOwn: number, throughAShape: number, nearerThan2: number) => ({ slanted, nearItsOwn, throughAShape, nearerThan2 })
  const lengths = (shorter: number, theSameWay: number) => ({ longer: 0, shorter, theSameWay })
  const FIELDS: ReadonlyArray<[string, () => Shape[], Omit<Tally, 'stepsToday'>]> = [
    [
      'forty shapes apart',
      () => strewnApart(40, 71),
      { heldAt14: 244, heldAt2: 36, otherBends: 0, bendsToday: 1050, bendsWalked: 1050, ...lengths(112, 122), ...kinds(0, 0, 17, 3), stepsWalked: 1_240_458 },
    ],
    [
      'ninety shapes apart',
      () => strewnApart(90, 72),
      { heldAt14: 237, heldAt2: 52, otherBends: 0, bendsToday: 1187, bendsWalked: 1187, ...lengths(129, 98), ...kinds(0, 0, 5, 6), stepsWalked: 5_066_290 },
    ],
    [
      'sixty shapes, some over others',
      () => strewnOver(60, 73),
      { heldAt14: 238, heldAt2: 33, otherBends: 0, bendsToday: 954, bendsWalked: 954, ...lengths(126, 117), ...kinds(0, 2, 27, 0), stepsWalked: 2_423_052 },
    ],
    [
      'fifty shapes with names under them',
      () => strewnApart(50, 74, (random) => 40 + random() * 220),
      { heldAt14: 248, heldAt2: 37, otherBends: 0, bendsToday: 1305, bendsWalked: 1305, ...lengths(128, 87), ...kinds(0, 0, 15, 0), stepsWalked: 2_546_172 },
    ],
  ]

  it.each(FIELDS)('takes the bends of today and is never longer where today ends clear, for a pinned count of steps: %s', (_name, field, pinned) => {
    const { stepsToday, ...tally } = tallyOf(field(), 300, 7)
    expect(tally).toEqual(pinned)
    expect(tally.otherBends).toBe(0)
    expect(tally.longer).toBe(0)
    expect(tally.stepsWalked, `the walk's steps against the ${stepsToday} of today's search`).toBeLessThan(stepsToday)
  })

  /** What became of the seeded connectors of a field whose two ends may each take any side. */
  interface SidesTally {
    /** One of today's sixteen paths at least ends clear at the usual berth, or at the squeeze alone: held against the one walk on lanes of that berth. */
    heldAt14: number
    heldAt2: number
    /** None of today's sixteen paths is a way of the walk: not held. */
    noClearPair: number
    /** Of those held: the walk's answer costs more than the cheapest of today's clear paths, costs less, or takes its very pair of sides. */
    dearer: number
    cheaper: number
    theSamePair: number
    /** The search steps of the one walk, and of a walk for each of the sixteen pairs on lanes of their own. */
    stepsWalked: number
    stepsOfSixteen: number
  }

  /** What a path between two sides costs as today weighs a pair of sides: its corner points and what its sides pay, in bends; then its length. */
  function weighed(path: readonly Vec2[], free: FreeEnds, from: number, to: number): { bends: number; length: number } {
    return { bends: path.length - 2 + free.asked.from[from].pays + free.asked.to[to].pays, length: lengthOf(path) }
  }

  function sidesTallyOf(shapes: readonly Shape[], connectors: number, seed: number): SidesTally {
    const random = seeded(seed)
    const pick = (): Shape => shapes[Math.floor(random() * shapes.length)]
    const lanes = new Map(BERTHS.map((berth) => [berth, lanesOf(shapes, berth)]))
    const lanesOfSixteen = new Map(BERTHS.map((berth) => [berth, lanesOf(shapes, berth)]))
    const tally: SidesTally = { heldAt14: 0, heldAt2: 0, noClearPair: 0, dearer: 0, cheaper: 0, theSamePair: 0, stepsWalked: 0, stepsOfSixteen: 0 }
    for (let asked = 0; asked < connectors; ) {
      const [from, to] = [pick(), pick()]
      if (from === to) continue
      asked++
      const free = freeEnds(shapes, from, to)
      // Today's sixteen paths, in the order that a tie falls in: the facing pair, then e, s, w, n.
      const pairs = free.asked.from.flatMap((_, i) => free.asked.to.map((_, j) => [i, j] as const))
      const [facingFrom, facingTo] = free.asked.facing!
      pairs.sort(([i, j], [k, l]) => Number(k === facingFrom && l === facingTo) - Number(i === facingFrom && j === facingTo))
      const paths = pairs.map(([i, j]) => {
        const one = connector(shapes, from, to, free.asked.from[i].end, free.asked.to[j].end)
        const path = orthogonalPath(one.a, one.b, OPTIONS, one.obstacles)
        const aWay = squareLegs(path) && keepsFromOwn(path, one)
        return { i, j, one, path, clearAt: (berth: number) => aWay && one.obstacles.inWay(path, berth).length === 0, ...weighed(path, free, i, j) }
      })
      const berth = BERTHS.find((distance) => paths.some((pair) => pair.clearAt(distance)))
      if (berth === undefined) {
        tally.noClearPair++
        continue
      }
      let best = paths.find((pair) => pair.clearAt(berth))!
      for (const pair of paths) {
        if (pair.clearAt(berth) && (pair.bends < best.bends - 1e-9 || (pair.bends < best.bends + 1e-9 && pair.length < best.length - 1e-6))) best = pair
      }
      let answer: WayOverSides | null = null
      tally.stepsWalked += stepsOf(() => (answer = wayOverSides([lanes.get(berth)!], free.asked, OPTIONS, UNBOUNDED).way))
      tally.stepsOfSixteen += stepsOf(() => {
        for (const { one } of paths) wayOfFewestBends([lanesOfSixteen.get(berth)!], one.asked, OPTIONS, UNBOUNDED)
      })
      if (berth === 2) tally.heldAt2++
      else tally.heldAt14++
      expect(answer, `a way where one of today's paths ends clear (connector ${asked})`).not.toBeNull()
      const { from: i, to: j, way } = answer!
      expectWay(way, taken(shapes, free, answer!), berth)
      const walked = weighed(way, free, i, j)
      const fewer = walked.bends - best.bends
      const shorter = Math.abs(fewer) < 1e-9 ? walked.length - best.length : 0
      if (fewer > 1e-9 || shorter > 1e-6) tally.dearer++
      if (fewer < -1e-9 || shorter < -1e-6) tally.cheaper++
      if (i === best.i && j === best.j) tally.theSamePair++
    }
    return tally
  }

  /**
   * Seeded connectors between two shapes of a field, each end free to take any side at its middle; the side
   * under a name pays a bend and a half. Today's path is laid for each of the sixteen pairs of sides, and
   * the cheapest of those that end clear is what today's choice of sides can come to at the best. The one
   * walk over all the sides is held against it: a way, between the sides that it says, that costs no more.
   */
  const sides = (heldAt14: number, heldAt2: number, noClearPair: number, cheaper: number, theSamePair: number, stepsWalked: number, stepsOfSixteen: number): SidesTally => ({
    heldAt14,
    heldAt2,
    noClearPair,
    dearer: 0,
    cheaper,
    theSamePair,
    stepsWalked,
    stepsOfSixteen,
  })
  const SIDES_OF_FIELDS: ReadonlyArray<[string, SidesTally]> = [
    ['forty shapes apart', sides(24, 0, 0, 2, 22, 36_069, 1_333_362)],
    ['ninety shapes apart', sides(24, 0, 0, 5, 21, 275_546, 7_423_435)],
    ['sixty shapes, some over others', sides(24, 0, 0, 4, 24, 44_632, 3_113_752)],
    ['fifty shapes with names under them', sides(24, 0, 0, 7, 24, 132_487, 2_591_926)],
  ]

  it.each(SIDES_OF_FIELDS)('takes the sides of the cheapest of today\'s sixteen paths or cheaper ones, never dearer, for fewer steps than sixteen walks: %s', (name, pinned) => {
    const field = FIELDS.find(([title]) => title === name)![1]
    const tally = sidesTallyOf(field(), 24, 11)
    expect(tally).toEqual(pinned)
    expect(tally.dearer).toBe(0)
    expect(tally.stepsWalked).toBeLessThan(tally.stepsOfSixteen)
  })

  it('has two bends where today lays one slanted piece between two ends that look at each other a third of a unit off one line', () => {
    const left = bare(box(0, 0, 100, 60))
    const right = bare(box(400, 0.3, 100, 60))
    const asked = connector([left, right], left, right, end(left, 'e'), end(right, 'w'))
    expect(orthogonalPath(asked.a, asked.b, OPTIONS, asked.obstacles)).toEqual([asked.a.point, asked.b.point])
    expect(bends(walked([left, right], asked)!, asked)).toBe(2)
  })
})
