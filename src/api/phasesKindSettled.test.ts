import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { copyShape } from '../model/phases'
import { PNG } from '../model/testing/pictures'
import type { ArchDocument, LaterShape, NodeItem } from '../model/types'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { applyOps } from './ops'

/**
 * A SHAPE WHOSE CHANGE FROM A PHASE ON BECOMES ITS OWN (the phase is the first one now, or the shape comes in with
 * it) is of its new kind from the start: what only its old kind has goes with that step and is said, so that the
 * drawing reads back as it was written.
 */
const LATER: LaterShape = { from: 'p2', concept: 'database' }
const NOTE = { labelAs: 'markdown', pictures: [PNG], label: 'Seen ![the yard](picture 1)', later: [LATER] } as const

function drawing(): ArchDocument {
  const { doc } = applyOps(createDocument(), [
    { op: 'setPhase', name: 'Today' },
    { op: 'setPhase', name: 'Pilot' },
    { op: 'addShape', id: 'note', kind: 'note', label: 'Seen' },
    { op: 'addShape', id: 'still', kind: 'note', label: 'Kept' },
  ])
  Object.assign(doc.nodes.note, structuredClone(NOTE))
  Object.assign(doc.nodes.still, { ...structuredClone(NOTE), later: undefined })
  return doc
}

const ofItsKind = ({ labelAs, pictures }: NodeItem): unknown[] => [labelAs, pictures]

describe('what only its old kind has, where a change of shape from a phase on becomes the shape’s own', () => {
  it('stays while the change is still from a phase on, and reads back', () => {
    expect(readAgain(drawing())).toMatchObject(READ_AS_WRITTEN)
    expect(applyOps(drawing(), [{ op: 'setPhase', phase: 'p2', name: 'Trial' }]).warnings).toEqual([])
  })

  it.each([
    ['its phase is the first now that the one before it is removed', [{ op: 'removePhase', phase: 'p1' }]],
    ['its phase is put first', [{ op: 'setPhase', phase: 'p2', index: 0 }]],
    ['the shape comes in with its phase', [{ op: 'updateShape', shape: 'note', phase: 'p2' }]],
  ])('goes where %s, is said, and the drawing reads back', (_when, ops) => {
    const { doc, warnings } = applyOps(drawing(), ops)
    expect(doc.nodes.note.concept).toBe('database')
    expect(ofItsKind(doc.nodes.note)).toEqual([undefined, undefined])
    expect(ofItsKind(doc.nodes.still)).toEqual(['markdown', [PNG]])
    const said = warnings.join('\n')
    for (const word of ['pictures', '"labelAs"']) expect(said).toContain(`A shape is of another kind from the start now, which has no ${word}: gone from note "Seen`)
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('names a figure whose parts go so', () => {
    const { doc: made } = applyOps(drawing(), [{ op: 'addShape', id: 'figure', label: 'Pump', parts: { superglass: 'shape/1', parts: [{ is: 'box', at: [0, 0.5, 0], size: [1, 1, 1] }] } }])
    made.nodes.figure.later = [{ ...LATER }]
    const { doc, warnings } = applyOps(made, [{ op: 'removePhase', phase: 'p1' }])
    expect([doc.nodes.figure.concept, doc.nodes.figure.parts]).toEqual(['database', undefined])
    expect(warnings.join('\n')).toContain('A shape is of another kind from the start now, which has no parts: gone from figure "Pump"')
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('goes from a note that comes out of a shape of that phase, and is said by the id that it has there', () => {
    const { doc: made } = applyOps(drawing(), [{ op: 'wrapShapes', shapes: ['note', 'still'], id: 'box', label: 'Yard' }, { op: 'updateShape', shape: 'box', phase: 'p2' }, { op: 'addShape', id: 'other', label: 'Other' }])
    // Two drawings that were put together can say one id in two diagrams: the note gets another one where it comes out.
    const start = JSON.parse(JSON.stringify(made).replaceAll('"other"', '"note"')) as ArchDocument
    const { doc, results, warnings } = applyOps(start, [{ op: 'unwrapShape', shape: 'box' }])
    const [came] = results[0].ids!
    expect(came).not.toBe('note')
    expect([doc.nodes[came].concept, ...ofItsKind(doc.nodes[came])]).toEqual(['database', undefined, undefined])
    expect(ofItsKind(doc.nodes.still)).toEqual(['markdown', [PNG]])
    expect(warnings).toHaveLength(2)
    for (const word of ['pictures', '"labelAs"']) expect(warnings.join('\n')).toContain(`A shape is of another kind from the start now, which has no ${word}: gone from ${came} "Seen`)
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('stays on a note that comes out of a shape that is there from the start', () => {
    const { doc: made } = applyOps(drawing(), [{ op: 'wrapShapes', shapes: ['note', 'still'], id: 'box' }])
    const { doc, warnings } = applyOps(made, [{ op: 'unwrapShape', shape: 'box' }])
    expect(ofItsKind(doc.nodes.note)).toEqual(['markdown', [PNG]])
    expect(warnings).toEqual([])
  })

  it('goes from a copy that comes in with the phase of the change, and stays on what was copied', () => {
    const doc = drawing()
    const copy = structuredClone(doc.nodes.note)
    copyShape(doc, copy, 'p2')
    expect([copy.concept, ...ofItsKind(copy)]).toEqual(['database', undefined, undefined])
    expect(ofItsKind(doc.nodes.note)).toEqual(['markdown', [PNG]])
  })
})
