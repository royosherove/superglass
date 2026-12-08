// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { entry, factsOf } from '../files/table'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { copySelection, pasteText } from './clipboard'
import { doc, resetApp, select } from './defs/testkit'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/** A picture shape that names a stored file, copied in one document and pasted in another (src/files/carry.ts). */

const photo = entry('photo.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 5])), { preview: 'data:image/png;base64,iVBORw0KGgoAAAA=' })
const other = entry('other.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 6])))

/** The clipboard's text of a picture shape whose file is `f5` in the document it is copied from. */
function copied(): string {
  const source = createDocument('Source')
  source.files = { f5: photo }
  source.nodes.pic = { ...createNode({ id: 'pic', kind: 'image', layerId: source.groundLayerId, label: 'Team photo' }), file: 'f5' }
  resetApp(source)
  select(['pic'])
  return copySelection()!
}

function landing(files?: ArchDocument['files']): ArchDocument {
  const document = createDocument('Landing')
  if (files) document.files = files
  return document
}

const pastedFiles = () => Object.values(doc().nodes).map((node) => node.file)

describe('a stored picture copied and pasted in another document', () => {
  it('is whole there: its entry is made in that document’s table, and the shape names that document’s id', () => {
    const text = copied()
    resetApp(landing({ f1: other }))
    pasteText(text)
    expect(doc().files).toEqual({ f1: other, f2: photo })
    expect(pastedFiles()).toEqual(['f2'])
  })

  it('leaves no entry behind after one Undo', () => {
    const text = copied()
    resetApp(landing({ f1: other }))
    pasteText(text)
    useDoc.getState().undo()
    expect(doc().files).toEqual({ f1: other })
    expect(doc().nodes).toEqual({})
  })

  it('makes the table where the document had none, and one Undo leaves none', () => {
    const text = copied()
    resetApp(landing())
    pasteText(text)
    expect(doc().files).toEqual({ f1: photo })
    useDoc.getState().undo()
    expect(doc().files).toBeUndefined()
  })

  it('adds no second entry for the same bytes: a second and a third paste name the one that is there', () => {
    const text = copied()
    resetApp(landing({ f3: photo }))
    pasteText(text)
    pasteText(text)
    expect(doc().files).toEqual({ f3: photo })
    expect(pastedFiles()).toEqual(['f3', 'f3'])
  })
})
