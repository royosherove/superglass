import { describe, expect, it } from 'vitest'
import { createDocument, resolveEdgeFlow } from '../model/defaults'
import { resolveEdgeFactory } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import type { ApplyOptions, Op } from './ops'
import { describeDocument } from './outline'

/**
 * The operation `connect` between two shapes that both stay out of a run: for a person who works in AI factory,
 * and where the call names no interface, the connector is a relation by its look and in a run, and it carries data.
 */

function blank(): ArchDocument {
  const doc = createDocument('Quay')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return doc
}

/** Pairs of shapes that both stay out of a run, as an operation adds them. */
const BOTH_OUT: [string, Op[]][] = [
  ['two shapes of a pack whose shapes take no part', [{ op: 'addShape', label: 'Gull', concept: 'threat-actor' }, { op: 'addShape', label: 'Reef', concept: 'threat-asset' }]],
  ['a note and a zone', [{ op: 'addShape', label: 'Gull', kind: 'note' }, { op: 'addShape', label: 'Reef', kind: 'zone' }]],
]

/** The drawing after those shapes and one `connect` from the first to the second, its connector e1 and the row of the outline that says it. */
function joined(shapes: Op[], options?: ApplyOptions, more: Partial<Extract<Op, { op: 'connect' }>> = {}) {
  const { doc } = applyOps(blank(), [...shapes, { op: 'connect', from: 'Gull', to: 'Reef', ...more }], options)
  const line = describeDocument(doc).split('\n').find((row) => row.includes('->')) ?? ''
  return { doc, edge: doc.edges.e1, line }
}

describe.each<[string, ApplyOptions | undefined]>([
  ['for a person who works in AI factory', { interface: 'factory' }],
  ['where the call names no interface', undefined],
])('connect between two shapes that both stay out of a run, %s', (_, options) => {
  it.each(BOTH_OUT)('%s: a dotted relation with no arrowhead that carries data, and the outline names it a relation', (_what, shapes) => {
    const { doc, edge, line } = joined(shapes, options)
    expect(edge.style).toMatchObject({ dash: 'dotted', arrowStart: 'none', arrowEnd: 'none' })
    expect(resolveEdgeFlow(edge).enabled).toBe(true)
    expect(resolveEdgeFactory(doc, edge).role).toBe('link')
    expect(edge.factory).toBeUndefined()
    expect(line).toContain('relation')
    expect(line).not.toContain('no data flow')
  })

  it('a data flow that the operation gives as off stays off, and the outline says so', () => {
    const { edge, line } = joined(BOTH_OUT[0][1], options, { flow: { enabled: false } })
    expect(resolveEdgeFlow(edge).enabled).toBe(false)
    expect(line).toContain('no data flow')
  })

  it('a relation with one end in a run is made with its data flow off, as before', () => {
    const { doc, edge } = joined([{ op: 'addShape', label: 'Gull', kind: 'note' }, { op: 'addShape', label: 'Reef', concept: 'agent' }], options)
    expect(resolveEdgeFactory(doc, edge).role).toBe('link')
    expect(resolveEdgeFlow(edge).enabled).toBe(false)
  })
})

describe('connect between two shapes that both stay out of a run, for a person who works in Basic', () => {
  it.each(BOTH_OUT)('%s: the connector of every new drawing, solid with an arrow, carrying data', (_what, shapes) => {
    const { edge } = joined(shapes, { interface: 'basic' })
    expect(edge.style).toMatchObject({ dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow' })
    expect(resolveEdgeFlow(edge).enabled).toBe(true)
  })
})
