import { describe, expect, it } from 'vitest'
import { createEdge, createLayer, createNode } from './defaults'
import { bendsThatTravel, canChange, fixedBlocksStay, movableIds, oneDistanceABlock, planMoves, zonePassengers } from './lineUp'
import type { DiagramContent, NodeItem } from './types'

/** A diagram as one inside a shape is kept: layers, shapes and connectors, with nothing of a whole drawing. */
function inside(): DiagramContent {
  const nodes: NodeItem[] = [
    createNode({ id: 'a', layerId: 'base', x: 0, z: 0 }),
    createNode({ id: 'b', layerId: 'base', x: 200, z: 0 }),
    createNode({ id: 'fixed', layerId: 'base', x: 400, z: 0 }),
    createNode({ id: 'hidden', layerId: 'upper', x: 600, z: 0 }),
  ]
  nodes[2].locked = true
  const upper = createLayer('Upper', 1, 'upper')
  upper.visible = false
  return { layers: [createLayer('Base', 0, 'base'), upper], groundLayerId: 'base', nodes: Object.fromEntries(nodes.map((node) => [node.id, node])), edges: {}, views: [] }
}

describe('the steps between the places and the write', () => {
  it('a block may be changed only where every shape of it may: not with a locked shape, not on a hidden layer', () => {
    const { nodes, ...rest } = inside()
    const content = { nodes, ...rest }
    expect(canChange(content, [nodes.a, nodes.b])).toBe(true)
    expect(canChange(content, [nodes.a, nodes.fixed])).toBe(false)
    expect(canChange(content, [nodes.hidden])).toBe(false)
  })

  it('a block that may not be changed stays whole: each of its shapes is sent to the place it has', () => {
    const content = inside()
    const { a, b, fixed } = content.nodes
    const places = fixedBlocksStay(content, { a: { x: 50, z: 0 }, b: { x: 50, z: 0 }, fixed: { x: 50, z: 0 } }, [[a, fixed], [b]])
    expect(places).toEqual({ a: a.position, b: { x: 50, z: 0 }, fixed: fixed.position })
    expect([...planMoves(content, places).keys()]).toEqual(['b'])
  })

  it('the shapes of a block get one distance, to the last digit', () => {
    const content = inside()
    const { a, b } = content.nodes
    const moves = new Map([
      ['a', { x: 0.1 + 0.2, z: 0 }],
      ['b', { x: 0.3, z: 0 }],
    ])
    oneDistanceABlock(moves, [[a, b]])
    expect(moves.get('b')).toEqual(moves.get('a'))
    expect(moves.get('b')?.x).toBe(0.1 + 0.2)
  })
})

describe('the bend points that travel with a move', () => {
  const bent = createEdge({ id: 'bent', source: 'a', target: 'b', waypoints: [{ x: 10, z: 20 }] })

  it('are those of a connector whose two ends make the same move, with that distance', () => {
    const by = { x: 5, z: -5 }
    expect(bendsThatTravel(bent, new Map([['a', by], ['b', { ...by }]]))).toEqual({ points: bent.waypoints, by })
  })

  it('are none where one end stays, where the ends move apart, or where the connector has no bend point', () => {
    const by = { x: 5, z: -5 }
    expect(bendsThatTravel(bent, new Map([['a', by]]))).toBeNull()
    expect(bendsThatTravel(bent, new Map([['a', by], ['b', { x: 5, z: 0 }]]))).toBeNull()
    expect(bendsThatTravel({ ...bent, waypoints: [] }, new Map([['a', by], ['b', by]]))).toBeNull()
  })
})

describe('what planning the moves tells of its work', () => {
  /** A zone over two shapes and a smaller zone, a zone beside it, and a shape outside both. */
  function zones(): DiagramContent {
    const content = inside()
    const zone = (id: string, x: number, width: number): NodeItem => createNode({ id, layerId: 'base', kind: 'zone', x, z: 0, size: { width, depth: 600 } })
    for (const node of [zone('outer', 100, 900), zone('inner', 300, 150), zone('beside', 2_000, 400)]) content.nodes[node.id] = node
    return content
  }

  it('tells the shapes of the diagram once for each zone that it asks: a zone sent somewhere, and a zone that such a zone carries', () => {
    const content = zones()
    const all = Object.keys(content.nodes).length
    const told: number[] = []
    const moves = planMoves(content, { outer: { x: 150, z: 0 }, beside: { x: 2_050, z: 0 }, hidden: { x: 650, z: 0 } }, (units) => void told.push(units))
    expect([...moves.keys()].sort()).toEqual(['a', 'b', 'beside', 'inner', 'outer'])
    expect(told).toEqual([all, all, all])
  })

  it('tells nothing where no zone moves, and a zone that stays is not asked', () => {
    const content = zones()
    const told: number[] = []
    const moves = planMoves(content, { a: { x: 50, z: 0 }, outer: content.nodes.outer.position }, (units) => void told.push(units))
    expect([...moves.keys()]).toEqual(['a'])
    expect(told).toEqual([])
  })

  it('ends at the first zone whose work the count refuses: what the count throws ends the plan', () => {
    const content = zones()
    let told = 0
    const full = (): void => {
      told++
      throw new Error('full')
    }
    expect(() => planMoves(content, { outer: { x: 150, z: 0 }, beside: { x: 2_050, z: 0 } }, full)).toThrow('full')
    expect(told).toBe(1)
  })
})

/** A zone with a zone in it and a shape for each way of standing on a zone or beside it. */
function zoned(): DiagramContent {
  const nodes: NodeItem[] = [
    createNode({ id: 'shelf', layerId: 'base', x: 320, z: 0, size: { width: 40, depth: 40 } }),
    createNode({ id: 'outer', layerId: 'base', kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } }),
    createNode({ id: 'held', layerId: 'base', x: 100, z: 100, size: { width: 40, depth: 40 } }),
    createNode({ id: 'inner', layerId: 'base', kind: 'zone', x: 250, z: 0, size: { width: 200, depth: 150 } }),
    createNode({ id: 'pinned', layerId: 'base', x: -100, z: 0, size: { width: 40, depth: 40 } }),
    createNode({ id: 'upstairs', layerId: 'upper', x: 0, z: 0, size: { width: 40, depth: 40 } }),
    createNode({ id: 'onEdge', layerId: 'base', x: -300, z: 0, size: { width: 40, depth: 40 } }),
    createNode({ id: 'pastEdge', layerId: 'base', x: -301, z: 0, size: { width: 40, depth: 40 } }),
    createNode({ id: 'backdrop', layerId: 'base', x: 0, z: 0, size: { width: 600, depth: 400 } }),
  ]
  nodes[4].locked = true
  return { layers: [createLayer('Base', 0, 'base'), createLayer('Upper', 1, 'upper')], groundLayerId: 'base', nodes: Object.fromEntries(nodes.map((node) => [node.id, node])), edges: {}, views: [] }
}

describe('what rides along with a zone', () => {
  it('a zone in the zone and what stands on that one, each once, in the order of the drawing', () => {
    // `shelf` stands on the inner zone and outside the outer one: it comes after the outer zone's own.
    expect(zonePassengers(zoned(), ['outer'])).toEqual(['held', 'inner', 'onEdge', 'shelf'])
    expect(zonePassengers(zoned(), ['inner'])).toEqual(['shelf'])
    // Of the zones asked the last is walked first.
    expect(zonePassengers(zoned(), ['outer', 'held', 'inner'])).toEqual(['shelf', 'onEdge'])
  })

  it('not a locked shape, a shape of another layer or a shape as large as the zone', () => {
    const riders = zonePassengers(zoned(), ['outer'])
    expect(riders).not.toContain('pinned')
    expect(riders).not.toContain('upstairs')
    expect(riders).not.toContain('backdrop')
  })

  it('a shape whose centre is on the edge, and not one a unit past it', () => {
    const riders = zonePassengers(zoned(), ['outer'])
    expect(riders).toContain('onEdge')
    expect(riders).not.toContain('pastEdge')
  })

  it('nothing on a layer that is locked or hidden, and nothing for a shape that is no zone', () => {
    const locked = zoned()
    locked.layers[0].locked = true
    expect(zonePassengers(locked, ['outer'])).toEqual([])
    const hidden = zoned()
    hidden.layers[0].visible = false
    expect(zonePassengers(hidden, ['outer'])).toEqual([])
    expect(zonePassengers(zoned(), ['backdrop', 'gone'])).toEqual([])
  })
})

describe('the shapes that may move', () => {
  it('those asked, in the order asked, without what is gone or locked', () => {
    expect(movableIds(zoned(), ['upstairs', 'gone', 'pinned', 'outer', 'held', 'outer'])).toEqual(['upstairs', 'outer', 'held', 'outer'])
  })

  it('none on a layer that is locked or hidden', () => {
    const doc = zoned()
    doc.layers[1].locked = true
    expect(movableIds(doc, ['upstairs', 'held'])).toEqual(['held'])
    doc.layers[1].locked = false
    doc.layers[1].visible = false
    expect(movableIds(doc, ['upstairs', 'held'])).toEqual(['held'])
  })
})
