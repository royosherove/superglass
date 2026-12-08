import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { footprintBounds, rectsIntersect } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { ArchDocument, NodeItem, ShapeKind, Vec2 } from '../model/types'
import { CONNECT_GAP, connectedPosition, SIBLING_GAP } from './connected'

const EAST: Vec2 = { x: 1, z: 0 }
const WEST: Vec2 = { x: -1, z: 0 }
const NORTH: Vec2 = { x: 0, z: -1 }
const SOUTH: Vec2 = { x: 0, z: 1 }

function docWith(...nodes: NodeItem[]): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Upper', 1, 'upper')]
  doc.groundLayerId = 'base'
  for (const node of nodes) doc.nodes[node.id] = node
  return doc
}

function shape(id: string, x: number, z: number, kind: ShapeKind = 'roundedBox', layerId = 'base'): NodeItem {
  return createNode({ id, layerId, kind, x, z })
}

/** Places a shape like `source` and returns where it went. */
function place(doc: ArchDocument, source: NodeItem, direction: Vec2, extra: Partial<Parameters<typeof connectedPosition>[0]> = {}) {
  return connectedPosition({
    doc,
    source,
    size: source.size,
    rotation: source.rotation,
    layerId: source.layerId,
    direction,
    ...extra,
  })
}

describe('connectedPosition', () => {
  const a = shape('a', 0, 0) // 160 × 80

  it('puts the new shape one gap away, level with its source', () => {
    const doc = docWith(a)
    expect(place(doc, a, EAST)).toEqual({ x: 160 + CONNECT_GAP, z: 0 })
    expect(place(doc, a, WEST)).toEqual({ x: -(160 + CONNECT_GAP), z: 0 })
    expect(place(doc, a, NORTH)).toEqual({ x: 0, z: -(80 + CONNECT_GAP) })
    expect(place(doc, a, SOUTH)).toEqual({ x: 0, z: 80 + CONNECT_GAP })
  })

  it('leaves a clear gap whatever the sizes', () => {
    const wide = createNode({ id: 'w', layerId: 'base', x: 0, z: 0, size: { width: 300, depth: 60 } })
    const doc = docWith(wide)
    const at = connectedPosition({ doc, source: wide, size: { width: 100, depth: 40, height: 20 }, rotation: 0, layerId: 'base', direction: EAST })
    expect(at.x - 50 - 150).toBe(CONNECT_GAP)
  })

  it('snaps the stepping coordinate to the grid and keeps the other level with the source', () => {
    const diamond = shape('d', 5, 7, 'diamond') // 150 wide: its edge is off the grid
    const doc = docWith(diamond)
    const at = place(doc, diamond, EAST, { grid: 20 })
    expect(at.x % 20).toBe(0)
    expect(at.z).toBe(7)
    const gap = at.x - 75 - (5 + 75)
    expect(gap).toBeGreaterThanOrEqual(CONNECT_GAP - 10)
    expect(gap).toBeLessThanOrEqual(CONNECT_GAP + 10)
  })

  it('makes a second shape a sibling of the first: beside it, not behind it', () => {
    const first = shape('b', 240, 0)
    const doc = docWith(a, first)
    const at = place(doc, a, EAST)
    expect(at).toEqual({ x: 240, z: 80 + SIBLING_GAP })
  })

  it('fans further siblings out on alternate sides', () => {
    const doc = docWith(a, shape('b', 240, 0))
    const spots: Vec2[] = []
    for (let i = 0; i < 4; i++) {
      const at = place(doc, a, EAST)
      spots.push(at)
      doc.nodes[`s${i}`] = shape(`s${i}`, at.x, at.z)
    }
    expect(spots).toEqual([
      { x: 240, z: 120 },
      { x: 240, z: -120 },
      { x: 240, z: 240 },
      { x: 240, z: -240 },
    ])
  })

  it('steps further out once a whole column is taken', () => {
    const doc = docWith(a)
    for (let i = -4; i <= 4; i++) doc.nodes[`c${i}`] = shape(`c${i}`, 240, i * 120)
    expect(place(doc, a, EAST)).toEqual({ x: 480, z: 0 })
  })

  it('never lands on another shape', () => {
    const doc = docWith(a)
    for (let i = 0; i < 12; i++) {
      const at = place(doc, a, SOUTH, { grid: 20 })
      const node = shape(`n${i}`, at.x, at.z)
      const mine = footprintBounds(node)
      for (const other of Object.values(doc.nodes)) expect(rectsIntersect(mine, footprintBounds(other))).toBe(false)
      doc.nodes[node.id] = node
    }
  })

  it('fans out to the given side first', () => {
    const doc = docWith(a, shape('b', 240, 0))
    expect(place(doc, a, EAST, { across: { x: 0, z: -1 } })).toEqual({ x: 240, z: -120 })
    const below = docWith(a, shape('b', 0, 160))
    expect(place(below, a, SOUTH)).toEqual({ x: 200, z: 160 })
  })

  it('does not count a zone as being in the way', () => {
    const zone = createNode({ id: 'z', layerId: 'base', kind: 'zone', x: 100, z: 0, size: { width: 900, depth: 500 } })
    expect(place(docWith(a, zone), a, EAST)).toEqual({ x: 240, z: 0 })
  })

  it('ignores shapes on other layers', () => {
    const elsewhere = shape('u', 240, 0, 'roundedBox', 'upper')
    expect(place(docWith(a, elsewhere), a, EAST)).toEqual({ x: 240, z: 0 })
  })

  it('stacks a shape for another layer directly over its source', () => {
    const doc = docWith(a)
    expect(place(doc, a, EAST, { layerId: 'upper', stacked: true })).toEqual({ x: 0, z: 0 })
  })

  it('moves a stacked shape aside when that spot is taken on the other layer', () => {
    const doc = docWith(a, shape('u', 0, 0, 'roundedBox', 'upper'))
    expect(place(doc, a, EAST, { layerId: 'upper', stacked: true })).toEqual({ x: 0, z: 120 })
  })

  it('counts a shape of any layer that is shown as in the way, where it is asked to', () => {
    const doc = docWith(a, shape('u', 240, 0, 'roundedBox', 'upper'))
    expect(place(doc, a, EAST, { everyLayer: true })).toEqual({ x: 240, z: 120 })
    // A hidden layer is not on the screen: its shapes are in nobody's way.
    doc.layers[1].visible = false
    expect(place(doc, a, EAST, { everyLayer: true })).toEqual({ x: 240, z: 0 })
  })

  it('then puts a shape for another layer beside its source at one gap, clear of the source and of the next shape in line', () => {
    const doc = docWith(a, shape('next', 240, 0))
    expect(place(doc, a, EAST, { layerId: 'upper', everyLayer: true })).toEqual({ x: 240, z: 120 })
    expect(place(docWith(a), a, EAST, { layerId: 'upper', everyLayer: true })).toEqual({ x: 240, z: 0 })
  })

  describe('where the names written under shapes count', () => {
    /** A name as wide as its shape, beginning 8 under it and `depth` deep. */
    const nameUnder =
      (depth: number) =>
      (node: NodeItem): Rect2 => {
        const foot = footprintBounds(node)
        return { minX: foot.minX, maxX: foot.maxX, minZ: foot.maxZ + 8, maxZ: foot.maxZ + 8 + depth }
      }
    // b is the first shape after a, level with it: the next one after a fans out under b, 120 further down.
    const doc = docWith(a, shape('b', 240, 0))
    const added = shape('new', 0, 0)
    const withNames = (depth: number, grid = 0) => place(doc, a, EAST, { grid, names: { roomOf: nameUnder(depth), added } })

    it('keeps a sibling in its slot where the name over it leaves it room', () => {
      // b's name ends at z = 68; the slot's shape begins at 80.
      expect(withNames(20)).toEqual({ x: 240, z: 120 })
    })

    it('moves a sibling further out, by less than a slot, to clear a name of several lines over it', () => {
      // b's name ends at z = 128, 48 into the slot's shape: that far and the clearance of two shapes more.
      expect(withNames(80)).toEqual({ x: 240, z: 120 + 48 + 8 })
      expect(withNames(80, 20)).toEqual({ x: 240, z: 180 })
    })

    it('lays the new shape’s own name on no shape: over the row it stands further up', () => {
      const taken = docWith(a, shape('b', 240, 0), shape('under', 240, 120))
      // Over b its own name of 60 would reach from z = -72 to -12, 28 into b: up by that and the clearance.
      expect(place(taken, a, EAST, { names: { roomOf: nameUnder(60), added } })).toEqual({ x: 240, z: -120 - 28 - 8 })
    })

    it('never moves out of a slot that a shape has: the fan keeps its order', () => {
      const taken = docWith(a, shape('b', 240, 0), shape('under', 240, 120))
      expect(place(taken, a, EAST, { names: { roomOf: nameUnder(20), added } })).toEqual({ x: 240, z: -120 })
    })

    it('goes on to the next slot where a name reaches a whole slot far', () => {
      // b's name ends at z = 198: the slot under b cannot clear it within one slot, and over b the new shape's own
      // name would lie on b; two slots down both are clear.
      expect(withNames(150)).toEqual({ x: 240, z: 240 })
    })
  })

  it('uses the bounds of a rotated footprint', () => {
    const turned = createNode({ id: 't', layerId: 'base', x: 0, z: 0, rotation: 90 }) // 80 wide, 160 deep now
    const at = place(docWith(turned), turned, EAST)
    expect(at.x).toBeCloseTo(80 + CONNECT_GAP)
    expect(at.z).toBeCloseTo(0)
  })
})
