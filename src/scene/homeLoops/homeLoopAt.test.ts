import { describe, expect, it } from 'vitest'
import { layoutHomeLoops, ringPoint } from '../../geometry/homeLoopLayout'
import { drawingOf, passing } from '../../geometry/testing/homeLoops'
import type { Placed } from '../../geometry/testing/homeLoops'
import { createNode } from '../../model/defaults'
import { pointInFootprint } from '../../model/geometry'
import type { ArchDocument, Vec3 } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { countingMap } from '../../testing/countingMap'
import { standAsArch } from './arched'
import { homeLoopAt } from './homeLoopAt'
import type { LineOfSight } from './homeLoopAt'
import { createHomeLoopSheaves, loopsToDraw, PIECE_NUMBERS } from './sheaves'
import type { HomeLoopSheaves, LoopSheaf } from './sheaves'

// These rows hold the 3D drawing as it is with the way back chosen as the arch.
standAsArch('wayBack')

/** Which drawn loop the pointer's line of sight passes, asked of the arrays that draw the loops: no mesh, no camera. */

/** The loops of a diagram as the flat view draws them, or with their arches as the 3D view does. */
function drawnOf(doc: ArchDocument, arched = false): HomeLoopSheaves {
  const drawn = createHomeLoopSheaves()
  drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), 12, arched))
  return drawn
}

const all = () => true

/**
 * The loop that each line of sight finds, and for how many loops the drawn line was asked for to find it: every
 * other loop was passed by before a piece of its line was measured.
 */
function foundBy(drawn: HomeLoopSheaves, sights: LineOfSight[]): { found: (string | undefined)[]; measured: number[] } {
  let asks = 0
  const counted = { sheaves: drawn.sheaves, standing: countingMap(drawn.standing, (loops) => void (asks += loops)) }
  const measured: number[] = []
  const found = sights.map((sight) => {
    asks = 0
    const id = homeLoopAt(counted, sight, all)?.id
    measured.push(asks)
    return id
  })
  return { found, measured }
}
/** The pointer straight over this place, as the flat view looks, with this reach. */
const over = (x: number, z: number, reach = 7): LineOfSight => ({ ray: { origin: { x, y: 10_000, z }, direction: { x: 0, y: -1, z: 0 } }, reach: () => reach })

const SLANT = { x: 0.48, y: -0.6, z: -0.64 }
/** A line of sight that runs this way through a point, from 3,000 before it, with this reach. */
function through(point: Vec3, reach: number | ((at: Vec3) => number) = 7, direction: Vec3 = SLANT): LineOfSight {
  const origin = { x: point.x - 3000 * direction.x, y: point.y - 3000 * direction.y, z: point.z - 3000 * direction.z }
  return { ray: { origin, direction }, reach: typeof reach === 'number' ? () => reach : reach }
}

/** The pieces of a loop's drawn line, each by its two ends. */
function piecesOf(drawn: HomeLoopSheaves, id: string): [Vec3, Vec3][] {
  const { firstPiece, pieces } = drawn.standing.get(id) as { firstPiece: number; pieces: number }
  const { points } = sheafOf(drawn, id)
  const end = (at: number): Vec3 => ({ x: points[at], y: points[at + 1], z: points[at + 2] })
  return Array.from({ length: pieces }, (_, piece) => [end((firstPiece + piece) * PIECE_NUMBERS), end((firstPiece + piece) * PIECE_NUMBERS + 3)])
}

/** The middle of the highest piece of a loop's arch, and a place of its dashed line on the floor: the middle of its middle piece, where the curve runs along the line between its two shapes. */
function onArch(drawn: HomeLoopSheaves, id: string): { apex: Vec3; floor: Vec3 } {
  const middle = ([from, to]: [Vec3, Vec3]): Vec3 => ({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 })
  const middles = piecesOf(drawn, id).map(middle)
  const { shadows } = sheafOf(drawn, id)
  const stands = drawn.standing.get(id) as { firstShadow: number; shadows: number }
  const first = (stands.firstShadow + Math.floor(stands.shadows / 2)) * PIECE_NUMBERS
  const along = (at: number): number => (shadows[first + at] + shadows[first + 3 + at]) / 2
  return { apex: middles.reduce((highest, one) => (one.y > highest.y ? one : highest)), floor: { x: along(0), y: along(1), z: along(2) } }
}

const sheafOf = (drawn: HomeLoopSheaves, id: string): LoopSheaf => drawn.sheaves.get(drawn.standing.get(id)?.sheaf ?? '') as LoopSheaf

/** Where a piece of a loop's drawn line begins: the piece at this share of its pieces. */
function onLine(drawn: HomeLoopSheaves, id: string, share: number): { x: number; z: number } {
  const { firstPiece, pieces } = drawn.standing.get(id) as { firstPiece: number; pieces: number }
  const first = (firstPiece + Math.floor(pieces * share)) * PIECE_NUMBERS
  const { points } = sheafOf(drawn, id)
  return { x: points[first], z: points[first + 2] }
}

/** A home with an end to its east and a second end further east: the second loop lies round the first. */
const nested = (): ArchDocument =>
  drawingOf(
    [
      { id: 'home', x: 0, z: 0 },
      { id: 'near', x: 500, z: 0 },
      { id: 'far', x: 1000, z: 0 },
    ],
    [
      ['home', 'near'],
      ['home', 'far'],
    ],
  )

describe('the loop under a point', () => {
  it('the loop under a point is the nearest drawn line within reach, and none beyond it', () => {
    const drawn = drawnOf(nested())
    const near = onLine(drawn, 'home>near', 0.25)
    const far = onLine(drawn, 'home>far', 0.25)
    expect(homeLoopAt(drawn, over(near.x, near.z), all)?.id).toBe('home>near')
    expect(homeLoopAt(drawn, over(far.x, far.z), all)?.id).toBe('home>far')
    // Both lines are in a wide reach: the nearer one answers, from either side of the middle between them.
    const between = (share: number) => over(near.x + (far.x - near.x) * share, near.z + (far.z - near.z) * share, 2000)
    expect(homeLoopAt(drawn, between(0.3), all)?.id).toBe('home>near')
    expect(homeLoopAt(drawn, between(0.7), all)?.id).toBe('home>far')
    // The answer names the piece of the line that passes nearest, as it is drawn.
    const found = homeLoopAt(drawn, over(near.x, near.z), all)
    expect(found?.piece.some((end) => Math.hypot(end.x - near.x, end.z - near.z) < 1e-3)).toBe(true)
    // North of the outer loop, a little off its line: found within the reach and not a step beyond it.
    const top = { x: 500, z: Math.min(...[0.2, 0.25, 0.3].map((share) => onLine(drawn, 'home>far', share).z)) }
    const north = sheafOf(drawn, 'home>far').travelled[0].laid
    const edge = ringPoint(north, 1.5 * Math.PI)
    expect(Math.abs(edge.z - top.z)).toBeLessThan(2)
    expect(homeLoopAt(drawn, over(edge.x, edge.z - 6), all)?.id).toBe('home>far')
    expect(homeLoopAt(drawn, over(edge.x, edge.z - 8.5), all)).toBeNull()
  })

  it('at an even distance the loop that lies over answers: the later depth slot', () => {
    const twins = drawingOf(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 400, z: 0 },
        { id: 'c', x: 0, z: 600 },
        { id: 'd', x: 400, z: 600 },
      ],
      [
        ['a', 'b'],
        ['c', 'd'],
      ],
    )
    const drawn = drawnOf(twins)
    expect(homeLoopAt(drawn, over(200, 300, 2000), all)?.id).toBe('c>d')
    expect(homeLoopAt(drawn, over(200, 299, 2000), all)?.id).toBe('a>b')
  })

  it('under a shape, in the gap at a name and on a faint layer there is no loop to find', () => {
    // The home is a shape of the house, with its name under it, and the end lies south of it: the line runs down through the room of the name.
    const doc = drawingOf(
      [
        { id: 'home', x: 0, z: 0 },
        { id: 'south', x: 150, z: 400 },
      ],
      [['home', 'south']],
    )
    doc.nodes.home = createNode({ id: 'home', layerId: doc.layers[0].id, concept: 'ephemeral-agent', x: 0, z: 0, label: 'Coding agent' })
    const drawn = drawnOf(doc)
    const { laid, shown } = sheafOf(drawn, 'home>south').travelled[0]
    const fine = Array.from({ length: 2000 }, (_, at) => Math.PI * (1 + (2 * at) / 2000))
    const drawnAt = (a: number) => shown.some((span) => span.from + 0.02 <= a && a <= span.to - 0.02)
    const hiddenAt = (a: number) => !shown.some((span) => span.from - 0.02 <= a && a <= span.to + 0.02)
    const underShape = (a: number) => ['home', 'south'].some((id) => pointInFootprint(doc.nodes[id], ringPoint(laid, a)))
    const ask = (a: number) => homeLoopAt(drawn, over(ringPoint(laid, a).x, ringPoint(laid, a).z, 1), all)

    const under = fine.filter((a) => hiddenAt(a) && underShape(a))
    const inGap = fine.filter((a) => hiddenAt(a) && !underShape(a))
    expect(under.length).toBeGreaterThan(0)
    expect(inGap.length).toBeGreaterThan(0)
    for (const a of [...under, ...inGap]) expect(ask(a)).toBeNull()
    for (const a of fine.filter(drawnAt)) expect(ask(a)?.id).toBe('home>south')

    // A loop that does not react (a faint layer, a layer that is locked with the other) is passed by, and the next line in reach answers.
    const two = drawnOf(nested())
    const near = onLine(two, 'home>near', 0.25)
    expect(homeLoopAt(two, over(near.x, near.z), () => false)).toBeNull()
    expect(homeLoopAt(two, over(near.x, near.z, 2000), (id) => id !== 'home>near')?.id).toBe('home>far')
  })

  it('the loop under a point is found among 2,000 loops at one shape by measuring the lines of 50 of them at the most', () => {
    const shapes: Placed[] = [{ id: 'home', x: 0, z: 0 }]
    for (let at = 0; at < LIMITS.loops; at++) {
      const reach = 500 + 190 * Math.sqrt(at)
      shapes.push({ id: `e${at}`, x: Math.round(Math.cos(at * 2.399963) * reach), z: Math.round(Math.sin(at * 2.399963) * reach) })
    }
    const drawn = drawnOf(drawingOf(shapes, shapes.slice(1).map(({ id }) => ['home', id] as const)))
    expect(drawn.standing.size).toBe(LIMITS.loops)
    const asked = Array.from({ length: 12 }, (_, run) => `home>e${150 * run + 7}`)
    const places = asked.map((id) => onLine(drawn, id, 0.3))
    const { found, measured } = foundBy(drawn, places.map((place) => over(place.x, place.z)))
    // Each place is on the line of the loop it was read from: that loop, or one that crosses it there, answers.
    expect(found.every((id) => id !== undefined)).toBe(true)
    expect(found.filter((id, run) => id === asked[run]).length).toBeGreaterThanOrEqual(9)
    expect(Math.max(...measured)).toBeLessThanOrEqual(50)
  })
})

describe('the loop that a slanted line of sight passes, as the 3D view draws it with the way back chosen as its arch', () => {
  const pair = (): ArchDocument =>
    drawingOf(
      [
        { id: 'home', x: 0, z: 0 },
        { id: 'end', x: 500, z: 0 },
      ],
      [['home', 'end']],
    )

  it('a loop is found on its arch and on its dashed line on the floor, within the reach, and not on the floor beside them', () => {
    const drawn = drawnOf(pair(), true)
    const { apex, floor } = onArch(drawn, 'home>end')
    expect(apex.y).toBeGreaterThan(floor.y + 60)
    const onTheArch = homeLoopAt(drawn, through(apex), all)
    expect(onTheArch?.id).toBe('home>end')
    // The answer names the piece of the arch, where it stands.
    expect(onTheArch?.piece.every((end) => end.y > floor.y + 60)).toBe(true)
    const onTheFloor = homeLoopAt(drawn, through(floor), all)
    expect(onTheFloor?.id).toBe('home>end')
    // The answer names the piece of the dashed line, where it lies.
    expect(onTheFloor?.piece.every((end) => end.y === floor.y)).toBe(true)
    // About its middle the dashed curve runs east to west: a sight line that passes beside it is found within the reach and not beyond.
    const south = { x: 0, y: -0.6, z: -0.8 }
    const off = (by: number): Vec3 => ({ x: floor.x, y: floor.y + by / 0.8, z: floor.z })
    expect(homeLoopAt(drawn, through(off(6), 7, south), all)?.id).toBe('home>end')
    expect(homeLoopAt(drawn, through(off(8.5), 7, south), all)).toBeNull()
    // The arch runs east to west at its top: a sight line that passes over it is found within the reach and not beyond.
    const steep = { x: 0, y: -0.8, z: -0.6 }
    const up = (by: number): Vec3 => ({ x: apex.x, y: apex.y + by / 0.6, z: apex.z })
    expect(homeLoopAt(drawn, through(up(6), 7, steep), all)?.id).toBe('home>end')
    expect(homeLoopAt(drawn, through(up(8.5), 7, steep), all)).toBeNull()
    // The curve lies where the flat view draws the way out, far to one side of the line between the two feet of the arch.
    const wayOut = ringPoint(layoutHomeLoops(pair()).get('home>end')!, 1.5 * Math.PI)
    expect(Math.hypot(wayOut.x - floor.x, wayOut.z - floor.z)).toBeLessThan(10)
    expect(Math.abs(floor.z - apex.z)).toBeGreaterThan(50)
    // On the floor between the curve and that line nothing of the loop is drawn: seen at a slant that comes over the curve and passes no arch, and straight down.
    const between = { x: floor.x, y: floor.y, z: (floor.z + apex.z) / 2 }
    expect(homeLoopAt(drawn, through(between, 7, { x: 0, y: -0.6, z: 0.8 * Math.sign(apex.z - floor.z) }), all)).toBeNull()
    expect(homeLoopAt(drawn, over(between.x, between.z), all)).toBeNull()
    // Straight down onto the line between the two feet the arch over it answers.
    expect(homeLoopAt(drawn, over(apex.x, apex.z), all)?.id).toBe('home>end')
    expect(homeLoopAt(drawn, through(apex), () => false)).toBeNull()
  })

  it('a loop is found on every piece of its upright arch, at its middle too, and not beside it', () => {
    for (const apart of [500, 2000]) {
      const doc = drawingOf(
        [
          { id: 'home', x: 0, z: 0 },
          { id: 'end', x: apart, z: 0 },
        ],
        [['home', 'end']],
      )
      const drawn = drawnOf(doc, true)
      const { apex, floor } = onArch(drawn, 'home>end')
      const middle = ([from, to]: [Vec3, Vec3]): Vec3 => ({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 })
      const arch = piecesOf(drawn, 'home>end').filter(([from, to]) => from.y > floor.y || to.y > floor.y)
      expect(arch.length).toBeGreaterThan(8)
      // On each piece, by a slanted sight and by one straight down.
      for (const piece of arch) {
        expect(homeLoopAt(drawn, through(middle(piece)), all)?.id).toBe('home>end')
        expect(homeLoopAt(drawn, over(middle(piece).x, middle(piece).z), all)?.id).toBe('home>end')
      }
      // Its middle stands far inside the ring of the loop, over the line between its two feet.
      expect(homeLoopAt(drawn, through(apex), all)?.id).toBe('home>end')
      expect(apex.z).toBeCloseTo(arch[0][0].z, 3)
      expect(arch.at(-1)![1].z).toBeCloseTo(arch[0][0].z, 3)
      // Beside the arch, further off than the reach, nothing answers: at its height, and straight down.
      expect(homeLoopAt(drawn, through({ ...apex, z: apex.z + 12 }, 7, { x: 0, y: -1, z: 0 }), all)).toBeNull()
      expect(homeLoopAt(drawn, through({ ...apex, y: apex.y + 12 }, 7, { x: 0, y: -0.6, z: -0.8 }), all)).toBeNull()
      // Nor where the way back lies in the flat view: nothing of the loop is drawn there or over it.
      const flat = ringPoint(layoutHomeLoops(doc).get('home>end')!, 2.5 * Math.PI)
      expect(Math.abs(flat.z - apex.z)).toBeGreaterThan(50)
      expect(homeLoopAt(drawn, over(flat.x, flat.z), all)).toBeNull()
      expect(homeLoopAt(drawn, through({ x: flat.x, y: apex.y, z: flat.z }), all)).toBeNull()
    }
  })

  it('of two loops in reach the one that passes nearer in pixels answers, and of two that are even the one nearer to the eye', () => {
    const storeys = drawingOf(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 500, z: 0 },
        { id: 'c', x: 0, z: 900, layer: 'upper' },
        { id: 'd', x: 500, z: 900, layer: 'upper' },
      ],
      [
        ['a', 'b'],
        ['c', 'd'],
      ],
    )
    const drawn = drawnOf(storeys, true)
    const [lower, upper] = [onArch(drawn, 'a>b').floor, onArch(drawn, 'c>d').floor]
    expect(upper.y).toBeGreaterThan(lower.y + 100)
    const length = Math.hypot(upper.x - lower.x, upper.y - lower.y, upper.z - lower.z)
    const down = { x: (lower.x - upper.x) / length, y: (lower.y - upper.y) / length, z: (lower.z - upper.z) / length }
    const back = { x: -down.x, y: -down.y, z: -down.z }
    // One line of sight through a place on each line: both are passed at no distance, and the one that is met first answers.
    expect(homeLoopAt(drawn, through(upper, 7, down), all)?.id).toBe('c>d')
    expect(homeLoopAt(drawn, through(lower, 7, back), all)?.id).toBe('a>b')
    // A sight line 10 beside the lower line, with both in a wide reach: the lower one is nearer.
    const beside = { x: lower.x, y: lower.y + 10 / 0.8, z: lower.z }
    const south = { x: 0, y: -0.6, z: -0.8 }
    expect(homeLoopAt(drawn, through(beside, 5000, south), all)?.id).toBe('a>b')
    // Where a pixel is worth far more on the upper storey, the upper line is nearer as it is seen.
    const worth = (at: Vec3) => (at.y > (lower.y + upper.y) / 2 ? 1e7 : 20)
    expect(homeLoopAt(drawn, through(beside, worth, south), all)?.id).toBe('c>d')
  })

  it('the loop on a slanted line of sight is found among 2,000 arched loops at one shape by measuring the lines of under half of them', () => {
    const shapes: Placed[] = [{ id: 'home', x: 0, z: 0 }]
    for (let at = 0; at < LIMITS.loops; at++) {
      const reach = 500 + 190 * Math.sqrt(at)
      shapes.push({ id: `e${at}`, x: Math.round(Math.cos(at * 2.399963) * reach), z: Math.round(Math.sin(at * 2.399963) * reach) })
    }
    const drawn = drawnOf(drawingOf(shapes, shapes.slice(1).map(({ id }) => ['home', id] as const)), true)
    expect(drawn.standing.size).toBe(LIMITS.loops)
    const asked = Array.from({ length: 12 }, (_, run) => `home>e${150 * run + 7}`)
    const sights = asked.map((id) => through(onArch(drawn, id).apex))
    const { found, measured } = foundBy(drawn, sights)
    // Each line of sight runs through the arch of the loop it was read from: that loop, or one that it passes nearer to the eye, answers.
    expect(found.every((id) => id !== undefined)).toBe(true)
    expect(found.filter((id, run) => id === asked[run]).length).toBeGreaterThanOrEqual(9)
    expect(Math.max(...measured)).toBeLessThan(LIMITS.loops / 2)
  })
})

describe('a loop that passes a third shape, under a point', () => {
  /** Two boxes 560 apart with a loop that passes one box on its trip out and one on its trip back, each 120 off its ellipse. */
  const bent = (): ArchDocument => {
    const off = 0.58 * 244 + 120
    const doc = drawingOf([{ id: 'home', x: 0, z: 0 }, { id: 'end', x: 560, z: 0 }, { id: 't', x: 280, z: -off }, { id: 'v', x: 280, z: off }], [['home', 'end']])
    return passing(passing(doc, 'home>end', 'home', ['t']), 'home>end', 'end', ['v'])
  }
  /** The pieces of the dashed line of a loop, each by its two ends. */
  function dashedOf(drawn: HomeLoopSheaves, id: string): [Vec3, Vec3][] {
    const { firstShadow, shadows } = drawn.standing.get(id) as { firstShadow: number; shadows: number }
    const points = sheafOf(drawn, id).shadows
    const end = (at: number): Vec3 => ({ x: points[at], y: points[at + 1], z: points[at + 2] })
    return Array.from({ length: shadows }, (_, piece) => [end((firstShadow + piece) * PIECE_NUMBERS), end((firstShadow + piece) * PIECE_NUMBERS + 3)])
  }
  /** How far a place is, seen from above, from a piece. */
  const fromAbove = ({ x, z }: { x: number; z: number }, [from, to]: [Vec3, Vec3]): number => {
    const [runX, runZ] = [to.x - from.x, to.z - from.z]
    const length = runX * runX + runZ * runZ
    const share = length > 0 ? Math.max(0, Math.min(1, ((x - from.x) * runX + (z - from.z) * runZ) / length)) : 0
    return Math.hypot(x - from.x - runX * share, z - from.z - runZ * share)
  }

  it('a sight straight down and a slanted sight on every drawn piece find the loop, in the flat view and in the 3D view on its arch and on its dashed line; a sight straight down 3 beyond the reach of every piece finds none', () => {
    for (const arched of [false, true]) {
      const drawn = drawnOf(bent(), arched)
      const pieces = [...piecesOf(drawn, 'home>end'), ...(arched ? dashedOf(drawn, 'home>end') : [])]
      expect(pieces.length).toBeGreaterThan(50)
      // Some of the line lies further from the ellipse of the loop than a pointer reaches.
      const plain = layoutHomeLoops(drawingOf([{ id: 'home', x: 0, z: 0 }, { id: 'end', x: 560, z: 0 }], [['home', 'end']])).get('home>end')!
      const ellipse = Array.from({ length: 400 }, (_, at) => ringPoint(plain, Math.PI + (Math.PI * at) / 200))
      const farOff = pieces.filter(([from]) => from.y < 10 && Math.min(...ellipse.map(({ x, z }) => Math.hypot(from.x - x, from.z - z))) > 60)
      expect(farOff.length).toBeGreaterThan(10)
      let beyond = 0
      for (const [from, to] of pieces) {
        const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 }
        expect(homeLoopAt(drawn, over(middle.x, middle.z), all)?.id).toBe('home>end')
        expect(homeLoopAt(drawn, through(middle), all)?.id).toBe('home>end')
        // Beside the piece, 3 further than the pointer reaches: found there only where another piece is in reach.
        const length = Math.hypot(to.x - from.x, to.z - from.z)
        if (length < 1) continue
        for (const side of [-1, 1]) {
          const beside = { x: middle.x + (side * 10 * (to.z - from.z)) / length, z: middle.z - (side * 10 * (to.x - from.x)) / length }
          if (pieces.some((piece) => fromAbove(beside, piece) < 10 - 1e-6)) continue
          beyond++
          expect(homeLoopAt(drawn, over(beside.x, beside.z), all)).toBeNull()
        }
      }
      expect(beyond).toBeGreaterThan(pieces.length)
    }
  })

  it('in the 3D view the solid line of that loop is two hops with one gap, at the shape that the standing trip passes: a sight straight down on the highest point of either hop finds the loop, and one on the middle of the top of that shape finds none: with either trip as the arch', () => {
    try {
      for (const trip of ['wayOut', 'wayBack'] as const) {
        standAsArch(trip)
        const doc = bent()
        const drawn = drawnOf(doc, true)
        const pieces = piecesOf(drawn, 'home>end')
        const gaps = pieces.flatMap(([from], at) => (at > 0 && (from.x !== pieces[at - 1][1].x || from.y !== pieces[at - 1][1].y || from.z !== pieces[at - 1][1].z) ? [at] : []))
        expect(gaps).toHaveLength(1)
        const passed = doc.nodes[trip === 'wayOut' ? 't' : 'v']
        const [lands, leaves] = [pieces[gaps[0] - 1][1], pieces[gaps[0]][0]]
        expect(pointInFootprint(passed, { x: (lands.x + leaves.x) / 2, z: (lands.z + leaves.z) / 2 })).toBe(true)
        for (const hop of [pieces.slice(0, gaps[0]), pieces.slice(gaps[0])]) {
          const apex = hop.map(([from]) => from).reduce((best, point) => (point.y > best.y ? point : best))
          expect(apex.y).toBeGreaterThan(60)
          expect(homeLoopAt(drawn, over(apex.x, apex.z), all)?.id).toBe('home>end')
        }
        expect(homeLoopAt(drawn, over(passed.position.x, passed.position.z), all)).toBeNull()
      }
    } finally {
      standAsArch('wayBack')
    }
  })
})
