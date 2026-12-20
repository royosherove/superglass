import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { JPEG, PNG } from '../model/testing/pictures'
import type { ArchDocument } from '../model/types'
import { OpError } from './fields'
import { applyOps } from './ops'

/*
 * The pictures of a sticky note and the operations: no operation writes the list, and none takes a picture off
 * a note, by a label that names it no more or by making the note something that keeps no pictures.
 */

const NAMED = '# Gate\n\n![the gate](picture 1)\n\n![the yard](picture 3)'

/** A sticky note that reads as Markdown with two pictures and one that is gone, as a person left it, and a box. */
function start(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  const made = applyOps(doc, [
    { op: 'addShape', id: 'note', kind: 'note', label: NAMED, labelAs: 'markdown', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'bare', kind: 'note', label: '# Bare', labelAs: 'markdown', position: { x: 400, z: 0 } },
    { op: 'addShape', id: 'box', kind: 'box', label: 'Orders', position: { x: 800, z: 0 } },
  ]).doc
  const withPictures = structuredClone(made)
  withPictures.nodes.note.pictures = [PNG, '', JPEG]
  return withPictures
}

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

const STAY = 'an operation cannot take a picture off a note or lay one on it'

/** What an operation that names the list is refused with, before the list of the fields it does take. */
const REFUSED = `unknown field "pictures". A person adds the pictures of a sticky note in the app, and ${STAY}: leave "pictures" out. Fields here: `

describe('the list of pictures in an operation', () => {
  it.each([
    ['a picture', [PNG]],
    ['a list of nothing', []],
    ['nothing', null],
    ['a text', 'picture 1'],
    ['an object', { 1: PNG }],
  ])('is refused on addShape with %s under it, with one sentence of its own', (_what, pictures) => {
    expect(refusal(start(), [{ op: 'addShape', kind: 'note', label: '# New', labelAs: 'markdown', pictures }]).startsWith(`ops[0] (addShape): ${REFUSED}"kind", `)).toBe(true)
  })

  it('is refused on updateShape, on a note that has pictures and on one that has none, and nothing changes', () => {
    for (const shape of ['note', 'bare', 'box']) {
      const doc = start()
      expect(refusal(doc, [{ op: 'updateShape', shape, pictures: [JPEG] }]).startsWith(`ops[0] (updateShape): ${REFUSED}"shapes", `)).toBe(true)
      expect(doc.nodes.note.pictures).toEqual([PNG, '', JPEG])
    }
  })

  it('is refused where a rule changes many shapes at once', () => {
    expect(refusal(start(), [{ op: 'updateWhere', shapes: { kind: 'note' }, set: { pictures: [JPEG] } }])).toContain(REFUSED.replace('"pictures".', '"set.pictures".'))
  })
})

describe('a label that an operation writes on a note with pictures', () => {
  it('is kept where a line of its own names every picture that is there, in any order and among other words', () => {
    const label = 'Moved\n\n![a yard](picture 3)\n\n- an item\n\n![a gate](picture 1)'
    const doc = applyOps(start(), [{ op: 'updateShape', shape: 'note', label }]).doc
    expect([doc.nodes.note.label, doc.nodes.note.pictures]).toEqual([label, [PNG, '', JPEG]])
  })

  it.each([
    ['names none', 'Renamed', 'pictures 1, 3', 1],
    ['names the first alone', '# Gate\n\n![the gate](picture 1)', 'picture 3', 3],
    ['names one inside a line of words', `${NAMED.replace('![the gate](picture 1)', 'See ![the gate](picture 1) here')}`, 'picture 1', 1],
    ['names one in code', `${NAMED.replace('![the gate](picture 1)', '`![the gate](picture 1)`')}`, 'picture 1', 1],
  ])('is refused where it %s, with the line to keep, and nothing changes', (_what, label, which, first) => {
    const doc = start()
    expect(refusal(doc, [{ op: 'updateShape', shape: 'note', label }])).toBe(
      `ops[0] (updateShape): "label" names no line for ${which} of the sticky note "note", and ${STAY}: keep for each a line of its own that reads ![what it shows](picture ${first}).`,
    )
    expect(doc.nodes.note.label).toBe(NAMED)
  })

  it('is taken as before on a note without pictures, on a note whose pictures are all gone and on any other shape', () => {
    const doc = start()
    doc.nodes.bare.pictures = ['', '']
    const after = applyOps(doc, [
      { op: 'updateShape', shape: 'bare', label: 'Renamed' },
      { op: 'updateShape', shape: 'box', label: 'Renamed too' },
    ]).doc
    expect([after.nodes.bare.label, after.nodes.box.label]).toEqual(['Renamed', 'Renamed too'])
  })

  it('is not asked of an operation that writes no label: a note with a picture that no line names is moved', () => {
    const doc = start()
    doc.nodes.note.label = '# Gate'
    expect(applyOps(doc, [{ op: 'updateShape', shape: 'note', position: { x: 40, z: 40 } }]).doc.nodes.note.pictures).toEqual([PNG, '', JPEG])
  })
})

describe('a note with pictures that an operation would make something else', () => {
  it.each([
    ['a plain note', { labelAs: null }],
    ['a box', { kind: 'box' }],
    ['a shape of a pack', { concept: 'secret' }],
  ])('is refused as %s, in one sentence, and keeps its pictures', (_what, change) => {
    const doc = start()
    expect(refusal(doc, [{ op: 'updateShape', shape: 'note', ...change }])).toBe(
      `ops[0] (updateShape): the sticky note "note" has 2 pictures, which only a sticky note that reads as Markdown keeps, and ${STAY}: leave "kind", "concept" and "labelAs" as they are.`,
    )
    expect(doc.nodes.note.pictures).toEqual([PNG, '', JPEG])
  })

  it('is changed as before where it has no picture that is there', () => {
    const doc = start()
    doc.nodes.bare.pictures = ['']
    expect(applyOps(doc, [{ op: 'updateShape', shape: 'bare', labelAs: null }]).doc.nodes.bare.labelAs).toBeUndefined()
    expect(applyOps(start(), [{ op: 'updateShape', shape: 'bare', kind: 'box' }]).doc.nodes.bare.kind).toBe('box')
  })
})

describe('a rule that would make a note with pictures something else', () => {
  /** What a rule is refused with: the note is named, and so are the fields that must stay. */
  const RULE_REFUSED = `ops[0] (updateWhere): the sticky note "note" has 2 pictures, which only a sticky note that reads as Markdown keeps, and ${STAY}: leave "kind", "concept" and "labelAs" as they are.`

  it.each([
    ['a box', { shapes: { kind: 'note' }, set: { kind: 'box' } }],
    ['a shape of a pack', { shapes: { kind: 'note' }, set: { concept: 'secret' } }],
    ['a box, by a rule over every diagram', { shapes: {}, set: { kind: 'box' }, everywhere: true }],
  ])('is refused whole as %s, though it matches other shapes too, and nothing changes', (_what, rule) => {
    const doc = start()
    const before = structuredClone(doc)
    expect(refusal(doc, [{ op: 'updateWhere', ...rule }])).toBe(RULE_REFUSED)
    expect(doc).toEqual(before)
  })

  it.each([
    ['says the kind that the note has', { kind: 'note' }],
    ['takes off a concept that the note does not have', { concept: null }],
    ['locks', { locked: true }],
  ])('is taken where it %s: the note still reads as Markdown and keeps its pictures', (_what, set) => {
    const after = applyOps(start(), [{ op: 'updateWhere', shapes: { kind: 'note' }, set }]).doc
    expect(after.nodes.note.labelAs).toBe('markdown')
    expect(after.nodes.note.pictures).toEqual([PNG, '', JPEG])
  })

  it('is taken where it matches no note with a picture that is there', () => {
    const doc = start()
    doc.nodes.note.pictures = ['', '']
    const after = applyOps(doc, [{ op: 'updateWhere', shapes: { kind: 'note' }, set: { kind: 'box' } }]).doc
    expect([after.nodes.note.kind, after.nodes.bare.kind]).toEqual(['box', 'box'])
    expect(applyOps(start(), [{ op: 'updateWhere', shapes: { kind: 'box' }, set: { kind: 'cylinder' } }]).doc.nodes.box.kind).toBe('cylinder')
  })
})
