import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { searchSteps } from './path'
import { dragOfShapes, getRoutes, routeToPoint } from './routing'
import { bySearchAlone } from './testing/bySearchAlone'
import { makeDoc as drawingOf } from './testing/drawing'
import type { EdgeSpec as ConnectorSpec, NodeSpec as ShapeSpec } from './testing/drawing'
import { lengthInside } from './testing/insideShape'
import { changed, moved, movedTogether, routesAsText, stepsToRoute, withConnectors } from './testing/routesHeld'
import { seeded, throughFile } from './testing/sankeysByHand'

/**
 * A right-angled connector whose two ends are automatic asks the walk (./wayRound.ts) which way round, once, where
 * the search ends with sides that leave it through a shape. A clear way of the walk is taken with its sides;
 * with none, the route is what the search alone gives. No other connector asks.
 *
 * What was worked out so is kept like any other route: through a change of looks, a second connector between
 * the same two shapes and a spread of the layers. The walk asked about every shape of its list: where one of
 * them comes, goes or changes, the walk is asked again, and the search only where the walk answers otherwise.
 * The route is then the route of the drawing read from a file.
 *
 * The rows count search steps (`searchSteps` of ./path.ts) and read no clock.
 */

const SIDE = 60
const SHAPE = { width: 100, depth: SIDE }

/** The ids of the two shapes on either side of the wall, of the connector between them, and of a box of the wall. */
const [A, B, LINE] = ['a', 'b', 'line']
const boxOf = (index: number): ID => `w${index}`
const isOfWall = (id: ID): boolean => id.startsWith('w')

const shapeAt = (id: ID, x: number, z: number, layer: number): ShapeSpec => ({ id, kind: 'roundedBox', label: id, x, z, size: SHAPE, layer })

/** How many boxes the wall has: more than a search goes round before it gives up. */
const BOXES = 32

/**
 * Two shapes with a wall of boxes between them, edge to edge from north to south, and one connector from the one
 * to the other: both ends automatic and right-angled unless `connector` says otherwise. Everything stands on the
 * upper of two layers, so that a spread of the layers raises it. Read from the text of its file.
 */
function acrossAWall(connector: ConnectorSpec = {}): ArchDocument {
  const wall: ShapeSpec[] = Array.from({ length: BOXES }, (_, index) => ({ id: boxOf(index), kind: 'roundedBox', label: `Wall ${index}`, x: 300, z: (index - BOXES / 2) * SIDE, size: { width: SIDE, depth: SIDE }, layer: 1 }))
  return throughFile(drawingOf([...wall, shapeAt(A, 0, 0, 1), shapeAt(B, 600, 0, 1)], [{ id: LINE, source: A, target: B, ...connector }], 2))
}

/** The drawing without these shapes: everything else keeps its identity. */
const withoutShapes = (doc: ArchDocument, ids: readonly ID[]): ArchDocument => ({ ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([id]) => !ids.includes(id))) })

/** The box in the middle of the east wall of the closed yard, the wall furthest from the shape outside. */
const GATE_IN_THE_FAR_WALL = 20

/** A shape with boxes edge to edge all round it, a second shape outside them to the west, and one connector between the two. Read from the text of its file. */
function intoAClosedYard(): ArchDocument {
  const [across, last] = [7, 6]
  const boxes: ShapeSpec[] = []
  for (let column = 0; column <= last; column++) {
    for (let row = 0; row <= last; row++) {
      const inYard = column > 0 && column < last && row > 0 && row < last
      if (!inYard) boxes.push({ id: boxOf(boxes.length), kind: 'roundedBox', label: `Wall ${boxes.length}`, x: column * SIDE, z: row * SIDE, size: { width: SIDE, depth: SIDE } })
    }
  }
  const middle = ((across - 1) * SIDE) / 2
  return throughFile(drawingOf([...boxes, shapeAt(A, -400, middle, 0), shapeAt(B, middle, middle, 0)], [{ id: LINE, source: A, target: B }]))
}

/** What one routing of a drawing gives for its connector `LINE`. */
interface Routed {
  /** The search steps of the routing. */
  steps: number
  /** How many boxes of the wall the drawn line passes through. */
  through: number
  sides: string
  /** The corner points of the line on the plan. */
  corners: Array<[number, number]>
  route: string
}

function routed(doc: ArchDocument): Routed {
  const steps = stepsToRoute(doc)
  const route = getRoutes(doc).get(LINE)!
  const through = Object.values(doc.nodes).filter((shape) => isOfWall(shape.id) && lengthInside(route, shape) > 0).length
  return { steps, through, sides: `${route.sourceSide}${route.targetSide}`, corners: route.points.map((point) => [point.x, point.z]), route: JSON.stringify(route) }
}

describe('a right-angled connector of two automatic ends that the search leaves through a shape', () => {
  it('goes round the end of a wall of boxes by the way of the walk, with the sides of that way', () => {
    const alone = bySearchAlone(() => routed(acrossAWall()))
    expect(alone).toMatchObject({ through: 1, sides: 'ew' })

    const withTheWalk = routed(acrossAWall())
    expect(withTheWalk).toMatchObject({ through: 0, sides: 'ss' })
    // Out of the south sides, a first bend's distance past the south end of the wall, and back up.
    const pastTheWall = (BOXES / 2 - 1) * SIDE + SIDE / 2 + 14
    expect(withTheWalk.corners).toEqual([
      [0, SIDE / 2],
      [0, pastTheWall],
      [600, pastTheWall],
      [600, SIDE / 2],
    ])
  })

  it('asks the walk once, after the search has run whole: the steps of the walk and of its lanes come on top', () => {
    const alone = bySearchAlone(() => routed(acrossAWall()))
    const withTheWalk = routed(acrossAWall())
    expect(withTheWalk.steps - alone.steps).toBe(1_359)
  })

  it('keeps the route of the search where the walk finds no way: a shape with boxes all round it', () => {
    const alone = bySearchAlone(() => routed(intoAClosedYard()))
    const withTheWalk = routed(intoAClosedYard())
    expect(alone.through).toBeGreaterThan(0)
    expect(withTheWalk.route).toBe(alone.route)
    expect(withTheWalk.steps).toBeGreaterThan(alone.steps)
  })

  it.each<[string, ConnectorSpec]>([
    ['a curved connector', { routing: 'curved' }],
    ['a connector with a side said at one end', { sourceSide: 'e' }],
    ['a connector with both sides said', { sourceSide: 'e', targetSide: 'w' }],
    ['a connector through a bend point', { waypoints: [{ x: 300, z: 60 }] }],
  ])('is asked by no other kind: %s is routed by the search alone, for the same steps', (_, connector) => {
    const alone = bySearchAlone(() => routed(acrossAWall(connector)))
    const withTheWalk = routed(acrossAWall(connector))
    expect(withTheWalk).toEqual(alone)
  })
})

const recoloured = (edge: EdgeItem): EdgeItem => ({ ...edge, style: { ...edge.style, color: '#2f7d4a', width: edge.style.width + 2 } })

const SECOND = 'second'

/** The drawing with a second connector between the two shapes of `LINE`, like it (a new object; everything else keeps its identity). */
const withASecond = (doc: ArchDocument): ArchDocument => ({ ...doc, edges: { ...doc.edges, [SECOND]: { ...doc.edges[LINE], id: SECOND } } })

const spreadBy = (doc: ArchDocument, more: number): ArchDocument => ({ ...doc, settings: { ...doc.settings, layerSpacing: doc.settings.layerSpacing + more } })

/** The drawing as a file read anew gives it, at the spacing of its layers. */
const readAnew = (doc: ArchDocument): ArchDocument => ({ ...throughFile(doc), settings: doc.settings })

describe('a route whose way came from the walk', () => {
  it('is kept through a change of its looks and a spread of the layers: nothing is searched', () => {
    const opened = acrossAWall()
    expect(routed(opened).through).toBe(0)

    const other = changed(opened, LINE, recoloured)
    expect(stepsToRoute(other)).toBe(0)
    expect(routesAsText(other)).toEqual(routesAsText(readAnew(other)))

    const spread = spreadBy(other, 80)
    expect(stepsToRoute(spread)).toBe(0)
    expect(routesAsText(spread)).toEqual(routesAsText(readAnew(spread)))
  })

  it('is laid into its lane from the way it has when a second connector joins its two shapes: the second alone is searched, and both go round the wall', () => {
    const opened = acrossAWall()
    getRoutes(opened)
    const doubled = withASecond(opened)
    const theSecondAlone = stepsToRoute(withConnectors(withASecond(throughFile(opened)), (id) => id === SECOND))
    const steps = stepsToRoute(doubled)
    // The lanes of the list are kept: the walk of the second costs less than in a drawing never routed.
    expect(steps).toBeGreaterThan(0)
    expect(steps).toBeLessThan(theSecondAlone)
    expect(routesAsText(doubled)).toEqual(routesAsText(readAnew(doubled)))
    expect(routed(doubled).through).toBe(0)

    expect(stepsToRoute(withConnectors(doubled, (id) => id === LINE))).toBe(0)
  })

  it('holds what the walk asked against a shape that comes far from everything: the route stands and nothing is searched', () => {
    const opened = acrossAWall()
    const first = routed(opened)
    const bySearch = bySearchAlone(() => routed(acrossAWall()))
    const far: ArchDocument = { ...opened, nodes: { ...opened.nodes, far: { ...opened.nodes[A], id: 'far', label: 'far', position: { x: 4000, z: 4000 } } } }
    const again = routed(far)
    expect(again.route).toBe(first.route)
    expect(again.route).toBe(routed(readAnew(far)).route)
    // The lines of the new list of shapes, and the walk where the shape's lines cross a run that it took up: a hundredth of what the search takes.
    expect(again.steps).toBeGreaterThan(0)
    expect(again.steps).toBeLessThan(bySearch.steps / 100)
  })

  it('is worked out afresh in a drag of its two shapes: what the walk answered among the shapes that stay is not moved with them', () => {
    const opened = acrossAWall()
    expect(routed(opened).sides).toBe('ss')
    // The two shapes and the wall but its two northmost boxes move one box south: a gap opens at the far end, away from all that the route asked about.
    const moving = [A, B, ...Array.from({ length: BOXES - 2 }, (_, index) => boxOf(index + 2))]
    const dragged = movedTogether(opened, moving, { x: 0, z: SIDE })
    dragOfShapes.step(dragged, opened)
    try {
      const held = routed(dragged)
      expect(held.route).toBe(routed(readAnew(dragged)).route)
      expect(held).toMatchObject({ through: 0, sides: 'nn' })
    } finally {
      dragOfShapes.end()
    }
  })

  it('is worked out anew when a box far from its line leaves the wall, and goes through the gap', () => {
    const opened = acrossAWall()
    const round = routed(opened)
    // The box that the straight line would cross; the way round passes the south end of the wall.
    const open = withoutShapes(opened, [boxOf(BOXES / 2)])
    const through = routed(open)
    expect(through.route).toBe(routed(readAnew(open)).route)
    expect(through).toMatchObject({ through: 0, sides: 'ew' })
    expect(through.corners.length).toBeLessThan(round.corners.length)
  })

  it('is worked out anew when the far end of the wall grows shorter: the way round that end is the shorter one now', () => {
    const opened = acrossAWall()
    expect(routed(opened).corners[1][1]).toBeGreaterThan(0)
    // The two northmost boxes go: no path that the search tried and no piece of the way round the south end came near them.
    const shorter = withoutShapes(opened, [0, 1].map(boxOf))
    const north = routed(shorter)
    expect(north.route).toBe(routed(readAnew(shorter)).route)
    expect(north).toMatchObject({ through: 0, sides: 'nn' })
    expect(north.corners[1][1]).toBeLessThan(0)
  })

  it('is worked out anew when a gate opens in the far wall of a closed yard: the line goes round to the gate', () => {
    const closed = intoAClosedYard()
    expect(routed(closed).through).toBeGreaterThan(0)
    const gated = withoutShapes(closed, [boxOf(GATE_IN_THE_FAR_WALL)])
    const round = routed(gated)
    expect(round.route).toBe(routed(readAnew(gated)).route)
    expect(round.through).toBe(0)
  })

  /** One seeded edit: a shape moves, goes or comes, or the connector changes its looks; `earlier` are the documents before it, for an undo. */
  function seededEdit(doc: ArchDocument, earlier: readonly ArchDocument[], random: () => number): ArchDocument {
    const whole = (most: number): number => Math.floor(random() * most)
    const ids = Object.keys(doc.nodes)
    const walls = ids.filter(isOfWall)
    const pick = random()
    // A box of the wall steps aside, or back into the wall: a gap opens or closes.
    if (pick < 0.3 && walls.length > 0) {
      const id = walls[whole(walls.length)]
      return moved(doc, id, { x: 300 + (whole(3) - 1) * 2 * SIDE, z: doc.nodes[id].position.z })
    }
    // A box goes: any of the wall, or the one at its north or south end.
    if (pick < 0.45 && walls.length > 0) {
      const byPlace = [...walls].sort((p, q) => doc.nodes[p].position.z - doc.nodes[q].position.z)
      return withoutShapes(doc, [[byPlace[0], byPlace[byPlace.length - 1], walls[whole(walls.length)]][whole(3)]])
    }
    // A box comes: a copy of one that stands, near the wall or far from everything.
    if (pick < 0.6) {
      const id = `w-new${earlier.length}`
      const far = whole(2) === 1
      const position = far ? { x: 3000 + whole(20) * 100, z: 3000 - whole(60) * 100 } : { x: 300 + (whole(5) - 2) * SIDE, z: (whole(BOXES + 4) - BOXES / 2 - 2) * SIDE }
      return { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[A], id, label: id, position, size: { ...doc.nodes[A].size, width: SIDE } } } }
    }
    // One of the two shapes of the line moves along the wall or away from it.
    if (pick < 0.8) {
      const id = whole(2) === 1 ? A : B
      return moved(doc, id, { x: doc.nodes[id].position.x + (whole(3) - 1) * 40 * (id === A ? -1 : 1) * whole(2), z: (whole(BOXES) - BOXES / 2) * SIDE })
    }
    if (pick < 0.9) return changed(doc, LINE, (edge) => ({ ...edge, style: { ...edge.style, width: 1 + whole(5) } }))
    // An undo: a document that was routed before.
    return earlier[whole(earlier.length)]
  }

  it('is the route of the drawing read from a file after each of 200 seeded moves, comings and goings of shapes, and through no box', () => {
    let through = 0
    for (let seed = 1; seed <= 10; seed++) {
      const random = seeded(seed)
      const docs = [acrossAWall()]
      getRoutes(docs[0])
      for (let edit = 1; edit <= 20; edit++) {
        const doc = seededEdit(docs[docs.length - 1], docs, random)
        expect(routesAsText(doc), `seed ${seed}, edit ${edit}`).toEqual(routesAsText(readAnew(doc)))
        through += routed(doc).through
        docs.push(doc)
      }
    }
    // The edits open and close gaps in the wall and lengthen it: the line finds its way after every one.
    expect(through).toBe(0)
  })
})

describe('a route whose way came from the walk, while a hand moves things', () => {
  it('stands through the steps of a drag of a box that it asked about, and is asked when the drag ends: the way round the shorter end', () => {
    const opened = acrossAWall()
    const first = routed(opened)
    expect(first.sides).toBe('ss')
    // The two northmost boxes of the wall are dragged far off, a step at a time: the north end is the nearer one now.
    const northmost = [boxOf(0), boxOf(1)]
    let held = opened
    for (let step = 1; step <= 5; step++) {
      const next = movedTogether(held, northmost, { x: 400, z: 0 })
      dragOfShapes.step(next, held)
      const inDrag = routed(next)
      expect(inDrag.route, `step ${step}`).toBe(first.route)
      // No walk and no search while the drag holds: the lines of the new list of shapes, and what the walk asked held against the two boxes.
      expect(inDrag.steps * 100, `step ${step}`).toBeLessThan(first.steps)
      held = next
    }
    dragOfShapes.end()
    const ended = routed(held)
    expect(ended.route).toBe(routed(readAnew(held)).route)
    expect(ended).toMatchObject({ through: 0, sides: 'nn' })
  })

  it('stands with no walk where its goal is walled in and a shape whose lines pass the walls by comes and moves; one whose lines run between the walls asks the walk', () => {
    const opened = intoAClosedYard()
    const first = routed(opened)
    const walk = first.steps - bySearchAlone(() => routed(intoAClosedYard())).steps
    const withFar = (x: number, z: number): ArchDocument => ({ ...opened, nodes: { ...opened.nodes, far: { ...opened.nodes[A], id: 'far', label: 'far', position: { x, z } } } })
    // Far to the north-west: no line of the shape runs between the walls of the yard.
    const far = withFar(-2000, -4000)
    const came = routed(far)
    const stepped = routed(moved(far, 'far', { x: -1993, z: -3995 }))
    for (const kept of [came, stepped]) {
      expect(kept.route).toBe(first.route)
      expect(kept.steps * 4).toBeLessThan(walk)
    }
    expect(stepped.route).toBe(routed(readAnew(moved(far, 'far', { x: -1993, z: -3995 }))).route)
    // Far to the north, over the yard: its lines run down between the east wall and the west one, where the walk from the goal took up runs.
    const over = routed(withFar(133, -4000))
    expect(over.route).toBe(first.route)
    expect(over.steps).toBeGreaterThan(walk / 2)
  })

  it('is not asked for while an end of its connector is carried to the pointer: at every place the steps of the search alone', () => {
    const doc = acrossAWall()
    const height = getRoutes(doc).get(LINE)!.points[0].y
    const { x, z } = doc.nodes[A].position
    const carriedOverFortyPlaces = (): number => {
      const before = searchSteps()
      for (let place = 1; place <= 40; place++) routeToPoint(doc, doc.edges[LINE], 'source', { x: x - 60 - place * 10, y: height, z: z + place * 7 })
      return searchSteps() - before
    }
    const steps = carriedOverFortyPlaces()
    expect(steps).toBeGreaterThan(0)
    expect(steps).toBe(bySearchAlone(carriedOverFortyPlaces))
  })
})
