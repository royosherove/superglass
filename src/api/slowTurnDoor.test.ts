import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { opensTurning, startViewOf } from '../model/startView'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { full } from '../persistence/testing/documents'
import { applyOps, TURN_SAID } from './ops'
import type { Op } from './ops'
import { refusal } from './testing/refusal'

/**
 * The slow turn that a drawing may open with, through the operations: saveView lays the word on the start view
 * and takes it off, an answer says where the turn went, and the outline and the comparison of two drawings say it.
 */

const FLAT = { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic' } as const

/** One drawing with three saved views: "Porch" and "Garden" of 3D, "Plan" flat. None is the start view. No operation changes the drawing it is handed. */
const YARD = applyOps(createDocument('Yard'), [
  { op: 'saveView', name: 'Porch' },
  { op: 'saveView', name: 'Garden', look: 'side' },
  { op: 'saveView', name: 'Plan', ...FLAT },
]).doc
const threeViews = (): ArchDocument => YARD

/** The same, with "Porch" as the start view. */
const porchStarts = (): ArchDocument => applyOps(threeViews(), [{ op: 'saveView', name: 'Porch', start: true }]).doc
/** The same, opening with a slow turn. */
const porchTurns = (): ArchDocument => applyOps(porchStarts(), [{ op: 'saveView', name: 'Porch', slowTurn: true }]).doc

/** What each operation of a batch says, and which view turns after it (its name, or none). */
function after(doc: ArchDocument, ops: Op[]): { said: (string | undefined)[]; turns: string | undefined; doc: ArchDocument } {
  const done = applyOps(doc, ops)
  const start = startViewOf(done.doc.views)
  return { said: done.results.map((result) => ('say' in result ? result.say : undefined)), turns: opensTurning(done.doc.views) ? start?.name : undefined, doc: done.doc }
}

/** The views that say the word in the file as it is written. */
function wordsWritten(doc: ArchDocument): string[] {
  const written = JSON.parse(serializeDocument(doc)) as { views: { name: string; slowTurn?: unknown }[] }
  return written.views.filter((view) => 'slowTurn' in view).map((view) => `${view.name}: ${String(view.slowTurn)}`)
}

describe('saveView lays the word of a slow turn and takes it off', () => {
  const lays: [string, ArchDocument, Op, string][] = [
    ['on the start view, by its name alone', porchStarts(), { op: 'saveView', name: 'Porch', slowTurn: true }, TURN_SAID.opens],
    ['with start true on another view', porchStarts(), { op: 'saveView', name: 'Garden', start: true, slowTurn: true }, `"Garden" (v2) is the start view. ${TURN_SAID.opens}`],
    ['with start true on a new name', threeViews(), { op: 'saveView', name: 'Gate', start: true, slowTurn: true }, `"Gate" (v4) is the start view. ${TURN_SAID.opens}`],
    ['on a start view that turns already', porchTurns(), { op: 'saveView', name: 'Porch', slowTurn: true }, TURN_SAID.opens],
  ]
  it.each(lays)('lays it %s', (_name, doc, op, said) => {
    const done = after(doc, [op])
    expect(done.said).toEqual([said])
    expect(done.turns).toBe((op as { name: string }).name)
    expect(wordsWritten(done.doc)).toEqual([`${done.turns}: true`])
  })

  const takes: [string, ArchDocument, Op, string][] = [
    ['from the start view that turns', porchTurns(), { op: 'saveView', name: 'Porch', slowTurn: false }, TURN_SAID.ended],
    ['with start true on another view', porchTurns(), { op: 'saveView', name: 'Garden', start: true, slowTurn: false }, `"Garden" (v2) is the start view. ${TURN_SAID.ended}`],
    ['from a start view that never turned', porchStarts(), { op: 'saveView', name: 'Porch', slowTurn: false }, TURN_SAID.still],
  ]
  it.each(takes)('takes it off %s', (_name, doc, op, said) => {
    const done = after(doc, [op])
    expect(done.said).toEqual([said])
    expect(done.turns).toBeUndefined()
    expect(wordsWritten(done.doc)).toEqual([])
  })

  it('keeps the camera of a view that is there where nothing of the camera is said', () => {
    const before = porchStarts()
    const done = after(before, [{ op: 'saveView', name: 'Porch', slowTurn: true }])
    expect(done.doc.views[0].pose).toEqual(before.views[0].pose)
  })

  it('keeps the word on a flat start view and says that a flat view does not turn', () => {
    const done = after(threeViews(), [{ op: 'saveView', name: 'Plan', start: true, slowTurn: true }])
    expect(done.said).toEqual([`"Plan" (v3) is the start view. ${TURN_SAID.flat}`])
    expect(wordsWritten(done.doc)).toEqual(['Plan: true'])
  })

  it('keeps the word inside a shape and says that only the drawing itself turns', () => {
    const fixture = parseDocument(full()).doc
    const off = after(fixture, [{ op: 'saveView', diagram: 'g_inside', name: 'Close up', slowTurn: false }])
    expect(off.said).toEqual([TURN_SAID.off])
    expect(opensTurning(off.doc.diagrams?.g_inside.views ?? [])).toBe(false)
    const on = after(off.doc, [{ op: 'saveView', diagram: 'g_inside', name: 'Close up', slowTurn: true }])
    expect(on.said).toEqual([TURN_SAID.inside])
    expect(opensTurning(on.doc.diagrams?.g_inside.views ?? [])).toBe(true)
    // The drawing's own start view is not touched by either.
    expect(opensTurning(on.doc.views)).toBe(true)
  })

  it('leaves the drawing that it was handed as it was', () => {
    const before = porchStarts()
    const text = serializeDocument(before)
    applyOps(before, [{ op: 'saveView', name: 'Porch', slowTurn: true }])
    expect(serializeDocument(before)).toBe(text)
  })
})

describe('saveView refuses the word of a slow turn where no start view takes it', () => {
  const refused: [string, ArchDocument, object][] = [
    ['on a view that is not the start view', porchStarts(), { op: 'saveView', name: 'Garden', slowTurn: true }],
    ['on a new name without start', porchStarts(), { op: 'saveView', name: 'Gate', slowTurn: true }],
    ['where the drawing has no start view', threeViews(), { op: 'saveView', name: 'Porch', slowTurn: false }],
    ['beside start false', porchTurns(), { op: 'saveView', name: 'Porch', start: false, slowTurn: true }],
  ]
  it.each(refused)('%s, in one sentence that names the way', (_name, doc, op) => {
    expect(refusal(doc, op)).toBe(`ops[0] (saveView): ${TURN_SAID.needsStart}`)
  })

  it.each([1, 'true', [true]])('refuses %o as the word: true or false alone', (sent) => {
    expect(refusal(porchStarts(), { op: 'saveView', name: 'Porch', slowTurn: sent })).toMatch(/^ops\[0\] \(saveView\): "slowTurn" /)
  })
})

describe('an answer says where the slow turn went', () => {
  it('names the view that the turn came from when the mark moves', () => {
    const done = after(porchTurns(), [{ op: 'saveView', name: 'Garden', start: true }])
    expect(done.said).toEqual(['"Garden" (v2) is the start view. The slow turn moved here from "Porch" (v1).'])
    expect(done.turns).toBe('Garden')
  })

  it('says that a flat view does not turn when the mark carries the word onto one', () => {
    const done = after(porchTurns(), [{ op: 'saveView', name: 'Plan', start: true }])
    expect(done.said).toEqual([`"Plan" (v3) is the start view. The slow turn moved here from "Porch" (v1). ${TURN_SAID.flat}`])
  })

  it('says that the turn ended where start false takes the mark off the turning start view', () => {
    const done = after(porchTurns(), [{ op: 'saveView', name: 'Porch', start: false }])
    expect(done.said).toEqual([`"Porch" (v1) is no longer the start view. ${TURN_SAID.ended}`])
    expect(done.turns).toBeUndefined()
  })

  it('says that the turn ended where removeView takes the turning start view', () => {
    const done = after(porchTurns(), [{ op: 'removeView', view: 'Porch' }])
    expect(done.said).toEqual([TURN_SAID.ended])
    expect(wordsWritten(done.doc)).toEqual([])
  })

  it('says that the turn is not brought back where one batch takes the mark off and lays it again', () => {
    const done = after(porchTurns(), [
      { op: 'saveView', name: 'Porch', start: false },
      { op: 'saveView', name: 'Porch', start: true },
    ])
    expect(done.said).toEqual([`"Porch" (v1) is no longer the start view. ${TURN_SAID.ended}`, `"Porch" (v1) is the start view. ${TURN_SAID.notBack}`])
    expect(done.turns).toBeUndefined()
  })

  it('says it once: a later start view of the same batch is told nothing more', () => {
    const done = after(porchTurns(), [
      { op: 'removeView', view: 'Porch' },
      { op: 'saveView', name: 'Garden', start: true },
      { op: 'saveView', name: 'Plan', start: true },
    ])
    expect(done.said).toEqual([TURN_SAID.ended, `"Garden" (v2) is the start view. ${TURN_SAID.notBack}`, '"Plan" (v3) is the start view.'])
  })

  it('says nothing of a turn that the batch laid again itself', () => {
    const done = after(porchTurns(), [
      { op: 'saveView', name: 'Porch', start: false },
      { op: 'saveView', name: 'Porch', start: true, slowTurn: true },
      { op: 'saveView', name: 'Porch', start: true },
    ])
    expect(done.said.slice(1)).toEqual([`"Porch" (v1) is the start view. ${TURN_SAID.opens}`, '"Porch" (v1) is the start view.'])
    expect(done.turns).toBe('Porch')
  })

  const silent: [string, ArchDocument, Op][] = [
    ['saveView of another view with a camera', porchTurns(), { op: 'saveView', name: 'Garden', look: 'front' }],
    ['removeView of another view', porchTurns(), { op: 'removeView', view: 'Garden' }],
    ['removeView of a start view that does not turn', porchStarts(), { op: 'removeView', view: 'Porch' }],
    ['saveView start false on a view that is not the start view', porchTurns(), { op: 'saveView', name: 'Garden', start: false }],
  ]
  it.each(silent)('says nothing of the turn after %s', (_name, doc, op) => {
    const turned = opensTurning(doc.views) && startViewOf(doc.views)?.name !== (op as { view?: string }).view
    const done = after(doc, [op])
    expect(done.said).toEqual([undefined])
    expect(done.turns).toBe(turned ? 'Porch' : undefined)
  })

  it('holds every sentence of the turn to one line of 100 letters at the most', () => {
    const sentences = Object.values(TURN_SAID).map((said) => (typeof said === 'string' ? said : said({ id: 'v1', name: 'Porch', pose: porchStarts().views[0].pose })))
    expect(sentences).toHaveLength(9)
    for (const sentence of sentences) expect(sentence).toMatch(/^[^\n]{1,100}$/)
  })
})
