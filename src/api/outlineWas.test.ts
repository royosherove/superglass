import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ShapeWas } from '../model/types'
import { describeDocument } from './outline'

const lineOf = (was?: ShapeWas): string => {
  const doc = createDocument('Bakery')
  doc.nodes.n1 = { ...createNode({ concept: 'c4-container', layerId: doc.groundLayerId, label: 'Oven' }), id: 'n1', ...(was !== undefined && { was }) }
  return describeDocument(doc).split('\n').find((line) => line.trim().startsWith('n1 '))!.trim()
}

describe('a shape of a drawing that was turned to a notation, in the outline', () => {
  it('says what it was behind what it is', () => {
    expect(lineOf('service')).toBe('n1 "Oven" [c4-container, was service, roundedBox] at 0,0')
    expect(lineOf({ concept: 'service', set: ['fill'] })).toBe(lineOf('service'))
    expect(lineOf({ kind: 'cylinder' })).toBe('n1 "Oven" [c4-container, was a plain cylinder, roundedBox] at 0,0')
  })

  it('says nothing more where it was nothing else', () => {
    expect(lineOf()).toBe('n1 "Oven" [c4-container, roundedBox] at 0,0')
  })

  it('says it of what the shape becomes from a later phase on', () => {
    const doc = createDocument('Bakery')
    doc.phases = [{ id: 'p1', name: 'Now' }, { id: 'p2', name: 'Next' }]
    doc.nodes.n1 = { ...createNode({ concept: 'c4-container', layerId: doc.groundLayerId, label: 'Till' }), id: 'n1', was: 'service', later: [{ from: 'p2', concept: 'c4-database', was: 'database' }] }
    expect(describeDocument(doc)).toContain('n1 "Till" [c4-container, was service, roundedBox] at 0,0')
    expect(describeDocument(doc)).toContain('from p2 on [c4-database, was database, cylinder]')
  })
})
