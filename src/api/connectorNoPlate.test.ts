import { describe, expect, it } from 'vitest'
import { NO_TEXT_PLATE } from '../model/colors'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

/**
 * A connector that says in its file that no plate is drawn under its text, under the operations of an agent:
 * an operation that changes another field leaves the word where it stands.
 */

/** Three shapes in a row; the connector `pq` says that no plate is drawn under its text, `qr` says nothing for it. */
function drawing(): ArchDocument {
  const doc = createDocument('Parcels')
  const layerId = doc.layers[0].id
  ;['p', 'q', 'r'].forEach((id, at) => (doc.nodes[id] = createNode({ id, kind: 'box', x: at * 420, z: 0, layerId })))
  doc.edges.pq = createEdge({ id: 'pq', source: 'p', target: 'q', label: 'sends each parcel', style: { textBackground: NO_TEXT_PLATE } })
  doc.edges.qr = createEdge({ id: 'qr', source: 'q', target: 'r', label: 'weighs' })
  return doc
}

const after = (...ops: unknown[]): ArchDocument => applyOps(drawing(), ops).doc

describe('a connector that says that no plate is drawn under its text', () => {
  it.each<[string, unknown]>([
    ['updateConnector that changes its text', { op: 'updateConnector', connector: 'pq', label: 'returns each parcel' }],
    ['updateConnector that changes the width of its line', { op: 'updateConnector', connector: 'pq', style: { width: 3 } }],
    ['updateConnector that changes the colour and the dash of its line', { op: 'updateConnector', connector: 'pq', style: { color: '#e5383b', dash: 'dashed' } }],
    ['updateConnector that sets a colour and a size of its text', { op: 'updateConnector', connector: 'pq', style: { textColor: '#aabbcc', fontSize: 16 } }],
    ['updateConnector that takes the colour of its text away', { op: 'updateConnector', connector: 'pq', style: { textColor: null } }],
    ['updateConnector that lays bend points', { op: 'updateConnector', connector: 'pq', waypoints: [{ x: 200, z: 90 }] }],
    ['updateConnector that attaches its end to another shape', { op: 'updateConnector', connector: 'pq', to: 'r' }],
    ['updateWhere that changes the colour of the line of every connector', { op: 'updateWhere', connectors: {}, set: { style: { color: '#2a9d8f' } } }],
    ['updateShape that moves the shape at its start', { op: 'updateShape', shape: 'p', position: { x: -60, z: 30 } }],
  ])('keeps the word under %s', (_, op) => {
    const doc = after(op)
    expect(doc.edges.pq.style.textBackground).toBe(NO_TEXT_PLATE)
    expect('textBackground' in doc.edges.qr.style).toBe(false)
  })

  it('keeps the word through several operations in one call, and the change of each stands', () => {
    const doc = after(
      { op: 'updateConnector', connector: 'pq', style: { width: 3 } },
      { op: 'updateWhere', connectors: {}, set: { style: { dash: 'dotted' } } },
      { op: 'updateConnector', connector: 'pq', label: 'returns each parcel' },
    )
    expect(doc.edges.pq).toMatchObject({ label: 'returns each parcel', style: { width: 3, dash: 'dotted', textBackground: NO_TEXT_PLATE } })
  })
})
