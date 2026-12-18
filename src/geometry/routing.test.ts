import { produce } from 'immer'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { registerShapeTheme } from '../art'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { NewEdgeInput, NewNodeInput } from '../model/defaults'
import { edgeAttachY, footprintBounds, nodeBaseY, nodeTopY, unrotateLocal } from '../model/geometry'
import { applyShapeTheme } from '../model/themes'
import type { AnchorSide, ArchDocument, EdgeRouting, NodeItem, ShapeKind, Vec2, Vec3 } from '../model/types'
import { captionBlock } from '../scene/nodes/labelLayout'
import { footprintOutline, nodeFootprint, pointInOutline } from './outline'
import type { RoutedEdge } from './routeTypes'
import { getRoutes, ROUTE_METRICS, routeEdge } from './routing'

/* ----------------------------------------------------------------------------- fixtures */

type NodeSpec = Omit<NewNodeInput, 'layerId'> & { id: string; layer?: number }
type EdgeSpec = Omit<NewEdgeInput, 'source' | 'target'> & { id?: string; source?: string; target?: string }

/** A document with `layers` layers (bottom → top, the first on the ground) holding the given shapes and connectors. */
function makeDoc(nodes: NodeSpec[], edges: EdgeSpec[] = [], layers = 1): ArchDocument {
  const doc = createDocument('test')
  for (let i = 1; i < layers; i++) doc.layers.push(createLayer(`Layer ${i + 1}`, i, `l${i + 1}`))
  for (const { layer, ...spec } of nodes) {
    const node = createNode({ ...spec, layerId: doc.layers[layer ?? 0].id })
    doc.nodes[node.id] = node
  }
  edges.forEach((spec, i) => {
    const edge = createEdge({ id: `e${i + 1}`, source: 'a', target: 'b', ...spec })
    doc.edges[edge.id] = edge
  })
  return doc
}

/** Routes one connector from shape `a` to shape `b`. */
function route(a: Omit<NodeSpec, 'id'>, b: Omit<NodeSpec, 'id'>, edge: EdgeSpec = {}, layers = 1) {
  const doc = makeDoc([{ id: 'a', ...a }, { id: 'b', ...b }], [{ id: 'e', ...edge }], layers)
  const r = getRoutes(doc).get('e')
  if (!r) throw new Error('no route')
  return { doc, r, a: doc.nodes.a, b: doc.nodes.b }
}

const first = (r: RoutedEdge): Vec3 => r.points[0]
const last = (r: RoutedEdge): Vec3 => r.points[r.points.length - 1]
const plan = (p: Vec3): Vec2 => ({ x: p.x, z: p.z })

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/** Distance on the plan from a point to the node's (rotated) footprint outline: for artwork, that of its picture. */
function gapToOutline(node: NodeItem, p: Vec3 | Vec2): number {
  const local = unrotateLocal(node, p.x - node.position.x, p.z - node.position.z)
  const outline = nodeFootprint(node)
  let best = Infinity
  for (let i = 0; i < outline.length; i++) {
    const s = outline[i]
    const e = outline[(i + 1) % outline.length]
    const ex = e.x - s.x
    const ez = e.z - s.z
    const len2 = ex * ex + ez * ez
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((local.x - s.x) * ex + (local.z - s.z) * ez) / len2)) : 0
    best = Math.min(best, Math.hypot(local.x - (s.x + ex * t), local.z - (s.z + ez * t)))
  }
  return best
}

/**
 * An end on that side of the shape is where it is meant to be: on the outline, except on the south side of a
 * shape whose name is written under it, where the connector starts just below the name.
 */
function expectAttached(node: NodeItem, p: Vec3, side: AnchorSide, what: string): void {
  const block = side === 's' ? captionBlock(node) : null
  if (!block) {
    expect(gapToOutline(node, p), what).toBeLessThan(1e-6)
    return
  }
  const local = unrotateLocal(node, p.x - node.position.x, p.z - node.position.z)
  const south = Math.max(...nodeFootprint(node).map((q) => q.z))
  expect(local.z, what).toBeCloseTo(south + block.gap + block.depth + ROUTE_METRICS.captionClear, 6)
}

/** True when some point of the polyline lies strictly inside the node's bounds on the plan. */
function passesThrough(points: readonly Vec3[], node: NodeItem): boolean {
  const r = footprintBounds(node)
  for (let i = 0; i + 1 < points.length; i++) {
    for (let k = 0; k <= 30; k++) {
      const t = k / 30
      const x = points[i].x + (points[i + 1].x - points[i].x) * t
      const z = points[i].z + (points[i + 1].z - points[i].z) * t
      if (x > r.minX + 1e-6 && x < r.maxX - 1e-6 && z > r.minZ + 1e-6 && z < r.maxZ - 1e-6) return true
    }
  }
  return false
}

/** Every leg either runs along one plan axis at a constant height, or straight up / down. */
function expectOrthogonal(points: readonly Vec3[]): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const dx = Math.abs(points[i + 1].x - points[i].x)
    const dy = Math.abs(points[i + 1].y - points[i].y)
    const dz = Math.abs(points[i + 1].z - points[i].z)
    const moving = [dx, dy, dz].filter((d) => d > 1e-6)
    expect(moving, `leg ${i} of ${JSON.stringify(points)}`).toHaveLength(1)
  }
}

function expectFinite(r: RoutedEdge): void {
  const numbers: number[] = [r.length, r.labelAt.x, r.labelAt.y, r.labelAt.z]
  for (const p of [...r.points, ...r.samples]) numbers.push(p.x, p.y, p.z)
  for (let i = 0; i <= 20; i++) {
    const p = r.pointAt(i / 20)
    const t = r.tangentAt(i / 20)
    numbers.push(p.x, p.y, p.z, t.x, t.y, t.z)
  }
  for (const n of numbers) expect(Number.isFinite(n)).toBe(true)
}

/** Largest turn, in degrees, between consecutive pieces of the drawn path. */
function sharpestTurn(samples: readonly Vec3[]): number {
  let worst = 0
  for (let i = 1; i + 1 < samples.length; i++) {
    const u = { x: samples[i].x - samples[i - 1].x, y: samples[i].y - samples[i - 1].y, z: samples[i].z - samples[i - 1].z }
    const v = { x: samples[i + 1].x - samples[i].x, y: samples[i + 1].y - samples[i].y, z: samples[i + 1].z - samples[i].z }
    const cos = (u.x * v.x + u.y * v.y + u.z * v.z) / (Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z))
    worst = Math.max(worst, (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI)
  }
  return worst
}

const BOX = { x: 0, z: 0 }

/* -------------------------------------------------------------------------------- tests */

describe('straight connectors', () => {
  it('is one segment between the outlines, aimed centre to centre', () => {
    const { r, a, b } = route(BOX, { x: 300, z: 150 }, { routing: 'straight' })
    expect(r.points).toHaveLength(2)
    expect(r.samples).toHaveLength(2)
    expect(gapToOutline(a, first(r))).toBeLessThan(1e-6)
    expect(gapToOutline(b, last(r))).toBeLessThan(1e-6)
    // Both ends lie on the line through the two centres.
    for (const p of [first(r), last(r)]) expect(Math.abs(p.x * 150 - p.z * 300)).toBeLessThan(1e-6)
    expect(r.length).toBeCloseTo(dist(first(r), last(r)), 9)
  })

  it('meets non-rectangular shapes on their outline, not on their bounding box', () => {
    const kinds: ShapeKind[] = ['diamond', 'ellipse', 'cloud', 'hexagon', 'parallelogram', 'cylinder', 'roundedBox']
    for (const kind of kinds) {
      const { r, a, b } = route({ ...BOX, kind }, { x: 320, z: 170, kind }, { routing: 'straight' })
      expect(gapToOutline(a, first(r)), kind).toBeLessThan(1e-6)
      expect(gapToOutline(b, last(r)), kind).toBeLessThan(1e-6)
    }
  })

  it('goes through the middle of explicit sides', () => {
    const { r } = route(BOX, { x: 300, z: 150 }, { routing: 'straight', sourceSide: 's', targetSide: 'n' })
    expect(plan(first(r))).toEqual({ x: 0, z: 40 })
    expect(plan(last(r))).toEqual({ x: 300, z: 110 })
    expect([r.sourceSide, r.targetSide]).toEqual(['s', 'n'])
  })

  it('floats the free end toward a fixed one', () => {
    const { r, b } = route(BOX, { x: 300, z: 150 }, { routing: 'straight', sourceSide: 'e' })
    expect(plan(first(r))).toEqual({ x: 80, z: 0 })
    expect(gapToOutline(b, last(r))).toBeLessThan(1e-6)
    expect(r.targetSide).toBe('w')
  })

  it('reports the sides the line actually leaves through', () => {
    expect(route(BOX, { x: 300, z: 20 }, { routing: 'straight' }).r.sourceSide).toBe('e')
    expect(route(BOX, { x: 20, z: 300 }, { routing: 'straight' }).r.sourceSide).toBe('s')
    expect(route(BOX, { x: -300, z: 20 }, { routing: 'straight' }).r.targetSide).toBe('e')
  })

  it('is a direct line in 3D between different layers', () => {
    const { r, doc, a, b } = route(BOX, { x: 400, z: 200, layer: 1 }, { routing: 'straight' }, 2)
    expect(r.points).toHaveLength(2)
    expect(first(r).y).toBe(edgeAttachY(doc, a))
    expect(last(r).y).toBe(edgeAttachY(doc, b))
    expect(last(r).y - first(r).y).toBe(240)
    const t = r.tangentAt(0.5)
    expect(t.y).toBeGreaterThan(0.3)
    expect(Math.hypot(t.x, t.y, t.z)).toBeCloseTo(1, 12)
  })

  it('still gives a line for shapes in the same place', () => {
    const { r } = route(BOX, BOX, { routing: 'straight' })
    expectFinite(r)
    expect(r.length).toBeGreaterThan(1)
  })
})

describe('orthogonal connectors with free sides', () => {
  it('is a straight line between shapes that are aligned', () => {
    const across = route(BOX, { x: 300, z: 0 }).r
    expect(across.points).toEqual([
      { x: 80, y: 12, z: 0 },
      { x: 220, y: 12, z: 0 },
    ])
    expect([across.sourceSide, across.targetSide]).toEqual(['e', 'w'])
    const down = route(BOX, { x: 0, z: 200 }).r
    expect(down.points).toEqual([
      { x: 0, y: 12, z: 40 },
      { x: 0, y: 12, z: 160 },
    ])
    expect([down.sourceSide, down.targetSide]).toEqual(['s', 'n'])
  })

  it('uses left / right sides when the horizontal gap dominates', () => {
    const { r } = route(BOX, { x: 400, z: 200 })
    expect([r.sourceSide, r.targetSide]).toEqual(['e', 'w'])
    // A Z through the middle of the gap (80 … 320).
    expect(r.points.map(plan)).toEqual([
      { x: 80, z: 0 },
      { x: 200, z: 0 },
      { x: 200, z: 200 },
      { x: 320, z: 200 },
    ])
    expect([route(BOX, { x: -400, z: 200 }).r.sourceSide, route(BOX, { x: -400, z: 200 }).r.targetSide]).toEqual(['w', 'e'])
  })

  it('uses top / bottom sides when the vertical gap dominates', () => {
    const { r } = route(BOX, { x: 200, z: 400 })
    expect([r.sourceSide, r.targetSide]).toEqual(['s', 'n'])
    expect(r.points.map(plan)).toEqual([
      { x: 0, z: 40 },
      { x: 0, z: 200 },
      { x: 200, z: 200 },
      { x: 200, z: 360 },
    ])
    expect(route(BOX, { x: 200, z: -400 }).r.sourceSide).toBe('n')
  })

  it('picks the pair of sides that has a gap to bend in', () => {
    // Side by side but far apart vertically in centre terms: only left / right has free space between.
    const { r } = route({ ...BOX, size: { depth: 400 } }, { x: 300, z: 150 })
    expect([r.sourceSide, r.targetSide]).toEqual(['e', 'w'])
    expect(r.points).toHaveLength(4)
  })

  it('rounds its corners with the standard radius', () => {
    const { r } = route(BOX, { x: 400, z: 200 })
    const corner = { x: 200, y: 12, z: 0 }
    const nearest = Math.min(...r.samples.map((p) => dist(p, corner)))
    expect(nearest).toBeCloseTo(ROUTE_METRICS.cornerRadius * (Math.SQRT2 - 1), 1)
    expect(sharpestTurn(r.samples)).toBeLessThan(15)
    expect(r.samples.length).toBeGreaterThan(12)
  })

  it('reduces the radius where a leg is short', () => {
    const { r } = route(BOX, { x: 300, z: 6 })
    // The jog is 6 long, shared 3 / 3 by its two corners.
    for (const p of r.samples) expect(p.z).toBeGreaterThanOrEqual(-1e-9)
    expect(sharpestTurn(r.samples)).toBeLessThan(40)
    expect(r.length).toBeLessThan(140 + 6)
  })

  it('puts the label in the middle of the longest leg', () => {
    const { r } = route(BOX, { x: 400, z: 200 })
    expect(r.labelAt).toEqual({ x: 200, y: 12, z: 100 })
  })
})

describe('orthogonal connectors with fixed sides', () => {
  const SIDES: AnchorSide[] = ['n', 's', 'e', 'w']
  const OUT: Record<string, Vec2> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } }
  const PLACES: Array<[string, number, number]> = [
    ['to the right', 400, 0],
    ['down and right', 400, 250],
    ['below', 0, 300],
    ['down and left', -400, 250],
    ['to the left', -400, 0],
    ['up and left', -400, -250],
    ['above', 0, -300],
    ['up and right', 400, -250],
  ]

  for (const [place, x, z] of PLACES) {
    it(`leaves and arrives square to the sides, round both shapes, with the target ${place}`, () => {
      for (const sourceSide of SIDES) {
        for (const targetSide of SIDES) {
          const { r, a, b } = route(BOX, { x, z }, { sourceSide, targetSide })
          const label = `${sourceSide} → ${targetSide}`
          expectFinite(r)
          expectOrthogonal(r.points)
          expect(r.points.length - 2, label).toBeLessThanOrEqual(4)
          // Through the middle of each side.
          const from = OUT[sourceSide]
          const to = OUT[targetSide]
          expect(plan(first(r)), label).toEqual({ x: from.x * 80, z: from.z * 40 })
          expect(plan(last(r)), label).toEqual({ x: x + to.x * 80, z: z + to.z * 40 })
          // Out along the source side's normal, in against the target's.
          const leave = r.tangentAt(0)
          const arrive = r.tangentAt(1)
          expect(leave.x * from.x + leave.z * from.z, label).toBeCloseTo(1, 9)
          expect(arrive.x * to.x + arrive.z * to.z, label).toBeCloseTo(-1, 9)
          // Never through either shape.
          expect(passesThrough(r.samples, a), label).toBe(false)
          expect(passesThrough(r.samples, b), label).toBe(false)
          expect([r.sourceSide, r.targetSide]).toEqual([sourceSide, targetSide])
        }
      }
    })
  }

  it('makes an L between sides at right angles', () => {
    const { r } = route(BOX, { x: 400, z: 250 }, { sourceSide: 'e', targetSide: 'n' })
    expect(r.points.map(plan)).toEqual([
      { x: 80, z: 0 },
      { x: 400, z: 0 },
      { x: 400, z: 210 },
    ])
  })

  it('makes a U between sides that look the same way', () => {
    const { r } = route(BOX, { x: 300, z: 60 }, { sourceSide: 'e', targetSide: 'e' })
    expect(r.points.map(plan)).toEqual([
      { x: 80, z: 0 },
      { x: 408, z: 0 },
      { x: 408, z: 60 },
      { x: 380, z: 60 },
    ])
  })

  it('loops round to a target behind the source side', () => {
    const { r, a, b } = route(BOX, { x: -300, z: 0 }, { sourceSide: 'e', targetSide: 'e' })
    expect(r.points).toHaveLength(6)
    expect(plan(r.points[1])).toEqual({ x: 108, z: 0 })
    expect(passesThrough(r.samples, a)).toBe(false)
    expect(passesThrough(r.samples, b)).toBe(false)
  })

  it('chooses the free side that gives the fewest bends when the other is fixed', () => {
    expect(route(BOX, { x: 400, z: 250 }, { sourceSide: 's' }).r.targetSide).toBe('w')
    expect(route(BOX, { x: 400, z: 250 }, { targetSide: 'n' }).r.sourceSide).toBe('e')
    expect(route(BOX, { x: 400, z: 0 }, { sourceSide: 'e' }).r.targetSide).toBe('w')
    expect(route(BOX, { x: 400, z: 250 }, { sourceSide: 's' }).r.points).toHaveLength(3)
  })

  it('copes with overlapping shapes and shapes in the same place', () => {
    for (const [x, z] of [
      [60, 30],
      [0, 0],
      [160, 0],
      [10, 80],
    ]) {
      for (const sourceSide of [...SIDES, 'auto'] as AnchorSide[]) {
        for (const targetSide of [...SIDES, 'auto'] as AnchorSide[]) {
          for (const routing of ['orthogonal', 'curved', 'straight'] as EdgeRouting[]) {
            const { r } = route(BOX, { x, z }, { sourceSide, targetSide, routing })
            expectFinite(r)
            expect(r.points.length).toBeGreaterThanOrEqual(2)
            expect(r.samples.length).toBeGreaterThanOrEqual(2)
            expect(r.length).toBeGreaterThan(0)
          }
        }
      }
    }
  })
})

describe('attach points', () => {
  it('sit on the outline of every kind of shape, at the connector height', () => {
    const kinds: ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'pipe', 'person', 'actor', 'note', 'text', 'zone', 'image']
    for (const kind of kinds) {
      for (const [sourceSide, targetSide] of [
        ['e', 'w'],
        ['s', 'n'],
        ['n', 's'],
        ['w', 'e'],
      ] as Array<[AnchorSide, AnchorSide]>) {
        const { r, doc, a, b } = route({ ...BOX, kind }, { x: 700, z: 500, kind }, { sourceSide, targetSide })
        expectAttached(a, first(r), sourceSide, `${kind} ${sourceSide}`)
        expectAttached(b, last(r), targetSide, `${kind} ${targetSide}`)
        expect(first(r).y).toBe(edgeAttachY(doc, a))
        expect(last(r).y).toBe(edgeAttachY(doc, b))
      }
    }
  })

  it('meets a diamond at its tip and a parallelogram on its slanted side', () => {
    const diamond = route({ ...BOX, kind: 'diamond' }, { x: 400, z: 0 }).r
    expect(plan(first(diamond))).toEqual({ x: 75, z: 0 })
    const slanted = route({ ...BOX, kind: 'parallelogram' }, { x: 400, z: 0 }).r
    // Width 170, skew 32: the east side crosses the centre line 16 inside the bounding box.
    expect(first(slanted).x).toBeCloseTo(69, 6)
  })

  it('stay on their side of the stage when the shape is rotated: east is still east of a box turned a quarter', () => {
    const { r, a } = route({ ...BOX, rotation: 90 }, { x: 300, z: 0 }, { sourceSide: 'e', targetSide: 'w' })
    // Turned a quarter the box stands 80 wide and 160 deep: its east side is 40 from its centre.
    expect(first(r).x).toBeCloseTo(40, 6)
    expect(first(r).z).toBeCloseTo(0, 6)
    expect(gapToOutline(a, first(r))).toBeLessThan(1e-6)
    expect(r.tangentAt(0).x).toBeCloseTo(1, 9)
    expect(r.points).toHaveLength(2)
  })

  it('stay on their line of the stage through a whole turn of the shape, and move no further than its outline did', () => {
    let before: Vec3 | null = null
    for (let rotation = 0; rotation <= 360; rotation += 15) {
      const { r, a } = route({ ...BOX, rotation }, { x: 400, z: 0 }, { sourceSide: 'e', targetSide: 'w' })
      const at = first(r)
      expect(r.sourceSide, `${rotation}°`).toBe('e')
      expect(at.z, `${rotation}°`).toBeCloseTo(0, 6)
      expect(gapToOutline(a, at), `${rotation}°`).toBeLessThan(1e-6)
      expect(r.tangentAt(0).x, `${rotation}°`).toBeCloseTo(1, 9)
      // A corner of the box, 89.5 from the centre, travels 23.5 in a step of 15°: nothing of its outline moves further.
      if (before) expect(Math.abs(at.x - before.x), `${rotation}°`).toBeLessThan(23.5)
      before = at
    }
  })

  it('meet a shape turned 45° where the level line through its centre first meets it, and leave along the stage', () => {
    // A box 160 by 80 is met on the long edge that has come to face north-east; a square one at its east corner.
    const wide = route({ ...BOX, kind: 'box', rotation: 45 }, { x: 400, z: 0 }, { sourceSide: 'e', targetSide: 'w' })
    const square = route({ ...BOX, kind: 'box', size: { width: 80, depth: 80 }, rotation: 45 }, { x: 400, z: 0 }, { sourceSide: 'e', targetSide: 'w' })
    for (const { r } of [wide, square]) {
      expect(first(r).x).toBeCloseTo(40 * Math.SQRT2, 6)
      expect(first(r).z).toBeCloseTo(0, 6)
      expectOrthogonal(r.points)
    }
  })

  it('keep the place a person gave them along a side, on the shape as it stands', () => {
    // A third of the way down the east side: of the 80 the box is deep, and of the 160 it is deep after a quarter turn.
    const flat = route(BOX, { x: 400, z: 0 }, { sourceSide: 'e', sourceOffset: 1 / 3, targetSide: 'w' })
    const turned = route({ ...BOX, rotation: 90 }, { x: 400, z: 0 }, { sourceSide: 'e', sourceOffset: 1 / 3, targetSide: 'w' })
    expect(plan(first(flat.r)).x).toBeCloseTo(80, 6)
    expect(plan(first(flat.r)).z).toBeCloseTo((40 * 0.98) / 3, 6)
    expect(plan(first(turned.r)).x).toBeCloseTo(40, 6)
    expect(plan(first(turned.r)).z).toBeCloseTo((80 * 0.98) / 3, 6)
  })

  it('pick the side of the stage that faces the other shape, however the shape is rotated', () => {
    const { r, a } = route({ ...BOX, rotation: 90 }, { x: 300, z: 0 })
    expect(r.sourceSide).toBe('e')
    expect(first(r).x).toBeCloseTo(40, 9)
    expect(first(r).z).toBeCloseTo(0, 9)
    expect(gapToOutline(a, first(r))).toBeLessThan(1e-6)
    expect(r.points).toHaveLength(2)
  })

  it('stay on the outline at any angle, and the route stays axis-aligned', () => {
    for (const rotation of [-170, -90, -45, -20, 20, 45, 60, 135, 180, 270]) {
      for (const kind of ['roundedBox', 'diamond', 'cloud', 'hexagon'] as ShapeKind[]) {
        const { r, a, b } = route({ ...BOX, kind, rotation }, { x: 420, z: 260, kind, rotation: rotation / 2 })
        const label = `${kind} at ${rotation}°`
        expectFinite(r)
        expect(gapToOutline(a, first(r)), label).toBeLessThan(1e-6)
        expect(gapToOutline(b, last(r)), label).toBeLessThan(1e-6)
        expectOrthogonal(r.points)
      }
    }
  })

  it('keeps the four sides apart on a shape turned exactly 45°', () => {
    const leaving = new Set<string>()
    for (const sourceSide of ['n', 's', 'e', 'w'] as AnchorSide[]) {
      const { r } = route({ ...BOX, rotation: 45 }, { x: 900, z: 900 }, { sourceSide, targetSide: 'n' })
      const t = r.tangentAt(0)
      leaving.add(`${Math.round(t.x)},${Math.round(t.z)}`)
    }
    expect(leaving.size).toBe(4)
  })
})

describe('curved connectors', () => {
  it('leaves and arrives square to the sides, smoothly', () => {
    const { r, a, b } = route(BOX, { x: 300, z: 150 }, { routing: 'curved' })
    expect([r.sourceSide, r.targetSide]).toEqual(['e', 'w'])
    expect(plan(first(r))).toEqual({ x: 80, z: 0 })
    expect(plan(last(r))).toEqual({ x: 220, z: 150 })
    expect(r.tangentAt(0).x).toBeGreaterThan(0.99)
    expect(r.tangentAt(1).x).toBeGreaterThan(0.99)
    expect(r.samples.length).toBeGreaterThan(20)
    expect(sharpestTurn(r.samples)).toBeLessThan(8)
    expect(gapToOutline(a, r.samples[0])).toBeLessThan(1e-6)
    expect(gapToOutline(b, r.samples[r.samples.length - 1])).toBeLessThan(1e-6)
  })

  it('is a straight line between aligned shapes', () => {
    const { r } = route(BOX, { x: 300, z: 0 }, { routing: 'curved' })
    expect(r.samples).toHaveLength(2)
    expect(r.length).toBeCloseTo(140, 9)
  })

  it('leaves a rotated shape along the stage, not square to its slanted side', () => {
    const { r } = route({ ...BOX, rotation: 30 }, { x: 400, z: 0 }, { routing: 'curved', sourceSide: 'e', targetSide: 'w' })
    const t = r.tangentAt(0)
    expect(t.x).toBeGreaterThan(0.99)
    expect(Math.abs(t.z)).toBeLessThan(0.02)
  })

  it('goes round the shapes, still smoothly, when the target is not out in front', () => {
    const cases: Array<[string, { x: number; z: number }, EdgeSpec]> = [
      ['same way (a U)', { x: 300, z: 60 }, { sourceSide: 'e', targetSide: 'e' }],
      ['behind the source side', { x: -300, z: 0 }, { sourceSide: 'e', targetSide: 'w' }],
      ['behind and below', { x: -300, z: 200 }, { sourceSide: 'e', targetSide: 'w' }],
      ['round to the far side', { x: 0, z: 300 }, { sourceSide: 'n', targetSide: 's' }],
    ]
    for (const [name, target, edge] of cases) {
      const { r, a, b } = route(BOX, target, { routing: 'curved', ...edge })
      expectFinite(r)
      expect(passesThrough(r.samples, a), name).toBe(false)
      expect(passesThrough(r.samples, b), name).toBe(false)
      expect(sharpestTurn(r.samples), name).toBeLessThan(15)
      expect(gapToOutline(a, first(r)), name).toBeLessThan(1e-6)
      expect(gapToOutline(b, last(r)), name).toBeLessThan(1e-6)
    }
    // Out along the source side, in against the target side.
    const { r } = route(BOX, { x: 300, z: 60 }, { routing: 'curved', sourceSide: 'e', targetSide: 'e' })
    expect(r.tangentAt(0).x).toBeGreaterThan(0.98)
    expect(r.tangentAt(1).x).toBeLessThan(-0.98)
  })

  /** Radius of the tightest bend of the drawn path on the plan: the circle through each three samples in a row. */
  function tightestBend(samples: readonly Vec3[]): number {
    let tightest = Infinity
    for (let i = 1; i + 1 < samples.length; i++) {
      const [p, q, r] = [samples[i - 1], samples[i], samples[i + 1]].map(plan)
      const a = Math.hypot(q.x - p.x, q.z - p.z)
      const b = Math.hypot(r.x - q.x, r.z - q.z)
      const c = Math.hypot(r.x - p.x, r.z - p.z)
      const twiceArea = Math.abs((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x))
      if (twiceArea > 1e-9) tightest = Math.min(tightest, (a * b * c) / (2 * twiceArea))
    }
    return tightest
  }

  it('goes round in wide bends, not in rounded-off corners', () => {
    const cases: Array<[string, { x: number; z: number }, EdgeSpec]> = [
      ['same way (a U)', { x: 300, z: 60 }, { sourceSide: 'e', targetSide: 'e' }],
      ['behind the source side', { x: -300, z: 0 }, { sourceSide: 'e', targetSide: 'w' }],
      ['behind and below', { x: -300, z: 200 }, { sourceSide: 'e', targetSide: 'w' }],
      ['round to the far side', { x: 0, z: 300 }, { sourceSide: 'n', targetSide: 's' }],
    ]
    for (const [name, target, edge] of cases) {
      const { r } = route(BOX, target, { routing: 'curved', ...edge })
      // No bend anywhere is tighter than this, and no two pieces of the drawn path meet at more than a few degrees.
      expect(tightestBend(r.samples), name).toBeGreaterThan(29)
      expect(sharpestTurn(r.samples), name).toBeLessThan(4)
      // Straight where the arrowheads sit.
      const run = ROUTE_METRICS.endReserve - 1e-6
      expect(dist(r.samples[0], r.samples[1]), name).toBeGreaterThan(run)
      expect(dist(r.samples[r.samples.length - 2], r.samples[r.samples.length - 1]), name).toBeGreaterThan(run)
    }
  })

  it('turns back on itself in one even half circle', () => {
    // East out of `a`, round the far side of `b` and back into its east side, 60 further down the page.
    const { r } = route(BOX, { x: 300, z: 60 }, { routing: 'curved', sourceSide: 'e', targetSide: 'e' })
    const furthest = Math.max(...r.samples.map((p) => p.x))
    const centre = { x: furthest - 30, z: 30 }
    const turning = r.samples.filter((p) => p.x > centre.x + 1e-6)
    expect(turning.length).toBeGreaterThan(40)
    for (const p of turning) expect(Math.hypot(p.x - centre.x, p.z - centre.z)).toBeCloseTo(30, 6)
    // The turn stands clear of the shape it goes round, with a straight run into its side after it.
    expect(centre.x - 380).toBeGreaterThanOrEqual(ROUTE_METRICS.endReserve)
  })

  it('keeps its bends clear of shapes that leave little room', () => {
    // `b` stands 15 to the left of `a`, and the connector must come in through that gap to b's east side.
    const { r, a, b } = route(BOX, { x: -175, z: 0 }, { routing: 'curved', sourceSide: 'e', targetSide: 'e' })
    expectFinite(r)
    expect(passesThrough(r.samples, a)).toBe(false)
    expect(passesThrough(r.samples, b)).toBe(false)
    expect(sharpestTurn(r.samples)).toBeLessThan(15)
    expect(gapToOutline(b, last(r))).toBeLessThan(1e-6)
    expect(r.tangentAt(1).x).toBeLessThan(-0.98)
  })

  it('goes round smoothly between layers too, rising all the way', () => {
    const { r, doc, a, b } = route(BOX, { x: -300, z: 0, layer: 1 }, { routing: 'curved', sourceSide: 'e', targetSide: 'w' }, 2)
    expect(first(r).y).toBe(edgeAttachY(doc, a))
    expect(last(r).y).toBe(edgeAttachY(doc, b))
    expect(passesThrough(r.samples, a)).toBe(false)
    expect(passesThrough(r.samples, b)).toBe(false)
    for (let i = 1; i < r.samples.length; i++) expect(r.samples[i].y).toBeGreaterThanOrEqual(r.samples[i - 1].y - 1e-9)
    // The long straight runs carry the climb in short pieces, so the rise bends nowhere either.
    expect(sharpestTurn(r.samples)).toBeLessThan(6)
    expect(Math.abs(r.tangentAt(0).y)).toBeLessThan(0.05)
    expect(Math.abs(r.tangentAt(1).y)).toBeLessThan(0.05)
  })

  it('gives two connectors that go round the same way a lane each', () => {
    const doc = makeDoc(
      [{ id: 'a', ...BOX }, { id: 'b', x: 300, z: 60 }],
      [
        { routing: 'curved', sourceSide: 'e', targetSide: 'e' },
        { routing: 'curved', sourceSide: 'e', targetSide: 'e' },
      ],
    )
    const [p, q] = ['e1', 'e2'].map((id) => getRoutes(doc).get(id)!)
    for (const r of [p, q]) {
      expectFinite(r)
      expect(sharpestTurn(r.samples)).toBeLessThan(15)
      expect(passesThrough(r.samples, doc.nodes.a)).toBe(false)
      expect(passesThrough(r.samples, doc.nodes.b)).toBe(false)
      expect(gapToOutline(doc.nodes.a, first(r))).toBeLessThan(1e-6)
      expect(gapToOutline(doc.nodes.b, last(r))).toBeLessThan(1e-6)
    }
    expect(Math.abs(first(p).z - first(q).z)).toBeGreaterThan(8)
  })

  it('still sweeps across in one curve when each end is in front of the other', () => {
    const { r } = route(BOX, { x: 400, z: 250 }, { routing: 'curved', sourceSide: 'e', targetSide: 'n' })
    expect(r.points).toHaveLength(2)
    expect(r.tangentAt(0).x).toBeGreaterThan(0.98)
    expect(r.tangentAt(1).z).toBeGreaterThan(0.98)
  })

  it('makes a smooth S in elevation between layers', () => {
    const { r, doc, a, b } = route(BOX, { x: 400, z: 200, layer: 1 }, { routing: 'curved' }, 2)
    expect(first(r).y).toBe(edgeAttachY(doc, a))
    expect(last(r).y).toBe(edgeAttachY(doc, b))
    // Level where it leaves and arrives, climbing all the way in between.
    expect(Math.abs(r.tangentAt(0).y)).toBeLessThan(0.05)
    expect(Math.abs(r.tangentAt(1).y)).toBeLessThan(0.05)
    expect(r.tangentAt(0.5).y).toBeGreaterThan(0.4)
    for (let i = 1; i < r.samples.length; i++) expect(r.samples[i].y).toBeGreaterThanOrEqual(r.samples[i - 1].y - 1e-9)
    expect(sharpestTurn(r.samples)).toBeLessThan(10)
  })
})

describe('different elevations', () => {
  it('connects stacked shapes straight up, top face to bottom face', () => {
    const { r, doc, a, b } = route(BOX, { x: 0, z: 0, layer: 1 }, {}, 2)
    expect(r.points).toEqual([
      { x: 0, y: nodeTopY(doc, a), z: 0 },
      { x: 0, y: nodeBaseY(doc, b), z: 0 },
    ])
    expect([r.sourceSide, r.targetSide]).toEqual(['up', 'down'])
    expect(r.tangentAt(0.5)).toEqual({ x: 0, y: 1, z: 0 })
    expect(r.length).toBe(240 - 28)
  })

  it('connects straight down when the source is the upper shape', () => {
    const { r, doc, a, b } = route({ ...BOX, layer: 1 }, BOX, {}, 2)
    expect([r.sourceSide, r.targetSide]).toEqual(['down', 'up'])
    expect(first(r).y).toBe(nodeBaseY(doc, a))
    expect(last(r).y).toBe(nodeTopY(doc, b))
    expect(r.tangentAt(0.5)).toEqual({ x: 0, y: -1, z: 0 })
  })

  it('does the same for every routing mode and for shapes that only partly overlap', () => {
    for (const routing of ['orthogonal', 'straight', 'curved'] as EdgeRouting[]) {
      const { r, a, b } = route(BOX, { x: 50, z: 20, layer: 1 }, { routing }, 2)
      expect(r.points).toHaveLength(2)
      expect(plan(first(r))).toEqual(plan(last(r)))
      expect([r.sourceSide, r.targetSide]).toEqual(['up', 'down'])
      // The line stands inside both footprints.
      for (const node of [a, b]) {
        const bounds = footprintBounds(node)
        expect(first(r).x).toBeGreaterThan(bounds.minX)
        expect(first(r).x).toBeLessThan(bounds.maxX)
      }
    }
  })

  it('stacks shapes lifted off the same layer too', () => {
    const { r } = route(BOX, { x: 0, z: 0, lift: 100 })
    expect([r.sourceSide, r.targetSide]).toEqual(['up', 'down'])
    expect(r.points).toEqual([
      { x: 0, y: 28, z: 0 },
      { x: 0, y: 100, z: 0 },
    ])
  })

  it('changes elevation in one riser in the middle of the route', () => {
    const { r, doc, a, b } = route(BOX, { x: 400, z: 0, layer: 1 }, {}, 2)
    const low = edgeAttachY(doc, a)
    const high = edgeAttachY(doc, b)
    expect(r.points).toEqual([
      { x: 80, y: low, z: 0 },
      { x: 200, y: low, z: 0 },
      { x: 200, y: high, z: 0 },
      { x: 320, y: high, z: 0 },
    ])
    expectOrthogonal(r.points)
    expect(sharpestTurn(r.samples)).toBeLessThan(15)
  })

  it('runs at the source height before the riser and at the target height after it', () => {
    const { r, doc, a, b } = route(BOX, { x: 400, z: 300, layer: 1 }, { sourceSide: 'e', targetSide: 'n' }, 2)
    const low = edgeAttachY(doc, a)
    const high = edgeAttachY(doc, b)
    const risers = r.points.filter((p, i) => i > 0 && Math.abs(p.y - r.points[i - 1].y) > 1e-6)
    expect(risers).toHaveLength(1)
    let climbed = false
    for (const p of r.points) {
      if (p.y === high) climbed = true
      expect(p.y).toBe(climbed ? high : low)
    }
    expectOrthogonal(r.points)
    // In the middle: about as much route before the riser as after it.
    const at = r.points.findIndex((p) => p.y === high)
    const before = r.points.slice(0, at).reduce((sum, p, i, all) => (i ? sum + dist(p, all[i - 1]) : 0), 0)
    const after = r.points.slice(at).reduce((sum, p, i, all) => (i ? sum + dist(p, all[i - 1]) : 0), 0)
    expect(Math.abs(before - after)).toBeLessThan(ROUTE_METRICS.cornerRadius * 4 + 1)
  })

  it('goes down as readily as up, and handles a lifted neighbour', () => {
    const down = route({ ...BOX, layer: 1 }, { x: 400, z: 0 }, {}, 2).r
    expect(first(down).y).toBe(252)
    expect(last(down).y).toBe(12)
    expectOrthogonal(down.points)
    const lifted = route(BOX, { x: 300, z: 0, lift: 60 }).r
    expect(lifted.points.map((p) => p.y)).toEqual([12, 12, 72, 72])
  })

  it('climbs evenly, without a riser, between shapes of different thickness on one layer', () => {
    const { r, doc, a, b } = route({ ...BOX, kind: 'person' }, { x: 300, z: 0 })
    expect(edgeAttachY(doc, a)).not.toBe(edgeAttachY(doc, b))
    expect(r.points).toHaveLength(2)
    expect(first(r).y).toBe(edgeAttachY(doc, a))
    expect(last(r).y).toBe(edgeAttachY(doc, b))
  })

  it('attaches to the centre of the top and bottom faces when asked', () => {
    const { r, doc, a, b } = route(BOX, { x: 120, z: 40, layer: 1 }, { sourceSide: 'up', targetSide: 'down' }, 2)
    expect(first(r)).toEqual({ x: 0, y: nodeTopY(doc, a), z: 0 })
    expect(last(r)).toEqual({ x: 120, y: nodeBaseY(doc, b), z: 40 })
    expectOrthogonal(r.points)
    expect(r.tangentAt(0)).toEqual({ x: 0, y: 1, z: 0 })
    expect(r.tangentAt(1)).toEqual({ x: 0, y: 1, z: 0 })
    expect([r.sourceSide, r.targetSide]).toEqual(['up', 'down'])
  })

  it('routes from a top face to a side: up, across, down and in', () => {
    const { r, doc, a } = route(BOX, { x: 300, z: 0 }, { sourceSide: 'up', targetSide: 'w' })
    expect(first(r)).toEqual({ x: 0, y: nodeTopY(doc, a), z: 0 })
    expect(plan(last(r))).toEqual({ x: 220, z: 0 })
    expectOrthogonal(r.points)
    expect(r.tangentAt(0)).toEqual({ x: 0, y: 1, z: 0 })
    expect(r.tangentAt(1)).toEqual({ x: 1, y: 0, z: 0 })
  })

  it('routes from a side into a bottom face on the layer above', () => {
    const { r, doc, b } = route(BOX, { x: 300, z: 0, layer: 1 }, { sourceSide: 'e', targetSide: 'down' }, 2)
    expect(last(r)).toEqual({ x: 300, y: nodeBaseY(doc, b), z: 0 })
    expectOrthogonal(r.points)
    expect(r.tangentAt(1)).toEqual({ x: 0, y: 1, z: 0 })
  })

  it('gives finite routes for every combination of faces and sides', () => {
    const all: AnchorSide[] = ['auto', 'n', 's', 'e', 'w', 'up', 'down']
    for (const sourceSide of all) {
      for (const targetSide of all) {
        for (const routing of ['orthogonal', 'curved', 'straight'] as EdgeRouting[]) {
          for (const target of [
            { x: 300, z: 120, layer: 1 },
            { x: 20, z: 10, layer: 1 },
            { x: 300, z: 120, layer: 0 },
          ]) {
            const { r } = route(BOX, target, { sourceSide, targetSide, routing }, 2)
            expectFinite(r)
            if (routing === 'orthogonal') expectOrthogonal(r.points)
            if (sourceSide !== 'auto') expect(r.sourceSide).toBe(sourceSide)
            if (targetSide !== 'auto') expect(r.targetSide).toBe(targetSide)
          }
        }
      }
    }
  })
})

describe('bend points', () => {
  function gapToRoute(samples: readonly Vec3[], p: Vec2): number {
    let best = Infinity
    for (let i = 0; i + 1 < samples.length; i++) {
      const s = samples[i]
      const e = samples[i + 1]
      const ex = e.x - s.x
      const ez = e.z - s.z
      const len2 = ex * ex + ez * ez
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - s.x) * ex + (p.z - s.z) * ez) / len2)) : 0
      best = Math.min(best, Math.hypot(p.x - (s.x + ex * t), p.z - (s.z + ez * t)))
    }
    return best
  }

  const via = [
    { x: 140, z: -100 },
    { x: 300, z: -100 },
  ]

  it('orthogonal: axis-aligned legs through every point, in order', () => {
    const { r } = route(BOX, { x: 400, z: 100 }, { waypoints: via })
    expectOrthogonal(r.points)
    for (const p of via) expect(gapToRoute(r.points, p)).toBeLessThan(1e-6)
    const at = via.map((p) => r.points.findIndex((q) => Math.abs(q.x - p.x) < 1e-6 && Math.abs(q.z - p.z) < 1e-6))
    expect(at[0]).toBeGreaterThan(0)
    expect(at[1]).toBeGreaterThan(at[0])
    expect(r.tangentAt(0)).toEqual({ x: 1, y: 0, z: 0 })
    expect(r.tangentAt(1)).toEqual({ x: 1, y: 0, z: 0 })
  })

  it('orthogonal: moving a bend point on the middle leg slides that leg', () => {
    const { r } = route(BOX, { x: 400, z: 100 }, { waypoints: [{ x: 240, z: 50 }] })
    expect(r.points.map(plan)).toEqual([
      { x: 80, z: 0 },
      { x: 240, z: 0 },
      { x: 240, z: 100 },
      { x: 320, z: 100 },
    ])
  })

  it('straight: a polyline through the points, floating at both ends', () => {
    const { r, a, b } = route(BOX, { x: 400, z: 100 }, { routing: 'straight', waypoints: via })
    expect(r.points).toHaveLength(4)
    expect(r.points.slice(1, 3).map(plan)).toEqual(via)
    expect(gapToOutline(a, first(r))).toBeLessThan(1e-6)
    expect(gapToOutline(b, last(r))).toBeLessThan(1e-6)
    expect(r.samples).toHaveLength(4)
  })

  it('curved: a smooth curve through the points', () => {
    const { r } = route(BOX, { x: 400, z: 100 }, { routing: 'curved', waypoints: via })
    for (const p of via) expect(gapToRoute(r.samples, p)).toBeLessThan(1e-6)
    expect(sharpestTurn(r.samples)).toBeLessThan(12)
    expect(r.tangentAt(0).x).toBeGreaterThan(0.99)
  })

  it('ignores bend points that are not numbers', () => {
    const { r } = route(BOX, { x: 400, z: 100 }, { waypoints: [{ x: Number.NaN, z: 3 }] })
    expectFinite(r)
    expect(r.points).toHaveLength(4)
  })

  it('carries bend points across layers with a single riser', () => {
    const { r } = route(BOX, { x: 400, z: 100, layer: 1 }, { waypoints: via }, 2)
    expectOrthogonal(r.points)
    expect(r.points.filter((p, i) => i > 0 && Math.abs(p.y - r.points[i - 1].y) > 1e-6)).toHaveLength(1)
  })
})

describe('connectors between the same two shapes', () => {
  /** Smallest distance between the middle halves of two drawn paths. */
  function clearance(p: RoutedEdge, q: RoutedEdge): number {
    let best = Infinity
    for (let i = 5; i <= 15; i++) {
      for (let k = 0; k <= 100; k++) best = Math.min(best, dist(p.pointAt(i / 20), q.pointAt(k / 100)))
    }
    return best
  }

  function pair(first: EdgeSpec, second: EdgeSpec, b = { x: 300, z: 60 }) {
    const doc = makeDoc([{ id: 'a', ...BOX }, { id: 'b', ...b }], [first, second])
    const routes = getRoutes(doc)
    return { doc, p: routes.get('e1')!, q: routes.get('e2')! }
  }

  it('do not lie on top of each other, whichever way they run', () => {
    for (const routing of ['orthogonal', 'straight', 'curved'] as EdgeRouting[]) {
      for (const reversed of [false, true]) {
        const { doc, p, q } = pair({ routing }, reversed ? { routing, source: 'b', target: 'a' } : { routing })
        const label = `${routing}${reversed ? ', opposite directions' : ''}`
        expect(clearance(p, q), label).toBeGreaterThan(8)
        for (const r of [p, q]) {
          expectFinite(r)
          const from = doc.nodes[doc.edges[r.id].source.nodeId]
          const to = doc.nodes[doc.edges[r.id].target.nodeId]
          expect(gapToOutline(from, first(r)), label).toBeLessThan(1e-6)
          expect(gapToOutline(to, last(r)), label).toBeLessThan(1e-6)
        }
        if (routing === 'orthogonal') {
          expectOrthogonal(p.points)
          expectOrthogonal(q.points)
        }
      }
    }
  })

  it('are spread evenly either side of the middle', () => {
    const { p, q } = pair({}, {}, { x: 300, z: 0 })
    expect(first(p).z).toBeCloseTo(-first(q).z, 9)
    expect(Math.abs(first(p).z - first(q).z)).toBeCloseTo(ROUTE_METRICS.laneSpacing, 9)
    expect(first(p).x).toBe(80)
  })

  it('keep their place when the pair is listed the other way round', () => {
    const forward = pair({}, { source: 'b', target: 'a' })
    const backward = pair({ source: 'b', target: 'a' }, {})
    // Document order decides which connector gets which lane: the first always takes the same one.
    expect(forward.p.points.map(plan)).toEqual([...backward.p.points].reverse().map(plan))
  })

  it('stay centred when they use different sides', () => {
    const { p, q } = pair({ sourceSide: 'e', targetSide: 'w' }, { sourceSide: 's', targetSide: 'n' })
    expect(plan(first(p))).toEqual({ x: 80, z: 0 })
    expect(plan(first(q))).toEqual({ x: 0, z: 40 })
  })

  it('stand side by side between stacked shapes', () => {
    const doc = makeDoc([{ id: 'a', ...BOX }, { id: 'b', ...BOX, layer: 1 }], [{}, { source: 'b', target: 'a' }], 2)
    const routes = getRoutes(doc)
    const p = routes.get('e1')!
    const q = routes.get('e2')!
    expect(Math.abs(first(p).x - first(q).x)).toBeCloseTo(ROUTE_METRICS.laneSpacing, 9)
    expect(p.tangentAt(0.5)).toEqual({ x: 0, y: 1, z: 0 })
    expect(q.tangentAt(0.5)).toEqual({ x: 0, y: -1, z: 0 })
  })

  it('share the room three and more ways', () => {
    const doc = makeDoc([{ id: 'a', ...BOX }, { id: 'b', x: 300, z: 0 }], [{}, {}, {}, { source: 'b', target: 'a' }])
    const routes = getRoutes(doc)
    const offsets = ['e1', 'e2', 'e3', 'e4'].map((id) => {
      const r = routes.get(id)!
      return r.sourceSide === 'e' ? first(r).z : last(r).z
    })
    expect(new Set(offsets.map((z) => z.toFixed(3))).size).toBe(4)
    for (let i = 1; i < offsets.length; i++) expect(offsets[i] - offsets[i - 1]).toBeCloseTo(offsets[1] - offsets[0], 9)
  })
})

describe('the route as a path', () => {
  const cases: Array<[string, () => RoutedEdge]> = [
    ['straight', () => route(BOX, { x: 300, z: 150 }, { routing: 'straight' }).r],
    ['orthogonal Z', () => route(BOX, { x: 400, z: 200 }).r],
    ['orthogonal loop', () => route(BOX, { x: -300, z: 0 }, { sourceSide: 'e', targetSide: 'w' }).r],
    ['curved', () => route(BOX, { x: 300, z: 150 }, { routing: 'curved' }).r],
    ['riser', () => route(BOX, { x: 400, z: 200, layer: 1 }, {}, 2).r],
    ['stacked', () => route(BOX, { x: 0, z: 0, layer: 1 }, {}, 2).r],
    ['curved between layers', () => route(BOX, { x: 400, z: 200, layer: 1 }, { routing: 'curved' }, 2).r],
    ['rotated cloud', () => route({ ...BOX, kind: 'cloud', rotation: 20 }, { x: 400, z: 200, kind: 'hexagon' }).r],
  ]

  for (const [name, make] of cases) {
    it(`${name}: starts and ends exactly on the attach points`, () => {
      const r = make()
      expect(r.pointAt(0)).toEqual(first(r))
      expect(r.pointAt(1)).toEqual(last(r))
      expect(r.samples[0]).toEqual(first(r))
      expect(r.samples[r.samples.length - 1]).toEqual(last(r))
      expect(r.pointAt(-1)).toEqual(first(r))
      expect(r.pointAt(2)).toEqual(last(r))
      expect(r.pointAt(Number.NaN)).toEqual(first(r))
    })

    it(`${name}: pointAt moves steadily along the path`, () => {
      const r = make()
      const steps = 200
      let travelled = 0
      let previous = r.pointAt(0)
      for (let i = 1; i <= steps; i++) {
        const p = r.pointAt(i / steps)
        const step = dist(p, previous)
        // Equal steps of t are equal steps of length (a chord is never longer than its arc).
        expect(step).toBeLessThanOrEqual(r.length / steps + 1e-9)
        expect(step).toBeGreaterThan((r.length / steps) * 0.9)
        travelled += step
        previous = p
      }
      expect(travelled).toBeLessThanOrEqual(r.length + 1e-6)
      expect(travelled).toBeGreaterThan(r.length * 0.99)
    })

    it(`${name}: length is the length of the drawn path`, () => {
      const r = make()
      let sum = 0
      for (let i = 1; i < r.samples.length; i++) sum += dist(r.samples[i], r.samples[i - 1])
      expect(r.length).toBeCloseTo(sum, 6)
    })

    it(`${name}: tangents are unit vectors pointing the way pointAt travels`, () => {
      const r = make()
      for (let i = 0; i <= 50; i++) {
        const t = i / 50
        const tangent = r.tangentAt(t)
        expect(Math.hypot(tangent.x, tangent.y, tangent.z)).toBeCloseTo(1, 9)
        const a = r.pointAt(Math.max(0, t - 0.002))
        const b = r.pointAt(Math.min(1, t + 0.002))
        const dx = b.x - a.x
        const dy = b.y - a.y
        const dz = b.z - a.z
        const along = (dx * tangent.x + dy * tangent.y + dz * tangent.z) / Math.hypot(dx, dy, dz)
        expect(along).toBeGreaterThan(0.9)
      }
    })

    it(`${name}: the label sits on the path`, () => {
      const r = make()
      let best = Infinity
      for (let i = 0; i <= 2000; i++) best = Math.min(best, dist(r.pointAt(i / 2000), r.labelAt))
      expect(best).toBeLessThan(r.length / 2000 + 1e-6)
    })

    it(`${name}: nothing is NaN`, () => {
      expectFinite(make())
    })
  }

  it('reports a tiny positive length for a route with nowhere to go', () => {
    // Two boxes touching: the east side of one is the west side of the other.
    const { r } = route(BOX, { x: 160, z: 0 }, { sourceSide: 'e', targetSide: 'w' })
    expect(r.length).toBeGreaterThan(0)
    expect(r.length).toBeLessThan(1e-3)
    expect(r.pointAt(0.5)).toEqual({ x: 80, y: 12, z: 0 })
    const t = r.tangentAt(0.5)
    expect(Math.hypot(t.x, t.y, t.z)).toBeCloseTo(1, 12)
  })
})

describe('documents that are broken', () => {
  it('never produce NaN', () => {
    const doc = makeDoc(
      [
        { id: 'a', x: Number.NaN, z: 0 },
        { id: 'b', x: 300, z: Number.POSITIVE_INFINITY, size: { width: Number.NaN, depth: 0, height: -5 } },
        { id: 'c', x: 100, z: 100, rotation: Number.NaN, lift: Number.NaN },
        { id: 'd', x: 100, z: 100, size: { width: 0, depth: 0, height: 0 } },
      ],
      [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c', routing: 'curved' },
        { source: 'c', target: 'd', routing: 'straight' },
        { source: 'd', target: 'a', sourceSide: 'up', targetSide: 'down' },
        { source: 'c', target: 'a', waypoints: [{ x: Number.NaN, z: Number.NaN }] },
      ],
    )
    doc.settings.layerSpacing = Number.NaN
    const routes = getRoutes(doc)
    expect(routes.size).toBe(5)
    for (const r of routes.values()) expectFinite(r)
  })

  it('skip connectors whose shapes are gone', () => {
    const doc = makeDoc([{ id: 'a', ...BOX }], [{ source: 'a', target: 'missing' }])
    expect(getRoutes(doc).size).toBe(0)
    expect(routeEdge(doc, doc.edges.e1)).toBeNull()
  })

  it('loop a connector from a shape back to itself', () => {
    const doc = makeDoc([{ id: 'a', ...BOX }], [{ source: 'a', target: 'a' }, { source: 'a', target: 'a', routing: 'straight' }, { source: 'a', target: 'a', routing: 'curved' }])
    for (const r of getRoutes(doc).values()) {
      expectFinite(r)
      expect(r.length).toBeGreaterThan(50)
      expect([r.sourceSide, r.targetSide]).toEqual(['e', 'n'])
    }
    expect(passesThrough(getRoutes(doc).get('e1')!.samples, doc.nodes.a)).toBe(false)
    // The curved loop swings round the corner rather than cutting across it.
    expect(passesThrough(getRoutes(doc).get('e3')!.samples, doc.nodes.a)).toBe(false)
    expect(sharpestTurn(getRoutes(doc).get('e3')!.samples)).toBeLessThan(15)
    // Out along the east side, back in against the north side.
    expect(getRoutes(doc).get('e3')!.tangentAt(0).x).toBeGreaterThan(0.98)
    expect(getRoutes(doc).get('e3')!.tangentAt(1).z).toBeGreaterThan(0.98)
  })
})

describe('a connector pulled out of one of the four dots of a shape and let go on the same shape', () => {
  /** A shape with an arrow to a neighbour on its right, and a loop that leaves the shape on the side of the dot. */
  function pulledOutOf(dot: AnchorSide) {
    const doc = makeDoc([{ id: 'a', ...BOX }, { id: 'b', x: 400, z: 0 }], [{ id: 'ab' }, { id: 'loop', source: 'a', target: 'a', sourceSide: dot }])
    return { doc, r: getRoutes(doc).get('loop')! }
  }

  it.each([
    ['n', 'e'],
    ['e', 'n'],
    ['s', 'e'],
    ['w', 'n'],
  ] as const)('out of the %s dot it comes back in at the %s side: round one corner, as long as out of any other dot, never through its shape', (dot, next) => {
    const { doc, r } = pulledOutOf(dot)
    expect([r.sourceSide, r.targetSide]).toEqual([dot, next])
    expect(r.length).toBeCloseTo(pulledOutOf('n').r.length, 6)
    expect(r.length).toBeLessThan(250)
    expect(passesThrough(r.samples, doc.nodes.a)).toBe(false)
  })

  it('out of the south dot with a bend point it is drawn as it always was: through the bend point and into the north side', () => {
    const doc = makeDoc([{ id: 'a', ...BOX }], [{ id: 'loop', source: 'a', target: 'a', sourceSide: 's', waypoints: [{ x: 200, z: 0 }] }])
    const r = getRoutes(doc).get('loop')!
    expect([r.sourceSide, r.targetSide, r.points.map((p) => `${p.x},${p.z}`).join(' ')]).toEqual(['s', 'n', '0,40 0,68 200,68 200,-68 0,-68 0,-40'])
  })
})

describe('caching', () => {
  function threeShapes(): ArchDocument {
    return makeDoc(
      [
        { id: 'a', ...BOX },
        { id: 'b', x: 300, z: 0 },
        { id: 'c', x: 300, z: 300 },
        { id: 'up', x: 0, z: 0, layer: 1 },
      ],
      [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'bc', source: 'b', target: 'c' },
        { id: 'riser', source: 'a', target: 'up' },
      ],
      2,
    )
  }

  it('asks the heights of the layers once for the connectors of a drawing of 20,000 shapes, and not at each end', () => {
    // A list of shapes that can be written in place: there every asking of the heights reads each shape's layer again.
    const doc = createDocument('Many')
    doc.layers.push(createLayer('Upper', 1))
    for (let at = 0; at < 20_000; at++) {
      const node = createNode({ id: `s${at}`, layerId: doc.layers[at % 2].id, x: (at % 200) * 240, z: Math.floor(at / 200) * 200 })
      doc.nodes[node.id] = node
    }
    for (let at = 0; at < 200; at += 2) {
      const edge = createEdge({ id: `e${at}`, source: `s${at}`, target: `s${at + 1}` })
      doc.edges[edge.id] = edge
    }
    let reads = 0
    const { layerId } = doc.nodes.s0
    Object.defineProperty(doc.nodes.s0, 'layerId', { get: () => (reads++, layerId), enumerable: true })
    expect(getRoutes(doc).size).toBe(100)
    // Once an end would be over 200 readings of this one shape's layer.
    expect(reads).toBeLessThan(40)
  })

  it('is memoised per document', () => {
    const doc = threeShapes()
    expect(getRoutes(doc)).toBe(getRoutes(doc))
  })

  it('is deterministic', () => {
    const p = getRoutes(threeShapes())
    const q = getRoutes(threeShapes())
    for (const id of p.keys()) {
      expect(q.get(id)!.samples).toEqual(p.get(id)!.samples)
      expect(q.get(id)!.points).toEqual(p.get(id)!.points)
    }
  })

  it('re-routes only the connectors attached to a shape that moved', () => {
    const before = threeShapes()
    const routesBefore = getRoutes(before)
    const after = produce(before, (d) => {
      d.nodes.c.position.x += 40
    })
    const routesAfter = getRoutes(after)
    expect(routesAfter).not.toBe(routesBefore)
    expect(routesAfter.get('ab')).toBe(routesBefore.get('ab'))
    expect(routesAfter.get('riser')).toBe(routesBefore.get('riser'))
    expect(routesAfter.get('bc')).not.toBe(routesBefore.get('bc'))
    expect(last(routesAfter.get('bc')!).x).toBe(340)
  })

  it('keeps every route when something unrelated changes', () => {
    const before = threeShapes()
    const routesBefore = getRoutes(before)
    const after = produce(before, (d) => {
      d.name = 'renamed'
      d.settings.showGrid = false
    })
    const routesAfter = getRoutes(after)
    for (const id of routesBefore.keys()) expect(routesAfter.get(id)).toBe(routesBefore.get(id))
  })

  it('re-routes a connector whose own properties changed', () => {
    const before = threeShapes()
    const routesBefore = getRoutes(before)
    const after = produce(before, (d) => {
      d.edges.ab.routing = 'curved'
    })
    const routesAfter = getRoutes(after)
    expect(routesAfter.get('ab')).not.toBe(routesBefore.get('ab'))
    expect(routesAfter.get('bc')).toBe(routesBefore.get('bc'))
  })

  it('re-routes connectors that reach a layer whose height changed, and only those', () => {
    const before = threeShapes()
    const routesBefore = getRoutes(before)
    const after = produce(before, (d) => {
      d.settings.layerSpacing = 400
    })
    const routesAfter = getRoutes(after)
    expect(routesAfter.get('riser')).not.toBe(routesBefore.get('riser'))
    expect(last(routesAfter.get('riser')!).y).toBe(400)
    expect(routesAfter.get('ab')).toBe(routesBefore.get('ab'))
    expect(routesAfter.get('bc')).toBe(routesBefore.get('bc'))
  })

  it('re-routes a connector whose lane changed because a twin was added or removed', () => {
    const before = threeShapes()
    const routesBefore = getRoutes(before)
    const withTwin = produce(before, (d) => {
      d.edges.twin = createEdge({ id: 'twin', source: 'b', target: 'a' })
    })
    const routesWithTwin = getRoutes(withTwin)
    expect(routesWithTwin.get('ab')).not.toBe(routesBefore.get('ab'))
    expect(first(routesWithTwin.get('ab')!).z).not.toBe(0)
    expect(routesWithTwin.get('bc')).toBe(routesBefore.get('bc'))
    const withoutTwin = produce(withTwin, (d) => {
      delete d.edges.twin
    })
    expect(first(getRoutes(withoutTwin).get('ab')!).z).toBe(0)
  })

  it('routeEdge returns the document route for a connector in the document', () => {
    const doc = threeShapes()
    expect(routeEdge(doc, doc.edges.ab)).toBe(getRoutes(doc).get('ab'))
  })

  it('routeEdge routes a connector that is not in the document on its own', () => {
    const doc = threeShapes()
    const draft = createEdge({ id: 'draft', source: 'c', target: 'a', routing: 'straight' })
    const r = routeEdge(doc, draft)!
    expect(r.id).toBe('draft')
    expectFinite(r)
    expect(getRoutes(doc).has('draft')).toBe(false)
  })
})

/* ------------------------------------------------------------------------ artwork shapes */

const ROBOT = readFileSync(fileURLToPath(new URL('../art/testing/robot.svg', import.meta.url)), 'utf8')

const svg = (box: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box}" data-height="20">${body}</svg>`

/** A kite that leaves room in its 120 × 80 frame on every side: tips 30 west, 44 east, 26 north and south of the centre. */
const KITE = svg('120 80', '<polygon points="30,40 60,14 104,40 60,66" fill="#ff9a3d" data-role="body"/>')
/** A speech bubble with a tail: a picture with a dent, whose outline is the taut line round it. */
const BUBBLE = svg('110 90', '<path d="M10 10 H100 V60 H40 L20 80 V60 H10 Z" fill="#4a154b" data-role="body"/>')
/** A picture drawn in one corner of its frame: the middle of the frame is empty. */
const CORNER = svg('100 100', '<rect x="6" y="8" width="30" height="24" fill="#3d6dff" data-role="body"/>')
/** A plate (20 tall) with a block in the middle that stands three steps of 3.2 taller, and a hole near one corner. */
const TOWER = svg(
  '100 100',
  '<path d="M10 10 H90 V90 H10 Z M16 16 V30 H30 V16 Z" fill="#8a94a6" fill-rule="evenodd" data-role="body"/>' +
    '<rect x="40" y="40" width="20" height="20" fill="#ff6b63" data-raise="3"/>',
)
const TOWER_PLATE = 20
const TOWER_BLOCK = 20 + 3 * 3.2

const PLAN_SIDES: AnchorSide[] = ['n', 'e', 's', 'w']
const ROUTINGS: EdgeRouting[] = ['straight', 'orthogonal', 'curved']

/** Every leg runs along one axis of the plan (shapes of different thickness on one layer are joined on a slight slope). */
function expectSquareOnPlan(points: readonly Vec3[]): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const dx = Math.abs(points[i + 1].x - points[i].x)
    const dz = Math.abs(points[i + 1].z - points[i].z)
    expect(Math.min(dx, dz), `leg ${i} of ${JSON.stringify(points)}`).toBeLessThan(1e-6)
  }
}

/** True when the drawn path runs through the inside of the node's outline anywhere between its two ends. */
function cutsThrough(r: RoutedEdge, node: NodeItem): boolean {
  const outline = nodeFootprint(node)
  for (let i = 1; i < 60; i++) {
    const p = r.pointAt(i / 60)
    const local = unrotateLocal(node, p.x - node.position.x, p.z - node.position.z)
    if (pointInOutline(outline, local) && gapToOutline(node, p) > 0.5) return true
  }
  return false
}

describe('artwork shapes', () => {
  it('are met on the outline of their picture for every pair of sides, in every routing mode', () => {
    for (const routing of ROUTINGS) {
      for (const sourceSide of PLAN_SIDES) {
        for (const targetSide of PLAN_SIDES) {
          const { doc, r, a, b } = route(
            { ...BOX, artSvg: ROBOT },
            { x: 320, z: 170, artSvg: BUBBLE },
            { routing, sourceSide, targetSide },
          )
          const what = `${routing} ${sourceSide} → ${targetSide}`
          expect(a.kind, what).toBe('art')
          expect(gapToOutline(a, first(r)), what).toBeLessThan(1e-6)
          expect(gapToOutline(b, last(r)), what).toBeLessThan(1e-6)
          expect(first(r).y, what).toBeCloseTo(edgeAttachY(doc, a), 9)
          expect(last(r).y, what).toBeCloseTo(edgeAttachY(doc, b), 9)
          expect(r.sourceSide).toBe(sourceSide)
          expect(r.targetSide).toBe(targetSide)
          expectFinite(r)
        }
      }
    }
  })

  it('are met on the picture, not on the frame around it', () => {
    // The robot's body ends 10.75 short of its 96-wide frame, the kite's tips 16 and 30 short of its 120-wide one.
    const { r, a, b } = route({ ...BOX, artSvg: ROBOT }, { x: 300, z: 0, artSvg: KITE })
    expect(plan(first(r)).x).toBeCloseTo(37.25, 6)
    expect(plan(last(r)).x).toBeCloseTo(300 - 30, 6)
    expect(a.size.width / 2).toBe(48)
    expect(b.size.width / 2).toBe(60)
    const down = route({ ...BOX, artSvg: KITE }, { x: 0, z: 300, artSvg: KITE }).r
    expect(plan(first(down))).toEqual({ x: 0, z: 26 })
    expect(plan(last(down))).toEqual({ x: 0, z: 300 - 26 })
  })

  it('are met on their outline with free sides, wherever the other shape stands', () => {
    const pictures = [ROBOT, KITE, BUBBLE]
    for (const routing of ROUTINGS) {
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2
        const { r, a, b } = route(
          { ...BOX, artSvg: pictures[i % 3] },
          { x: Math.round(Math.cos(angle) * 340), z: Math.round(Math.sin(angle) * 340), artSvg: pictures[(i + 1) % 3] },
          { routing },
        )
        const what = `${routing} at ${i * 22.5}°`
        expect(gapToOutline(a, first(r)), what).toBeLessThan(1e-6)
        expect(gapToOutline(b, last(r)), what).toBeLessThan(1e-6)
        expect(cutsThrough(r, a), what).toBe(false)
        expect(cutsThrough(r, b), what).toBe(false)
        expectFinite(r)
        if (routing === 'orthogonal') expectSquareOnPlan(r.points)
      }
    }
  })

  it('are met on their outline by a connector from an ordinary shape, and the other way round', () => {
    for (const routing of ROUTINGS) {
      const out = route({ ...BOX, kind: 'cloud' }, { x: 300, z: 120, artSvg: ROBOT }, { routing })
      expect(gapToOutline(out.a, first(out.r)), routing).toBeLessThan(1e-6)
      expect(gapToOutline(out.b, last(out.r)), routing).toBeLessThan(1e-6)
      const back = route({ ...BOX, artSvg: ROBOT }, { x: -300, z: 120, kind: 'diamond' }, { routing })
      expect(gapToOutline(back.a, first(back.r)), routing).toBeLessThan(1e-6)
      expect(gapToOutline(back.b, last(back.r)), routing).toBeLessThan(1e-6)
    }
  })

  it('meet a turned picture on its outline as it stands, from the side of the stage that faces the other shape', () => {
    // Turned a quarter clockwise, the kite's long east tip points south.
    const turned = route({ ...BOX, artSvg: KITE, rotation: 90 }, { x: 0, z: 300 })
    expect(turned.r.sourceSide).toBe('s')
    expect(plan(first(turned.r)).x).toBeCloseTo(0, 9)
    expect(plan(first(turned.r)).z).toBeCloseTo(44, 9)
    for (let rotation = 0; rotation < 360; rotation += 15) {
      for (const routing of ROUTINGS) {
        const { r, a, b } = route({ ...BOX, artSvg: ROBOT, rotation }, { x: 330, z: 140, artSvg: KITE, rotation: -rotation / 2 }, { routing })
        expect(gapToOutline(a, first(r)), `${routing} ${rotation}°`).toBeLessThan(1e-6)
        expect(gapToOutline(b, last(r)), `${routing} ${rotation}°`).toBeLessThan(1e-6)
        if (routing === 'orthogonal') expectSquareOnPlan(r.points)
      }
    }
  })

  it('keep connectors clear of the picture, not of its frame: a bend sits in the middle of the gap between pictures', () => {
    const { r } = route({ ...BOX, artSvg: KITE }, { x: 300, z: 100, artSvg: KITE })
    // Between the east tip at 44 and the west tip at 270. Between the frames it would be 150.
    expect(r.points.map(plan)).toEqual([
      { x: 44, z: 0 },
      { x: 157, z: 0 },
      { x: 157, z: 100 },
      { x: 270, z: 100 },
    ])
  })

  it('give connectors between the same two pictures a lane each, every one on the outline', () => {
    for (const routing of ROUTINGS) {
      const doc = makeDoc(
        [
          { id: 'a', ...BOX, artSvg: ROBOT },
          { id: 'b', x: 300, z: 0, artSvg: KITE },
        ],
        [{ routing }, { routing, source: 'b', target: 'a' }, { routing }],
      )
      const routes = [...getRoutes(doc).values()]
      const starts = routes.map((r) => (r.id === 'e2' ? last(r) : first(r)))
      const ends = routes.map((r) => (r.id === 'e2' ? first(r) : last(r)))
      for (const p of starts) expect(gapToOutline(doc.nodes.a, p), routing).toBeLessThan(1e-6)
      for (const p of ends) expect(gapToOutline(doc.nodes.b, p), routing).toBeLessThan(1e-6)
      const across = starts.map((p) => p.z).sort((p, q) => p - q)
      expect(across[1] - across[0], routing).toBeGreaterThan(4)
      expect(across[2] - across[1], routing).toBeGreaterThan(4)
    }
  })

  it('fit the lanes into a narrow picture rather than into its wide frame', () => {
    // A sliver 8 wide in a frame 100 wide: five connectors side by side must all still land on it.
    const sliver = svg('100 100', '<rect x="46" y="10" width="8" height="80" fill="#2fc55e" data-role="body"/>')
    const doc = makeDoc(
      [
        { id: 'a', ...BOX, artSvg: sliver },
        { id: 'b', x: 0, z: 300, artSvg: sliver },
      ],
      [{}, {}, {}, {}, {}],
    )
    const xs = [...getRoutes(doc).values()].map((r) => {
      expect(gapToOutline(doc.nodes.a, first(r))).toBeLessThan(1e-6)
      expect(gapToOutline(doc.nodes.b, last(r))).toBeLessThan(1e-6)
      return first(r).x
    })
    expect(new Set(xs.map((x) => x.toFixed(3))).size).toBe(5)
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(4)
  })

  it('still meet a picture that leaves the middle of its frame empty', () => {
    for (const routing of ROUTINGS) {
      for (const sourceSide of [...PLAN_SIDES, 'auto'] as AnchorSide[]) {
        for (const at of [
          { x: 300, z: 40 },
          { x: -300, z: -200 },
          { x: 20, z: 320 },
        ]) {
          const { r, a, b } = route({ ...BOX, artSvg: CORNER }, { ...at, artSvg: CORNER }, { routing, sourceSide })
          const what = `${routing} ${sourceSide} to ${at.x},${at.z}`
          expect(gapToOutline(a, first(r)), what).toBeLessThan(1e-6)
          expect(gapToOutline(b, last(r)), what).toBeLessThan(1e-6)
          expectFinite(r)
        }
      }
    }
  })

  it('treat artwork that cannot be found as its frame', () => {
    const doc = makeDoc([{ id: 'a', ...BOX }, { id: 'b', x: 300, z: 0 }], [{ id: 'e' }])
    doc.nodes.a = { ...doc.nodes.a, kind: 'art', art: 'no-such-theme/no-such-shape', size: { width: 96, depth: 96, height: 22 } }
    const r = getRoutes(doc).get('e')!
    expect(nodeFootprint(doc.nodes.a)).toEqual(footprintOutline('art', 96, 96))
    expect(plan(first(r))).toEqual({ x: 48, z: 0 })
    expectFinite(r)
  })

  describe('from above', () => {
    it('are landed on where the picture stands, not buried in it', () => {
      // Straight above the middle, where the block stands.
      const onBlock = route({ ...BOX, artSvg: TOWER }, { ...BOX, layer: 1 }, {}, 2)
      expect(onBlock.r.sourceSide).toBe('up')
      expect(first(onBlock.r).y).toBeCloseTo(TOWER_BLOCK, 9)
      expect(first(onBlock.r).y).toBeGreaterThan(nodeTopY(onBlock.doc, onBlock.a))
      expect(last(onBlock.r).y).toBe(nodeBaseY(onBlock.doc, onBlock.b))
      // Above the plate beside the block (which reaches 10 from the middle).
      const onPlate = route({ ...BOX, artSvg: TOWER }, { x: 30, z: 0, size: { width: 40, depth: 40 }, layer: 1 }, {}, 2)
      expect(onPlate.r.sourceSide).toBe('up')
      expect(plan(first(onPlate.r))).toEqual({ x: 15, z: 0 })
      expect(first(onPlate.r).y).toBeCloseTo(TOWER_PLATE, 9)
    })

    it('are landed on the same way when the connector comes down, for every routing mode', () => {
      for (const routing of ROUTINGS) {
        const down = route({ ...BOX, layer: 1 }, { ...BOX, artSvg: TOWER }, { routing }, 2)
        expect(down.r.targetSide, routing).toBe('up')
        expect(last(down.r).y, routing).toBeCloseTo(TOWER_BLOCK, 9)
        const asked = route({ x: 300, z: 0, layer: 1 }, { ...BOX, artSvg: TOWER }, { routing, targetSide: 'up' }, 2)
        expect(plan(last(asked.r)), routing).toEqual({ x: 0, z: 0 })
        expect(last(asked.r).y, routing).toBeCloseTo(TOWER_BLOCK, 9)
        expect(asked.r.tangentAt(1).y, routing).toBeLessThan(0)
        expectFinite(asked.r)
      }
    })

    it('land at the height of the shape itself over a gap in the picture', () => {
      // The hole in the plate is at 16…30 of 100 both ways: 27 west and north of the middle.
      const { r } = route({ ...BOX, artSvg: TOWER }, { x: -27, z: -27, size: { width: 10, depth: 10 }, layer: 1 }, {}, 2)
      expect(r.sourceSide).toBe('up')
      expect(first(r).y).toBeCloseTo(TOWER_PLATE, 9)
    })

    it('keep the bottom face flat: a connector from below meets the underside', () => {
      const { doc, r, b } = route({ ...BOX }, { ...BOX, artSvg: TOWER, layer: 1 }, {}, 2)
      expect(r.targetSide).toBe('down')
      expect(last(r).y).toBe(nodeBaseY(doc, b))
    })

    it('do not stand a line between shapes when the picture leaves no room for it', () => {
      // Lifted 25: clear of the plate (20) but not of the block (29.6) under the middle.
      const { r } = route({ ...BOX, artSvg: TOWER }, { ...BOX, size: { width: 30, depth: 30 }, lift: 25 })
      expect(r.sourceSide).not.toBe('up')
      expectFinite(r)
      // Lifted clear of the block, it is a stack again.
      const clear = route({ ...BOX, artSvg: TOWER }, { ...BOX, size: { width: 30, depth: 30 }, lift: 40 }).r
      expect(clear.sourceSide).toBe('up')
      expect(first(clear).y).toBeCloseTo(TOWER_BLOCK, 9)
      expect(last(clear).y).toBe(40)
    })

    it('stand twin connectors side by side, each on the surface under it', () => {
      const doc = makeDoc(
        [
          { id: 'a', ...BOX, artSvg: TOWER },
          { id: 'b', ...BOX, layer: 1 },
        ],
        [{}, { source: 'b', target: 'a' }],
        2,
      )
      const [up, down] = [getRoutes(doc).get('e1')!, getRoutes(doc).get('e2')!]
      expect(first(up).x).not.toBe(last(down).x)
      for (const p of [first(up), last(down)]) {
        // 7 either side of the middle: still over the block, which reaches 10 each way.
        expect(Math.abs(p.x)).toBeCloseTo(7, 9)
        expect(p.y).toBeCloseTo(TOWER_BLOCK, 9)
      }
    })
  })

  describe('and the route cache', () => {
    beforeAll(() => {
      registerShapeTheme(
        { id: 'routing-toys', name: 'Routing toys', description: 'A theme for these tests.' },
        { 'always-on-agent': ROBOT, slack: BUBBLE },
      )
    })

    /** A classic diagram: two concepts the test theme has artwork for, one it has not, and a plain box. */
    function factory(): ArchDocument {
      const doc = makeDoc(
        [
          { id: 'agent', concept: 'always-on-agent', theme: 'classic', x: 0, z: 0 },
          { id: 'slack', concept: 'slack', theme: 'classic', x: 320, z: 0 },
          { id: 'db', concept: 'database', theme: 'classic', x: 320, z: 300 },
          { id: 'box', x: 0, z: 300 },
        ],
        [
          { id: 'chat', source: 'agent', target: 'slack' },
          { id: 'store', source: 'slack', target: 'db' },
          { id: 'plain', source: 'db', target: 'box' },
        ],
      )
      doc.settings.shapeTheme = 'classic'
      return doc
    }

    it('re-routes the connectors of every shape a theme switch re-skins, onto the new outlines', () => {
      const classic = factory()
      const before = getRoutes(classic)
      expect(classic.nodes.agent.kind).toBe('cloud')
      expect(gapToOutline(classic.nodes.agent, first(before.get('chat')!))).toBeLessThan(1e-6)

      const themed = applyShapeTheme(classic, 'routing-toys')
      expect(themed.nodes.agent.kind).toBe('art')
      expect(themed.nodes.slack.kind).toBe('art')
      const after = getRoutes(themed)
      expect(after).not.toBe(before)
      for (const [id, from, to] of [
        ['chat', 'agent', 'slack'],
        ['store', 'slack', 'db'],
      ]) {
        const route = after.get(id)!
        expect(route, id).not.toBe(before.get(id))
        // Slack stands straight above the database: that connector starts below the name under the picture.
        expectAttached(themed.nodes[from], first(route), route.sourceSide, id)
        expectAttached(themed.nodes[to], last(route), route.targetSide, id)
      }
      // The robot is narrower than the cloud it replaces: the connector now starts where the robot ends.
      expect(first(after.get('chat')!).x).toBeCloseTo(37.25, 6)
      expect(first(before.get('chat')!).x).toBeGreaterThan(70)
      // Shapes the theme has no artwork for are the same objects, and so are their routes.
      expect(themed.nodes.db).toBe(classic.nodes.db)
      expect(after.get('plain')).toBe(before.get('plain'))
    })

    it('routes onto the basic shapes again when the theme is switched back', () => {
      const classic = factory()
      const before = getRoutes(classic)
      const back = applyShapeTheme(applyShapeTheme(classic, 'routing-toys'), 'classic')
      const after = getRoutes(back)
      for (const id of ['chat', 'store', 'plain']) {
        expect(after.get(id)!.points, id).toEqual(before.get(id)!.points)
        expect(after.get(id)!.samples, id).toEqual(before.get(id)!.samples)
      }
    })

    it('re-routes when a shape is given artwork of its own, different artwork, or a different kind', () => {
      const plain = makeDoc([{ id: 'a', ...BOX, size: { width: 120, depth: 80 } }, { id: 'b', x: 300, z: 0 }], [{ id: 'e' }])
      const routesPlain = getRoutes(plain)
      expect(first(routesPlain.get('e')!).x).toBe(60)

      const kite = produce(plain, (d) => {
        d.nodes.a.kind = 'art'
        d.nodes.a.artSvg = KITE
      })
      const routesKite = getRoutes(kite)
      expect(routesKite.get('e')).not.toBe(routesPlain.get('e'))
      expect(first(routesKite.get('e')!).x).toBe(44)

      const bubble = produce(kite, (d) => {
        d.nodes.a.artSvg = svg('120 80', '<rect x="20" y="10" width="70" height="60" fill="#45b6ff" data-role="body"/>')
      })
      const routesBubble = getRoutes(bubble)
      expect(routesBubble.get('e')).not.toBe(routesKite.get('e'))
      expect(first(routesBubble.get('e')!).x).toBe(30)

      const diamond = produce(bubble, (d) => {
        d.nodes.a.kind = 'diamond'
        delete d.nodes.a.artSvg
      })
      expect(first(getRoutes(diamond).get('e')!).x).toBe(60)
      expect(gapToOutline(diamond.nodes.a, first(getRoutes(diamond).get('e')!))).toBeLessThan(1e-6)
    })

    it('re-routes when an artwork shape is resized: the picture scales with it', () => {
      const before = makeDoc([{ id: 'a', ...BOX, artSvg: KITE }, { id: 'b', x: 400, z: 0 }], [{ id: 'e' }])
      expect(first(getRoutes(before).get('e')!).x).toBe(44)
      // Twice the size, in proportion: a picture is fitted into its shape, never stretched.
      const after = produce(before, (d) => {
        d.nodes.a.size.width *= 2
        d.nodes.a.size.depth *= 2
      })
      expect(first(getRoutes(after).get('e')!).x).toBe(88)
      const wider = produce(before, (d) => {
        d.nodes.a.size.width *= 2
      })
      expect(first(getRoutes(wider).get('e')!).x).toBe(44)
    })
  })
})
