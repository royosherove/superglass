import { describe, expect, it } from 'vitest'
import { tidied } from '../../../api/connectorTidy'
import { createDocument, createEdge, createLayer, createNode } from '../../../model/defaults'
import type { ArchDocument, ID } from '../../../model/types'
import { agentPlatform } from '../../../samples/factory/agentPlatform'
import { ticketToPullRequest } from '../../../samples/factory/ticketToPullRequest'
import { tiny } from '../../../samples/testing'
import { planArrangement } from './arrangeShapes'
import type { ArrangePlan, ArrangeRequest } from './arrangeShapes'

/** A press with every shape and every connector within reach. */
const request = (doc: ArchDocument, more: Partial<ArrangeRequest> = {}): ArrangeRequest => ({ direction: 'right', selection: null, movable: new Set(Object.keys(doc.nodes)), reach: new Set(Object.keys(doc.edges)), ...more })

/** The drawing as a press leaves it. */
function pressed(doc: ArchDocument, plan: ArrangePlan): ArchDocument {
  const moved: ArchDocument = { ...doc, nodes: { ...doc.nodes, ...plan.nodes }, edges: { ...doc.edges, ...plan.edges } }
  return structuredClone(plan.atRest ? tidied(moved, plan.atRest.tidy) : moved)
}

/** A bicycle shop of two floors as the arrangement leaves it: on each a line of three from left to right. */
function shopAtRest(): ArchDocument {
  const doc = createDocument('Bicycle shop')
  const [ground] = doc.layers
  doc.layers.push(createLayer('Upstairs', 1, 'upstairs'))
  const stand = (id: ID, layerId: ID, x: number, z: number) => (doc.nodes[id] = createNode({ id, layerId, label: id, x, z }))
  stand('order', ground.id, 0, 0)
  stand('frame', ground.id, 300, 0)
  stand('wheels', ground.id, 600, 0)
  stand('till', 'upstairs', 0, 1000)
  stand('ledger', 'upstairs', 300, 1000)
  stand('bank', 'upstairs', 600, 1000)
  for (const [source, target] of [['order', 'frame'], ['frame', 'wheels'], ['till', 'ledger'], ['ledger', 'bank']]) doc.edges[`${source}-${target}`] = createEdge({ id: `${source}-${target}`, source, target })
  return pressed(doc, planArrangement(doc, request(doc)))
}

/** Leads a connector by hand from its first shape over the far side of its second and back: it runs through that shape. */
function leadThrough(doc: ArchDocument, id: ID): void {
  const { x, z } = doc.nodes[doc.edges[id].target.nodeId].position
  doc.edges[id].waypoints = [{ x: x + 240, z }, { x: x + 240, z: z - 200 }]
}

describe('a press on shapes that stand where the arrangement has them', () => {
  it.each([['tiny', tiny], ['ticket-to-pull-request', ticketToPullRequest], ['agent-platform-2027', agentPlatform]] as const)('%s: moves no shape, leaves the drawing clearer or as it was, and the next press changes nothing', (_id, build) => {
    const doc = build()
    const arranged = pressed(doc, planArrangement(doc, request(doc)))
    const second = planArrangement(arranged, request(arranged))
    expect([second.nodes, second.edges]).toEqual([{}, {}])
    if (second.atRest) expect(second.atRest.tidy.after.cost).toBeLessThanOrEqual(second.atRest.tidy.before.cost)
    const after = pressed(arranged, second)
    const third = planArrangement(after, request(after))
    expect([third.nodes, third.edges, third.atRest]).toEqual([{}, {}, undefined])
  })

  it('tidies a connector that runs through a shape, and the next press changes nothing', () => {
    const doc = shopAtRest()
    leadThrough(doc, 'order-frame')
    const plan = planArrangement(doc, request(doc))
    expect(plan.nodes).toEqual({})
    expect(Object.keys(plan.atRest!.tidy.edges)).toEqual(['order-frame'])
    expect(plan.atRest!.tidy).toMatchObject({ handMadeGone: 1, before: { through: 1 }, after: { through: 0 } })
    const after = pressed(doc, plan)
    expect(planArrangement(after, request(after)).atRest).toBeUndefined()
  })

  it('leaves a route a person bent that nothing is wrong with', () => {
    const doc = shopAtRest()
    const [from, to] = [doc.nodes.order.position, doc.nodes.frame.position]
    const bent = doc.edges['order-frame']
    bent.source.side = 'n'
    bent.target.side = 'n'
    bent.waypoints = [{ x: from.x, z: from.z - 120 }, { x: to.x, z: to.z - 120 }]
    expect(planArrangement(doc, request(doc)).atRest).toBeUndefined()
  })

  it('tidies the connectors of the layer or of the shapes that were asked for, and none that cannot be reached', () => {
    const doc = shopAtRest()
    leadThrough(doc, 'order-frame')
    leadThrough(doc, 'till-ledger')
    // Which of the two is led anew: the connector next to one may give way to it.
    const led = (more: Partial<ArrangeRequest>) => Object.keys(planArrangement(doc, request(doc, more)).atRest?.tidy.edges ?? {}).filter((id) => id === 'order-frame' || id === 'till-ledger')
    expect(led({})).toEqual(['order-frame', 'till-ledger'])
    expect(led({ layer: 'upstairs' })).toEqual(['till-ledger'])
    expect(led({ selection: ['order', 'frame'] })).toEqual(['order-frame'])
    expect(led({ reach: new Set(['frame-wheels', 'till-ledger']) })).toEqual(['till-ledger'])
  })

  it('leaves the connectors to the phases where a later phase is in hand', () => {
    const doc = shopAtRest()
    leadThrough(doc, 'order-frame')
    expect(planArrangement(doc, request(doc, { shapesAlone: true }))).toMatchObject({ nodes: {}, edges: {} })
    expect(planArrangement(doc, request(doc, { shapesAlone: true })).atRest).toBeUndefined()
  })
})
