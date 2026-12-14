import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { keptNow, previewHeld, useDoc } from './docStore'

const s = () => useDoc.getState()
const moveTo = (x: number): void => s().updateNode('a', { position: { x } })

beforeEach(() => {
  s().cancel()
  previewHeld(false)
  const doc = createDocument('Kept')
  doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, x: 0, z: 0, label: 'A' })
  s().setDocument(doc)
  s().markSaved()
})

describe('the drawing to keep and to send now', () => {
  it('is the document of the store with its unsaved mark, outside a bracket and inside one that a hand holds', () => {
    expect(keptNow()).toEqual({ doc: s().doc, dirty: false })
    s().begin()
    moveTo(100)
    expect(keptNow().doc).toBe(s().doc)
    expect(keptNow().dirty).toBe(true)
    s().cancel()
  })

  it('is the document and the mark of before, while the open bracket holds a preview alone', () => {
    const before = s().doc
    s().begin()
    previewHeld(true)
    moveTo(100)
    expect(s().doc).not.toBe(before)
    expect(keptNow()).toEqual({ doc: before, dirty: false })
    expect(keptNow().doc).toBe(before)
  })

  it('is the document again once the preview is kept, once it is dropped, and for the next bracket on the same document', () => {
    s().begin()
    previewHeld(true)
    moveTo(100)
    previewHeld(false)
    s().commit()
    expect(keptNow()).toEqual({ doc: s().doc, dirty: true })

    s().begin()
    previewHeld(true)
    moveTo(200)
    s().cancel()
    previewHeld(false)
    expect(keptNow().doc).toBe(s().doc)

    // A hand takes a shape next, on the very document that the preview left: that drag is no preview.
    s().begin()
    moveTo(300)
    expect(keptNow().doc.nodes.a.position.x).toBe(300)
    s().cancel()
  })

  it.each([
    ['dropped', () => s().cancel()],
    ['kept with nothing changed', () => s().commit()],
    ['ended by a document that is opened', () => s().setDocument(s().doc)],
  ])('a preview whose bracket somebody else %s leaves no mark: the next bracket on that document is kept as it stands', (_how, close) => {
    s().begin()
    previewHeld(true)
    close()
    s().begin()
    moveTo(300)
    expect(keptNow().doc).toBe(s().doc)
    expect(keptNow().doc.nodes.a.position.x).toBe(300)
    s().cancel()
  })

  it('a preview whose bracket somebody else kept, taken back by Undo: a bracket on the document of before is kept as it stands', () => {
    const before = s().doc
    s().begin()
    previewHeld(true)
    moveTo(100)
    s().commit()
    s().undo()
    expect(s().doc).toBe(before)
    s().begin()
    moveTo(300)
    expect(keptNow().doc).toBe(s().doc)
    s().cancel()
  })

  it('a bracket that somebody else moved to another base is no preview any more', () => {
    s().begin()
    previewHeld(true)
    moveTo(100)
    const moved = s().doc
    s().rebaseGesture(moved)
    expect(keptNow().doc).toBe(s().doc)
    s().cancel()
  })
})
