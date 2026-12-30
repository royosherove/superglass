import { describe, expect, it } from 'vitest'
import { AWS_CONCEPTS, CONCEPTS, createDocument, createNode, KINDS } from './defaults'
import { adoptChanges, factsFor, nodeFactoryDefaults, readyWhenUsed, runsFrom } from './factory'
import { saysWorkBy } from './saysWork'
import type { ArchDocument, NodeItem, ShapeKind, ShapeWas } from './types'

/** What a run takes a shape of a turned drawing for: what the shape was, before what it is. */

const withShape = (node: NodeItem): ArchDocument => {
  const doc = createDocument('Bakery')
  doc.nodes[node.id] = node
  return doc
}
const made = (as: { concept: string } | { kind: ShapeKind }): NodeItem => createNode({ id: 'n1', layerId: 'ground', ...as })
const container = (was: ShapeWas): NodeItem => ({ ...made({ concept: 'c4-container' }), was })
const inARun = (node: NodeItem) => [nodeFactoryDefaults(withShape(node), node), factsFor(node), readyWhenUsed(node)]

describe('what a run takes a shape for', () => {
  it('is what the shape was, for every ready-made shape', () => {
    const others = [...CONCEPTS, ...AWS_CONCEPTS].filter(({ id }) => JSON.stringify(inARun(container(id))) !== JSON.stringify(inARun(made({ concept: id }))))
    expect(others.map(({ id }) => id)).toEqual([])
  })

  it('is the plain outline that the shape was', () => {
    for (const kind of ['person', 'actor', 'cylinder', 'pipe', 'zone', 'diamond', 'cloud'] satisfies Array<keyof typeof KINDS>) {
      expect(inARun(container({ kind }))).toEqual(inARun(made({ kind })))
    }
  })

  it('is what the shape is, where it was nothing else', () => {
    const shape = made({ concept: 'c4-container' })
    expect(runsFrom(shape)).toBe(shape)
    const { concept: _none, ...stray } = container('queue')
    expect(runsFrom(stray)).toBe(stray)
  })

  it('is asked anew when what the shape was changes', () => {
    const shape = container('queue')
    const doc = withShape(shape)
    expect(nodeFactoryDefaults(doc, shape).role).toBe('wait')
    shape.was = 'service'
    expect(nodeFactoryDefaults(doc, shape).role).toBe('work')
  })
})

describe('a change that names a ready-made shape', () => {
  it('meets a shape that was that one', () => {
    const doc = withShape(container('queue'))
    adoptChanges(doc, [{ target: { concept: 'queue' }, set: { takes: 7 } }])
    expect(doc.nodes.n1.factory).toEqual({ takes: 7 })
    adoptChanges(doc, [{ target: { concept: 'c4-container' }, set: { takes: 9 } }])
    expect(doc.nodes.n1.factory).toEqual({ takes: 7 })
  })
})

describe('whether a drawing says how work runs', () => {
  it('is answered by what its shapes were', () => {
    expect(saysWorkBy(withShape(container('agent')))).toContain('family')
    expect(saysWorkBy(withShape(container('service')))).not.toContain('family')
  })
})
