import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { footprintBounds, pointInFootprint } from '../model/geometry'
import { countingShapes } from '../model/testing/countingShapes'
import type { ArchDocument, ID } from '../model/types'
import { layoutDiagram } from './layout'
import type { LayoutOptions, LayoutOutcome } from './layout'
import { placeShapes } from './layoutShapes'
import { DEFAULT_LAYOUT_STRATEGY, LAYOUT_DIRECTIONS, LAYOUT_STRATEGIES, LAYOUT_STRATEGY_NAMES } from './layoutStrategies'
import { crowded, placesOf, yard } from './testing/yard'

const GRID = 20
/** The room between two cells where a layout names no spacing, and the step of the drawing's grid above it. */
const GAP = 60
const pitch = (longest: number): number => Math.ceil((longest + GAP) / GRID) * GRID

/** Shapes of these sizes ([width, depth]) on one layer, s0, s1, … in the order given, piled up near one spot. */
function loose(sizes: ReadonlyArray<readonly [number, number]>, layerId: ID = 'ground', doc: ArchDocument = blank()): ArchDocument {
  sizes.forEach(([width, depth], at) => {
    const id = `${layerId === 'ground' ? 's' : layerId}${at}`
    doc.nodes[id] = createNode({ id, layerId, x: 200 + at * 20, z: 100 - at * 20, label: id, size: { width, depth } })
  })
  return doc
}

function blank(): ArchDocument {
  const doc = createDocument('Grid')
  doc.layers[0].id = 'ground'
  doc.groundLayerId = 'ground'
  return doc
}

const TWELVE = [
  [100, 60], [260, 60], [60, 40], [140, 140], [100, 60], [180, 80],
  [60, 60], [220, 100], [100, 40], [120, 120], [80, 60], [200, 60],
] as const

function inGrid(doc: ArchDocument, how: Partial<LayoutOptions> = {}): LayoutOutcome {
  return layoutDiagram(doc, { layerIds: doc.layers.map((layer) => layer.id), grid: GRID, strategy: 'grid', ...how })
}

/** Where each shape stands from the first of them, as [steps along x, steps along z] of the two pitches. */
function cellsFrom(doc: ArchDocument, ids: readonly ID[], across: number, down: number): Array<[number, number]> {
  const first = doc.nodes[ids[0]].position
  return ids.map((id) => [(doc.nodes[id].position.x - first.x) / across, (doc.nodes[id].position.z - first.z) / down])
}

/** Pairs of shapes, zones aside, whose footprints lie on each other, on whatever layers they stand. */
function onEachOther(doc: ArchDocument): string[] {
  const shapes = Object.values(doc.nodes).filter((node) => node.kind !== 'zone')
  const out: string[] = []
  shapes.forEach((a, at) => {
    const ra = footprintBounds(a)
    for (const b of shapes.slice(at + 1)) {
      const rb = footprintBounds(b)
      if (ra.minX < rb.maxX && ra.maxX > rb.minX && ra.minZ < rb.maxZ && ra.maxZ > rb.minZ) out.push(`${a.id} / ${b.id}`)
    }
  })
  return out
}

/** Two zones on the ground: `full` holds four shapes, `empty` holds none; six loose shapes round them. */
function withZones(): ArchDocument {
  const doc = loose(TWELVE.slice(0, 3))
  doc.nodes.full = createNode({ id: 'full', layerId: 'ground', kind: 'zone', x: 1000, z: 0, label: 'Full', size: { width: 600, depth: 400 } })
  for (const [at, [x, z]] of [[900, -40], [1100, 40], [960, 60], [1040, -60]].entries()) doc.nodes[`in${at}`] = createNode({ id: `in${at}`, layerId: 'ground', x, z, label: `in${at}` })
  doc.nodes.empty = createNode({ id: 'empty', layerId: 'ground', kind: 'zone', x: -800, z: 400, label: 'Empty', size: { width: 300, depth: 200 } })
  for (const [at, [width, depth]] of TWELVE.slice(3, 6).entries()) doc.nodes[`t${at}`] = createNode({ id: `t${at}`, layerId: 'ground', x: 300 + at * 20, z: 300, label: `t${at}`, size: { width, depth } })
  return doc
}

function twoLayers(): ArchDocument {
  const doc = loose(TWELVE.slice(0, 5))
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  return loose(TWELVE.slice(5, 12), 'upper', doc)
}

describe('the table of strategies', () => {
  it('names a flow and a grid, and a layout that names none is a flow', () => {
    expect(LAYOUT_STRATEGY_NAMES).toEqual(['flow', 'grid'])
    expect(DEFAULT_LAYOUT_STRATEGY).toBe('flow')
  })

  it('says of each strategy in one line what it is for, and gives it directions that are declared once', () => {
    for (const name of LAYOUT_STRATEGY_NAMES) {
      expect(LAYOUT_STRATEGIES[name].use).toMatch(/^[a-z][^.\n]+$/)
      expect(LAYOUT_STRATEGIES[name].directions.length).toBeGreaterThan(0)
      for (const direction of LAYOUT_STRATEGIES[name].directions) expect(LAYOUT_DIRECTIONS).toContain(direction)
    }
  })
})

describe('a layout in a grid', () => {
  const ids = TWELVE.map((_, at) => `s${at}`)
  const widest = pitch(Math.max(...TWELVE.map(([width]) => width)))
  const deepest = pitch(Math.max(...TWELVE.map(([, depth]) => depth)))

  it('sets twelve shapes of unequal sizes in four columns of equal cells, row after row in the order of the drawing', () => {
    const doc = loose(TWELVE)
    inGrid(doc)
    expect(cellsFrom(doc, ids, widest, deepest)).toEqual(ids.map((_, at) => [at % 4, Math.floor(at / 4)]))
    for (const id of ids) expect([Math.abs(doc.nodes[id].position.x % GRID), Math.abs(doc.nodes[id].position.z % GRID)]).toEqual([0, 0])
    expect(onEachOther(doc)).toEqual([])
  })

  it('fills column after column from top to bottom where the direction is down', () => {
    const doc = loose(TWELVE)
    inGrid(doc, { direction: 'down' })
    expect(cellsFrom(doc, ids, widest, deepest)).toEqual(ids.map((_, at) => [Math.floor(at / 4), at % 4]))
  })

  it('takes the square root of the count, rounded up, for its columns, so the last row may be short', () => {
    for (const [count, columns, rows] of [[2, 2, 1], [5, 3, 2], [9, 3, 3], [10, 4, 3], [17, 5, 4]]) {
      const doc = loose(Array.from({ length: count }, () => [100, 60] as const))
      inGrid(doc)
      const shapes = Object.values(doc.nodes)
      expect([count, new Set(shapes.map((node) => node.position.x)).size, new Set(shapes.map((node) => node.position.z)).size]).toEqual([count, columns, rows])
    }
  })

  it('keeps the middle of where the shapes stood', () => {
    const doc = loose(TWELVE)
    const middle = (): number[] => {
      const rects = Object.values(doc.nodes).map(footprintBounds)
      return [(Math.min(...rects.map((r) => r.minX)) + Math.max(...rects.map((r) => r.maxX))) / 2, (Math.min(...rects.map((r) => r.minZ)) + Math.max(...rects.map((r) => r.maxZ))) / 2]
    }
    const before = middle()
    inGrid(doc)
    const after = middle()
    expect(Math.abs(after[0] - before[0])).toBeLessThanOrEqual(GRID / 2)
    expect(Math.abs(after[1] - before[1])).toBeLessThanOrEqual(GRID / 2)
  })

  it('gives its cells the room of the spacing between shapes, and reads the spacing between ranks only between layers', () => {
    const doc = loose(TWELVE)
    inGrid(doc, { nodeGap: 200, rankGap: 2000 })
    const first = doc.nodes.s0.position
    expect([doc.nodes.s1.position.x - first.x, doc.nodes.s4.position.z - first.z]).toEqual([260 + 200, 140 + 200])
  })

  it('reads no connector: connectors within the layer and to another layer change no place, and nothing is counted', () => {
    const plain = twoLayers()
    inGrid(plain)
    const joined = twoLayers()
    joined.edges.back = createEdge({ id: 'back', source: 's3', target: 's0' })
    joined.edges.skip = createEdge({ id: 'skip', source: 's4', target: 's1' })
    joined.edges.up = createEdge({ id: 'up', source: 'upper6', target: 's0' })
    let counted = 0
    layoutDiagram(joined, { layerIds: ['ground', 'upper'], grid: GRID, strategy: 'grid' }, () => (counted += 1))
    expect(placesOf(joined.nodes)).toEqual(placesOf(plain.nodes))
    expect(counted).toBe(0)
  })

  it('drops the bend points of a connector of a shape that it moved', () => {
    const doc = loose(TWELVE.slice(0, 4))
    doc.edges.bent = createEdge({ id: 'bent', source: 's0', target: 's3', waypoints: [{ x: 0, z: 400 }] })
    inGrid(doc)
    expect(doc.edges.bent.waypoints).toBeUndefined()
  })

  it('makes one cell of a zone with its shapes, the inside a grid of its own, and one cell of a zone with nothing in it', () => {
    const doc = withZones()
    inGrid(doc)
    // Eight units in the order of the drawing: three shapes, the full zone, the empty zone, three shapes: three in a row.
    const units = ['s0', 's1', 's2', 'full', 'empty', 't0', 't1', 't2']
    const xs = [...new Set(units.map((id) => doc.nodes[id].position.x))].sort((a, b) => a - b)
    const zs = [...new Set(units.map((id) => doc.nodes[id].position.z))].sort((a, b) => a - b)
    expect(units.map((id) => [xs.indexOf(doc.nodes[id].position.x), zs.indexOf(doc.nodes[id].position.z)])).toEqual(units.map((_, at) => [at % 3, Math.floor(at / 3)]))
    expect([xs[1] - xs[0], xs[2] - xs[1], zs[1] - zs[0], zs[2] - zs[1]]).toEqual([xs[1] - xs[0], xs[1] - xs[0], zs[1] - zs[0], zs[1] - zs[0]])
    const inside = ['in0', 'in1', 'in2', 'in3']
    expect(cellsFrom(doc, inside, pitch(doc.nodes.in0.size.width), pitch(doc.nodes.in0.size.depth))).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]])
    for (const node of Object.values(doc.nodes)) if (node.kind !== 'zone') expect([node.id, pointInFootprint(doc.nodes.full, node.position)]).toEqual([node.id, inside.includes(node.id)])
    expect(onEachOther(doc)).toEqual([])
  })

  it('gives each of several layers a band of its own, so that no shape lies on another when the layers are overlaid', () => {
    const doc = twoLayers()
    inGrid(doc)
    expect(onEachOther(doc)).toEqual([])
    expect(new Set(['s0', 's1', 's2'].map((id) => doc.nodes[id].position.z)).size).toBe(1)
  })

  it('arranges one layer alone and moves it clear of the layers that stay', () => {
    const doc = twoLayers()
    const stayed = placesOf(doc.nodes, ['s0', 's1', 's2', 's3', 's4'])
    const outcome = inGrid(doc, { layerIds: ['upper'] })
    expect(placesOf(doc.nodes, ['s0', 's1', 's2', 's3', 's4'])).toEqual(stayed)
    expect(outcome.moved.every((id) => id.startsWith('upper'))).toBe(true)
    const upper = Object.values(doc.nodes).filter((node) => node.layerId === 'upper').map(footprintBounds)
    const ground = Object.values(doc.nodes).filter((node) => node.layerId === 'ground').map(footprintBounds)
    for (const a of upper) for (const b of ground) expect(a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ).toBe(false)
  })

  it('leaves a locked shape where it is and says which', () => {
    const doc = loose(TWELVE.slice(0, 6))
    doc.nodes.s2.locked = true
    const was = placesOf(doc.nodes, ['s2'])
    expect(inGrid(doc).locked).toEqual(['s2'])
    expect(placesOf(doc.nodes, ['s2'])).toEqual(was)
  })

  const DRAWINGS: Array<[string, () => ArchDocument, Partial<LayoutOptions>]> = [
    ['one layer', () => loose(TWELVE), {}],
    ['several layers', twoLayers, {}],
    ['one layer of several', twoLayers, { layerIds: ['upper'] }],
    ['zones', withZones, {}],
  ]
  for (const direction of LAYOUT_STRATEGIES.grid.directions) {
    for (const [name, drawing, how] of DRAWINGS) {
      it(`gives the same drawing the same grid, and a second grid moves nothing: ${name}, ${direction}`, () => {
        const [first, again] = [drawing(), drawing()]
        expect(inGrid(first, { ...how, direction }).moved.length).toBeGreaterThan(0)
        inGrid(again, { ...how, direction })
        expect(placesOf(again.nodes)).toEqual(placesOf(first.nodes))
        expect(inGrid(first, { ...how, direction }).moved).toEqual([])
      })
    }

    it(`sets some shapes in a grid round the middle of where they stood, the same every time, and a second grid moves none: ${direction}`, () => {
      const doc = yard()
      const asked = { shapes: ['a', 'b', 'c', 'e'], movable: new Set(['a', 'b', 'c', 'e']), grid: GRID, strategy: 'grid', direction } as const
      const placed = placeShapes(doc, asked).nodes
      const across = pitch(doc.nodes.a.size.width)
      const down = pitch(doc.nodes.a.size.depth)
      const from = placed.a.position
      const steps = asked.shapes.map((id) => [(placed[id].position.x - from.x) / across, (placed[id].position.z - from.z) / down])
      expect(steps).toEqual(direction === 'right' ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0], [0, 1], [1, 0], [1, 1]])
      expect(placesOf(placeShapes(yard(), asked).nodes)).toEqual(placesOf(placed))
      for (const id of asked.shapes) doc.nodes[id].position = placed[id].position
      expect(placeShapes(doc, asked).nodes).toEqual({})
    })
  }

  it('asks for the shapes of 8,000 at most three times as often as for the shapes of 4,000', () => {
    const asks = (count: number): number => {
      const doc = crowded(count, 0)
      let asked = 0
      doc.nodes = countingShapes(doc.nodes, (shapes) => (asked += shapes))
      inGrid(doc)
      return asked
    }
    expect(asks(8000)).toBeLessThanOrEqual(3 * asks(4000))
  })
})

describe('a layout that names a flow', () => {
  it('is the layout that names no strategy, place for place', () => {
    for (const drawing of [yard, () => crowded(60, 80), twoLayers, withZones]) {
      const [named, plain] = [drawing(), drawing()]
      named.layers.forEach((layer, at) => (layer.id = plain.layers[at].id))
      for (const node of Object.values(named.nodes)) node.layerId = plain.nodes[node.id].layerId
      const layerIds = plain.layers.map((layer) => layer.id)
      expect(layoutDiagram(named, { layerIds, grid: GRID, strategy: 'flow' }).moved.length).toBeGreaterThan(0)
      layoutDiagram(plain, { layerIds, grid: GRID })
      expect(placesOf(named.nodes)).toEqual(placesOf(plain.nodes))
      expect(Object.values(named.nodes).map((node) => node.size)).toEqual(Object.values(plain.nodes).map((node) => node.size))
    }
  })

  it('still counts what each arrangement leaves where shapes of a following layer have partners of their own', () => {
    const doc = twoLayers()
    for (const [at, id] of ['upper0', 'upper1', 'upper2'].entries()) doc.edges[`p${at}`] = createEdge({ id: `p${at}`, source: id, target: `s${at}` })
    doc.edges.chain = createEdge({ id: 'chain', source: 'upper0', target: 'upper1' })
    doc.edges.flow = createEdge({ id: 'flow', source: 's0', target: 's1' })
    doc.edges.flow2 = createEdge({ id: 'flow2', source: 's1', target: 's2' })
    let counted = 0
    layoutDiagram(doc, { layerIds: ['ground', 'upper'], grid: GRID, strategy: 'flow' }, () => (counted += 1))
    expect(counted).toBe(2)
  })
})

describe('a group of shapes in an arrangement', () => {
  /** Five shapes s0 to s4 piled up, and p and q, a group, 300 apart down the drawing: no arrangement sets two shapes so. */
  function withGroup(more: (doc: ArchDocument) => void = () => {}): ArchDocument {
    const doc = loose(TWELVE.slice(0, 5))
    doc.nodes.p = createNode({ id: 'p', layerId: 'ground', x: 1000, z: 1000, label: 'p' })
    doc.nodes.q = createNode({ id: 'q', layerId: 'ground', x: 1000, z: 1300, label: 'q' })
    more(doc)
    for (const id of ['p', 'q']) doc.nodes[id].groupId = 'pair'
    return doc
  }
  const chained = (doc: ArchDocument): void => {
    for (let at = 0; at < 4; at++) doc.edges[`c${at}`] = createEdge({ id: `c${at}`, source: `s${at}`, target: `s${at + 1}` })
  }
  const apart = (doc: ArchDocument, a: ID = 'p', b: ID = 'q'): number[] => [doc.nodes[b].position.x - doc.nodes[a].position.x, doc.nodes[b].position.z - doc.nodes[a].position.z]
  const all = (doc: ArchDocument, strategy: LayoutOptions['strategy']): LayoutOutcome => layoutDiagram(doc, { layerIds: doc.layers.map((layer) => layer.id), grid: GRID, strategy })

  for (const strategy of LAYOUT_STRATEGY_NAMES) {
    it(`moves as one and keeps its arrangement, among loose shapes and among connected ones, and a second run moves nothing: ${strategy}`, () => {
      for (const more of [() => {}, chained]) {
        const doc = withGroup(more)
        expect(all(doc, strategy).moved).toEqual(expect.arrayContaining(['p', 'q']))
        expect(apart(doc)).toEqual([0, 300])
        expect(onEachOther(doc)).toEqual([])
        expect([Math.abs(doc.nodes.p.position.x % GRID), Math.abs(doc.nodes.q.position.z % GRID)]).toEqual([0, 0])
        expect(all(doc, strategy).moved).toEqual([])
      }
    })

    it(`stays whole where it is when one of its shapes is locked, and only the locked shape is said to be locked: ${strategy}`, () => {
      const doc = withGroup((made) => (made.nodes.q.locked = true))
      const was = placesOf(doc.nodes, ['p', 'q'])
      const outcome = all(doc, strategy)
      expect(placesOf(doc.nodes, ['p', 'q'])).toEqual(was)
      expect([outcome.locked, outcome.moved.length]).toEqual([['q'], 5])
    })

    it(`is carried inside the zone that holds all of its shapes, and the zone is fitted round it: ${strategy}`, () => {
      const doc = withGroup((made) => {
        made.nodes.zone = createNode({ id: 'zone', layerId: 'ground', kind: 'zone', x: 1000, z: 1150, label: 'Zone', size: { width: 900, depth: 800 } })
        made.nodes.r = createNode({ id: 'r', layerId: 'ground', x: 1200, z: 1100, label: 'r' })
      })
      all(doc, strategy)
      expect(apart(doc)).toEqual([0, 300])
      for (const id of ['p', 'q', 'r']) expect([id, pointInFootprint(doc.nodes.zone, doc.nodes[id].position)]).toEqual([id, true])
      expect(onEachOther(doc)).toEqual([])
    })

    it(`is arranged shape by shape where a zone holds one of its shapes and not the other, or where it holds a zone: ${strategy}`, () => {
      const across = (grouped: boolean) => (made: ArchDocument): void => {
        made.nodes.zone = createNode({ id: 'zone', layerId: 'ground', kind: 'zone', x: 1000, z: 1000, label: 'Zone', size: { width: 300, depth: 200 } })
        if (grouped) made.nodes.zone.groupId = 'other'
      }
      for (const more of [across(false), (made: ArchDocument) => (across(true)(made), (made.nodes.s0.groupId = 'other'))]) {
        const [grouped, plain] = [withGroup(more), withGroup(more)]
        for (const node of Object.values(plain.nodes)) delete node.groupId
        all(grouped, strategy)
        all(plain, strategy)
        expect(placesOf(grouped.nodes)).toEqual(placesOf(plain.nodes))
      }
    })
  }

  it('orders nothing by a connector between two of its shapes, and stands after the shape that leads to one of them', () => {
    const doc = withGroup((made) => {
      chained(made)
      made.edges.inside = createEdge({ id: 'inside', source: 'q', target: 'p' })
      made.edges.into = createEdge({ id: 'into', source: 's4', target: 'q' })
    })
    all(doc, 'flow')
    expect(apart(doc)).toEqual([0, 300])
    expect(footprintBounds(doc.nodes.p).minX).toBeGreaterThan(footprintBounds(doc.nodes.s4).maxX)
    expect(footprintBounds(doc.nodes.q).minX).toBeGreaterThan(footprintBounds(doc.nodes.s4).maxX)
  })

  it('takes one cell of a grid, at the turn of its first shape in the order of the drawing', () => {
    const doc = withGroup()
    all(doc, 'grid')
    // Six units, three in a row: the group is the sixth and stands under s2.
    const middle = (doc.nodes.p.position.x + doc.nodes.q.position.x) / 2
    expect(middle).toBe(doc.nodes.s2.position.x)
    expect(new Set(['s0', 's1', 's2'].map((id) => doc.nodes[id].position.z)).size).toBe(1)
    expect(doc.nodes.p.position.z).toBeGreaterThan(doc.nodes.s3.position.z - 300)
  })

  it('goes as one where a layout of some shapes names its shapes; a shape of it that is not named, or cannot move, stays', () => {
    const doc = withGroup((made) => {
      made.nodes.r = createNode({ id: 'r', layerId: 'ground', x: 1400, z: 1000, label: 'r' })
      made.nodes.r.groupId = 'pair'
    })
    for (const [shapes, movable] of [[['s0', 's1', 'p', 'q'], ['s0', 's1', 'p', 'q']], [['s0', 's1', 'p', 'q', 'r'], ['s0', 's1', 'p', 'q']]]) {
      for (const strategy of LAYOUT_STRATEGY_NAMES) {
        const placed = placeShapes(doc, { shapes, movable: new Set(movable), grid: GRID, strategy }).nodes
        expect(Object.keys(placed).sort()).toEqual(['p', 'q', 's0', 's1'])
        expect([placed.q.position.x - placed.p.position.x, placed.q.position.z - placed.p.position.z]).toEqual([0, 300])
      }
    }
  })

  it('asks for the shapes of twice the groups, and of one group of twice the shapes, at most three times as often', () => {
    const asks = (count: number, groups: number): number => {
      const doc = crowded(count, 0)
      Object.values(doc.nodes).forEach((node, at) => (node.groupId = `g${at % groups}`))
      let asked = 0
      doc.nodes = countingShapes(doc.nodes, (shapes) => (asked += shapes))
      inGrid(doc)
      return asked
    }
    expect(asks(8000, 4000)).toBeLessThanOrEqual(3 * asks(4000, 2000))
    expect(asks(8000, 1)).toBeLessThanOrEqual(3 * asks(4000, 1))
  })
})
