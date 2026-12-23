import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument } from '../model/validate'
import { full } from '../persistence/testing/documents'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/** The slow turn that a drawing may open with, as the outline says it and as the comparison of two drawings does. */

/** One drawing with three saved views, none the start view. No operation changes the drawing it is handed. */
const YARD = applyOps(createDocument('Yard'), [{ op: 'saveView', name: 'Porch' }, { op: 'saveView', name: 'Garden', look: 'side' }, { op: 'saveView', name: 'Plan', look: 'top' }]).doc
/** The same, with "Porch" as the start view. */
const porchStarts = (): ArchDocument => applyOps(YARD, [{ op: 'saveView', name: 'Porch', start: true }]).doc
/** A copy of a drawing whose start view says the word, as a file says it. */
function turning(doc: ArchDocument): ArchDocument {
  const copy = structuredClone(doc)
  for (const view of copy.views) if (view.start) view.slowTurn = true
  return copy
}
/** The same, opening with a slow turn. */
const porchTurns = (): ArchDocument => turning(porchStarts())

describe('the outline and the comparison say the slow turn', () => {
  it('says the word beside the start view of each diagram of the complete fixture', () => {
    const outline = describeDocument(parseDocument(full()).doc)
    expect(outline.match(/\(v_1, start view, slow turn\)/g)).toHaveLength(2)
    expect(outline).toContain('"Overview" (v_1, start view, slow turn)')
    expect(outline).toContain('"Close up" (v_1, start view, slow turn)')
  })

  it('says start view alone where the start view does not say the word', () => {
    expect(describeDocument(porchStarts())).toContain('"Porch" (v1, start view), "Garden" (v2), "Plan" (v3)')
    expect(describeDocument(porchTurns())).toContain('"Porch" (v1, start view, slow turn), "Garden" (v2), "Plan" (v3)')
  })

  it('says one line where two drawings differ in the word alone, each way', () => {
    expect(describeChanges(porchStarts(), porchTurns())).toEqual(['the start view v1 "Porch" now opens with a slow turn'])
    expect(describeChanges(porchTurns(), porchStarts())).toEqual(['the start view v1 "Porch" no longer opens with a slow turn'])
  })

  it('says nothing where the word stands the same in both', () => {
    expect(describeChanges(porchTurns(), porchTurns())).toEqual([])
    expect(describeChanges(porchStarts(), porchStarts())).toEqual([])
  })

  it('says the turn after the line of a start view that is another view', () => {
    const moved = turning(applyOps(porchStarts(), [{ op: 'saveView', name: 'Garden', start: true }]).doc)
    expect(describeChanges(porchStarts(), moved)).toEqual(['the start view is now v2 "Garden" (it was v1 "Porch")', 'the start view v2 "Garden" now opens with a slow turn'])
    // The mark moved and the word with it: both drawings open turning, so the line of the start view says it all.
    expect(describeChanges(porchTurns(), moved)).toEqual(['the start view is now v2 "Garden" (it was v1 "Porch")'])
  })

  it('says the word of a diagram inside a shape with the name of that diagram', () => {
    const fixture = parseDocument(full()).doc
    const still = structuredClone(fixture)
    for (const view of still.diagrams?.g_inside.views ?? []) delete view.slowTurn
    expect(describeChanges(fixture, still)).toEqual(['in sub-diagram g_inside "Inside the first shape": the start view v_1 "Close up" no longer opens with a slow turn'])
  })
})
