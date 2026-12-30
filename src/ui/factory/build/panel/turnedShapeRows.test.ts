import { describe, expect, it } from 'vitest'
import { runKind } from '../../../../factory/build'
import { readFactory } from '../../../../factory/engine'
import { createDocument, createNode } from '../../../../model/defaults'
import type { ArchDocument, NodeItem } from '../../../../model/types'
import { hasBasicFlowSettings, shapeRows } from './shapeRows'

/** The rows of a run on a shape whose drawing was turned to a notation speak of what a run takes it for. */

const drawnAs = (over: Partial<NodeItem>): NodeItem => ({ ...createNode({ id: 'till', concept: 'reviewer-agent', layerId: 'l', label: 'Till' }), ...over })

function usualSaid(node: NodeItem): string[] {
  const doc: ArchDocument = { ...createDocument('Bakery'), nodes: { [node.id]: node } }
  const graph = readFactory(doc)
  const station = graph.stations.get(node.id)!
  const { lead, more } = shapeRows({ doc, graph, parts: [{ node, station, kind: runKind(station, graph) }] })
  return [...lead, ...more].map((row) => `${row.key}: ${row.usualFor}`)
}

describe('a shape of a drawing that was turned to a notation, in the rows of a run', () => {
  it('has the usual of what it was, by the same words', () => {
    const before = usualSaid(drawnAs({}))
    expect(before.length).toBeGreaterThan(0)
    expect(usualSaid(drawnAs({ concept: 'c4-container', was: 'reviewer-agent' }))).toEqual(before)
  })

  it('is not said to have a data flow of its own where it has the one it was dropped with', () => {
    const policy = createNode({ concept: 'access-policy', layerId: 'l' })
    expect(policy.sim).toBeDefined()
    expect(hasBasicFlowSettings(policy)).toBe(false)
    expect(hasBasicFlowSettings({ ...policy, concept: 'c4-person', was: 'access-policy' })).toBe(false)
    expect(hasBasicFlowSettings({ ...policy, concept: 'c4-person', was: 'access-policy', sim: { ...policy.sim, delay: 9 } })).toBe(true)
  })
})
