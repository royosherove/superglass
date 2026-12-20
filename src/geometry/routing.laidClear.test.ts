import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import type { RoutedEdge } from './routeTypes'
import { ROUTE_METRICS, getRoutes, placesOfSharesLookedAt, sharesApart } from './routing'
import { bySearchAlone } from './testing/bySearchAlone'
import { makeDoc } from './testing/drawing'
import type { EdgeSpec, NodeSpec } from './testing/drawing'
import { routingOf } from './testing/routedOnce'
import type { Routing } from './testing/routedOnce'
import { changed, moved, routesAsText, withConnectors } from './testing/routesHeld'
import { seeded, throughFile } from './testing/sankeysByHand'
import { WAYS_OF_TWINS, apartOf, groupsOfTwins, isTwin, threeOfShapesThatOverlap, twinsBesideAWall, twinsOfShapesThatOverlap, twinsWithABoxInEveryLane } from './testing/twinsBesideAWall'
import { wallsAndRings } from './testing/wallsAndRings'

/**
 * A line is held clear as it is laid. On a level where a connector took the way of the walk (./wayRound.ts), a
 * right-angled line steps into the lane of its group, along its side or off another's line only to where it
 * stays out of every shape as it is drawn, with its corners rounded. With no such step it stays where it is
 * along its side and beside another's line. In the lane of its group it takes less than its whole lane only
 * where that lies apart from the others of the group, and else it is laid as on any other level: two connectors
 * between the same two shapes are not laid on one line. A way of the walk whose rounded corners would lie in a
 * shape is not taken: the route of the search stands.
 *
 * The rows hold seeded drawings of walls and rings (./testing/wallsAndRings.ts) with the walk against the same
 * drawings by the search alone, connector by connector, and count search steps: they read no clock. Of 120
 * drawings the rows take the sixteen in which a step into a lane would lay a line onto the face of a box, and
 * forty of the others.
 */

/** A row routes ten drawings twice over, or one drawing forty times. */
const LONG = 120_000

/** The seeds of the drawings: 120 from the first. */
const SEEDS = Array.from({ length: 120 }, (_, nth) => 1001 + nth)

/** Rings in which a line that stepped into its lane, along its side or off another's line would lie on the face of a box with a rounded corner inside it. */
const WITH_A_FACE_IN_A_LANE = [1003, 1013, 1023, 1029, 1031, 1033, 1035, 1043, 1055, 1067, 1069, 1071, 1079, 1083, 1091, 1103]

/** Forty of the other drawings, drawn by a seeded rule. */
function fortyOthers(): number[] {
  const others = SEEDS.filter((seed) => !WITH_A_FACE_IN_A_LANE.includes(seed))
  const random = seeded(40)
  const drawn = Array.from({ length: 40 }, () => others.splice(Math.floor(random() * others.length), 1)[0])
  return drawn.sort((p, q) => p - q)
}

/** The list in rows of `each`. */
const inRows = (seeds: readonly number[], each: number): number[][] => Array.from({ length: Math.ceil(seeds.length / each) }, (_, row) => seeds.slice(row * each, (row + 1) * each))

/**
 * What the walk changes on the drawings of a row. `through`: the routes through a shape by the search alone,
 * and with the walk. `steps`: the search steps on top of the search alone, for the walk and for holding the lines
 * clear. `stepped`: the lines that are clear either way and lie elsewhere with the same sides and as many
 * corners, and `furthest`: how far the furthest corner of one moved, to a tenth. `onAnother`: the connectors
 * that lie on the line of another (`onAnothersLine`), by the search alone and with the walk. `close`: the groups
 * of connectors between the same two shapes of which two run under three apart for thirty units or more, the
 * same two ways.
 */
interface WithTheWalk {
  through: [alone: number, walked: number]
  steps: number
  stepped: number
  furthest: number
  onAnother: [alone: number, walked: number]
  close: [alone: number, walked: number]
}

const WITH_THE_WALK: WithTheWalk[] = [
  // The sixteen. 1023: an end moves along its side to where no rounded corner lies in a box.
  { through: [63, 25], steps: 527_490, stepped: 10, furthest: 28, onAnother: [27, 50], close: [3, 11] },
  { through: [68, 38], steps: 587_282, stepped: 5, furthest: 28, onAnother: [12, 29], close: [0, 3] },
  // The forty others.
  { through: [35, 23], steps: 63_710, stepped: 2, furthest: 7, onAnother: [29, 33], close: [5, 5] },
  { through: [37, 31], steps: 45_298, stepped: 1, furthest: 14, onAnother: [56, 56], close: [2, 2] },
  { through: [24, 21], steps: 5_262, stepped: 0, furthest: 0, onAnother: [42, 44], close: [8, 9] },
  { through: [32, 28], steps: 46_214, stepped: 2, furthest: 14, onAnother: [52, 56], close: [4, 5] },
]

/** How far the furthest corner of the second route lies from the same corner of the first: null where the two differ in their sides or their count of corners. */
function stepBetween(alone: RoutedEdge, walked: RoutedEdge): number | null {
  if (alone.sourceSide !== walked.sourceSide || alone.targetSide !== walked.targetSide || alone.points.length !== walked.points.length) return null
  return Math.max(...alone.points.map((point, at) => Math.max(Math.abs(point.x - walked.points[at].x), Math.abs(point.z - walked.points[at].z))))
}

/** How many groups of connectors between the same two shapes have two that run under three apart for thirty units or more. */
function closeTwins(routing: Routing): number {
  return groupsOfTwins(routing.doc).filter((ids) => (apartOf(routing.routes, ids).least ?? Infinity) < 3).length
}

/** How many connectors have a straight piece that lies on a straight piece of another connector for thirty units or more: two lines drawn as one there. */
function onAnothersLine(routes: ReadonlyMap<ID, RoutedEdge>): number {
  const pieces = [...routes].flatMap(([of, route]) =>
    route.points.slice(1).flatMap((q, nth) => {
      const p = route.points[nth]
      const [alongX, alongZ] = [Math.abs(p.z - q.z) < 1e-6, Math.abs(p.x - q.x) < 1e-6]
      if (alongX === alongZ) return []
      return [alongX ? { of, alongX, at: p.z, from: Math.min(p.x, q.x), to: Math.max(p.x, q.x) } : { of, alongX, at: p.x, from: Math.min(p.z, q.z), to: Math.max(p.z, q.z) }]
    }),
  )
  const lying = pieces.filter((piece) => pieces.some((other) => other.of !== piece.of && other.alongX === piece.alongX && Math.abs(other.at - piece.at) < 0.5 && Math.min(piece.to, other.to) - Math.max(piece.from, other.from) >= 30))
  return new Set(lying.map((piece) => piece.of)).size
}

describe('seeded walls and rings with the walk, connector by connector against the search alone', () => {
  const rows = [...inRows(WITH_A_FACE_IN_A_LANE, 8), ...inRows(fortyOthers(), 10)].map((seeds, row) => ({ seeds, row, of: `${seeds.length} drawings from seed ${seeds[0]} to ${seeds[seeds.length - 1]}` }))

  it.each(rows)('$of: no line is newly inside a shape as drawn, no two between the same two shapes lie on one line, and a line that is clear either way keeps its sides and its corners or steps as far as this row says', ({ seeds, row }) => {
    const sum: WithTheWalk = { through: [0, 0], steps: 0, stepped: 0, furthest: 0, onAnother: [0, 0], close: [0, 0] }
    const newly: string[] = []
    const asOne: string[] = []
    const anotherWay: string[] = []
    for (const seed of seeds) {
      const alone = bySearchAlone(() => routingOf(wallsAndRings(seed)))
      const walked = routingOf(wallsAndRings(seed))
      sum.through[0] += alone.through.size
      sum.through[1] += walked.through.size
      sum.steps += walked.steps - alone.steps
      sum.onAnother[0] += onAnothersLine(alone.routes)
      sum.onAnother[1] += onAnothersLine(walked.routes)
      sum.close[0] += closeTwins(alone)
      sum.close[1] += closeTwins(walked)
      for (const ids of groupsOfTwins(walked.doc)) {
        const { asOne: same } = apartOf(walked.routes, ids)
        if (same.length > 0) asOne.push(`${seed} ${same.join('=')}`)
      }
      for (const [id, was] of alone.routes) {
        const now = walked.routes.get(id)!
        if (walked.through.has(id) && !alone.through.has(id)) newly.push(`${seed} ${id}`)
        if (walked.through.has(id) || alone.through.has(id) || JSON.stringify(was) === JSON.stringify(now)) continue
        const step = stepBetween(was, now)
        if (step === null) anotherWay.push(`${seed} ${id}`)
        else {
          sum.stepped++
          sum.furthest = Math.max(sum.furthest, Math.round(step * 10) / 10)
        }
      }
    }
    expect({ newly, anotherWay, asOne, ...sum }).toEqual({ newly: [], anotherWay: [], asOne: [], ...WITH_THE_WALK[row] })
  }, LONG)
})

describe('connectors between the same two shapes on a level where a connector took the way of the walk', () => {
  it('a ring inside a ring with five between two shapes: each of the five has a line of its own', () => {
    const { doc, routes } = routingOf(wallsAndRings(7107))
    const five = groupsOfTwins(doc).find((ids) => ids.includes('c0'))!
    expect(five).toHaveLength(5)
    expect(new Set(five.map((id) => JSON.stringify(routes.get(id)!.points))).size).toBe(5)
    expect(groupsOfTwins(doc).flatMap((ids) => apartOf(routes, ids).asOne)).toEqual([])
  })

  /** The seeds of the groups: fourteen for each count and each way. */
  const GROUPS = Array.from({ length: 14 }, (_, nth) => 2017 + nth)

  it.each(WAYS_OF_TWINS.map((way) => ({ way })))('seeded groups of two to six $way: no two lie on one line, and as many groups as this row says have two under three apart', ({ way }) => {
    const asOne: string[] = []
    const close: Record<number, number> = {}
    for (const count of [2, 3, 4, 5, 6]) {
      close[count] = 0
      for (const seed of GROUPS) {
        const { doc, routes } = routingOf(twinsBesideAWall(seed, count, way))
        const apart = apartOf(routes, Object.keys(doc.edges).filter(isTwin))
        if (apart.asOne.length > 0) asOne.push(`${count} of seed ${seed}: ${apart.asOne.join('=')}`)
        if ((apart.least ?? Infinity) < 3) close[count]++
      }
    }
    expect({ asOne, close }).toEqual({ asOne: [], close: CLOSE_GROUPS[way] })
  }, LONG)
})

/** Of fourteen seeded groups of each count: how many have two connectors that run under three apart for thirty units or more. */
const CLOSE_GROUPS = {
  straight: { 2: 0, 3: 0, 4: 0, 5: 1, 6: 0 },
  'round a box': { 2: 0, 3: 0, 4: 0, 5: 7, 6: 8 },
}

/**
 * The shares of every lane of a group by a walk of the whole group: every lane at a share against every place of
 * every other lane (its whole lane, the shares found apart for it before, and its lane at this share). What
 * `sharesApart` answers is held against it.
 */
function sharesByTheWholeGroup(count: number, spacing: number): number[][] {
  const half = (count - 1) / 2
  const least = (count === 2 ? 3 : ROUTE_METRICS.laneSpacing / 2) - 1e-6
  const place = (lane: number, share: number): number => (lane - half) * spacing * share
  const lanes = Array.from({ length: count }, (_, lane) => lane)
  const places = lanes.map((lane) => [place(lane, 1)])
  const found: number[][] = lanes.map(() => [])
  for (const share of [0.5, 0.25]) {
    const apart = lanes.filter((lane) => lanes.every((other) => other === lane || [...places[other], place(other, share)].every((theirs) => Math.abs(theirs - place(lane, share)) >= least)))
    for (const lane of apart) {
      places[lane].push(place(lane, share))
      found[lane].push(share)
    }
  }
  return found
}

/** The most places of other connectors that one asking looks at: six for the half, sixteen for the quarter. */
const PLACES_AN_ASKING = 22

describe('the lesser shares of a lane that lie apart from the others of the group', () => {
  it('are those that a walk of the whole group finds, for every lane of groups of two to forty-one at every spacing, and of seeded larger groups', () => {
    const edges = [3, 6, 7, 8, 12, 14].flatMap((edge) => [edge - 1e-6, edge, edge + 1e-6])
    const spacings = [...Array.from({ length: 281 }, (_, nth) => nth * 0.05), ...edges]
    const differ: string[] = []
    let [asked, most] = [0, 0]
    const hold = (count: number, spacing: number): void => {
      const walked = sharesByTheWholeGroup(count, spacing)
      for (let index = 0; index < count; index++) {
        asked++
        const before = placesOfSharesLookedAt()
        const found = sharesApart({ index, count }, spacing)
        most = Math.max(most, placesOfSharesLookedAt() - before)
        if (found.join() !== walked[index].join()) differ.push(`lane ${index} of ${count} at ${spacing}: ${found.join()} for ${walked[index].join()}`)
      }
    }
    for (let count = 2; count <= 41; count++) for (const spacing of spacings) hold(count, spacing)
    const random = seeded(2253)
    for (let group = 0; group < 60; group++) hold(42 + Math.floor(random() * 300), group % 4 === 0 ? ROUTE_METRICS.laneSpacing : group % 4 === 1 ? 12 + random() * 2 : random() * 14)
    expect(differ.slice(0, 5)).toEqual([])
    expect(asked).toBeGreaterThan(250_000)
    expect(most).toBeLessThanOrEqual(PLACES_AN_ASKING)
  })

  it('in a group of three or more half a lane lies apart only at the whole spacing, where the footprints of the two shapes overlap; a quarter never', () => {
    const whole = ROUTE_METRICS.laneSpacing
    expect([0, 1, 2].map((index) => sharesApart({ index, count: 3 }, whole))).toEqual([[0.5], [0.5], [0.5]])
    expect([0, 1, 2, 3, 4].map((index) => sharesApart({ index, count: 5 }, whole))).toEqual([[], [0.5], [0.5], [0.5], []])
    expect([0, 1, 2, 3].map((index) => sharesApart({ index, count: 4 }, whole))).toEqual([[], [0.5], [0.5], []])
    // Two shapes that stand apart leave a group of three or more at most four fifths of the spacing.
    for (const count of [3, 4, 5, 12]) for (let index = 0; index < count; index++) expect(sharesApart({ index, count }, whole * 0.8)).toEqual([])
    expect([0, 1].map((index) => sharesApart({ index, count: 2 }, 6))).toEqual([[0.5], [0.5]])
    expect([0, 1].map((index) => sharesApart({ index, count: 2 }, 12))).toEqual([[0.5, 0.25], [0.5, 0.25]])
  })

  it('three between two shapes whose footprints overlap: the one with a box in its whole lane lies half a lane from the middle one', () => {
    const leaves = (drawing: ArchDocument): number[] => {
      const routes = getRoutes(throughFile(drawing))
      return ['g0', 'g1', 'g2'].map((id) => Math.round(routes.get(id)!.points[0].x * 100) / 100)
    }
    const lane = ROUTE_METRICS.laneSpacing
    expect(leaves(threeOfShapesThatOverlap(false))).toEqual([-lane, 0, lane])
    expect(leaves(threeOfShapesThatOverlap(true))).toEqual([-lane / 2, 0, lane])
  })

  it.each([
    { count: 3000, drawing: 'two shapes that stand apart with a box in every lane', make: twinsWithABoxInEveryLane },
    { count: 1200, drawing: 'two shapes whose footprints overlap', make: twinsOfShapesThatOverlap },
  ])('$count connectors between $drawing: an asking looks at a few places however large the group is', ({ count, make }) => {
    const places = (routing: () => void): number => {
      const before = placesOfSharesLookedAt()
      routing()
      return placesOfSharesLookedAt() - before
    }
    const doc = throughFile(make(count))
    const opening = places(() => getRoutes(doc))
    const grown = { ...doc, nodes: { ...doc.nodes, A: { ...doc.nodes.A, size: { ...doc.nodes.A.size, depth: doc.nodes.A.size.depth + 6 } } } }
    const edit = places(() => getRoutes(grown))
    // The asking is reached, and the whole group looks at no more places than one asking a connector may.
    expect(opening).toBeGreaterThan(0)
    expect(edit).toBeGreaterThan(0)
    expect(Math.max(opening, edit)).toBeLessThanOrEqual(count * PLACES_AN_ASKING)
  }, LONG)
})

describe('lines alone between their two shapes, moved along a side, while the only line that took the walk goes and comes back', () => {
  /** A wall with one line that goes round it, and a shape A with two to four lines to shapes round it, some of them on the upper layer; small boxes are strewn where the corners of those lines fall. */
  function starBesideAWall(seed: number): ArchDocument {
    const random = seeded(seed * 61 + 5)
    const whole = (most: number): number => Math.floor(random() * most)
    const shapes: NodeSpec[] = []
    const box = (id: string, label: string, x: number, z: number, width: number, depth: number, layer = 0): void => {
      shapes.push({ id, kind: 'roundedBox', label, x, z, size: { width, depth }, layer })
    }
    for (let nth = 0; nth < 40; nth++) box(`w${nth}`, '', 300, (nth - 20) * 60 + 30, 60, 60)
    box('p0', 'p0', 0, -40, 100, 50)
    box('q0', 'q0', 600, -40, 100, 50)
    box('A', 'A', 1100, 0, 100, 60)
    const lines = 2 + whole(3)
    const connectors: EdgeSpec[] = [{ id: 'walk', source: 'p0', target: 'q0' }]
    for (let nth = 0; nth < lines; nth++) {
      const east = whole(4) > 0
      const x = 1100 + (east ? 1 : -1) * (220 + whole(4) * 40)
      const z = (whole(9) - 4) * 55
      box(`T${nth}`, `T${nth}`, x, z, 90, 50, whole(5) === 0 ? 1 : 0)
      connectors.push(whole(3) === 0 ? { id: `s${nth}`, source: `T${nth}`, target: 'A' } : { id: `s${nth}`, source: 'A', target: `T${nth}` })
      if (whole(6) === 0) connectors.push({ id: `d${nth}`, source: 'A', target: `T${nth}` })
    }
    const strewn = 3 + whole(8)
    for (let nth = 0; nth < strewn; nth++) {
      const side = 8 + whole(3) * 6
      const east = whole(4) > 0
      const x = 1100 + (east ? 1 : -1) * (58 + side / 2 + whole(150))
      box(`n${nth}`, '', x, whole(320) - 160, side, side)
    }
    return makeDoc(shapes, connectors, 2)
  }

  const withoutConnector = (doc: ArchDocument, gone: ID): ArchDocument => withConnectors(doc, (id) => id !== gone)

  it.each([117, 245])('seed %i: after each going and coming, with a small box near a corner too, every route is the route of the drawing read from a file', (seed) => {
    const random = seeded(seed * 23 + 7)
    const whole = (most: number): number => Math.floor(random() * most)
    const doc = throughFile(starBesideAWall(seed))
    const first = getRoutes(doc)
    const fresh = (next: ArchDocument, what: string): void => expect(routesAsText(next), what).toEqual(routesAsText(throughFile(next)))
    const flip = (from: ArchDocument, to: ArchDocument, what: string): void => {
      getRoutes(from)
      getRoutes(to)
      fresh(to, what)
    }
    const without = withoutConnector(doc, 'walk')
    flip(doc, without, 'the line round the wall goes')
    flip(without, doc, 'it is back')
    const open: ArchDocument = { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([id]) => !['w18', 'w19', 'w20'].includes(id))) }
    flip(doc, open, 'the wall opens')
    flip(open, doc, 'the wall is closed')
    const again: ArchDocument = { ...without, edges: { ...without.edges, walk2: { ...doc.edges.walk, id: 'walk2' } } }
    flip(without, again, 'another line round the wall comes')
    flip(again, without, 'it goes')
    // A small box comes near a corner of a line of the star, steps a unit three times, and the line round the wall goes beside it.
    const bent = Object.keys(doc.edges).filter((id) => id !== 'walk' && (first.get(id)?.points.length ?? 0) > 2)
    expect(bent.length).toBeGreaterThan(0)
    const points = first.get(bent[whole(bent.length)])!.points
    const corner = points[1 + whole(points.length - 2)]
    const side = 6 + whole(3) * 6
    const offs = [0.5, 1, 2, 3, 3.4, 5, 8, 11, 12, 13]
    const [east, south] = [whole(2) ? 1 : -1, whole(2) ? 1 : -1]
    const like = doc.nodes.A
    const x = corner.x + east * (offs[whole(offs.length)] + side / 2)
    const z = corner.z + south * (offs[whole(offs.length)] + side / 2)
    let near: ArchDocument = { ...doc, nodes: { ...doc.nodes, near: { ...like, id: 'near', label: '', size: { ...like.size, width: side, depth: side }, position: { ...like.position, x, z } } } }
    getRoutes(doc)
    getRoutes(near)
    fresh(near, 'a box comes near a corner')
    for (let step = 1; step <= 3; step++) {
      const box = near.nodes.near
      const by = { x: whole(3) - 1, z: whole(3) - 1 }
      near = { ...near, nodes: { ...near.nodes, near: { ...box, position: { ...box.position, x: box.position.x + by.x, z: box.position.z + by.z } } } }
      getRoutes(near)
      fresh(near, `the box steps a unit, ${step}`)
    }
    const gone = withoutConnector(near, 'walk')
    flip(near, gone, 'the line round the wall goes beside the box')
    flip(gone, near, 'it is back beside the box')
  }, LONG)
})

describe('seeded walls and rings while shapes and connectors come, go and move', () => {
  /** One seeded edit: a box or an end moves, a box goes or comes, a connector changes its looks, goes or gets a twin; `earlier` are the documents before it, for an undo. */
  function seededEdit(doc: ArchDocument, earlier: readonly ArchDocument[], random: () => number): ArchDocument {
    const whole = (most: number): number => Math.floor(random() * most)
    const of = <T>(list: readonly T[]): T => list[whole(list.length)]
    const shapes = Object.keys(doc.nodes)
    const boxes = shapes.filter((id) => id.startsWith('w') || id.startsWith('v'))
    const ends = shapes.filter((id) => !boxes.includes(id))
    const connectors = Object.keys(doc.edges)
    const aside = (id: string, unit: number): ArchDocument => moved(doc, id, { x: doc.nodes[id].position.x + (whole(5) - 2) * unit, z: doc.nodes[id].position.z + (whole(5) - 2) * unit })
    const pick = random()
    // A box steps by less than a lane or by more: a line on its face is inside it, or free of it.
    if (pick < 0.25 && boxes.length > 0) return aside(of(boxes), of([2, 7, 14, 60]))
    if (pick < 0.35 && boxes.length > 0) {
      const gone = of(boxes)
      return { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([id]) => id !== gone)) }
    }
    if (pick < 0.45 && boxes.length > 0) {
      const like = doc.nodes[of(boxes)]
      const id = `w-new${earlier.length}`
      return { ...doc, nodes: { ...doc.nodes, [id]: { ...like, id, label: id, position: { x: like.position.x + (whole(7) - 3) * 30, z: like.position.z + (whole(7) - 3) * 30 } } } }
    }
    if (pick < 0.6) return aside(of(ends), of([7, 14, 40]))
    if (pick < 0.7 && connectors.length > 0) return changed(doc, of(connectors), (edge) => ({ ...edge, style: { ...edge.style, width: 1 + whole(5) } }))
    // A connector goes or gets a twin: the lanes between its two shapes are shared anew.
    if (pick < 0.8 && connectors.length > 1) {
      const gone = of(connectors)
      return withConnectors(doc, (id) => id !== gone)
    }
    if (pick < 0.9 && connectors.length > 0) {
      const id = `twin${earlier.length}`
      return { ...doc, edges: { ...doc.edges, [id]: { ...doc.edges[of(connectors)], id } } }
    }
    return of(earlier)
  }

  // A ring inside a ring and three rings with a gate, where lines take the way of the walk, and a wall of unlike boxes.
  it.each([1019, 1061, 1045, 1057, 1008])('seed %i: after each of twenty seeded edits every route is the route of the drawing read from a file', (seed) => {
    const random = seeded(seed)
    const docs = [throughFile(wallsAndRings(seed))]
    getRoutes(docs[0])
    for (let edit = 1; edit <= 20; edit++) {
      const doc = seededEdit(docs[docs.length - 1], docs, random)
      expect(routesAsText(doc), `edit ${edit}`).toEqual(routesAsText(throughFile(doc)))
      docs.push(doc)
    }
  }, LONG)
})
