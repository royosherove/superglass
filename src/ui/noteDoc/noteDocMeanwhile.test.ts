import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { JPEG_ONE_PIXEL, PNG } from '../../model/testing/pictures'
import type { ArchDocument, NodeItem } from '../../model/types'
import { holdsTheSame, noteThereNow } from './noteDocMeanwhile'

/*
 * What the dialog of a sticky note asks of the drawing at a press, without a page: what the note holds at a
 * moment, and whether that is what it held before.
 */

const LINE = '![the gate](picture 1)'

function drawing(note: Partial<NodeItem> = {}): ArchDocument {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  doc.nodes.note = { ...createNode({ layerId, id: 'note', kind: 'note', label: `Lamps at the gate\n\n${LINE}` }), labelAs: 'markdown', pictures: [PNG], ...note }
  doc.nodes.beside = createNode({ layerId, id: 'beside', label: 'Gate' })
  return doc
}

/** The drawing after one writes into it, as a person or an operation leaves it. */
function after(doc: ArchDocument, write: (next: ArchDocument) => void): ArchDocument {
  const next = structuredClone(doc)
  write(next)
  return next
}

const same = (was: ArchDocument, now: ArchDocument): boolean => holdsTheSame(noteThereNow(was, 'note'), noteThereNow(now, 'note'))

describe('what a sticky note holds at a moment', () => {
  it('is its label to the letter, whether it reads as Markdown, and its pictures', () => {
    expect(noteThereNow(drawing(), 'note')).toEqual({ label: `Lamps at the gate\n\n${LINE}`, reads: true, pictures: [PNG] })
    expect(noteThereNow(drawing({ label: 'Plain', labelAs: undefined, pictures: undefined }), 'note')).toEqual({ label: 'Plain', reads: false, pictures: [] })
  })

  it('says a note that is out of the drawing apart from one that was turned into another shape', () => {
    const doc = drawing()
    expect(noteThereNow(after(doc, (next) => delete next.nodes.note), 'note')).toBe('gone')
    expect(noteThereNow(after(doc, (next) => (next.nodes.note.kind = 'box')), 'note')).toBe('turned')
    expect(noteThereNow(after(doc, (next) => (next.nodes.note.concept = 'aws.lambda')), 'note')).toBe('turned')
  })
})

describe('whether a sticky note holds what it held', () => {
  const doc = drawing()

  it.each<[string, (next: ArchDocument) => void]>([
    ['its place', (next) => (next.nodes.note.position = { x: 40, z: -12 })],
    ['its size', (next) => (next.nodes.note.size = { width: 320, height: 240, depth: 12 })],
    ['its colour', (next) => (next.nodes.note.style.fill = '#224466')],
    ['another shape', (next) => (next.nodes.beside.label = 'Gate, north')],
    ['the name of the drawing', (next) => (next.name = 'Night plan')],
  ])('the same after a change of %s', (_, write) => {
    expect(same(doc, after(doc, write))).toBe(true)
  })

  it.each<[string, (next: ArchDocument) => void]>([
    ['another label', (next) => (next.nodes.note.label = `Lamps at the gate.\n\n${LINE}`)],
    ['the same label read as plain words', (next) => delete next.nodes.note.labelAs],
    ['another picture at the same place', (next) => (next.nodes.note.pictures = [JPEG_ONE_PIXEL])],
    ['one picture more', (next) => (next.nodes.note.pictures = [PNG, JPEG_ONE_PIXEL])],
    ['no pictures', (next) => delete next.nodes.note.pictures],
    ['the note out of the drawing', (next) => delete next.nodes.note],
    ['the note turned into another shape', (next) => (next.nodes.note.kind = 'box')],
  ])('not the same after %s', (_, write) => {
    expect(same(doc, after(doc, write))).toBe(false)
  })

  it('a note that is gone both times, or turned both times, is as it was: the next press is asked against what was shown', () => {
    const gone = after(doc, (next) => delete next.nodes.note)
    const turned = after(doc, (next) => (next.nodes.note.kind = 'box'))
    expect([same(gone, gone), same(turned, turned), same(gone, turned)]).toEqual([true, true, false])
  })
})
