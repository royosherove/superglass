import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../model/defaults'
import type { ArchDocument, EdgeRouting, NodeItem, ShapeKind, Vec2, Vec3 } from '../model/types'
import { captionBlock, intoName, nameBox, nameOnStage } from '../scene/nodes/labelLayout'
import { nodeFootprint, sideAnchor, standingOutline } from './outline'
import type { CompassSide } from './outline'
import { searchSteps } from './path'
import type { RoutedEdge } from './routeTypes'
import { getRoutes, ROUTE_METRICS, routeEdge } from './routing'
import { itByTheClock } from '../testing/time'

/**
 * Where a connector's ends sit: at any point of any side (`EdgeEnd.offset`, docs/ARCHITECTURE.md §4.14), and
 * below the name of a shape whose name is written under it.
 */

type NodeSpec = Omit<NewNodeInput, 'layerId'> & { id: string }
type EdgeSpec = Omit<NewEdgeInput, 'source' | 'target'> & { id?: string; source?: string; target?: string }

function makeDoc(nodes: NodeSpec[], edges: EdgeSpec[] = []): ArchDocument {
  const doc = createDocument('test')
  for (const spec of nodes) {
    const node = createNode({ ...spec, layerId: doc.layers[0].id })
    doc.nodes[node.id] = node
  }
  edges.forEach((spec, i) => {
    const edge = createEdge({ id: `e${i + 1}`, source: 'a', target: 'b', ...spec })
    doc.edges[edge.id] = edge
  })
  return doc
}

function route(a: Omit<NodeSpec, 'id'>, b: Omit<NodeSpec, 'id'>, edge: EdgeSpec = {}) {
  const doc = makeDoc([{ id: 'a', ...a }, { id: 'b', ...b }], [{ id: 'e', ...edge }])
  const r = getRoutes(doc).get('e')
  if (!r) throw new Error('no route')
  return { doc, r, a: doc.nodes.a, b: doc.nodes.b }
}

const ROBOT = readFileSync(fileURLToPath(new URL('../art/testing/robot.svg', import.meta.url)), 'utf8')
const SIDES: CompassSide[] = ['n', 'e', 's', 'w']
const ROUTINGS: EdgeRouting[] = ['orthogonal', 'straight', 'curved']
const KINDS: ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'pipe', 'note', 'text', 'zone']

const first = (r: RoutedEdge): Vec3 => r.points[0]
const last = (r: RoutedEdge): Vec3 => r.points[r.points.length - 1]

/** `sideAnchor` for a node, in the world: the one place an end with that side and offset may be. */
function anchorOf(node: NodeItem, side: CompassSide, offset: number): Vec2 {
  const at = sideAnchor(standingOutline(node), side, offset)
  return { x: node.position.x + at.x, z: node.position.z + at.z }
}

function expectAt(p: Vec3, at: Vec2, what: string): void {
  expect(p.x, what).toBeCloseTo(at.x, 6)
  expect(p.z, what).toBeCloseTo(at.z, 6)
}

function expectFinite(r: RoutedEdge): void {
  const numbers: number[] = [r.length, r.labelAt.x, r.labelAt.y, r.labelAt.z]
  for (const p of [...r.points, ...r.samples]) numbers.push(p.x, p.y, p.z)
  for (const n of numbers) expect(Number.isFinite(n)).toBe(true)
}

/** The caption under a node as a rectangle in the node's own frame, or null. */
function captionLocal(node: NodeItem): { minX: number; maxX: number; minZ: number; maxZ: number } | null {
  const block = captionBlock(node)
  if (!block) return null
  const south = Math.max(...nodeFootprint(node).map((p) => p.z))
  return { minX: -block.width / 2, maxX: block.width / 2, minZ: south + block.gap, maxZ: south + block.gap + block.depth }
}

/** True when the drawn path runs through the name under the node, where the name lies on the stage. */
function strikesCaption(r: RoutedEdge, node: NodeItem): boolean {
  const name = nameOnStage(node)
  if (!name) return false
  const box = nameBox(name)
  for (let i = 0; i + 1 < r.samples.length; i++) {
    for (let k = 0; k <= 20; k++) {
      const t = k / 20
      const x = r.samples[i].x + (r.samples[i + 1].x - r.samples[i].x) * t
      const z = r.samples[i].z + (r.samples[i + 1].z - r.samples[i].z) * t
      if (x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ) return true
    }
  }
  return false
}

describe('ends put at a point of a side', () => {
  it('attach at sideAnchor on every kind of outline, on every side, in every routing mode', () => {
    for (const kind of KINDS) {
      for (const routing of ROUTINGS) {
        for (const side of SIDES) {
          for (const offset of [-1, -0.6, 0, 0.35, 1]) {
            const what = `${kind} ${routing} ${side} ${offset}`
            const out = route({ x: 0, z: 0, kind }, { x: 420, z: 260, kind }, { routing, sourceSide: side, sourceOffset: offset })
            expectAt(first(out.r), anchorOf(out.a, side, offset), `${what} (source)`)
            expect(out.r.sourceSide).toBe(side)
            expectFinite(out.r)
            const into = route({ x: 0, z: 0, kind }, { x: 420, z: 260, kind }, { routing, targetSide: side, targetOffset: offset })
            expectAt(last(into.r), anchorOf(into.b, side, offset), `${what} (target)`)
            expect(into.r.targetSide).toBe(side)
            expectFinite(into.r)
          }
        }
      }
    }
  })

  it('attach on the slanted edge of a diamond, not on its tip', () => {
    const { r, a } = route({ x: 0, z: 0, kind: 'diamond', size: { width: 160, depth: 100 } }, { x: 400, z: 0 }, { sourceSide: 'e', sourceOffset: -0.5 })
    const at = anchorOf(a, 'e', -0.5)
    expectAt(first(r), at, 'diamond e -0.5')
    // Half way up the east side of a diamond lies half way in from its tip.
    expect(at.x).toBeLessThan(80 - 20)
    expect(at.z).toBeLessThan(-20)
  })

  it('stand on the outline of a rotated shape as it stands, on their side of the stage', () => {
    for (const rotation of [30, 45, 90, 135, 200, -70]) {
      for (const side of SIDES) {
        for (const routing of ROUTINGS) {
          const { r, a } = route({ x: 0, z: 0, rotation }, { x: 500, z: 300 }, { routing, sourceSide: side, sourceOffset: 0.7 })
          expectAt(first(r), anchorOf(a, side, 0.7), `${rotation}° ${side} ${routing}`)
          expectFinite(r)
        }
      }
    }
  })

  it('leave along the normal of their side', () => {
    for (const side of SIDES) {
      const normal = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } }[side]
      for (const routing of ['orthogonal', 'curved'] as EdgeRouting[]) {
        const { r } = route({ x: 0, z: 0 }, { x: 500, z: 300 }, { routing, sourceSide: side, sourceOffset: -0.8 })
        const t = r.tangentAt(0)
        // A curve is drawn as short chords: its first one is within a degree of the normal.
        expect(t.x, `${routing} ${side}`).toBeCloseTo(normal.x, 1)
        expect(t.z, `${routing} ${side}`).toBeCloseTo(normal.z, 1)
      }
    }
  })

  it('attach on the picture of an artwork shape', () => {
    for (const side of SIDES) {
      for (const offset of [-1, -0.4, 0.4, 1]) {
        const { r, a } = route({ x: 0, z: 0, artSvg: ROBOT }, { x: 400, z: 300 }, { sourceSide: side, sourceOffset: offset })
        expect(a.kind).toBe('art')
        expectAt(first(r), anchorOf(a, side, offset), `robot ${side} ${offset}`)
        expectFinite(r)
      }
    }
  })

  it('work at both ends at once', () => {
    for (const routing of ROUTINGS) {
      const { r, a, b } = route(
        { x: 0, z: 0, kind: 'ellipse' },
        { x: 360, z: 200, kind: 'hexagon', rotation: 20 },
        { routing, sourceSide: 's', sourceOffset: 0.9, targetSide: 'w', targetOffset: -0.75 },
      )
      expectAt(first(r), anchorOf(a, 's', 0.9), `${routing} source`)
      expectAt(last(r), anchorOf(b, 'w', -0.75), `${routing} target`)
    }
  })

  it('hold offsets beyond the ends of a side to the ends, take the middle for a number that is none, and never give a broken route', () => {
    for (const offset of [-1, 1, 7, -40, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const kind of ['box', 'diamond', 'cloud'] as ShapeKind[]) {
        const { doc } = route({ x: 0, z: 0, kind }, { x: 300, z: 120, kind })
        // Past the store's own checks: the router must cope with whatever a file or a drag hands it.
        const edge = { ...doc.edges.e, source: { nodeId: 'a', side: 'n' as const, offset }, target: { nodeId: 'b', side: 'e' as const, offset } }
        const r = routeEdge(doc, edge)!
        // `clampOffset`: anything that is not a finite number is the middle.
        const held = Number.isFinite(offset) ? Math.max(-1, Math.min(1, offset)) : 0
        expectAt(first(r), anchorOf(doc.nodes.a, 'n', held), `${kind} ${offset}`)
        expectAt(last(r), anchorOf(doc.nodes.b, 'e', held), `${kind} ${offset}`)
        expectFinite(r)
      }
    }
  })

  it('never throw, whatever the shape, turn and offset, also from a shape back to itself', () => {
    for (const kind of [...KINDS, 'person', 'actor', 'image'] as ShapeKind[]) {
      for (const rotation of [0, 37, 180]) {
        for (const offset of [-1, 0.5, 1]) {
          const doc = makeDoc(
            [
              { id: 'a', x: 0, z: 0, kind, rotation, size: { width: 3, depth: 400 } },
              { id: 'b', x: 10, z: 5, kind, rotation },
            ],
            [
              { id: 'e', sourceSide: 'w', sourceOffset: offset, targetSide: 's', targetOffset: -offset },
              { id: 'loop', source: 'a', target: 'a', sourceSide: 'n', sourceOffset: offset, targetSide: 'e', targetOffset: offset },
            ],
          )
          const routes = getRoutes(doc)
          expectFinite(routes.get('e')!)
          expectFinite(routes.get('loop')!)
        }
      }
    }
  })

  it('have no place on an automatic side', () => {
    const plain = route({ x: 0, z: 0 }, { x: 400, z: 0 }).r
    const { doc } = route({ x: 0, z: 0 }, { x: 400, z: 0 })
    const edge = { ...doc.edges.e, source: { nodeId: 'a', side: 'auto' as const, offset: 0.8 } }
    const r = routeEdge(doc, edge)!
    expect(r.points).toEqual(plain.points)
  })

  it('stay where they were put while the other connectors on that side share it out in lanes', () => {
    const doc = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 400, z: 0 },
      ],
      [
        { id: 'one', sourceSide: 'e', targetSide: 'w' },
        { id: 'two', sourceSide: 'e', targetSide: 'w' },
        { id: 'put', sourceSide: 'e', sourceOffset: 0.9, targetSide: 'w' },
      ],
    )
    const routes = getRoutes(doc)
    // The two without a place of their own are a pair of lanes either side of the middle, as if alone.
    const lanes = [first(routes.get('one')!).z, first(routes.get('two')!).z].sort((p, q) => p - q)
    expect(lanes[0]).toBeCloseTo(-ROUTE_METRICS.laneSpacing / 2, 6)
    expect(lanes[1]).toBeCloseTo(ROUTE_METRICS.laneSpacing / 2, 6)
    // The third is exactly where it was put, and its other end in the middle of its side.
    expectAt(first(routes.get('put')!), anchorOf(doc.nodes.a, 'e', 0.9), 'put')
    expectAt(last(routes.get('put')!), { x: 320, z: 0 }, 'put, far end')

    const alone = makeDoc(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 400, z: 0 },
      ],
      [
        { id: 'one', sourceSide: 'e', targetSide: 'w' },
        { id: 'two', sourceSide: 'e', targetSide: 'w' },
      ],
    )
    expect(getRoutes(alone).get('one')!.points).toEqual(routes.get('one')!.points)
  })

  it('put at the very same places as those of another connector between the same two shapes, each gets a lane beside that place', () => {
    const shapes = [
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 400, z: 0 },
    ]
    const put = { sourceSide: 'e', sourceOffset: 0.5, targetSide: 'w', targetOffset: -0.25 } as const
    const back = { source: 'b', target: 'a', sourceSide: 'w', targetSide: 'e' } as const
    const doc = makeDoc(shapes, [
      { id: 'one', ...put },
      { id: 'two', ...put },
      { id: 'back', ...back, sourceOffset: -0.25, targetOffset: 0.5 },
      { id: 'elsewhere', ...put, sourceOffset: -0.5 },
    ])
    const routes = getRoutes(doc)
    const from = anchorOf(doc.nodes.a, 'e', 0.5)
    const to = anchorOf(doc.nodes.b, 'w', -0.25)
    /** Where the three stand on the side of `a` and on the side of `b`, from north to south. */
    const lanes = (of: ArchDocument) => {
      const r = getRoutes(of)
      const sorted = (zs: number[]) => zs.sort((p, q) => p - q)
      return {
        a: sorted([first(r.get('one')!).z, first(r.get('two')!).z, last(r.get('back')!).z]),
        b: sorted([last(r.get('one')!).z, last(r.get('two')!).z, first(r.get('back')!).z]),
      }
    }
    // Three lines would lie on one from end to end. They stand in the lanes that the same three have about the
    // middle of a side when none of them was put anywhere: about the place they were put at, at both ends.
    const plain = lanes(makeDoc(shapes, [{ id: 'one', sourceSide: 'e', targetSide: 'w' }, { id: 'two', sourceSide: 'e', targetSide: 'w' }, { id: 'back', ...back }]))
    const stand = lanes(doc)
    expect(plain.a[1] - plain.a[0]).toBeGreaterThan(ROUTE_METRICS.laneSpacing / 2)
    for (const i of [0, 1, 2]) {
      expect(stand.a[i]).toBeCloseTo(from.z + plain.a[i], 6)
      expect(stand.b[i]).toBeCloseTo(to.z + plain.b[i], 6)
    }
    // One that was put at a place of its own at either end stays exactly there.
    expectAt(first(routes.get('elsewhere')!), anchorOf(doc.nodes.a, 'e', -0.5), 'elsewhere')
    expectAt(last(routes.get('elsewhere')!), to, 'elsewhere, far end')
    // And so does each of them once it is the only one at its places.
    const alone = getRoutes(makeDoc(shapes, [{ id: 'one', ...put }])).get('one')!
    expectAt(first(alone), from, 'alone')
    expectAt(last(alone), to, 'alone, far end')
  })

  /** A turned cloud and a drawn robot with one connector between them. */
  const cloudAndRobot = (): ArchDocument => route({ x: 0, z: 0, kind: 'cloud', rotation: 15 }, { x: 420, z: 260, artSvg: ROBOT }).doc

  /** The connector routed live 400 times, as a drag of its ends asks: each time at another place of another side, each route checked. */
  function routedLive(doc: ArchDocument): void {
    for (let i = 0; i < 400; i++) {
      const offset = (i % 201) / 100 - 1
      const edge = { ...doc.edges.e, source: { nodeId: 'a', side: SIDES[i % 4], offset }, target: { nodeId: 'b', side: SIDES[(i + 1) % 4], offset: -offset } }
      expectFinite(routeEdge(doc, edge)!)
    }
  }

  itByTheClock('are cheap enough to route on every frame of a drag', () => {
    const doc = cloudAndRobot()
    const started = performance.now()
    routedLive(doc)
    // 400 live re-routes, checks included, take about 0.2 s on a quiet machine; a frame's worth each would be 6400 ms.
    expect(performance.now() - started).toBeLessThan(5000)
  })

  it('are routed on every frame of a drag in the search steps that 400 live re-routes take now', () => {
    const doc = cloudAndRobot()
    const before = searchSteps()
    routedLive(doc)
    // A change lowers the number or leaves it.
    expect(searchSteps() - before).toBeLessThanOrEqual(62_281)
  })
})

describe('the name under a shape', () => {
  const NAMED = { kind: 'person' as ShapeKind, label: 'Customer' }

  it('is where the test thinks it is', () => {
    const { a } = route({ x: 0, z: 0, ...NAMED }, { x: 0, z: 400 })
    const box = captionLocal(a)!
    expect(box.minZ).toBeGreaterThan(a.size.depth / 2)
    expect(box.maxZ - box.minZ).toBeGreaterThan(10)
  })

  it('pushes a connector on the south side to just below it, in every routing mode, at either end', () => {
    for (const routing of ROUTINGS) {
      const out = route({ x: 0, z: 0, ...NAMED }, { x: 0, z: 400 }, { routing, sourceSide: 's', targetSide: 'n' })
      const below = captionLocal(out.a)!.maxZ + ROUTE_METRICS.captionClear
      expectAt(first(out.r), { x: 0, z: below }, `${routing} source`)
      expect(strikesCaption(out.r, out.a), routing).toBe(false)

      const into = route({ x: 0, z: 400 }, { x: 0, z: 0, ...NAMED }, { routing, sourceSide: 'n', targetSide: 's' })
      expectAt(last(into.r), { x: 0, z: below }, `${routing} target`)
      expect(strikesCaption(into.r, into.b), routing).toBe(false)
      // The arrowhead points up at the shape from below its name.
      expect(into.r.tangentAt(1).z, routing).toBeLessThan(-0.9)
    }
  })

  it('is cleared wherever the other shape stands, for a connector told to use the south side', () => {
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2
      const other = { x: Math.round(Math.cos(angle) * 420), z: Math.round(Math.sin(angle) * 420) }
      for (const routing of ['orthogonal', 'curved'] as EdgeRouting[]) {
        const { r, a } = route({ x: 0, z: 0, ...NAMED }, other, { routing, sourceSide: 's' })
        expect(strikesCaption(r, a), `${routing} towards ${other.x}, ${other.z}`).toBe(false)
        expectFinite(r)
      }
    }
  })

  it('stays level under a rotated shape: under a shape turned a quarter it lies to the south of the stage, an end on the south starts below it and an end on the west starts on the outline', () => {
    const { r, a } = route({ x: 0, z: 0, ...NAMED, rotation: 90 }, { x: 0, z: 500 }, { sourceSide: 's' })
    expect(first(r).x).toBeCloseTo(0, 6)
    expect(first(r).z).toBeCloseTo(nameOnStage(a, ROUTE_METRICS.captionClear)!.bottom, 6)
    expect(strikesCaption(r, a)).toBe(false)
    const west = route({ x: 0, z: 0, ...NAMED, rotation: 90 }, { x: -500, z: 0 }, { sourceSide: 'w' })
    expectAt(first(west.r), sideAnchor(standingOutline(west.a), 'w', 0), 'on the west side')
  })

  it('four ends that share the south side of a rotated shape: one whose line crosses the name starts below it, one beside the name starts on the outline, none starts inside the room of the name', () => {
    const places = [-0.9, -0.05, 0.05, 0.9]
    for (const rotation of [-1, 30, 45, 90, 200]) {
      const doc = makeDoc(
        [
          { id: 'a', x: 0, z: 0, kind: 'person', label: 'Al', size: { width: 300, depth: 120 }, rotation },
          { id: 'b', x: 0, z: 700 },
        ],
        places.map((sourceOffset, i) => ({ id: `end${i}`, sourceSide: 's', sourceOffset })),
      )
      const a = doc.nodes.a
      const name = nameOnStage(a, ROUTE_METRICS.captionClear)!
      const routes = getRoutes(doc)
      for (const [i, place] of places.entries()) {
        const what = `turned ${rotation}, at ${place}`
        const start = first(routes.get(`end${i}`)!)
        const onOutline = sideAnchor(standingOutline(a), 's', place)
        const local = intoName(name, start)
        if (Math.abs(onOutline.x) < name.halfWidth) expect(local.z, what).toBeCloseTo(name.bottom, 6)
        else expectAt(start, onOutline, what)
        const inside = Math.abs(local.x) < name.halfWidth - 1e-6 && local.z > name.top + 1e-6 && local.z < name.bottom - 1e-6
        expect(inside, what).toBe(false)
      }
      // The ends near the middle cross the name and those near the corners stand beside it: both kinds are held.
      expect(Math.abs(sideAnchor(standingOutline(a), 's', 0.05).x), `turned ${rotation}`).toBeLessThan(name.halfWidth)
      expect(Math.abs(sideAnchor(standingOutline(a), 's', 0.9).x), `turned ${rotation}`).toBeGreaterThan(name.halfWidth)
    }
  })

  it('leaves ends beside it on the outline', () => {
    // Wide shape, short name: an end put near the corner of the south side is nowhere near the text.
    const { r, a } = route({ x: 0, z: 0, ...NAMED, label: 'Al', size: { width: 300 } }, { x: 0, z: 400 }, { sourceSide: 's', sourceOffset: 0.95 })
    expectAt(first(r), anchorOf(a, 's', 0.95), 'beside the name')
    const under = route({ x: 0, z: 0, ...NAMED, label: 'Al', size: { width: 300 } }, { x: 0, z: 400 }, { sourceSide: 's', sourceOffset: 0.02 })
    expect(first(under.r).z).toBeCloseTo(captionLocal(under.a)!.maxZ + ROUTE_METRICS.captionClear, 6)
    expect(first(under.r).x).toBeCloseTo(anchorOf(under.a, 's', 0.02).x, 6)
  })

  it('does nothing for a shape with no name, or with its name on its face', () => {
    const unnamed = route({ x: 0, z: 0, kind: 'person', label: '' }, { x: 0, z: 400 }, { sourceSide: 's' })
    expect(first(unnamed.r).z).toBeCloseTo(unnamed.a.size.depth / 2, 6)
    const box = route({ x: 0, z: 0, label: 'Orders' }, { x: 0, z: 400 }, { sourceSide: 's' })
    expect(first(box.r).z).toBeCloseTo(box.a.size.depth / 2, 6)
  })

  it('makes an automatic end take another side unless the south side is clearly the best', () => {
    // Down and to the right: both the east and the south side would do, and the name decides.
    const diagonal = route({ x: 0, z: 0, ...NAMED }, { x: 400, z: 300 })
    expect(diagonal.r.sourceSide).toBe('e')
    expect(strikesCaption(diagonal.r, diagonal.a)).toBe(false)
    // The same two shapes without a name under the first: the wider gap wins, as it always has.
    expect(route({ x: 0, z: 0 }, { x: 400, z: 450 }).r.sourceSide).toBe('s')
    expect(route({ x: 0, z: 0, ...NAMED }, { x: 400, z: 450 }).r.sourceSide).toBe('e')
    // Straight below: nothing beats one straight line, which starts under the name.
    const below = route({ x: 0, z: 0, ...NAMED }, { x: 0, z: 400 })
    expect(below.r.sourceSide).toBe('s')
    expect(below.r.points).toHaveLength(2)
    expect(first(below.r).z).toBeCloseTo(captionLocal(below.a)!.maxZ + ROUTE_METRICS.captionClear, 6)
  })

  it('makes a free end facing a fixed one avoid the south side too', () => {
    // From the west side of a shape down and to the right, into a named shape: its north side, not round to the south.
    const into = route({ x: 400, z: 300 }, { x: 0, z: 0, ...NAMED }, { sourceSide: 'w' })
    expect(into.r.targetSide).not.toBe('s')
    // A shape straight below, leaving by its north side: one straight line up to below the name.
    const up = route({ x: 0, z: 400 }, { x: 0, z: 0, ...NAMED }, { sourceSide: 'n' })
    expect(up.r.targetSide).toBe('s')
    expect(up.r.points).toHaveLength(2)
  })

  it('keeps both lanes of a pair below it', () => {
    const doc = makeDoc(
      [
        { id: 'a', x: 0, z: 0, ...NAMED },
        { id: 'b', x: 0, z: 400 },
      ],
      [
        { id: 'one', sourceSide: 's', targetSide: 'n' },
        { id: 'two', sourceSide: 's', targetSide: 'n' },
      ],
    )
    const routes = getRoutes(doc)
    const below = captionLocal(doc.nodes.a)!.maxZ + ROUTE_METRICS.captionClear
    for (const id of ['one', 'two']) {
      expect(first(routes.get(id)!).z, id).toBeCloseTo(below, 6)
      expect(strikesCaption(routes.get(id)!, doc.nodes.a), id).toBe(false)
    }
    expect(Math.abs(first(routes.get('one')!).x - first(routes.get('two')!).x)).toBeCloseTo(ROUTE_METRICS.laneSpacing, 6)
  })

  it('is not struck through by a straight connector that floats', () => {
    const { r, a } = route({ x: 0, z: 0, ...NAMED }, { x: 30, z: 420 }, { routing: 'straight' })
    expect(strikesCaption(r, a)).toBe(false)
    expect(first(r).z).toBeGreaterThan(captionLocal(a)!.maxZ)
  })

  /** A picture with a name of two lines under it, and one whose name runs to four. */
  const AGENT = { art: 'tiles/custom-agent', label: 'Order intake and triage agent' }
  const LONG = { art: 'tiles/custom-agent', label: 'Order intake and triage agent for enterprise customers' }
  const LOWER = { art: 'tiles/custom-agent', label: 'Billing' }
  const topOf = (node: NodeItem) => node.position.z - node.size.depth / 2

  it('sends an automatic end to another side when the other shape stands close below it', () => {
    for (const z of [130, 140, 150, 160, 170]) {
      for (const routing of ['orthogonal', 'curved'] as EdgeRouting[]) {
        const what = `${routing}, ${z} below`
        // No loop through the name and no tick under it: a bracket beside the two shapes.
        const down = route({ x: 0, z: 0, ...AGENT }, { x: 0, z, ...LOWER }, { routing })
        expect([down.r.sourceSide, down.r.targetSide], what).toEqual(['e', 'e'])
        expect(strikesCaption(down.r, down.a), what).toBe(false)
        expect(down.r.length, what).toBeGreaterThan(z)
        expectFinite(down.r)
        // The same whichever of the two it starts from.
        const up = route({ x: 0, z, ...LOWER }, { x: 0, z: 0, ...AGENT }, { routing })
        expect([up.r.sourceSide, up.r.targetSide], what).toEqual(['e', 'e'])
        expect(strikesCaption(up.r, up.b), what).toBe(false)
      }
    }
    // A shape below and a little to one side leaves no room under the name either.
    const aside = route({ x: 0, z: 0, ...AGENT }, { x: 60, z: 150, ...LOWER })
    expect(aside.r.sourceSide).not.toBe('s')
    expect(strikesCaption(aside.r, aside.a)).toBe(false)
    // Under a turned shape the name reaches further down than the point a connector would start at.
    const turned = route({ x: 640, z: 0, rotation: 30, ...AGENT }, { x: 731, z: 157, kind: 'box', label: 'Shipping' })
    expect(turned.r.sourceSide).not.toBe('s')
    expect(strikesCaption(turned.r, turned.a)).toBe(false)
    // With room for a stub below the name, one straight line down again.
    const roomy = route({ x: 0, z: 0, ...AGENT }, { x: 0, z: 190, ...LOWER })
    expect([roomy.r.sourceSide, roomy.r.targetSide]).toEqual(['s', 'n'])
    expect(roomy.r.points).toHaveLength(2)
    expect(first(roomy.r).z).toBeCloseTo(captionLocal(roomy.a)!.maxZ + ROUTE_METRICS.captionClear, 6)
  })

  it('makes a free end facing a fixed one keep off the side with no room below it', () => {
    // Pulled from the east dot: the bracket. Pulled from the lower shape's north side: not up into the name's side.
    const dot = route({ x: 0, z: 0, ...AGENT }, { x: 0, z: 150, ...LOWER }, { sourceSide: 'e' })
    expect(dot.r.targetSide).toBe('e')
    const up = route({ x: 0, z: 160, ...LOWER }, { x: 0, z: 0, ...AGENT }, { sourceSide: 'n' })
    expect(up.r.targetSide).not.toBe('s')
    expect(strikesCaption(up.r, up.b)).toBe(false)
  })

  it('stops a connector told to use the south side at the other shape, when that begins before the name ends', () => {
    for (const routing of ROUTINGS) {
      // 'Add connected shape below' puts the new shape 180 below and joins south to north: the name ends where it begins.
      const { r, a, b } = route({ x: 0, z: 0, ...LONG }, { x: 0, z: 180, ...LOWER }, { routing, sourceSide: 's', targetSide: 'n' })
      expect(captionLocal(a)!.maxZ + ROUTE_METRICS.captionClear, routing).toBeGreaterThan(topOf(b))
      // No loop round to the side and back through the name, and nothing drawn inside the lower shape.
      expect(strikesCaption(r, a), routing).toBe(false)
      for (const p of r.samples) expect(p.z, routing).toBeLessThanOrEqual(topOf(b) + 1e-6)
      expect(r.length, routing).toBeLessThan(1)
      expectFinite(r)
    }
    // With the name ending above the lower shape, the connector is what is left between them.
    const tick = route({ x: 0, z: 0, ...AGENT }, { x: 0, z: 150, ...LOWER }, { sourceSide: 's', targetSide: 'n' })
    expect(tick.r.points).toHaveLength(2)
    expect(first(tick.r).z).toBeCloseTo(captionLocal(tick.a)!.maxZ + ROUTE_METRICS.captionClear, 6)
    expect(last(tick.r).z).toBeCloseTo(topOf(tick.b), 6)
  })

  it('is gone round by a connector that uses another side of its own shape', () => {
    // Pulled from the side that looks away from the other shape: over the top, not back under the shape through its name.
    for (const [side, x] of [
      ['w', 238],
      ['e', -238],
    ] as Array<[CompassSide, number]>) {
      for (const routing of ['orthogonal', 'curved'] as EdgeRouting[]) {
        const out = route({ x: 0, z: 0, art: 'tiles/custom-agent', label: 'Order agent' }, { x, z: 0, kind: 'box' }, { routing, sourceSide: side })
        expect(strikesCaption(out.r, out.a), `${routing} from ${side}`).toBe(false)
        const into = route({ x, z: 0, kind: 'box' }, { x: 0, z: 0, art: 'tiles/custom-agent', label: 'Order agent' }, { routing, targetSide: side })
        expect(strikesCaption(into.r, into.b), `${routing} into ${side}`).toBe(false)
        expectFinite(out.r)
      }
    }
  })

  it('is kept clear by automatic ends on a turned shape, all the way round it', () => {
    const turned = { art: 'tiles/custom-agent', label: 'A longer name that wraps over two lines' }
    for (const rotation of [0, 30, 90, 180]) {
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2
        const other = { x: Math.round(Math.cos(angle) * 320), z: Math.round(Math.sin(angle) * 320), kind: 'box' as ShapeKind }
        for (const routing of ['orthogonal', 'curved'] as EdgeRouting[]) {
          const what = `${routing}, turned ${rotation}, towards ${other.x}, ${other.z}`
          const out = route({ x: 0, z: 0, rotation, ...turned }, other, { routing })
          expect(strikesCaption(out.r, out.a), what).toBe(false)
          const into = route(other, { x: 0, z: 0, rotation, ...turned }, { routing })
          expect(strikesCaption(into.r, into.b), what).toBe(false)
        }
      }
    }
  })
})

describe('a connector from a shape to itself whose two ends were put on one side at one place', () => {
  function loopOn(ends: EdgeSpec, shape: Omit<NodeSpec, 'id'> = {}) {
    const doc = makeDoc([{ id: 'a', x: 0, z: 0, ...shape }], [{ id: 'loop', source: 'a', target: 'a', ...ends }])
    return { doc, r: getRoutes(doc).get('loop')! }
  }

  /** The corner points of a drawn line on the plan, the first to the last. */
  const drawn = (r: RoutedEdge): string => r.points.map((p) => `${p.x},${p.z}`).join(' ')

  it.each([
    ['the north side', { sourceSide: 'n', targetSide: 'n' }, 'e'],
    ['the east side', { sourceSide: 'e', targetSide: 'e' }, 'n'],
    ['the south side', { sourceSide: 's', targetSide: 's' }, 'e'],
    ['the west side', { sourceSide: 'w', targetSide: 'w' }, 'n'],
    ['the east side, both half way down it', { sourceSide: 'e', sourceOffset: 0.5, targetSide: 'e', targetOffset: 0.5 }, 'n'],
    ['the east side, one held at its middle and one left there', { sourceSide: 'e', sourceOffset: 0, targetSide: 'e' }, 'n'],
    ['the east side, a billionth of the side apart', { sourceSide: 'e', sourceOffset: 0, targetSide: 'e', targetOffset: 1e-9 }, 'n'],
    ['the east side, half a thousandth of the side apart', { sourceSide: 'e', sourceOffset: 0, targetSide: 'e', targetOffset: 0.0005 }, 'n'],
  ] as const)('on %s: the far end is drawn on the next side, as one that was left to choose, and the loop stands at the corner', (_, ends, next) => {
    const { doc, r } = loopOn(ends)
    const leftToChoose = loopOn({ ...ends, targetSide: 'auto', targetOffset: undefined }).r
    expect([r.sourceSide, r.targetSide]).toEqual([ends.sourceSide, next])
    expect(r.points).toEqual(leftToChoose.points)
    expect(r.length).toBeGreaterThan(50)
    // What the person chose stays in the drawing: only the line that is drawn moves its far end.
    expect(doc.edges.loop.target.side).toBe(ends.targetSide)
  })

  it('leaves two ends on one side at two places where they were put', () => {
    const { r } = loopOn({ sourceSide: 'e', sourceOffset: -0.5, targetSide: 'e', targetOffset: 0.5 })
    expect([r.sourceSide, r.targetSide]).toEqual(['e', 'e'])
    expect(r.length).toBeGreaterThan(1)
  })

  it('leaves two ends a hundredth of the side apart at their two places: out of one and straight back into the other', () => {
    const { r } = loopOn({ sourceSide: 'e', sourceOffset: 0, targetSide: 'e', targetOffset: 0.01 })
    expect(drawn(r)).toBe('80,0 108,0 108,0.392 80,0.392')
  })

  it('draws a loop that leaves the top face, or the bottom face, and comes back to the same face into the north side', () => {
    const sidesDrawn = (['up', 'down'] as const).map((face) => loopOn({ sourceSide: face, targetSide: face }).r).map((r) => [r.sourceSide, r.targetSide])
    expect(sidesDrawn).toEqual([
      ['up', 'n'],
      ['down', 'n'],
    ])
  })

  const ZONE = { kind: 'zone' } as const

  // Bend points give the loop a line of its own: it is drawn through them, to the point as it was before two ends on one place were given a corner.
  it.each([
    ['a box, one bend point, right-angled', {}, 'e', 'orthogonal', [[250, -120]], '80,0 250,0 250,-120 108,-120 108,0 80,0'],
    ['a box, two bend points, right-angled', {}, 'e', 'orthogonal', [[250, -120], [250, 120]], '80,0 250,0 250,-120 108,-120 108,120 250,120 250,0 80,0'],
    ['a box, three bend points, right-angled', {}, 'e', 'orthogonal', [[250, -120], [330, 0], [250, 120]], '80,0 250,0 250,-120 330,-120 330,120 108,120 108,0 80,0'],
    ['a box, three bend points below it, right-angled', {}, 's', 'orthogonal', [[-120, 200], [0, 260], [120, 200]], '0,40 0,200 -120,200 -120,260 120,260 120,68 0,68 0,40'],
    ['a box, one bend point, curved', {}, 'e', 'curved', [[250, -120]], '80,0 250,-120 80,0'],
    ['a box, two bend points, curved', {}, 'e', 'curved', [[250, -120], [250, 120]], '80,0 250,-120 250,120 80,0'],
    ['a box, three bend points, curved', {}, 'e', 'curved', [[250, -120], [330, 0], [250, 120]], '80,0 250,-120 330,0 250,120 80,0'],
    ['a zone, one bend point, right-angled', ZONE, 'e', 'orthogonal', [[390, -120]], '220,0 390,0 390,-120 248,-120 248,0 220,0'],
    ['a zone, two bend points, right-angled', ZONE, 'e', 'orthogonal', [[390, -120], [390, 120]], '220,0 390,0 390,-120 248,-120 248,120 390,120 390,0 220,0'],
    ['a zone, three bend points, right-angled', ZONE, 'e', 'orthogonal', [[390, -120], [470, 0], [390, 120]], '220,0 390,0 390,-120 470,-120 470,120 248,120 248,0 220,0'],
    ['a zone, one bend point, curved', ZONE, 'e', 'curved', [[390, -120]], '220,0 390,-120 220,0'],
    ['a zone, two bend points, curved', ZONE, 'e', 'curved', [[390, -120], [390, 120]], '220,0 390,-120 390,120 220,0'],
    ['a zone, three bend points, curved', ZONE, 'e', 'curved', [[390, -120], [470, 0], [390, 120]], '220,0 390,-120 470,0 390,120 220,0'],
  ] as const)('with bend points is drawn out of its dot, through them and back into the same dot: %s', (_, shape, side, routing, bends, line) => {
    const { r } = loopOn({ sourceSide: side, targetSide: side, routing, waypoints: bends.map(([x, z]) => ({ x, z })) }, shape)
    expect([r.sourceSide, r.targetSide, drawn(r)]).toEqual([side, side, line])
  })
})
