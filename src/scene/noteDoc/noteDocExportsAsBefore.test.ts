import { describe, expect, it } from 'vitest'
import { photoAddress, pngHead } from '../../art/testing/madePhotos'
import { buildFlatDiagram } from '../../export/flat/build'
import { createDocument, createNode } from '../../model/defaults'
import { labelWords } from '../../model/noteDocPlain'
import type { ArchDocument } from '../../model/types'

/*
 * The stage draws the pictures of a note; the exports do not, and say nothing of a picture that they do not
 * draw: a note with pictures goes into a file as the same note without them.
 */

const TYPED = '# Intake\n\n![the weekly chart](picture 1)\n\nRead it before noon.'
const PICTURE = photoAddress(pngHead(40, 30))

/** A drawing of one sticky note that is a document, without pictures. */
function noteDrawing(): ArchDocument {
  const doc = createDocument('A note')
  doc.nodes.note = { ...createNode({ id: 'note', layerId: doc.layers[0].id, kind: 'note', label: TYPED }), labelAs: 'markdown' }
  return doc
}

/** The same drawing whose note holds the picture that its line names. */
const pictured = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: { note: { ...doc.nodes.note, pictures: [PICTURE] } } })

describe('a sticky note with pictures in an export', () => {
  it('is the diagram of the same note without its pictures, and holds no picture', () => {
    const plain = noteDrawing()
    const drawn = buildFlatDiagram(pictured(plain))
    expect(drawn).toEqual(buildFlatDiagram(plain))
    expect(JSON.stringify(drawn)).not.toContain('data:image')
  })

  it('says the line that names a picture as it is typed, beside the words of the note: no word that a picture is missing', () => {
    const plain = noteDrawing()
    const words = labelWords(pictured(plain).nodes.note)
    expect(words).toBe(labelWords(plain.nodes.note))
    expect(words).toBe('Intake\n![the weekly chart](picture 1)\nRead it before noon.')
  })
})
