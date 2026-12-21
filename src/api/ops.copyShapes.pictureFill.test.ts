import { describe, expect, it } from 'vitest'
import { entry, factsOf } from '../files/table'
import { createDocument, createNode } from '../model/defaults'
import { applyOps } from './ops'

/** copyShapes lays its copies in the drawing that the originals stand in, where the id of a picture is true. */
describe('copyShapes of a shape that wears a picture', () => {
  it('keeps both words of the style, and the table as it was', () => {
    const reed = entry('reed.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x52, 0x65])))
    const pond = createDocument('Pond')
    pond.files = { f23: reed }
    pond.nodes.bank = createNode({ id: 'bank', layerId: pond.groundLayerId, label: 'Bank', style: { fill: '#31566b', picture: 'f23', pictureTile: 35 } })
    const { doc, results } = applyOps(pond, [{ op: 'copyShapes', shapes: ['bank'] }])
    const [id] = (results[0] as { ids: string[] }).ids
    expect(doc.nodes[id].style).toEqual(pond.nodes.bank.style)
    expect(doc.nodes[id].style).toMatchObject({ picture: 'f23', pictureTile: 35, fill: '#31566b' })
    expect(doc.files).toEqual({ f23: reed })
  })
})
