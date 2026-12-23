// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { budget, withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { ARRIVE_MS, noteDocumentChange, resetLiveChanges } from '../scene/liveChanges'
import { useDoc } from '../store/docStore'
import { isEdgeShown } from '../store/selectors'
import { useUI } from '../store/uiStore'
import { flowsWouldPlay } from './playsAlone'
import { syncFlowTopology } from './runtime'
import { docOf } from './testkit'
import { buildTopology } from './topology'

/*
 * What the question whether the flows would play costs on a large drawing, in steps: the router is never asked,
 * the flow graph is put together once for each change of the shapes or the connectors, with each connector asked
 * once whether it is on the stage, and nothing is worked out at any other change or at an asking with no change.
 * And that the answer so worked out is the one of the graph that the engine plays, drawing by drawing.
 */

vi.mock('../geometry/routing', async (original) => {
  const real = await original<typeof import('../geometry/routing')>()
  return { ...real, getRoutes: vi.fn(real.getRoutes) }
})
vi.mock('../store/selectors', async (original) => {
  const real = await original<typeof import('../store/selectors')>()
  return { ...real, isEdgeShown: vi.fn(real.isEdgeShown) }
})
vi.mock('./topology', async (original) => {
  const real = await original<typeof import('./topology')>()
  return { ...real, buildTopology: vi.fn(real.buildTopology) }
})

const SHAPES = 10_000
const CONNECTORS = 5_000

/** What one asking cost: the calls of the router, the flow graphs put together, the connectors asked. */
function costOf(ask: () => boolean): { would: boolean; routed: number; graphs: number; connectors: number } {
  for (const counted of [getRoutes, buildTopology, isEdgeShown]) vi.mocked(counted).mockClear()
  const would = ask()
  return { would, routed: vi.mocked(getRoutes).mock.calls.length, graphs: vi.mocked(buildTopology).mock.calls.length, connectors: vi.mocked(isEdgeShown).mock.calls.length }
}

describe(`whether the flows would play, on ${SHAPES} shapes with ${CONNECTORS} connectors that carry data`, () => {
  beforeAll(() => {
    // Each box uses a database of its own.
    const shapes = Array.from({ length: SHAPES }, (_, at) => ({ id: `s${at}`, label: `Shape ${at}`, x: (at % 100) * 240, z: Math.floor(at / 100) * 160, sim: { rate: 1 } }))
    const connectors = Array.from({ length: CONNECTORS }, (_, at) => ({ id: `c${at}`, source: `s${2 * at}`, target: `s${2 * at + 1}` }))
    useUI.setState({ appMode: 'factory', shownNodeIds: null })
    useDoc.getState().setDocument(docOf(shapes, connectors))
  }, 120_000)

  beforeEach(() => void flowsWouldPlay())

  it('asks the router nothing and each connector once, at the first asking and after a change of a shape or of a connector', () => {
    const changes: [string, () => void][] = [
      ['another drawing of the same shapes', () => useDoc.getState().setDocument(structuredClone(useDoc.getState().doc))],
      ['a shape renamed', () => useDoc.getState().updateNode('s7', { label: 'Renamed' })],
      ['a connector that carries no more', () => useDoc.getState().updateEdge('c7', { flow: { enabled: false } })],
    ]
    for (const [name, change] of changes) {
      change()
      const cost = costOf(flowsWouldPlay)
      expect([cost.would, cost.routed, cost.graphs], name).toEqual([true, 0, 1])
      expect(cost.connectors, name).toBeGreaterThan(CONNECTORS - 2)
      expect(cost.connectors, name).toBeLessThanOrEqual(2 * CONNECTORS)
    }
  }, 120_000)

  it('works nothing out when asked again with no change, however often', () => {
    const cost = costOf(() => [flowsWouldPlay(), flowsWouldPlay(), flowsWouldPlay()].every(Boolean))
    expect(cost).toEqual({ would: true, routed: 0, graphs: 0, connectors: 0 })
  })

  it('works nothing out after a change that touches no shape and no connector: the name of the drawing, the speed of its data flow, a selection', () => {
    useDoc.getState().apply((draft) => {
      draft.name = 'Another name'
      draft.settings.sim.speed = 2
    })
    useUI.getState().select({ nodeIds: ['s3'], edgeIds: [] })
    expect(costOf(flowsWouldPlay)).toEqual({ would: true, routed: 0, graphs: 0, connectors: 0 })
  })
})

describe('whether the flows would play, asked through the arrival of one connector', () => {
  it('puts the flow graph together once: at the moment the connector comes, and at no later moment of its arrival or after it', () => {
    const CAME = 30_000
    const now = vi.spyOn(performance, 'now').mockReturnValue(CAME)
    useUI.setState({ appMode: 'factory', shownNodeIds: null })
    useDoc.getState().setDocument(docOf([{ id: 'press', label: 'Press', sim: { rate: 4 } }, { id: 'crate', x: 240, label: 'Crate' }]))
    const before = useDoc.getState().doc
    useDoc.getState().addEdge({ source: 'press', target: 'crate' })
    noteDocumentChange(before, useDoc.getState().doc, { now: CAME, animate: true })
    const moments = [CAME, CAME + ARRIVE_MS / 2, CAME + ARRIVE_MS + 1]
    const cost = costOf(() => moments.map((moment) => (now.mockReturnValue(moment), flowsWouldPlay())).every(Boolean))
    expect(cost).toEqual({ would: true, routed: 0, graphs: 1, connectors: 1 })
    resetLiveChanges()
    now.mockRestore()
  })
})

describe('whether the flows would play is what the graph that the engine plays says', () => {
  /** Two shapes, the first sending, with the connectors named as `from>to`. */
  const two = (connectors: readonly string[], change: (doc: ArchDocument) => void = () => {}): ArchDocument => {
    const doc = docOf(
      [
        { id: 'a', label: 'Box', sim: { rate: 4 } },
        { id: 'b', x: 240, label: 'Database' },
      ],
      connectors.map((ends) => ({ id: ends, source: ends.split('>')[0], target: ends.split('>')[1] })),
    )
    change(doc)
    return doc
  }
  const DRAWINGS: [string, ArchDocument, boolean, (() => void)?][] = [
    ['a shape that sends along a connector', two(['a>b']), true],
    ['no connector', two([]), false],
    ['a connector whose data flow is off', two(['a>b'], (doc) => void (doc.edges['a>b'].flow = { ...doc.edges['a>b'].flow, enabled: false })), false],
    ['a ring that nothing feeds: one of its shapes starts it', two(['a>b', 'b>a']), true],
    ['a ring whose shapes send nothing', two(['a>b', 'b>a'], (doc) => void Object.values(doc.nodes).forEach((shape) => (shape.sim = { ...shape.sim, rate: 0 }))), false],
    ['a first shape that only receives, by hand', two(['a>b'], (doc) => void (doc.nodes.a.sim = { ...doc.nodes.a.sim, role: 'sink' })), false],
    [
      'the far shape on a hidden layer',
      two(['a>b'], (doc) => {
        doc.layers.push({ ...doc.layers[0], id: 'hidden', visible: false })
        doc.nodes.b.layerId = 'hidden'
      }),
      false,
    ],
    ['the far shape not among those shown', two(['a>b']), false, () => useUI.setState({ shownNodeIds: ['a'] })],
    ['a Sankey with amounts', budget(), true],
    ['a Sankey whose one amount is nought', withSankeyOf(docOf([]), [['In', 'Out', 0]]), false],
  ]

  // Of a drawing at rest. A connector on its way is the one case where the two part, for the 420 ms of its
  // arrival: it counts in the answer from the moment it comes, and the engine plays it once it stands.
  it.each(DRAWINGS)('%s', (_name, doc, would, then) => {
    useUI.setState({ appMode: 'factory', shownNodeIds: null })
    useDoc.getState().setDocument(doc)
    then?.()
    expect([flowsWouldPlay(), syncFlowTopology().sources.length > 0]).toEqual([would, would])
  })
})
