import { describe, expect, it } from 'vitest'
import { accountZoneConcepts } from './accountId'
import { createDocument, createNode } from './defaults'
import type { ArchDocument, NodeItem } from './types'
import { dropWhatItsKindHad, kindsSettled, wentBetween } from './wentWithKind'

const LAYER = 'l1'
const ID = '123456789012'
const zone = (accountId = ID): NodeItem => ({ ...createNode({ concept: accountZoneConcepts()[0], layerId: LAYER }), accountId })
const documentNote = (): NodeItem => ({ ...createNode({ kind: 'note', layerId: LAYER }), labelAs: 'markdown' })

function drawingOf(...shapes: NodeItem[]): ArchDocument {
  const doc = createDocument('Test')
  for (const shape of shapes) doc.nodes[shape.id] = shape
  return doc
}

describe('what only one kind of shape has', () => {
  it('stays on a shape of that kind: an account zone keeps its id, of either concept, and a sticky note its word', () => {
    for (const concept of accountZoneConcepts()) {
      const shape = { ...zone(), concept }
      expect(dropWhatItsKindHad(shape)).toBeNull()
      expect(shape.accountId).toBe(ID)
    }
    const note = documentNote()
    expect(dropWhatItsKindHad(note)).toBeNull()
    expect(note.labelAs).toBe('markdown')
  })

  it('goes from a shape that is another kind now, and what went is answered as it was kept', () => {
    const plain = { ...zone(), concept: undefined }
    expect(dropWhatItsKindHad(plain)).toEqual({ accountId: ID })
    expect('accountId' in plain).toBe(false)
    const box: NodeItem = { ...documentNote(), kind: 'box' }
    expect(dropWhatItsKindHad(box)).toEqual({ labelAs: 'markdown' })
    expect('labelAs' in box).toBe(false)
    const ofAPack: NodeItem = { ...documentNote(), concept: 'secret', accountId: '42' }
    expect(dropWhatItsKindHad(ofAPack)).toEqual({ accountId: '42', labelAs: 'markdown' })
    expect(dropWhatItsKindHad(ofAPack)).toBeNull()
  })

  it('goes from each of the shapes that a change of shape names, and from no other and none that is not there', () => {
    const [turned, left] = [{ ...zone(), concept: 'service' }, { ...zone('111122223333'), concept: 'service' }]
    const doc = drawingOf(turned, left)
    kindsSettled([turned.id, 'nobody'])(doc)
    expect([doc.nodes[turned.id].accountId, doc.nodes[left.id].accountId]).toEqual([undefined, '111122223333'])
  })

  it('is told of two drawings: what a shape had before and has no more, and nothing of a shape that kept it or had none', () => {
    const [a, b, c, d] = [zone(), zone('111122223333'), documentNote(), createNode({ kind: 'box', layerId: LAYER })]
    const was = drawingOf(a, b, c, d)
    const now = structuredClone(was)
    delete now.nodes[a.id].accountId
    delete now.nodes[c.id].labelAs
    expect(wentBetween(was, now, [a.id, b.id, c.id, d.id, 'nobody'])).toEqual([{ accountId: ID }, { labelAs: 'markdown' }])
    expect(wentBetween(was, was, [a.id, c.id])).toEqual([])
  })
})
