import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { NewNodeInput } from '../../model/defaults'
import { nodeBaseY } from '../../model/geometry'
import type { ArchDocument, Vec3 } from '../../model/types'
import { nameRoom } from '../nodes/labelLayout'
import { frontmostHover, pickNode, rayHitsName, rayHitsNode, rayToPolyline, shapeInFrontOf, shapeKeepsPointer } from './pick'
import type { Approach, Ray3 } from './pick'
import type { InertTest } from './rules'

/** A ray from `from` toward `to`. */
function ray(from: Vec3, to: Vec3): Ray3 {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
  const len = Math.hypot(d.x, d.y, d.z)
  return { origin: from, direction: { x: d.x / len, y: d.y / len, z: d.z / len } }
}

/** Looking straight down at (x, z) from high above, as the 2D view does. */
const down = (x: number, z: number): Ray3 => ({ origin: { x, y: 1000, z }, direction: { x: 0, y: -1, z: 0 } })

function docWith(nodes: Array<Omit<NewNodeInput, 'layerId'> & { layerId?: string }>): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const input of nodes) {
    const node = createNode({ ...input, layerId: input.layerId ?? 'base' })
    doc.nodes[node.id] = node
  }
  return doc
}

/** Every layer is in play: nothing is in focus and the camera has dived through nothing. */
const noneInert: InertTest = () => false

describe('rayHitsNode', () => {
  const box = createNode({ layerId: 'base', kind: 'box', x: 100, z: 50, size: { width: 160, depth: 80, height: 28 } })

  it('hits the top face from above, at the right distance', () => {
    expect(rayHitsNode(down(100, 50), box, 0)).toBeCloseTo(1000 - 28)
    expect(rayHitsNode(down(179, 89), box, 0)).toBeCloseTo(972)
    expect(rayHitsNode(down(181, 50), box, 0)).toBeNull()
    expect(rayHitsNode(down(100, 91), box, 0)).toBeNull()
  })

  it('respects the elevation of the base', () => {
    expect(rayHitsNode(down(100, 50), box, 240)).toBeCloseTo(1000 - 268)
  })

  it('hits a side wall from an oblique view', () => {
    // From the south, level with the middle of the box: enters through the south face at z = 90.
    const t = rayHitsNode(ray({ x: 100, y: 14, z: 500 }, { x: 100, y: 14, z: 50 }), box, 0)
    expect(t).toBeCloseTo(410)
    // Too high: passes over it.
    expect(rayHitsNode(ray({ x: 100, y: 40, z: 500 }, { x: 100, y: 40, z: 50 }), box, 0)).toBeNull()
  })

  it('never hits behind the origin, and reports 0 from inside', () => {
    expect(rayHitsNode({ origin: { x: 100, y: 1000, z: 50 }, direction: { x: 0, y: 1, z: 0 } }, box, 0)).toBeNull()
    expect(rayHitsNode({ origin: { x: 100, y: 10, z: 50 }, direction: { x: 1, y: 0, z: 0 } }, box, 0)).toBe(0)
  })

  it('follows the real outline, not the bounding box', () => {
    const diamond = createNode({ layerId: 'base', kind: 'diamond', x: 0, z: 0, size: { width: 160, depth: 120, height: 28 } })
    expect(rayHitsNode(down(0, 0), diamond, 0)).not.toBeNull()
    // In the corner of the bounding box, outside the diamond.
    expect(rayHitsNode(down(70, 50), diamond, 0)).toBeNull()
    expect(rayHitsNode(down(70, 5), diamond, 0)).not.toBeNull()
  })

  it('finds the side of a diamond from an oblique view (first crossing of the outline)', () => {
    const diamond = createNode({ layerId: 'base', kind: 'diamond', x: 0, z: 0, size: { width: 160, depth: 120, height: 28 } })
    // Level ray from the south-east corner region toward the centre: it enters the bounding box first and
    // meets the slanted edge only later.
    const r = ray({ x: 200, y: 14, z: 200 }, { x: 0, y: 14, z: 0 })
    const t = rayHitsNode(r, diamond, 0)
    // The edge from the east tip (80, 0) to the south tip (0, 60): x / 80 + z / 60 = 1 meets x = z at 240 / 7.
    const meet = 240 / 7
    expect(t).toBeCloseTo(Math.hypot(200 - meet, 200 - meet))
  })

  it('takes the rotation of the shape into account', () => {
    const turned = createNode({ layerId: 'base', kind: 'box', x: 0, z: 0, size: { width: 200, depth: 40, height: 28 }, rotation: 90 })
    expect(rayHitsNode(down(0, 90), turned, 0)).not.toBeNull()
    expect(rayHitsNode(down(90, 0), turned, 0)).toBeNull()
  })

  it('gives flat shapes enough thickness to be hit', () => {
    const text = createNode({ layerId: 'base', kind: 'text', x: 0, z: 0 })
    expect(text.size.height).toBe(0)
    expect(rayHitsNode(down(0, 0), text, 0)).toBeCloseTo(998)
  })

  describe('a shape made of artwork', () => {
    /** The example artwork, 96 × 96: a body low in the picture, an antenna standing up from the middle of its top. */
    const svg = readFileSync(fileURLToPath(new URL('../../art/testing/robot.svg', import.meta.url)), 'utf8')
    const robot = createNode({ layerId: 'base', artSvg: svg, x: 0, z: 0 })

    it('is hit by the outline around its picture, not by its bounding box', () => {
      expect(robot).toMatchObject({ kind: 'art', size: { width: 96, depth: 96, height: 24 } })
      // The empty corners beside the antenna are not part of the shape; the antenna and the body are.
      expect(rayHitsNode(down(-40, -40), robot, 0)).toBeNull()
      expect(rayHitsNode(down(40, -40), robot, 0)).toBeNull()
      expect(rayHitsNode(down(0, -40), robot, 0)).not.toBeNull()
      expect(rayHitsNode(down(-30, 20), robot, 0)).not.toBeNull()
    })

    it('stands as tall as the tallest part of its relief, above the height it is given', () => {
      const top = 1000 - (rayHitsNode(down(0, 10), robot, 0) as number)
      expect(top).toBeGreaterThan(robot.size.height + 5)
      expect(top).toBeLessThan(robot.size.height * 2)
      // Level with the raised parts, above the base slab: an oblique pointer on them still lands on the shape.
      const level = ray({ x: 0, y: robot.size.height + 4, z: 500 }, { x: 0, y: robot.size.height + 4, z: 0 })
      expect(rayHitsNode(level, robot, 0)).not.toBeNull()
      expect(rayHitsNode(ray({ x: 0, y: top + 2, z: 500 }, { x: 0, y: top + 2, z: 0 }), robot, 0)).toBeNull()
    })
  })
})

describe('rayToPolyline', () => {
  const route: Vec3[] = [
    { x: 0, y: 12, z: 0 },
    { x: 100, y: 12, z: 0 },
    { x: 100, y: 12, z: 100 },
  ]

  it('finds where the ray passes closest to the path', () => {
    const hit = rayToPolyline(down(50, 3), route)
    expect(hit?.distance).toBeCloseTo(3)
    expect(hit?.t).toBeCloseTo(988)
  })

  it('picks the nearest leg and clamps to its ends', () => {
    expect(rayToPolyline(down(104, 60), route)?.distance).toBeCloseTo(4)
    expect(rayToPolyline(down(-30, 0), route)?.distance).toBeCloseTo(30)
  })

  it('needs at least one leg', () => {
    expect(rayToPolyline(down(0, 0), [{ x: 0, y: 0, z: 0 }])).toBeNull()
  })
})

describe('pickNode', () => {
  const doc = docWith([
    { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } },
    { id: 'box', kind: 'box', x: 0, z: 0 },
    { id: 'tall', kind: 'cylinder', x: 300, z: 300 },
    { id: 'up', kind: 'box', x: 300, z: 300, layerId: 'upper' },
    { id: 'upZone', kind: 'zone', x: 0, z: 0, layerId: 'upper', size: { width: 300, depth: 200 } },
  ])
  const any = () => true

  it('returns the nearest shape along the ray', () => {
    // Straight down over (300, 300): the box on the upper layer is above the cylinder.
    expect(pickNode(doc, down(300, 300), any)?.id).toBe('up')
    expect(pickNode(doc, down(300, 300), (n) => n.layerId === 'base')?.id).toBe('tall')
  })

  it('prefers an ordinary shape to any zone, even a zone that is nearer', () => {
    expect(pickNode(doc, down(0, 0), any)?.id).toBe('box')
    expect(pickNode(doc, down(200, 150), any)?.id).toBe('zone')
    // With the box ruled out, the nearer of the two zones.
    expect(pickNode(doc, down(0, 0), (n) => n.id !== 'box')?.id).toBe('upZone')
  })

  it('of zones that lie in each other takes the innermost under the pointer, whichever was made first', () => {
    const outer = { id: 'outer', kind: 'zone', x: 0, z: 0, size: { width: 800, depth: 600 } } as const
    const inner = { id: 'inner', kind: 'zone', x: 100, z: 50, size: { width: 300, depth: 200 } } as const
    for (const nested of [docWith([outer, inner]), docWith([inner, outer])]) {
      expect(pickNode(nested, down(100, 50), any)?.id).toBe('inner')
      // Beside the inner zone, on the ground of the outer one alone.
      expect(pickNode(nested, down(-300, -200), any)?.id).toBe('outer')
    }
  })

  it('takes a shape seen through the foot of the near wall of its zone: a zone is met as low as it is stored', () => {
    // From low in front of the zone: the ray comes in through its south side, under its top, on its way to the box.
    const low = ray({ x: 0, y: 3, z: 1000 }, { x: 0, y: 1, z: 40 })
    expect(pickNode(doc, low, (n) => n.layerId === 'base')?.id).toBe('box')
  })

  it('ignores hidden layers and what the filter rejects', () => {
    const hidden: ArchDocument = { ...doc, layers: doc.layers.map((l) => (l.id === 'upper' ? { ...l, visible: false } : l)) }
    expect(pickNode(hidden, down(300, 300), any)?.id).toBe('tall')
    expect(pickNode(doc, down(900, 900), any)).toBeNull()
  })
})

describe('frontmostHover', () => {
  const doc = docWith([
    { id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } },
    { id: 'box', kind: 'box', x: 0, z: 0 },
    { id: 'note', kind: 'note', x: 200, z: 0 },
    { id: 'person', kind: 'person', x: -200, z: 0 },
    { id: 'upZone', kind: 'zone', x: 0, z: 0, layerId: 'upper', size: { width: 300, depth: 200 } },
  ])
  const link = createEdge({ id: 'link', source: 'box', target: 'note' })
  doc.edges[link.id] = link
  // The connector runs at attach height from the box to the note.
  const route: Vec3[] = [
    { x: 0, y: 12, z: 0 },
    { x: 200, y: 12, z: 0 },
  ]
  const routeOf = (id: string) => (id === 'link' ? route : undefined)
  const hover = (r: Ray3 | null, nodeIds: string[], edgeIds: string[] = [], inert = noneInert) =>
    frontmostHover({ doc, inert, ray: r, nodeIds, edgeIds, routeOf })

  it('is nothing when the pointer is over nothing', () => {
    expect(hover(down(0, 0), [])).toEqual({ nodeId: null, edgeId: null })
  })

  it('picks the shape in front of the zone it sits in, whatever order they were entered in', () => {
    expect(hover(down(0, 0), ['box', 'zone']).nodeId).toBe('box')
    expect(hover(down(0, 0), ['zone', 'box']).nodeId).toBe('box')
  })

  it('picks what a click would land on: a zone on a layer above covers a shape below', () => {
    expect(hover(down(0, 0), ['box', 'zone', 'upZone']).nodeId).toBe('upZone')
  })

  it('picks a connector lying over a flat shape, and the shape where it covers the connector', () => {
    // Over the note (6 high) the connector at height 12 is on top.
    expect(hover(down(180, 0), ['note', 'zone'], ['link'])).toEqual({ nodeId: null, edgeId: 'link' })
    // Over the box (28 high) the connector is inside the box: the box wins.
    expect(hover(down(40, 0), ['box', 'zone'], ['link'])).toEqual({ nodeId: 'box', edgeId: null })
  })

  it('treats a shape whose body the ray misses as hovered on its caption, in front of the zone', () => {
    // South of the person icon, where its caption lies on the sheet.
    expect(hover(down(-200, 55), ['zone', 'person']).nodeId).toBe('person')
  })

  it('skips content that does not react, and ids that are gone', () => {
    // The upper layer is out of focus, or a ghost: what is on it is looked through to the shape underneath.
    const upperInert: InertTest = (layerId) => layerId === 'upper'
    expect(hover(down(0, 0), ['box', 'upZone', 'gone'], [], upperInert).nodeId).toBe('box')
    const locked: ArchDocument = { ...doc, layers: doc.layers.map((l) => (l.id === 'base' ? { ...l, locked: true } : l)) }
    expect(
      frontmostHover({ doc: locked, inert: noneInert, ray: down(0, 0), nodeIds: ['box', 'zone'], edgeIds: [], routeOf }),
    ).toEqual({ nodeId: null, edgeId: null })
  })

  it('skips a connector with an end on an inert layer', () => {
    const baseInert: InertTest = (layerId) => layerId === 'base'
    expect(hover(down(180, 0), ['note'], ['link'])).toEqual({ nodeId: null, edgeId: 'link' })
    expect(hover(down(180, 0), ['note'], ['link'], baseInert)).toEqual({ nodeId: null, edgeId: null })
  })

  it('without a ray falls back to what was entered last', () => {
    expect(hover(null, ['zone', 'box']).nodeId).toBe('box')
    expect(hover(null, ['box', 'note']).nodeId).toBe('note')
  })

  it('agrees with nodeBaseY for raised layers', () => {
    expect(nodeBaseY(doc, doc.nodes.upZone)).toBe(240)
  })
})

describe('shapeInFrontOf', () => {
  // A box 160 x 80, 28 tall, around the origin; a connector leaves its east side (x = 80) at half its height.
  const doc = docWith([{ id: 'a', x: 0, z: 0 }])
  const height = doc.nodes.a.size.height
  const line: Vec3[] = [
    { x: 80, y: height / 2, z: 0 },
    { x: 300, y: height / 2, z: 0 },
  ]
  const any = () => true

  it('is true on the face of the shape the connector ends on, however close to the end', () => {
    expect(shapeInFrontOf(doc, down(74, 2), line, any)).toBe(true)
    expect(shapeInFrontOf(doc, down(79, 0), line, any)).toBe(true)
  })

  it('is false on the connector itself, just outside the shape and along the rest of it', () => {
    expect(shapeInFrontOf(doc, down(84, 1), line, any)).toBe(false)
    expect(shapeInFrontOf(doc, down(200, 0), line, any)).toBe(false)
  })

  it('is false where the connector runs in front of the shape (seen from the side it leaves by)', () => {
    // From the east and a little above, looking at the wall the connector leaves through: the line is nearer.
    const fromEast = ray({ x: 600, y: 120, z: 0 }, { x: 80, y: height / 2, z: 0 })
    expect(shapeInFrontOf(doc, fromEast, line, any)).toBe(false)
  })

  it('leaves out shapes the pointer cannot reach, and zones', () => {
    expect(shapeInFrontOf(doc, down(74, 2), line, () => false)).toBe(false)
    const zoned = docWith([{ id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } }])
    expect(shapeInFrontOf(zoned, down(74, 2), line, any)).toBe(false)
  })
})

describe('where the ray comes nearest to a line', () => {
  const route: Vec3[] = [
    { x: 0, y: 0, z: 0 },
    { x: 100, y: 0, z: 0 },
    { x: 100, y: 0, z: 100 },
  ]

  it('is a point of the line when the ray passes beside it', () => {
    const beside = rayToPolyline(down(40, 5), route)
    expect(beside?.point.x).toBeCloseTo(40)
    expect(beside?.point.z).toBeCloseTo(0)
    expect(beside?.atEnd).toBe(false)
    // Round a bend it is the bend, which is not an end.
    expect(rayToPolyline(down(104, -3), route)?.atEnd).toBe(false)
  })

  it('is the very end of the line when the ray passes beyond it', () => {
    const before = rayToPolyline(down(-6, 2), route)
    expect(before?.point).toEqual({ x: 0, y: 0, z: 0 })
    expect(before?.atEnd).toBe(true)
    const after = rayToPolyline(down(98, 107), route)
    expect(after?.point).toEqual({ x: 100, y: 0, z: 100 })
    expect(after?.atEnd).toBe(true)
  })
})

describe('shapeKeepsPointer', () => {
  // The same box and connector: 160 x 80, 28 tall, the connector leaving its east side at half its height.
  const doc = docWith([{ id: 'a', x: 0, z: 0 }])
  const height = doc.nodes.a.size.height
  const line: Vec3[] = [
    { x: 80, y: height / 2, z: 0 },
    { x: 300, y: height / 2, z: 0 },
  ]
  const any = () => true
  /** On what is drawn of the line: within 3 units of it, and not past its end. */
  const drawn = (approach: Approach) => !approach.atEnd && approach.distance <= 3
  /** The 3D view looking at the east wall from the east and above. */
  const eye: Vec3 = { x: 600, y: 500, z: 0 }

  it('gives the face of a shape to the shape beside a connector attached to a wall that faces the camera', () => {
    // A spot of the top face, in from the east edge. The end of the connector is nearer to the camera than that
    // spot is, so the shape is not in front of it, yet the pointer is past the end of the line and on the shape.
    const onFace = ray(eye, { x: 60, y: height, z: 2 })
    expect(shapeInFrontOf(doc, onFace, line, any)).toBe(false)
    expect(shapeKeepsPointer(doc, onFace, line, any, drawn)).toBe(true)
  })

  it('leaves the pointer with the connector where it is on the line in front of the wall', () => {
    const onLine = ray(eye, { x: 90, y: height / 2, z: 0 })
    expect(rayHitsNode(onLine, doc.nodes.a, 0)).not.toBeNull()
    expect(shapeKeepsPointer(doc, onLine, line, any, drawn)).toBe(false)
  })

  it('gives the wall to the shape beside the line, within the reach the scene gives a connector', () => {
    const beside = ray(eye, { x: 90, y: height / 2, z: 5 })
    expect(rayHitsNode(beside, doc.nodes.a, 0)).not.toBeNull()
    expect(shapeInFrontOf(doc, beside, line, any)).toBe(false)
    expect(shapeKeepsPointer(doc, beside, line, any, drawn)).toBe(true)
  })

  it('still gives the pointer to a shape that lies in front of the line, drawn there or not', () => {
    expect(shapeKeepsPointer(doc, down(74, 0), line, any, () => true)).toBe(true)
  })

  it('never takes the pointer from a connector over empty space, a zone, or a shape out of reach', () => {
    expect(shapeKeepsPointer(doc, down(200, 5), line, any, drawn)).toBe(false)
    expect(shapeKeepsPointer(doc, ray(eye, { x: 60, y: height, z: 2 }), line, () => false, drawn)).toBe(false)
    const zoned = docWith([{ id: 'zone', kind: 'zone', x: 0, z: 0, size: { width: 400, depth: 300 } }])
    expect(shapeKeepsPointer(zoned, down(120, 6), line, any, drawn)).toBe(false)
  })

  describe('the name under a shape', () => {
    // A person has its name underneath. A connector runs across the middle of the name, above the sheet.
    const named = docWith([{ id: 'p', kind: 'person', x: 0, z: 0 }])
    const room = nameRoom(named.nodes.p)!
    const middle = (room.top + room.bottom) / 2
    const across: Vec3[] = [
      { x: -200, y: 5, z: middle },
      { x: 200, y: 5, z: middle },
    ]

    it('is met by a ray on the sheet inside the room the name takes', () => {
      expect(rayHitsName(down(0, middle), named.nodes.p, 0)).toBeCloseTo(1000)
      expect(rayHitsName(down(0, room.bottom + 2), named.nodes.p, 0)).toBeNull()
      expect(rayHitsName(down(room.halfWidth + 2, middle), named.nodes.p, 0)).toBeNull()
      // A box carries its name on its face: there is no name under it to meet.
      expect(rayHitsName(down(0, 60), doc.nodes.a, 0)).toBeNull()
    })

    it('keeps the pointer beside a connector that runs across it, for a shape the scene says the pointer is on', () => {
      const beside = down(4, room.top + 0.5)
      expect(Math.abs(room.top + 0.5 - middle)).toBeGreaterThan(3)
      expect(shapeKeepsPointer(named, beside, across, any, drawn, () => true)).toBe(true)
      // Not when the scene does not report that shape, nor when nobody asks about names.
      expect(shapeKeepsPointer(named, beside, across, any, drawn, () => false)).toBe(false)
      expect(shapeKeepsPointer(named, beside, across, any, drawn)).toBe(false)
    })

    it('leaves the pointer with the connector on the line itself', () => {
      expect(shapeKeepsPointer(named, down(4, middle + 1), across, any, drawn, () => true)).toBe(false)
    })
  })
})
