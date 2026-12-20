import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { newSubDiagram } from './diagrams'
import { pictureCharacters, pictureRoomLeft } from './drawingPictureRoom'
import { JPEG, PNG } from './testing/pictures'
import type { ArchDocument, NodeItem } from './types'
import { LIMITS } from './validate'

const note = (id: string, layerId: string, pictures: string[], more: Partial<NodeItem> = { labelAs: 'markdown' }): NodeItem => ({ ...createNode({ kind: 'note', layerId }), id, pictures, ...more })

function drawing(): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  doc.nodes.note = note('note', layerId, [PNG, '', JPEG])
  doc.nodes.plain = note('plain', layerId, [PNG], {})
  doc.nodes.box = { ...createNode({ kind: 'box', layerId }), id: 'box', pictures: [PNG] }
  doc.explanations = {
    e: { id: 'e', blocks: [{ block: 'picture', src: JPEG, alt: '' }, { block: 'text', runs: [{ text: 'Why' }] }, { block: 'picture', alt: 'gone' }] },
  }
  const inner = newSubDiagram('Inner', 'inner')
  inner.nodes.deep = note('deep', inner.layers[0].id, [PNG])
  doc.diagrams = { inner }
  return doc
}

describe('the room that the pictures of an open drawing take', () => {
  it('is the characters of the pictures of its explanations and of its sticky notes that read as Markdown, in every diagram; a picture that is gone and any other shape take none', () => {
    expect(pictureCharacters(drawing())).toBe(PNG.length + JPEG.length + JPEG.length + PNG.length)
  })

  it('leaves what the one allowance of a drawing holds beyond them', () => {
    expect(pictureRoomLeft(drawing())).toBe(LIMITS.explanationPictures - 2 * PNG.length - 2 * JPEG.length)
    expect(pictureRoomLeft(createDocument('Empty'))).toBe(LIMITS.explanationPictures)
  })
})
