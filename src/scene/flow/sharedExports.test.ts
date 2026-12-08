import { describe, expect, it } from 'vitest'
import * as eventQueue from '../../sim/eventQueue'
import * as rng from '../../sim/rng'
import * as testkit from '../../sim/testkit'
import { GHOST_OPACITY } from '../layerDive'
import * as counterBadge from './counterBadge'
import * as flowFade from './flowFade'
import * as layerFade from './layerFade'
import * as packetBuffers from './packetBuffers'
import * as routeTable from './routeTable'

/**
 * The AI factory interface draws the work of a run with pieces of the data flow (docs/design/ai-factory-core.md,
 * 5.3): the route tables, the way the flow fades with its layer, a colour and a count as the flow writes them;
 * its engine keeps time with the flow's event queue and random numbers; and the tests of its runtime and its
 * stage build their small diagrams and straight routes with the flow's test kit. The modules that read them
 * (`src/scene/factory/`, `src/factory/`) are not the flow's, so a rename here would break them where the flow's
 * own checks do not look. This holds the names they import in place.
 */
const READ_BY_THE_FACTORY: Array<[string, Record<string, unknown>, string[]]> = [
  ['scene/flow/routeTable', routeTable, ['routeTable', 'sampleRoute']],
  ['scene/flow/layerFade', layerFade, ['createConnectorFades', 'createLayerWatch', 'layerFlowFade', 'layerPacketFade', 'watchLayers']],
  ['scene/flow/flowFade', flowFade, ['createConnectorFade']],
  ['scene/flow/packetBuffers', packetBuffers, ['linearColor']],
  ['scene/flow/counterBadge', counterBadge, ['formatCount']],
  ['sim/eventQueue', eventQueue, ['EventQueue']],
  ['sim/rng', rng, ['Rng']],
  ['sim/testkit', testkit, ['docOf', 'straightRoute', 'straightRoutes']],
]

describe('what the AI factory side reads from the data flow', () => {
  it.each(READ_BY_THE_FACTORY)('%s keeps its exports', (_file, module, names) => {
    for (const name of names) expect(typeof module[name], name).toBe('function')
  })

  it('still means the same: a faintest strength, a ghost’s size, a route sampled by its length, a colour in linear light', () => {
    expect(flowFade.FAINTEST).toBeGreaterThan(0)
    expect(flowFade.FAINTEST).toBeLessThan(0.1)
    // The stage draws work on a ghosted layer at this part of its size, and tells a call from a piece of work
    // by it (`CALL_HALF_BELOW` in src/scene/factory/itemBuffers.ts): a number, and one between nothing and whole.
    expect(typeof flowFade.GHOST_SCALE).toBe('number')
    expect(flowFade.GHOST_SCALE).toBeGreaterThan(0)
    expect(flowFade.GHOST_SCALE).toBeLessThan(1)
    // A layer that is fully a ghost (in focus, not solid, wholly revealed) gives exactly that size, which is
    // what the stage's sum goes by.
    const ghost = { strength: 0, scale: 0 }
    flowFade.packetFade(false, 0, GHOST_OPACITY, ghost)
    expect(ghost.scale).toBeCloseTo(flowFade.GHOST_SCALE)

    const table = routeTable.routeTable(testkit.straightRoute('e', { x: 0, y: 0, z: 0 }, { x: 240, y: 0, z: 0 }))
    const out = new Float32Array(5)
    routeTable.sampleRoute(table, 0.25, out, 2)
    expect([...out]).toEqual([0, 0, 60, 0, 0])
    expect(table.length).toBe(240)

    expect(packetBuffers.linearColor('#ffffff')).toEqual([1, 1, 1])
    expect(packetBuffers.linearColor('#000000')).toEqual([0, 0, 0])
    expect(counterBadge.formatCount(7)).toBe('7')

    const fade = flowFade.createConnectorFade()
    expect(fade).toEqual({ from: { strength: 1, scale: 1 }, to: { strength: 1, scale: 1 } })
  })

  it('still builds the same small diagrams: shapes and connectors under the ids given, on one layer, with straight routes', () => {
    const doc = testkit.docOf(
      [
        { id: 'a', x: 0, label: 'Inbox' },
        { id: 'b', x: 240, z: 100, label: 'Agent' },
      ],
      [{ id: 'ab', source: 'a', target: 'b' }],
    )
    expect(Object.keys(doc.nodes)).toEqual(['a', 'b'])
    expect(Object.keys(doc.edges)).toEqual(['ab'])
    expect(doc.layers).toHaveLength(1)
    expect([doc.nodes.a.layerId, doc.nodes.b.layerId]).toEqual([doc.layers[0].id, doc.layers[0].id])
    expect(doc.nodes.b).toMatchObject({ label: 'Agent', position: { x: 240, z: 100 } })
    expect(doc.edges.ab).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'b' } })
    // With no connectors asked for there are none.
    expect(testkit.docOf([{ id: 'a' }]).edges).toEqual({})

    const route = testkit.straightRoute('ab', { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 120 })
    expect(route).toMatchObject({ id: 'ab', length: 120, points: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 120 }] })
    expect(route.pointAt(0.5)).toEqual({ x: 0, y: 0, z: 60 })
    // From centre to centre for every connector of a document.
    expect([...testkit.straightRoutes(doc)].map(([id, r]) => [id, r.points])).toEqual([
      ['ab', [{ x: 0, y: 0, z: 0 }, { x: 240, y: 0, z: 100 }]],
    ])
  })
})
