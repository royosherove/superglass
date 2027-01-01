import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { zoneOfNode } from '../model/factory'
import { footprintBounds, rectsOverlap } from '../model/geometry'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { layeredSystem } from '../samples/layeredSystem'
import { nameBox, nameOnStage } from '../scene/nodes/labelLayout'
import { straddles } from './checkShared'
import { countCrossings } from './connectorCrossings'
import type { OrdersAsked } from './layoutOrders'
import { closeBy, crossingsNow, LEAST_GAP, liesOn, noRoom, placeShapes, tooLong, zoneFinder } from './layoutShapes'
import type { ShapesAsked } from './layoutShapes'
import { applyOps } from './ops'
import { corridor, placesOf, setDownAnywhere, yard } from './testing/yard'

/** Every shape that is not locked can move, as at the operation. */
function asked(doc: ArchDocument, shapes: readonly ID[], more: Partial<ShapesAsked> = {}): ShapesAsked {
  const movable = new Set(Object.values(doc.nodes).filter((node) => !node.locked).map((node) => node.id))
  return { shapes, movable, grid: doc.settings.gridSize, ...more }
}

function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const inner of Object.values(value)) frozen(inner)
  }
  return value
}

/** The least gap between the shapes placed and those that stay, along the wider of the two axes. */
function leastGap(doc: ArchDocument, placed: Record<ID, NodeItem>, asked = Object.keys(placed)): number {
  const all = Object.values({ ...doc.nodes, ...placed }).filter((node) => node.kind !== 'zone')
  const [own, others] = [all.filter(({ id }) => asked.includes(id)), all.filter(({ id }) => !asked.includes(id))].map((nodes) => nodes.map(footprintBounds))
  return Math.min(...own.flatMap((a) => others.map((b) => Math.max(0, a.minX - b.maxX, b.minX - a.maxX, a.minZ - b.maxZ, b.minZ - a.maxZ))))
}

describe('the room between a shape that is arranged and one that stays (placeShapes)', () => {
  it('is the usual gap of the layout, or the one handed in, where the drawing has it', () => {
    const doc = corridor(1_000, false)
    // The row is laid right under a shelf.
    doc.nodes.shelf = createNode({ id: 'shelf', layerId: doc.layers[0].id, x: 0, z: -80, label: 'shelf' })
    expect(leastGap(doc, placeShapes(doc, asked(doc, ['flour', 'dough'])).nodes)).toBe(60)
    expect(leastGap(doc, placeShapes(doc, asked(doc, ['flour', 'dough'], { nodeGap: 100 })).nodes)).toBe(100)
  })

  it('is the least gap where the usual one is not to be had, and the shapes that stay are not passed for more', () => {
    const doc = corridor(140, false)
    const { nodes, close } = placeShapes(doc, asked(doc, ['flour', 'dough']))
    expect(close).toBeUndefined()
    expect(placesOf(nodes)).toEqual({ flour: '-140, 0', dough: '140, 0' })
    expect(leastGap(doc, nodes)).toBe(30)
  })

  it('goes before the order of the rows: a block that would stand closer goes past the wall', () => {
    const doc = corridor(100, false)
    const { nodes, close } = placeShapes(doc, asked(doc, ['flour', 'dough']))
    expect(close).toBeUndefined()
    expect(nodes.flour.position.z).toBeGreaterThan(doc.nodes.south.position.z)
    expect(leastGap(doc, nodes)).toBeGreaterThanOrEqual(60)
  })

  it('is what there is where no place has the least gap: the answer names the two that stand closest, and says so again the second time', () => {
    const doc = corridor(100, true)
    const first = placeShapes(doc, asked(doc, ['flour', 'dough']))
    expect(placesOf(first.nodes)).toEqual({ flour: '-140, 0', dough: '140, 0' })
    expect(first.close).toEqual({ placed: 'flour', stays: 'north', gap: 10 })
    expect(placeShapes({ ...doc, nodes: { ...doc.nodes, ...first.nodes } }, asked(doc, ['flour', 'dough']))).toEqual({ nodes: {}, stayed: 0, close: first.close })
  })

  it('in sixty drawings of shapes set down anywhere: the least gap, or the two that stand closer named; and the same arrangement once more moves nothing', () => {
    for (const [at, { doc, shapes }] of setDownAnywhere(60).entries()) {
      const request = asked(doc, shapes, { direction: at % 2 ? 'down' : 'right' })
      const { nodes, close, noRoom: none } = placeShapes(doc, request)
      if (none) continue
      const gap = leastGap(doc, nodes, shapes)
      expect(close?.gap, `drawing ${at}`).toBe(gap < LEAST_GAP ? gap : undefined)
      expect(placeShapes({ ...doc, nodes: { ...doc.nodes, ...nodes } }, request).nodes, `drawing ${at}`).toEqual({})
    }
  })
})

describe('the place that costs least (placeShapes)', () => {
  /** A dough that is handed to an oven, and shapes round them that stay, each `[id, x, z, width, depth]`. */
  const bakery = (...stay: [ID, number, number, number, number][]): ArchDocument => {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    for (const [id, x, z, width, depth] of stay) doc.nodes[id] = createNode({ id, layerId, x, z, label: id, size: { width, depth } })
    doc.nodes.dough = createNode({ id: 'dough', layerId, x: -140, z: 0, label: 'dough' })
    doc.nodes.oven = createNode({ id: 'oven', layerId, x: 140, z: 0, label: 'oven' })
    doc.edges.out = createEdge({ id: 'out', source: 'dough', target: 'oven' })
    return doc
  }
  const both = ['dough', 'oven']
  const went = (doc: ArchDocument, more: Partial<ShapesAsked> = {}): { x: number; z: number } => {
    const { nodes } = placeShapes(doc, asked(doc, both, more))
    const { position } = { ...doc.nodes, ...nodes }.dough
    return { x: position.x - doc.nodes.dough.position.x, z: position.z - doc.nodes.dough.position.z }
  }

  it('is looked for down and to a side at once', () => {
    // Between two long walls there is room a little further down, and a pillar stands there on the right.
    const doc = bakery(['above', 0, -220, 6_000, 400], ['below', 0, 340, 6_000, 400], ['pillar', 260, 60, 200, 80])
    const { x, z } = went(doc)
    expect(Math.hypot(x, z)).toBeLessThan(200)
    expect(x).not.toBe(0)
    expect(z).not.toBe(0)
    expect(leastGap(doc, placeShapes(doc, asked(doc, both)).nodes)).toBeGreaterThanOrEqual(LEAST_GAP)
  })

  it('is a little further off where the nearest would lie across a connector, and the nearest where the other is far', () => {
    // A table stands on the block. Down it has room first, and there three connectors run from wall to wall; a roof stands so far up.
    const under = (roof: number): ArchDocument => {
      const rows = [90, 140, 190]
      const doc = bakery(['table', 0, -30, 400, 80], ['roof', 0, -roof, 3_000, 20], ...rows.flatMap((z): [ID, number, number, number, number][] => [[`mill ${z}`, -500, z, 100, 30], [`store ${z}`, 500, z, 100, 30]]))
      for (const z of rows) doc.edges[`e${z}`] = createEdge({ id: `e${z}`, source: `mill ${z}`, target: `store ${z}` })
      return doc
    }
    expect(went(under(600)).z).toBeLessThan(0)
    expect(went(under(180)).z).toBeGreaterThan(0)
  })

  it('has a gap that was written, where that costs no more than it is worth', () => {
    const doc = bakery(['table', 0, -140, 400, 100])
    expect(leastGap(doc, placeShapes(doc, asked(doc, both, { nodeGap: 160 })).nodes)).toBeGreaterThanOrEqual(160)
  })

  it('is chosen by what whoever asked would finish it as, where they say so: of a few places, the nearest among them', () => {
    const doc = bakery(['table', 0, -40, 400, 100])
    const asks: string[] = []
    const orders: OrdersAsked = {
      crossings: () => null,
      toFix: () => 0,
      workAtMost: 0,
      routeWork: 1,
      finished: ({ nodes }, moved) => {
        expect(moved).toEqual(both)
        asks.push(`${nodes.dough.position.x}, ${nodes.dough.position.z}`)
        return { crossings: asks.length === 2 ? 0 : 9, toFix: 0 }
      },
    }
    const { nodes } = placeShapes(doc, asked(doc, both, { orders }))
    expect(asks.length).toBeLessThanOrEqual(6)
    expect(placesOf(nodes).dough ?? 'stays').toBe(asks[1])
    // They end with a count past their bound: the straight lines say.
    const none = placeShapes(doc, asked(doc, both, { orders: { ...orders, finished: () => null } }))
    expect(none.nodes).toEqual(placeShapes(doc, asked(doc, both)).nodes)
  })

  it.each(['right', 'down'] as const)('the four shapes in the middle of the layered example stay near and inside the drawing, %s', (direction) => {
    const doc = layeredSystem()
    const four = ['API gateway', 'Catalog', 'Orders', 'Language model'].map((label) => Object.values(doc.nodes).find((node) => node.label === label)!.id)
    const { doc: after } = applyOps(doc, [{ op: 'layout', shapes: four, direction }])
    const middle = ({ nodes }: ArchDocument, axis: 'x' | 'z'): number => four.reduce((sum, id) => sum + nodes[id].position[axis], 0) / four.length
    expect(Math.hypot(middle(after, 'x') - middle(doc, 'x'), middle(after, 'z') - middle(doc, 'z'))).toBeLessThan(200)
    expect(leastGap(after, {}, four)).toBeGreaterThanOrEqual(LEAST_GAP)
    expect(countCrossings(after)).toBeLessThanOrEqual(countCrossings(doc) + 2)
  })
})

describe('some shapes arranged among themselves (placeShapes)', () => {
  // The row moves up, though down it would have room sooner: there it would lie across the connector of the upper layer.
  const RIGHT = { a: '-240, -140', b: '40, -140', c: '320, -140' }
  const DOWN = { a: '240, -240', b: '240, -40', c: '240, 160' }

  it('a, b and c stand in a row along their connectors, or in a column top to bottom, where a selection of a person stood', () => {
    const doc = yard()
    expect(placesOf(placeShapes(doc, asked(doc, ['a', 'b', 'c'])).nodes)).toEqual(RIGHT)
    expect(placesOf(placeShapes(doc, asked(doc, ['a', 'b', 'c'], { direction: 'right' })).nodes)).toEqual(RIGHT)
    expect(placesOf(placeShapes(doc, asked(doc, ['a', 'b', 'c'], { direction: 'down' })).nodes)).toEqual(DOWN)
  })

  it('the same shapes in another order, or named twice, stand in the same places', () => {
    const doc = yard()
    expect(placesOf(placeShapes(doc, asked(doc, ['c', 'b', 'a'])).nodes)).toEqual(RIGHT)
    expect(placesOf(placeShapes(doc, asked(doc, ['a', 'b', 'a', 'c', 'c'], { direction: 'down' })).nodes)).toEqual(DOWN)
  })

  it('only the place of a shape is new: its size, its turn, its layer and its look are as they were', () => {
    const doc = yard()
    doc.nodes.b.rotation = 90
    const { nodes } = placeShapes(doc, asked(doc, ['a', 'b', 'c']))
    for (const node of Object.values(nodes)) expect({ ...node, position: null }).toEqual({ ...doc.nodes[node.id], position: null })
  })

  it('reads the diagram and never writes it', () => {
    const doc = frozen(yard())
    expect(placesOf(placeShapes(doc, asked(doc, ['a', 'b', 'c'])).nodes)).toEqual(RIGHT)
  })

  it('a zone and a name of no shape among the asked are passed over; a shape that cannot move stays and is counted', () => {
    const doc = yard()
    const placed = placeShapes(doc, asked(doc, ['a', 'zone', 'b', 'lock', 'nobody', 'c']))
    expect(placesOf(placed.nodes)).toEqual(RIGHT)
    expect(placed.stayed).toBe(1)
  })

  it('fewer than two shapes that can move: nothing is placed', () => {
    const doc = yard()
    expect(placeShapes(doc, asked(doc, ['a', 'lock']))).toEqual({ nodes: {}, stayed: 1 })
    expect(placeShapes(doc, asked(doc, ['a']))).toEqual({ nodes: {}, stayed: 0 })
    expect(placeShapes(doc, asked(doc, []))).toEqual({ nodes: {}, stayed: 0 })
  })

  it('the block is set down clear of every shape that stays, of another layer too: where no connector would cross, by the fewest grid steps that leave the gap', () => {
    const doc = yard()
    delete doc.edges.uu
    const beside = placeShapes(doc, asked(doc, ['a', 'b', 'c'])).nodes
    expect(leastGap(doc, beside)).toBeGreaterThanOrEqual(LEAST_GAP)
    // One grid step less and b would stand closer to the locked shape.
    const nearer = Object.fromEntries(Object.values(beside).map((node) => [node.id, { ...node, position: { x: node.position.x, z: node.position.z - doc.settings.gridSize } }]))
    expect(leastGap(doc, nearer)).toBeLessThan(LEAST_GAP)
    // Without the locked shape, u1 of the upper layer stands in the way two steps earlier.
    delete doc.nodes.lock
    expect(placesOf(placeShapes(doc, asked(doc, ['a', 'b', 'c'])).nodes)).toEqual({ a: '-240, 140', b: '40, 140', c: '320, 140' })
  })

  it('the name written under a shape is part of the room it takes: neither the block nor a shape that stays covers one', () => {
    // A bakery in tiles, whose names stand underneath. Between the outlines of the trays and the shelf there would be room for the block, and not for the names.
    const tile = (id: ID, x: number, z: number): unknown => ({ op: 'addShape', id, concept: 'service', label: `The ${id}`, position: { x, z }, size: { width: 96, depth: 96, height: 14 } })
    for (const others of [[tile('shelf', 180, 100)], [tile('shelf', 180, -100)], [tile('shelf', 180, 100), tile('store', 180, -100)]]) {
      const doc = applyOps(createDocument('Bakery'), [{ op: 'setSettings', shapeTheme: 'tiles' }, tile('flour', 0, 0), tile('dough', 160, 0), { op: 'connect', from: 'flour', to: 'dough' }, ...others]).doc
      const { nodes } = placeShapes(doc, asked(doc, ['flour', 'dough']))
      const all = Object.values({ ...doc.nodes, ...nodes })
      expect(Object.keys(nodes)).not.toEqual([])
      for (const node of all) for (const other of all) if (other !== node) expect(rectsOverlap(nameBox(nameOnStage(node)!), footprintBounds(other)), `${other.id} over the name of ${node.id}`).toBe(false)
    }
  })

  it.each([
    ['left to right', 'right', (across: number, along: number) => ({ x: along, z: across })],
    ['top to bottom', 'down', (across: number, along: number) => ({ x: across, z: along })],
  ] as const)('%s, the block moves along the flow where across it there is no room before the next row: the rows keep their order', (_, direction, at) => {
    // The mill and the store leave less than the block and its names take between them.
    const tile = (id: ID, across: number, along: number): unknown => ({ op: 'addShape', id, concept: 'service', label: id, position: at(across, along), size: { width: 96, depth: 96, height: 14 } })
    const doc = applyOps(createDocument('Bakery'), [{ op: 'setSettings', shapeTheme: 'tiles' }, tile('mill', 0, 0), tile('store', 200, 0), tile('flour', 100, 0), tile('dough', 100, 160), { op: 'connect', from: 'flour', to: 'dough' }]).doc
    const { nodes } = placeShapes(doc, asked(doc, ['flour', 'dough'], { direction }))
    expect(Object.keys(nodes)).not.toEqual([])
    const [across, along] = direction === 'right' ? (['z', 'x'] as const) : (['x', 'z'] as const)
    for (const { position } of Object.values(nodes)) {
      expect(position[across]).toBeGreaterThan(doc.nodes.mill.position[across])
      expect(position[across]).toBeLessThan(doc.nodes.store.position[across])
    }
    expect({ ...doc.nodes, ...nodes }.dough.position[along]).toBeGreaterThan({ ...doc.nodes, ...nodes }.flour.position[along])
  })

  it('where every place without passing a shape is taken the block goes across the flow past others, as far as it must', () => {
    const doc = createDocument('Yard')
    const layerId = doc.layers[0].id
    // Four wide shapes with their middles close round the block: any step out of them passes one.
    const stays = [['north west', -60, 90], ['north east', 260, 90], ['south west', -60, 110], ['south east', 260, 110]] as const
    for (const [id, x, z] of stays) doc.nodes[id] = createNode({ id, layerId, x, z, label: id, size: { width: 300, depth: 300 } })
    doc.nodes.a = createNode({ id: 'a', layerId, x: 40, z: 100, label: 'a' })
    doc.nodes.b = createNode({ id: 'b', layerId, x: 160, z: 100, label: 'b' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    const { nodes, noRoom: none } = placeShapes(doc, asked(doc, ['a', 'b']))
    expect(none).toBeUndefined()
    for (const node of Object.values(nodes)) expect(node.position.z).toBeGreaterThan(110)
    expect(liesOn(Object.values(nodes), stays.map(([id]) => doc.nodes[id]))).toEqual([])
  })

  it('a shape of a hidden layer does not stand in the way: the block stands round the middle of where its shapes stood', () => {
    const doc = yard()
    delete doc.nodes.lock
    doc.layers[1].visible = false
    expect(placesOf(placeShapes(doc, asked(doc, ['a', 'b', 'c'])).nodes)).toEqual({ a: '-240, 60', b: '40, 60', c: '320, 60' })
  })

  it('shapes of a zone stay in their zone, and the zone is not moved', () => {
    const doc = yard()
    for (const direction of ['right', 'down'] as const) {
      const { nodes, noRoom: none } = placeShapes(doc, asked(doc, ['z1', 'z2'], { direction }))
      expect(none).toBeUndefined()
      expect(Object.keys(nodes).sort()).toEqual(['z1', 'z2'])
      for (const node of Object.values(nodes)) expect(zoneOfNode(doc, node)?.id).toBe('zone')
    }
  })

  it.each(['right', 'down'] as const)('shapes of a zone go past the ones that stay there to the free side of it, along the flow too, %s', (direction) => {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    // The zone is long along the flow. A cooler and a rack take its whole width where the two stand, and the far half is free.
    const stand = (id: ID, along: number, across: number, size?: [along: number, across: number], kind?: 'zone'): void => {
      const turned = direction === 'down'
      const [x, z] = turned ? [across, along] : [along, across]
      doc.nodes[id] = createNode({ id, layerId, x, z, label: id, ...(kind && { kind }), ...(size && { size: { width: size[turned ? 1 : 0], depth: size[turned ? 0 : 1] } }) })
    }
    stand('zone', 500, 0, [1_600, 320], 'zone')
    stand('cooler', 0, 0, [200, 300])
    stand('rack', 300, 0, [100, 300])
    stand('dough', -100, 0)
    stand('oven', 100, 0)
    doc.edges.out = createEdge({ id: 'out', source: 'dough', target: 'oven' })
    const { nodes, noRoom: none } = placeShapes(doc, asked(doc, ['dough', 'oven'], { direction }))
    expect(none).toBeUndefined()
    for (const id of ['dough', 'oven']) {
      expect(nodes[id].position[direction === 'down' ? 'z' : 'x']).toBeGreaterThan(350)
      expect(zoneOfNode(doc, nodes[id])?.id).toBe('zone')
    }
    expect(leastGap(doc, nodes)).toBeGreaterThanOrEqual(LEAST_GAP)
  })

  it('shapes of two zones too far from each other for one block: the answer says that they stand apart', () => {
    const doc = yard()
    doc.nodes.cellar = createNode({ id: 'cellar', layerId: 'ground', kind: 'zone', x: -2_000, z: 0, label: 'Cellar', size: { width: 400, depth: 400 } })
    doc.nodes.a.position = { x: -2_000, z: 0 }
    expect(placeShapes(doc, asked(doc, ['a', 'z1']))).toEqual({ nodes: {}, stayed: 0, noRoom: { shapes: 2, apart: true } })
  })

  it('a zone too small for its shapes arranged: no room, after every step of the search', () => {
    const doc = createDocument('Zone')
    const layerId = doc.layers[0].id
    doc.nodes.zone = createNode({ id: 'zone', layerId, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 520, depth: 140 } })
    doc.nodes.a = createNode({ id: 'a', layerId, x: -120, z: 0, label: 'a' })
    doc.nodes.b = createNode({ id: 'b', layerId, x: 120, z: 0, label: 'b' })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
    expect(placeShapes(doc, asked(doc, ['a', 'b'], { direction: 'down' }))).toEqual({ nodes: {}, stayed: 0, noRoom: { shapes: 2, apart: false, enough: { width: 520, depth: 400 } } })
    const right = placeShapes(doc, asked(doc, ['a', 'b']))
    expect(right.noRoom).toBeUndefined()
    for (const node of Object.values(right.nodes)) expect(zoneOfNode(doc, node)?.id).toBe('zone')
  })

  it('a search for room that needs exactly its bound of work answers as with the bound that stands, and with one unit less nothing is placed', () => {
    const doc = yard()
    const three = asked(doc, ['a', 'b', 'c'])
    const free = placeShapes(doc, three)
    expect(placesOf(free.nodes)).toEqual(RIGHT)
    let needs = 0
    placeShapes(doc, three, undefined, undefined, (units) => (needs += units))
    expect(needs).toBeGreaterThan(1)
    expect(placeShapes(doc, three, undefined, needs)).toEqual(free)
    expect(placeShapes(doc, three, undefined, needs - 1)).toEqual({ nodes: {}, stayed: 0, tooLong: { shapes: 3 } })
  })

  it('where the search ended at its bound one sentence says what to do: the count of the shapes and nothing else of the drawing', () => {
    expect(tooLong(300)).toBe('Finding room for these 300 shapes would take too long in this drawing. Arrange fewer of them at a time.')
  })

  it('shapes of two layers are arranged, each layer in its band', () => {
    const doc = yard()
    expect(placesOf(placeShapes(doc, asked(doc, ['a', 'u1', 'u2', 'b'])).nodes)).toEqual({ a: '-100, 380', u1: '-100, 180', u2: '180, 180', b: '180, 380' })
  })

  it('the gaps are those of the layout, or the ones handed in', () => {
    const doc = yard()
    delete doc.nodes.lock
    expect(placesOf(placeShapes(doc, asked(doc, ['a', 'b', 'c'], { rankGap: 300 })).nodes)).toEqual({ a: '-420, 140', b: '40, 140', c: '500, 140' })
    const column = placeShapes(doc, asked(doc, ['a', 'b', 'c'], { direction: 'down', nodeGap: 200, rankGap: 40 })).nodes
    expect(column.b.position.z - column.a.position.z).toBe(120)
  })

  it('hands the count of what is left to fix to the layout, which asks it of both arrangements of shapes tied to partners on another layer', () => {
    const doc = yard()
    doc.edges.au = createEdge({ id: 'au', source: 'u1', target: 'a' })
    doc.edges.bu = createEdge({ id: 'bu', source: 'u2', target: 'b' })
    const counted: number[] = []
    placeShapes(doc, asked(doc, ['a', 'b', 'u1', 'u2']), (arranged, moved) => {
      expect(Object.keys(arranged.nodes).sort()).toEqual(['a', 'b', 'u1', 'u2'])
      return counted.push(moved.length)
    })
    expect(counted).toHaveLength(2)
  })
})

describe('a shape that is arranged and the edges of the zones (placeShapes)', () => {
  /** A bakery of three shapes joined in a row, 160 wide each, with its zone round all of them as it is written. */
  function bakery(zone: { width: number; depth: number; rotation?: number }, places: Record<ID, [x: number, z: number]> = { flour: [-200, 0], dough: [0, 0], oven: [200, 0] }): ArchDocument {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    const { rotation = 0, ...size } = zone
    doc.nodes.room = { ...createNode({ id: 'room', layerId, kind: 'zone', x: 0, z: 0, label: 'Room', size }), rotation }
    for (const [id, [x, z]] of Object.entries(places)) doc.nodes[id] = createNode({ id, layerId, x, z, label: id })
    doc.edges.knead = createEdge({ id: 'knead', source: 'flour', target: 'dough' })
    doc.edges.bake = createEdge({ id: 'bake', source: 'dough', target: 'oven' })
    return doc
  }
  const THREE = ['flour', 'dough', 'oven']
  const across = (doc: ArchDocument, placed: Record<ID, NodeItem>): string[] =>
    Object.values({ ...doc.nodes, ...placed }).flatMap((node) => (node.kind === 'zone' ? [] : Object.values(doc.nodes).filter((zone) => zone.kind === 'zone' && straddles(footprintBounds(node), footprintBounds(zone))).map((zone) => `${node.id} ${zone.id}`)))

  it('a shape that stood whole in its zone is set down whole in it, or the answer says how large the zone has to be', () => {
    // The row is 720 long: its middles would stand in a zone of 640, its ends out of it.
    const doc = bakery({ width: 640, depth: 300 })
    const { nodes, noRoom: none } = placeShapes(doc, asked(doc, THREE))
    expect(nodes).toEqual({})
    expect(none).toEqual({ shapes: 3, apart: false, enough: { width: 800, depth: 300 } })
    // A zone of that size holds the row, each shape whole.
    Object.assign(doc.nodes.room.size, none?.enough)
    const then = placeShapes(doc, asked(doc, THREE))
    expect(then.noRoom).toBeUndefined()
    expect(Object.keys(then.nodes)).toHaveLength(2)
    expect(across(doc, then.nodes)).toEqual([])
  })

  it('the size is of the zone as it is turned, and is left out where no side of it runs along the grid', () => {
    const quarter = bakery({ width: 300, depth: 640, rotation: 90 })
    expect(placeShapes(quarter, asked(quarter, THREE)).noRoom?.enough).toMatchObject({ width: 300, depth: 800 })
    const odd = bakery({ width: 560, depth: 560, rotation: 45 }, { flour: [-100, -60], dough: [0, 60], oven: [100, -60] })
    odd.nodes.room.size = { ...odd.nodes.room.size, width: 300, depth: 300 }
    expect(placeShapes(odd, asked(odd, THREE)).noRoom).toEqual({ shapes: 3, apart: false })
  })

  it('no size is given where the zone would have to grow past the zone that it stands in, and none of the outer zone in its place', () => {
    const inHall = (width: number, depth: number): ArchDocument => {
      const doc = bakery({ width: 640, depth: 300 })
      doc.nodes.hall = createNode({ id: 'hall', layerId: doc.nodes.room.layerId, kind: 'zone', x: 0, z: 0, label: 'Hall', size: { width, depth } })
      return doc
    }
    const narrow = inHall(700, 330)
    expect(placeShapes(narrow, asked(narrow, THREE)).noRoom).toEqual({ shapes: 3, apart: false })
    const wide = inHall(1000, 500)
    const enough = placeShapes(wide, asked(wide, THREE)).noRoom?.enough
    expect(enough).toEqual({ width: 800, depth: 300 })
    Object.assign(wide.nodes.room.size, enough)
    expect(placeShapes(wide, asked(wide, THREE)).noRoom).toBeUndefined()
  })

  it('the size makes room past the shapes that stay in the zone', () => {
    const doc = bakery({ width: 720, depth: 200 })
    doc.nodes.rack = createNode({ id: 'rack', layerId: doc.nodes.room.layerId, x: 330, z: 0, label: 'rack', size: { width: 60, depth: 180 } })
    const enough = placeShapes(doc, asked(doc, THREE)).noRoom?.enough
    expect(enough).toBeDefined()
    Object.assign(doc.nodes.room.size, enough)
    const { nodes, noRoom: none } = placeShapes(doc, asked(doc, THREE))
    expect(none).toBeUndefined()
    expect(across(doc, nodes)).toEqual([])
    expect(leastGap(doc, nodes, THREE)).toBeGreaterThanOrEqual(LEAST_GAP)
  })

  it.each(['right', 'down'] as const)('no shape is set down across the edge of a zone that it did not stand in, %s', (direction) => {
    const doc = bakery({ width: 300, depth: 300 }, { flour: [-20, 400], dough: [0, 560], oven: [20, 720] })
    doc.nodes.room.position = direction === 'right' ? { x: 380, z: 560 } : { x: 0, z: 960 }
    const { nodes, noRoom: none } = placeShapes(doc, asked(doc, THREE, { direction }))
    expect(none).toBeUndefined()
    expect(across(doc, nodes)).toEqual([])
    for (const id of THREE) expect(zoneOfNode(doc, nodes[id] ?? doc.nodes[id])).toBeNull()
  })

  it('a shape that lay across an edge is arranged, and may lie across that one again, while the others stay whole', () => {
    const doc = bakery({ width: 640, depth: 300 }, { flour: [-280, 40], dough: [0, -40], oven: [200, 40] })
    expect(across(doc, {})).toEqual(['flour room'])
    const { nodes, noRoom: none } = placeShapes(doc, asked(doc, THREE))
    expect(none).toBeUndefined()
    expect(across(doc, nodes)).toEqual(['flour room'])
  })

  it('shapes of a zone and of none are looked for on every side, each kept where it was', () => {
    const doc = bakery({ width: 560, depth: 400 }, { flour: [-60, 0], dough: [60, 120], oven: [420, 60] })
    const { nodes, noRoom: none } = placeShapes(doc, asked(doc, THREE))
    expect(none).toBeUndefined()
    expect(across(doc, nodes)).toEqual([])
    for (const id of THREE) expect(zoneOfNode(doc, nodes[id] ?? doc.nodes[id])?.id).toBe(id === 'oven' ? undefined : 'room')
  })
})

describe('which shapes a placed shape lies on (liesOn)', () => {
  const at = (id: ID, x: number, z: number, size?: { width: number; depth: number }) => createNode({ id, layerId: 'l', x, z, label: id, ...(size ? { size } : {}) })

  it('a shape far larger than its neighbours lies on those under it, on both sides of zero, and on none beside it', () => {
    const large = at('large', 0, 0, { width: 5000, depth: 5000 })
    const under = [at('one', 2000, 2000), at('two', -2400, 0), at('three', 0, -2440)]
    const beside = [at('four', 2600, 0), at('five', 0, 2560), at('six', -9000, -9000)]
    expect(liesOn([large], [...under, ...beside])).toEqual(under)
    expect(liesOn(under, [large, ...beside])).toEqual([large])
  })

  it('shapes that touch along an edge do not lie on each other', () => {
    expect(liesOn([at('a', 0, 0)], [at('b', 160, 0), at('c', 0, 80), at('d', 150, 70)]).map((node) => node.id)).toEqual(['d'])
  })
})

describe('which zone a shape stands in, asked many times (zoneFinder)', () => {
  it('names the zone that zoneOfNode names for every shape and zone of a drawing: zones of every width, turned, one in another, two of one area in one place, on two layers, and shapes on their edges', () => {
    const doc = yard()
    // The same numbers in every run.
    let seed = 20_261_214
    const next = (): number => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) | 0
      return (seed >>> 8) / 2 ** 24
    }
    const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
    const somewhere = (): number => Math.round((next() - 0.5) * 20_000)
    for (let at = 0; at < 240; at++) {
      const size = { width: pick([40, 200, 399, 400, 401, 800, 1_600, 3_200, 6_400]), depth: pick([40, 200, 400, 800, 3_200]) }
      const zone = createNode({ id: `zn${at}`, layerId: pick(['ground', 'upper']), kind: 'zone', x: somewhere(), z: somewhere(), label: `Zone ${at}`, size })
      zone.rotation = pick([0, 0, 0, 30, 45, 90, 200])
      doc.nodes[zone.id] = zone
      // Every sixth zone has a twin of its area in its place, and a shape on its edge and on its corner.
      if (at % 6 !== 0) continue
      doc.nodes[`twin${at}`] = { ...structuredClone(zone), id: `twin${at}` }
      doc.nodes[`edge${at}`] = createNode({ id: `edge${at}`, layerId: zone.layerId, x: zone.position.x + size.width / 2, z: zone.position.z, label: 'Edge' })
      doc.nodes[`corner${at}`] = createNode({ id: `corner${at}`, layerId: zone.layerId, x: zone.position.x - size.width / 2, z: zone.position.z - size.depth / 2, label: 'Corner' })
    }
    doc.nodes.strip = createNode({ id: 'strip', layerId: 'upper', kind: 'zone', x: 0, z: 5_000, label: 'Strip', size: { width: 40_000, depth: 3_000 } })
    for (let at = 0; at < 1_200; at++) doc.nodes[`sh${at}`] = createNode({ id: `sh${at}`, layerId: pick(['ground', 'upper']), x: somewhere(), z: somewhere(), label: `Shape ${at}` })
    const find = zoneFinder(doc)
    const found = new Map<ID | null, number>()
    for (const node of Object.values(doc.nodes)) {
      const zone = find(node)
      expect(zone?.id ?? null, node.id).toBe(zoneOfNode(doc, node)?.id ?? null)
      found.set(zone?.id ?? null, (found.get(zone?.id ?? null) ?? 0) + 1)
    }
    // Hundreds stand in no zone, and the rest in a hundred zones and more.
    expect(found.get(null)).toBeGreaterThan(200)
    expect(found.size).toBeGreaterThan(100)
  })

  it('a zone without a width, a depth or a place of its own holds no shape, and a shape without a place stands in no zone', () => {
    const doc = yard()
    const zone = (id: ID, size: { width: number; depth: number }, x = 0): void => {
      doc.nodes[id] = createNode({ id, layerId: 'ground', kind: 'zone', x, z: 0, label: id, size })
    }
    zone('endless', { width: Infinity, depth: 400 })
    zone('none', { width: NaN, depth: 400 })
    zone('nowhere', { width: 400, depth: 400 }, NaN)
    zone('inside out', { width: -400, depth: 400 })
    doc.nodes.lost = createNode({ id: 'lost', layerId: 'ground', x: NaN, z: 0, label: 'Lost' })
    const find = zoneFinder(doc)
    for (const node of Object.values(doc.nodes)) expect(find(node)?.id ?? null, node.id).toBe(zoneOfNode(doc, node)?.id ?? null)
    expect(find(doc.nodes.a)).toBeNull()
    expect(find(doc.nodes.z1)?.id).toBe('zone')
  })
})

describe('what is said of the room and of the crossings (closeBy, crossingsNow)', () => {
  it('names the two shapes, the gap and what to do', () => {
    expect(closeBy('"Dough" (d)', '"Oven" (o)', 4.6)).toBe('"Dough" (d) is 4 units from "Oven" (o): there was no room for 24. Move one away and arrange again.')
    expect(closeBy('A', 'B', 1)).toContain('A is 1 unit from B')
  })

  it('says both numbers of crossings', () => {
    expect([crossingsNow(27, 19), crossingsNow(1, 0), crossingsNow(0, 2)]).toEqual(['27 crossings now, 19 before.', '1 crossing now, none before.', 'No crossings now, 2 before.'])
  })
})

describe('the sentence of no room (noRoom)', () => {
  it('says how many shapes, and what to do', () => {
    expect(noRoom({ shapes: 3, apart: false })).toBe('There is no room here to arrange these 3 shapes. Move them clear of the rest, or make their zone larger, first.')
    expect(noRoom({ shapes: 3, apart: false, enough: { width: 800, depth: 300 } })).toBe('There is no room here to arrange these 3 shapes. Make their zone 800 wide and 300 deep first, or move them clear of the rest.')
    expect(noRoom({ shapes: 3, apart: true })).toBe('There is no room to arrange these 3 shapes left to right with each kept in its zone. The other direction may have room. Else arrange those of one zone at a time.')
    expect(noRoom({ shapes: 3, apart: true }, 'down')).toContain('these 3 shapes top to bottom with each')
    const out = 'Take out first, with "in": null, what no operation put there: "Cellar" (c1).'
    expect(noRoom({ shapes: 3, apart: false }, 'down', '"Cellar" (c1)')).toBe(`There is no room here to arrange these 3 shapes. ${out}`)
    expect(noRoom({ shapes: 3, apart: false, enough: { width: 800, depth: 300 } }, 'down', '"Cellar" (c1)')).toBe(`There is no room here to arrange these 3 shapes. ${out} Then make their zone 800 wide and 300 deep.`)
  })
})
