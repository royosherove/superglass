import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import type { Op } from './ops'

/**
 * The start view of a diagram inside a shape, through `saveView` with "diagram": the mark is that diagram's own,
 * the list of changes says it under its diagram, and a file keeps it and reads it back.
 */

const DRAWN: Op[] = [
  { op: 'addShape', id: 'api', label: 'API' },
  { op: 'createSubDiagram', shape: 'api', name: 'Inside the API' },
  { op: 'addShape', id: 'worker', label: 'Worker', diagram: 'g1' },
  { op: 'saveView', name: 'Overview', look: 'top', start: true },
  { op: 'saveView', diagram: 'g1', name: 'Close', look: 'front' },
  { op: 'saveView', diagram: 'g1', name: 'Wide', look: 'iso' },
]
const MARK_CLOSE: Op = { op: 'saveView', diagram: 'g1', name: 'Close', start: true }
const drawn = (): ArchDocument => applyOps(createDocument('Drawing'), DRAWN).doc
const inside = (doc: ArchDocument) => doc.diagrams!.g1.views.map((view) => [view.name, view.start])

describe('the start view of a diagram inside a shape, by an operation', () => {
  it('with "start" and nothing of the camera a view that is there keeps its camera, inside as at the top', () => {
    const before = drawn()
    const { doc } = applyOps(before, [MARK_CLOSE])
    expect(inside(doc)).toEqual([
      ['Close', true],
      ['Wide', undefined],
    ])
    expect(doc.diagrams!.g1.views[0].pose).toEqual(before.diagrams!.g1.views[0].pose)
  })

  it('moves within its own diagram alone: one inside has one at the most, and the main diagram keeps its own', () => {
    const { doc } = applyOps(drawn(), [MARK_CLOSE, { op: 'saveView', diagram: 'g1', name: 'Wide', start: true }])
    expect(inside(doc)).toEqual([
      ['Close', undefined],
      ['Wide', true],
    ])
    expect(doc.views.map((view) => [view.name, view.start])).toEqual([['Overview', true]])
  })

  it('the list of changes says it under the diagram it is of, set and taken off', () => {
    const before = drawn()
    const marked = applyOps(before, [MARK_CLOSE]).doc
    expect(describeChanges(before, marked)).toEqual(['in sub-diagram g1 "Inside the API": the start view is now v2 "Close"'])
    expect(describeChanges(marked, before)).toEqual(['in sub-diagram g1 "Inside the API": there is no start view any more (it was v2 "Close")'])
  })
})

describe('the start view of a diagram inside a shape, in a file', () => {
  it('is written and read back with nothing said', () => {
    const read = parseDocument(JSON.parse(serializeDocument(applyOps(drawn(), [MARK_CLOSE]).doc)))
    expect(read.warnings).toEqual([])
    expect(inside(read.doc)).toEqual([
      ['Close', true],
      ['Wide', undefined],
    ])
  })

  it('a file with no mark inside, as every file was before this door, reads as it did and marks nothing inside', () => {
    const read = parseDocument(JSON.parse(serializeDocument(drawn())))
    expect(read.warnings).toEqual([])
    expect(inside(read.doc)).toEqual([
      ['Close', undefined],
      ['Wide', undefined],
    ])
    expect(read.doc.views.map((view) => view.start)).toEqual([true])
  })

  it('a file written by hand with two marks in one diagram inside keeps the first, as the reader always repaired it', () => {
    const raw = JSON.parse(serializeDocument(drawn())) as { diagrams: Record<string, { views: Array<{ start?: boolean }> }> }
    for (const view of raw.diagrams.g1.views) view.start = true
    const read = parseDocument(raw)
    expect(inside(read.doc)).toEqual([
      ['Close', true],
      ['Wide', undefined],
    ])
    expect(read.warnings.filter((warning) => warning.includes('were marked as the start view; kept the first'))).toHaveLength(1)
  })
})
