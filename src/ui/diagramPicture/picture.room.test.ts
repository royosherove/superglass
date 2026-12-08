import { describe, expect, it } from 'vitest'
import { drawingWith } from '../../art/testing/drawingWith'
import { anExportUnderWay } from '../../art/testing/exportUnderWay'
import { HONEST, svgAddress } from '../../art/testing/madePictures'
import { givenUpByARoom } from '../../art/testing/standInRoom'
import { createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { diagramPicture } from './picture'

/** The small picture of a diagram in a page where a room gave a picture up (src/art/drawn.ts). */

describe('the small picture of a diagram that holds a picture that a room gave up', () => {
  it('is drawn with the picture’s plate, as for every picture, and tells nobody: an export that is made meanwhile hears nothing', async () => {
    const slow = svgAddress(`${HONEST}<!-- in a small picture, given up -->`)
    await givenUpByARoom(slow)
    const doc = drawingWith()
    const inside = newSubDiagram('Inside', 'g_inside')
    const within = createNode({ id: 'picture-inside', layerId: inside.layers[0].id, kind: 'image', label: 'Logo', imageSrc: slow, x: 0, z: 0, size: { width: 120, depth: 80, height: 4 } })
    inside.nodes[within.id] = within
    doc.diagrams = { [inside.id]: inside }
    const file = anExportUnderWay()
    const picture = diagramPicture(doc, inside.id)
    expect(picture).toContain('data-kind="image"')
    expect(picture).not.toContain('<image')
    expect(await file.made()).toBe('')
  })
})
