import { describe, expect, it } from 'vitest'
import { diagramAsDocument, flattenToRoot } from './diagrams'
import { layerElevation } from './layers'
import { asDrawn, stageGapsOf, withStageGaps } from './stageGaps'
import { storeys } from './testing/drawing'
import type { ArchDocument } from './types'

const ROOM = { mid: 120, top: 40 }

/** How high each layer of a document stands at its Spread, in the order of its layers. */
const stands = (doc: ArchDocument): number[] => doc.layers.map((layer) => layerElevation(doc, layer.id))

describe('the room under the layers of the diagram on the stage, where a document is made of a diagram', () => {
  it('stays on the very document that flattenToRoot hands back while the main diagram is open', () => {
    const doc = withStageGaps(storeys(), ROOM)
    expect(flattenToRoot(doc)).toBe(doc)
    expect(Object.entries(stageGapsOf(flattenToRoot(doc)))).toEqual(Object.entries(ROOM))
  })

  it('is not on the document of the main diagram that flattenToRoot makes while a diagram is open inside a shape', () => {
    const open = withStageGaps(storeys(true), ROOM)
    expect(stands(open)).toEqual([-240, 120, 400])
    const flat = flattenToRoot(open)
    expect(asDrawn(flat)).toBe(flat)
    expect(stands(flat)).toEqual([-240, 0, 240])
    expect(flat).toEqual(flattenToRoot(asDrawn(open)))
  })

  it.each([
    ['the main diagram is open', false],
    ['that diagram is the open one', true],
  ])('is never on the document that diagramAsDocument makes of the diagram inside a shape, while %s', (_open, inside) => {
    const doc = withStageGaps(storeys(inside), ROOM)
    const alone = diagramAsDocument(doc, 'g_in')
    if (!alone) throw new Error('no diagram inside the shape')
    expect(asDrawn(alone)).toBe(alone)
    expect(stands(alone)).toEqual([-240, 0, 240])
    expect(alone).toEqual(diagramAsDocument(asDrawn(doc), 'g_in'))
  })
})
