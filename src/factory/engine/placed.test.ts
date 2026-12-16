import { describe, expect, it } from 'vitest'
import { contentOf } from '../../model/diagrams'
import { countingShapes } from '../../model/testing/countingShapes'
import type { ArchDocument, ID, StationId } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { readFactory } from './graph'
import { countPlaced, mayPlaceTooMuch } from './placed'
import type { PlacedCount } from './placed'
import { factoryDoc } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

type Inner = Parameters<typeof factoryDoc>[2]

const flow = (id: ID, from: ID, to: ID): ConnectorSpec => ({ id, from, to, role: 'flow' })
const shapes = (...ids: ID[]): ShapeSpec[] => ids.map((id) => ({ id }))
/** A diagram of one shape, which opens `next` where one is named. */
const level = (next?: ID) => ({ shapes: [{ id: 'step', ...(next ? { inside: next } : {}) }] as ShapeSpec[], connectors: [] })

/** What the real reading placed, said as the count says it: read from the graph, copy by copy. */
function placedIn(doc: ArchDocument, root: ID | null = null): Omit<PlacedCount, 'ways'> {
  const graph = readFactory(doc, { root })
  const inside = new Map<ID, { door: StationId; doors: Set<StationId>; adds: number }>()
  for (const station of graph.stations.values()) {
    if (station.parent === null || station.diagram === null) continue
    const so = inside.get(station.diagram)
    if (so) {
      so.doors.add(station.parent)
      so.adds++
    } else inside.set(station.diagram, { door: station.parent, doors: new Set([station.parent]), adds: 1 })
  }
  for (const link of graph.links.values()) {
    const so = link.diagram === null ? undefined : inside.get(link.diagram)
    if (so && link.diagram !== root) so.adds++
  }
  let most: PlacedCount['most'] = null
  for (const [diagram, { door, doors, adds }] of inside) if (adds > (most?.adds ?? 0)) most = { diagram, door, copies: doors.size, adds }
  return { placed: graph.stations.size + graph.links.size, most }
}

/** The count of a drawing held against its real reading, whole and with each of its diagrams read alone. */
function expectCountIsGraph(doc: ArchDocument): void {
  for (const root of [null, ...Object.keys(doc.diagrams ?? {})]) expect(countPlaced(doc, { root }), `root ${root}`).toMatchObject(placedIn(doc, root))
}

const drawing = (page: readonly ShapeSpec[], connectors: readonly ConnectorSpec[], inner?: Inner): ArchDocument => factoryDoc(page, connectors, inner)

describe('what a drawing places, counted before it is placed', () => {
  it('is the shapes and the connectors of the graph on every example, whole and with each of its diagrams read alone', () => {
    let withInside = 0
    for (const sample of SAMPLES) {
      const doc = loadSample(sample.id) as ArchDocument
      if (countPlaced(doc).most) withInside++
      expectCountIsGraph(doc)
    }
    expect(withInside).toBeGreaterThan(0)
  })

  it('a drawing with no diagram inside places its page: its shapes and its connectors, and nothing adds most', () => {
    const doc = drawing(shapes('a', 'b', 'c'), [flow('e1', 'a', 'b'), flow('e2', 'b', 'c')])
    expect(countPlaced(doc)).toEqual({ placed: 5, most: null, ways: 1 })
    expectCountIsGraph(doc)
  })

  it('two shapes that open one diagram place it twice, with its connectors', () => {
    const doc = drawing([{ id: 'left', inside: 'in' }, { id: 'right', inside: 'in' }], [flow('e1', 'left', 'right')], { in: { shapes: shapes('x', 'y'), connectors: [flow('i1', 'x', 'y')] } })
    expect(countPlaced(doc)).toEqual({ placed: 9, most: { diagram: 'in', door: 'left', copies: 2, adds: 6 }, ways: 2 })
    expectCountIsGraph(doc)
  })

  it('three levels down are placed and a fourth is not', () => {
    const doc = drawing([{ id: 'door', inside: 'd1' }], [], { d1: level('d2'), d2: level('d3'), d3: level('d4'), d4: level() })
    expect(countPlaced(doc).placed).toBe(4)
    expectCountIsGraph(doc)
  })

  it('a diagram that opens itself, or itself through another, is placed once on that way', () => {
    const itself = drawing([{ id: 'door', inside: 'self' }], [], { self: level('self') })
    expect(countPlaced(itself).placed).toBe(2)
    expectCountIsGraph(itself)
    const through = drawing([{ id: 'door', inside: 'a' }], [], { a: level('b'), b: level('a') })
    expect(countPlaced(through).placed).toBe(3)
    expectCountIsGraph(through)
  })

  it('a shape that takes no part opens nothing, and a shape that names a diagram which the drawing does not hold opens nothing', () => {
    const doc = drawing([{ id: 'out', inside: 'in', role: 'none' }, { id: 'lost', inside: 'nowhere' }, { id: 'door', inside: 'in' }], [], { in: { shapes: shapes('x', 'y'), connectors: [] } })
    expect(countPlaced(doc)).toEqual({ placed: 5, most: { diagram: 'in', door: 'door', copies: 1, adds: 2 }, ways: 2 })
    expectCountIsGraph(doc)
  })

  it('a diagram read alone is counted from itself, and one that the drawing does not hold places nothing', () => {
    const doc = drawing([{ id: 'door', inside: 'a' }, { id: 'other' }], [], { a: level('b'), b: level() })
    expect(countPlaced(doc, { root: 'a' })).toEqual({ placed: 2, most: { diagram: 'b', door: 'step', copies: 1, adds: 1 }, ways: 2 })
    expect(countPlaced(doc, { root: 'nowhere' })).toEqual({ placed: 0, most: null, ways: 0 })
    expect(placedIn(doc, 'nowhere').placed).toBe(0)
    expectCountIsGraph(doc)
  })

  it('counts the whole drawing whichever of its diagrams is open on the stage', () => {
    const closed = drawing([{ id: 'a' }, { id: 'door', inside: 'in' }], [flow('e1', 'a', 'door')], { in: { shapes: shapes('x', 'y'), connectors: [flow('i1', 'x', 'y')] } })
    const sub = (closed.diagrams ?? {}).in
    const { diagrams: _all, ...rest } = closed
    // The same drawing with the diagram inside open: its content on top, the page on the trail.
    const open: ArchDocument = { ...rest, ...contentOf(sub), diagrams: { in: { ...sub, nodes: {}, edges: {} } }, openDiagramId: 'in', trail: [{ ...contentOf(closed), diagramId: null, viaNodeId: 'door' }] }
    expect(countPlaced(open)).toEqual({ placed: 6, most: { diagram: 'in', door: 'door', copies: 1, adds: 3 }, ways: 2 })
    expect(countPlaced(open)).toEqual(countPlaced(closed))
    expectCountIsGraph(open)
  })

  it('a connector with an end that is gone is not counted, on the page and in every copy of a diagram inside', () => {
    const doc = drawing([{ id: 'left', inside: 'in' }, { id: 'right', inside: 'in' }], [flow('e1', 'left', 'nobody'), flow('e2', 'nobody', 'right')], {
      in: { shapes: shapes('x', 'y'), connectors: [flow('i1', 'x', 'y'), flow('i2', 'x', 'nobody')] },
    })
    expect(countPlaced(doc).placed).toBe(2 + 2 * 3)
    expectCountIsGraph(doc)
  })

  it('a diagram of no shapes adds nothing, however many shapes open it', () => {
    const doc = drawing([{ id: 'left', inside: 'empty' }, { id: 'right', inside: 'empty' }], [], { empty: { shapes: [], connectors: [] } })
    expect(countPlaced(doc)).toEqual({ placed: 2, most: null, ways: 2 })
    expectCountIsGraph(doc)
  })

  it('names the diagram inside whose copies add most, with the first shape that opens it as the graph names that shape', () => {
    const inner: Inner = {
      team: { shapes: [{ id: 'lead' }, { id: 'one', inside: 'tools' }, { id: 'two', inside: 'tools' }], connectors: [] },
      tools: { shapes: shapes('search', 'write'), connectors: [] },
    }
    const doc = drawing([{ id: 'start' }, { id: 'north', inside: 'team' }, { id: 'south', inside: 'team' }, { id: 'east', inside: 'team' }], [], inner)
    expect(countPlaced(doc)).toEqual({ placed: 4 + 3 * 3 + 6 * 2, most: { diagram: 'tools', door: 'north/one', copies: 6, adds: 12 }, ways: 3 })
    expectCountIsGraph(doc)
  })

  it('of two diagrams inside that add the same, names the one that is placed first', () => {
    const doc = drawing([{ id: 'late', inside: 'b' }, { id: 'early', inside: 'a' }], [], { a: level(), b: level() })
    expect(countPlaced(doc).most).toEqual({ diagram: 'b', door: 'late', copies: 1, adds: 1 })
    expectCountIsGraph(doc)
  })

  it('reads each drawn shape once and takes one step for each way down, however many copies the graph holds', () => {
    const inner: Inner = {
      team: { shapes: [{ id: 'lead' }, { id: 'one', inside: 'tools' }, { id: 'two', inside: 'tools' }], connectors: [] },
      tools: { shapes: shapes('search', 'write'), connectors: [] },
    }
    const doc = drawing([{ id: 'start' }, { id: 'north', inside: 'team' }, { id: 'south', inside: 'team' }, { id: 'east', inside: 'team' }], [], inner)
    let lookups = 0
    const watched: ArchDocument = {
      ...doc,
      diagrams: new Proxy(doc.diagrams ?? {}, {
        get(target, key, receiver) {
          lookups++
          return Reflect.get(target, key, receiver)
        },
      }),
    }
    // The three shapes of the page that open the team and the two of the team that open the tools; the page, the team, the tools.
    expect({ ways: countPlaced(watched).ways, lookups }).toEqual({ ways: 3, lookups: 5 })
    const copies = new Set([...readFactory(doc).stations.values()].map((station) => station.parent))
    expect(copies.size).toBe(1 + 3 + 6)
  })
})

describe('what the count costs a reading', () => {
  /** The connectors of a diagram behind a counter: `read` is told each time one of them is read. */
  const readsCounted = <T extends object>(connectors: T, read: () => void): T => new Proxy(connectors, { get: (all, id, self) => (read(), Reflect.get(all, id, self)) })

  it('a reading reads each connector three times at the most, on the page and in a diagram inside a shape', () => {
    const row = (prefix: string): ShapeSpec[] => Array.from({ length: 51 }, (_, at) => ({ id: `${prefix}${at}` }))
    const line = (prefix: string): ConnectorSpec[] => Array.from({ length: 50 }, (_, at) => flow(`${prefix}e${at}`, `${prefix}${at}`, `${prefix}${at + 1}`))
    const doc = drawing([{ id: 'door', inside: 'in' }, ...row('p')], line('p'), { in: { shapes: row('i'), connectors: line('i') } })
    let reads = 0
    const read = (): void => void reads++
    const inside = Object.entries(doc.diagrams ?? {}).map(([id, diagram]) => [id, { ...diagram, edges: readsCounted(diagram.edges, read) }])

    const graph = readFactory({ ...doc, edges: readsCounted(doc.edges, read), diagrams: Object.fromEntries(inside) })

    expect(graph.links.size).toBe(100)
    expect(reads).toBeLessThanOrEqual(3 * 100)
  })

  it('a drawing with no diagram inside cannot place too much: that is said without asking for one of its shapes or reading one of its connectors', () => {
    const doc = drawing(shapes('a', 'b', 'c'), [flow('e1', 'a', 'b'), flow('e2', 'b', 'c')])
    const cost = { shapes: 0, connectors: 0 }
    const watched: ArchDocument = { ...doc, nodes: countingShapes(doc.nodes, (asked) => void (cost.shapes += asked)), edges: readsCounted(doc.edges, () => void cost.connectors++) }

    expect(mayPlaceTooMuch(watched)).toBe(false)
    expect(cost).toEqual({ shapes: 0, connectors: 0 })
  })
})
