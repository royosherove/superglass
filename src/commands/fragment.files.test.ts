import { describe, expect, it } from 'vitest'
import { entry, factsOf } from '../files/table'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { buildFragment, parseFragment, retargetFragment, serializeFragment } from './fragment'

/** A copied shape that names a file of its document's table (src/files): what travels, and what it names where it lands. */

const photo = entry('photo.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 5])), { preview: 'data:image/png;base64,iVBORw0KGgoAAAA=' })
const other = entry('other.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 6])))

function withPicture(): { doc: ArchDocument; id: string } {
  const doc = createDocument('From')
  doc.files = { f1: other, f2: photo }
  const shape = createNode({ kind: 'image', layerId: doc.groundLayerId, label: 'Team photo' })
  doc.nodes[shape.id] = { ...shape, file: 'f2' }
  return { doc, id: shape.id }
}

/** The shapes as they arrive in `landing` after a copy in `from` and a paste of the clipboard's text. */
function pasted(from: ArchDocument, id: string, landing: ArchDocument) {
  const copied = buildFragment(from, [id], from.groundLayerId)!
  const read = parseFragment(serializeFragment(copied))!
  return { read, placed: retargetFragment(read, landing, landing.groundLayerId) }
}

describe('a copied shape with a stored file', () => {
  it('travels with its file’s card, and with no other entry of the table', () => {
    const { doc, id } = withPicture()
    expect(pasted(doc, id, doc).read.files).toEqual({ f2: photo })
  })

  it('pasted in the same document names the same entry: the picture is there', () => {
    const { doc, id } = withPicture()
    expect(pasted(doc, id, doc).placed.nodes[0].file).toBe('f2')
  })

  it('pasted in a document that holds the same bytes names THAT document’s id for them', () => {
    const { doc, id } = withPicture()
    const landing = createDocument('To')
    landing.files = { f1: photo }
    expect(pasted(doc, id, landing).placed.nodes[0].file).toBe('f1')
  })

  it('never names another file: where the landing document has other bytes under the same id, it arrives without one', () => {
    const { doc, id } = withPicture()
    const landing = createDocument('To')
    landing.files = { f2: other }
    const { placed } = pasted(doc, id, landing)
    expect(placed.nodes[0].kind).toBe('image')
    expect(placed.nodes[0].file).toBeUndefined()
  })

  it('keeps no file whose card did not come along, and none on a shape that is neither a picture nor artwork', () => {
    const { doc, id } = withPicture()
    const text = JSON.parse(serializeFragment(buildFragment(doc, [id], doc.groundLayerId)!))
    expect(retargetFragment(parseFragment(JSON.stringify({ ...text, files: undefined }))!, doc, doc.groundLayerId).nodes[0].file).toBeUndefined()
    text.nodes[0].kind = 'box'
    expect(parseFragment(JSON.stringify(text))!.nodes[0].file).toBeUndefined()
  })

  it('carries nothing of files for shapes that name none', () => {
    const doc = createDocument('Plain')
    const shape = createNode({ kind: 'box', layerId: doc.groundLayerId })
    doc.nodes[shape.id] = shape
    expect(serializeFragment(buildFragment(doc, [shape.id], doc.groundLayerId)!)).not.toContain('"files"')
  })
})
