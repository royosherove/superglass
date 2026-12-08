import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from './defaults'
import { CLOSE, hasAlready } from './hasAlready'
import type { ArchDocument, NodeItem } from './types'

/** An agent 104 wide at the origin of the first layer, and a way to put another shape beside it. */
function withAgent(): { doc: ArchDocument; agent: NodeItem; put: (concept: string, x: number, layerId?: string) => NodeItem } {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  const agent = createNode({ concept: 'agent', layerId, x: 0, z: 0 })
  doc.nodes[agent.id] = agent
  const put = (concept: string, x: number, layer = layerId): NodeItem => {
    const node = createNode({ concept, layerId: layer, x, z: 0 })
    doc.nodes[node.id] = node
    return node
  }
  return { doc, agent, put }
}

const isMemory = (node: NodeItem): boolean => node.concept === 'long-term-memory'

/** The x of a shape's centre that leaves `air` units between its footprint and the agent's, at the agent's right. */
const besideAt = (agent: NodeItem, other: NodeItem, air: number): number => agent.size.width / 2 + air + other.size.width / 2

describe('what "close" is', () => {
  it('counts a shape of its own layer up to 120 units away, footprint to footprint, and none at 121', () => {
    const { doc, agent, put } = withAgent()
    const memory = put('long-term-memory', 0)

    memory.position.x = besideAt(agent, memory, CLOSE)
    expect(hasAlready(doc, agent, isMemory)).toEqual({ shape: memory, by: 'near' })

    memory.position.x = besideAt(agent, memory, CLOSE + 1)
    expect(hasAlready(doc, agent, isMemory)).toBeNull()
  })

  it('counts a shape that is joined at any distance and on any layer, whichever way the connector leads', () => {
    const { doc, agent, put } = withAgent()
    const under = createLayer('Under', 1)
    doc.layers.unshift(under)
    const memory = put('long-term-memory', 5000, under.id)
    const edge = createEdge({ source: memory.id, target: agent.id })
    doc.edges[edge.id] = edge

    expect(hasAlready(doc, agent, isMemory)).toEqual({ shape: memory, by: 'joined' })
  })

  it('never counts a shape of another layer as near, however close in plan', () => {
    const { doc, agent, put } = withAgent()
    const under = createLayer('Under', 1)
    doc.layers.unshift(under)
    const memory = put('long-term-memory', 0, under.id)
    memory.position.x = besideAt(agent, memory, 100)

    expect(hasAlready(doc, agent, isMemory)).toBeNull()
  })

  it('counts a zone that holds the centre of the shape, and not one that only stands beside it', () => {
    const { doc, agent, put } = withAgent()
    const isSandbox = (node: NodeItem): boolean => node.concept === 'sandbox'
    const sandbox = put('sandbox', 0)

    expect(hasAlready(doc, agent, isSandbox)).toEqual({ shape: sandbox, by: 'zone' })

    sandbox.position.x = besideAt(agent, sandbox, 20)
    expect(hasAlready(doc, agent, isSandbox)).toBeNull()
  })

  it('names the joined shape before one that only stands beside', () => {
    const { doc, agent, put } = withAgent()
    const beside = put('long-term-memory', 200)
    const joined = put('long-term-memory', 3000)
    const edge = createEdge({ source: agent.id, target: joined.id })
    doc.edges[edge.id] = edge

    expect(hasAlready(doc, agent, isMemory)).toEqual({ shape: joined, by: 'joined' })
    expect(beside.id).not.toBe(joined.id)
  })

  it('never counts the shape itself', () => {
    const { doc, agent } = withAgent()
    expect(hasAlready(doc, agent, () => true)).toBeNull()
  })
})
