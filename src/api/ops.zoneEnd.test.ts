import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import type { Op } from './ops'

/** A box outside a zone, a zone, and a box that stands in the zone. */
function drawing(): ArchDocument {
  const laid: Op[] = [
    { op: 'addShape', id: 'out', label: 'Client', position: { x: -500, z: 0 } },
    { op: 'addShape', id: 'zone', kind: 'zone', label: 'Team', position: { x: 0, z: 0 }, size: { width: 400, depth: 300 } },
    { op: 'addShape', id: 'in', label: 'Review', position: { x: 60, z: 40 } },
  ]
  return applyOps(createDocument('t'), laid).doc
}

const endsOf = (doc: ArchDocument, id: string) => [doc.edges[id].source.nodeId, doc.edges[id].target.nodeId]

describe('an operation takes a zone as the end of a connector', () => {
  it('connect: to a zone, from a zone, and between a zone and a shape that stands in it', () => {
    const { doc } = applyOps(drawing(), [
      { op: 'connect', id: 'a', from: 'out', to: 'zone' },
      { op: 'connect', id: 'b', from: 'zone', to: 'out' },
      { op: 'connect', id: 'c', from: 'in', to: 'zone' },
      { op: 'connect', id: 'd', from: 'zone', to: 'in' },
    ])
    expect(['a', 'b', 'c', 'd'].map((id) => endsOf(doc, id))).toEqual([['out', 'zone'], ['zone', 'out'], ['in', 'zone'], ['zone', 'in']])
  })

  it('updateConnector: an end is moved onto a zone', () => {
    const { doc } = applyOps(drawing(), [
      { op: 'connect', id: 'a', from: 'out', to: 'in' },
      { op: 'updateConnector', connector: 'a', to: 'zone' },
    ])
    expect(endsOf(doc, 'a')).toEqual(['out', 'zone'])
  })
})
