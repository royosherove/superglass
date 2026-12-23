import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import * as model from '../../model/lineUp'
import type { ArchDocument } from '../../model/types'
import { centreOfSeveral, topCentre, zonePassengers } from './moveSet'

function sample(): ArchDocument {
  const doc = createDocument('t')
  const base = doc.layers[0].id
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  for (const n of [
    createNode({ id: 'zone', layerId: base, kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } }),
    createNode({ id: 'inner', layerId: base, kind: 'zone', x: -100, z: 0, size: { width: 240, depth: 200 } }),
    createNode({ id: 'deep', layerId: base, x: -100, z: 0 }),
    createNode({ id: 'in', layerId: base, x: 150, z: 50 }),
    createNode({ id: 'out', layerId: base, x: 600, z: 0 }),
    createNode({ id: 'upstairs', layerId: 'upper', x: 0, z: 0 }),
  ]) {
    doc.nodes[n.id] = n
  }
  return doc
}

describe('what a zone carries', () => {
  it('the shapes whose centre is inside it, on its own layer, including a nested zone and its contents', () => {
    const doc = sample()
    expect(zonePassengers(doc, ['zone']).sort()).toEqual(['deep', 'in', 'inner'])
    expect(zonePassengers(doc, ['inner'])).toEqual(['deep'])
  })

  it('nothing for ordinary shapes', () => {
    expect(zonePassengers(sample(), ['in', 'out'])).toEqual([])
  })

  it('does not repeat shapes that are already moving', () => {
    expect(zonePassengers(sample(), ['zone', 'in']).sort()).toEqual(['deep', 'inner'])
  })

  it('leaves locked shapes where they are', () => {
    const doc = sample()
    doc.nodes.in.locked = true
    expect(zonePassengers(doc, ['zone']).sort()).toEqual(['deep', 'inner'])
  })

  it('is not carried off by a smaller zone it happens to surround', () => {
    const doc = sample()
    expect(zonePassengers(doc, ['inner'])).not.toContain('zone')
  })

  it('takes a shape whose centre is on the edge of the zone, and not one a unit past it or one upstairs', () => {
    const doc = sample()
    doc.nodes.onEdge = createNode({ id: 'onEdge', layerId: doc.nodes.zone.layerId, x: 300, z: 0 })
    doc.nodes.pastEdge = createNode({ id: 'pastEdge', layerId: doc.nodes.zone.layerId, x: 301, z: 0 })
    expect(zonePassengers(doc, ['zone'])).toEqual(['inner', 'deep', 'in', 'onEdge'])
  })

  it('is the walk of the model, so an arrow of the gizmo and the pointer carry the same shapes', () => {
    expect(zonePassengers).toBe(model.zonePassengers)
  })
})

describe('where the gizmo sits', () => {
  it('on top of a single shape, in the middle', () => {
    const doc = sample()
    doc.nodes.upstairs.lift = 30
    expect(topCentre(doc, doc.nodes.upstairs)).toEqual({ x: 0, y: 240 + 30 + 28, z: 0 })
    expect(topCentre(doc, doc.nodes.in)).toEqual({ x: 150, y: 28, z: 50 })
  })

  it('in the centre of the box around several shapes', () => {
    const doc = sample()
    const c = centreOfSeveral(doc, [doc.nodes.in, doc.nodes.out])
    // in: x 70…230, out: x 520…680; both z ±40 around 50 and 0; both 28 tall on the ground layer
    expect(c).toEqual({ x: 375, y: 14, z: 25 })
    const across = centreOfSeveral(doc, [doc.nodes.in, doc.nodes.upstairs])
    expect(across?.y).toBe((0 + 268) / 2)
    expect(centreOfSeveral(doc, [])).toBeNull()
  })
})
