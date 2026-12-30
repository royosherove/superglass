import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { levelsDrawing } from '../testing/idsOnLevels'
import { applyOps } from './ops'

/** A decision is about one shape: another diagram may have a shape of the same id, and that one is another thing. */

const after = (doc: ArchDocument, ...ops: object[]): ArchDocument => applyOps(doc, ops as never).doc
const about = (doc: ArchDocument) => doc.decisions?.records.flatMap((record) => record.about.map(({ diagram, name }) => [diagram, name]))

const pantry = (doc: ArchDocument = levelsDrawing('apart')): ArchDocument =>
  after(doc, { op: 'addShape', id: 'pantry', label: 'Pantry' }, { op: 'setDecision', title: 'Keep it cool', shapes: ['pantry'] })
const REMOVED = { op: 'removeShape', shape: 'pantry' }
const NEW_INSIDE = { op: 'addShape', id: 'pantry', label: 'Sign', diagram: 'g1' }

describe('a decision about a shape that a batch removes', () => {
  it.each([
    ['before', [REMOVED, NEW_INSIDE]],
    ['after', [NEW_INSIDE, REMOVED]],
  ])('keeps the name of that shape where another diagram gets one of the same id, removed %s it', (_when, ops) => {
    expect(about(after(pantry(), ...ops))).toEqual([[undefined, 'Pantry']])
  })

  it('keeps it where the diagram went that the shape was in', () => {
    const doc = after(levelsDrawing('apart'), { op: 'addShape', id: 'pantry', label: 'Pantry', diagram: 'g1' }, { op: 'setDecision', title: 'Keep it cool', shapes: ['pantry'], diagram: 'g1' })
    expect(about(after(doc, { op: 'removeShape', shape: 'Workshop' }, { op: 'addShape', id: 'pantry', label: 'Sign' }))).toEqual([['g1', 'Pantry']])
  })

  it('leaves the id of a shape that was moved in and removed there in use until the batch has ended', () => {
    const moved = [{ op: 'moveInto', shapes: ['pantry'], into: 'Workshop' }, { ...REMOVED, diagram: 'g1' }]
    expect(about(after(pantry(), ...moved))).toEqual([['g1', 'Pantry']])
    expect(() => after(pantry(), ...moved, NEW_INSIDE)).toThrow('"id" "pantry" is a')
  })
})

describe('a decision about a shape that a batch moves', () => {
  it('follows the shape, and takes the name that it gets there', () => {
    expect(about(after(pantry(), { op: 'moveInto', shapes: ['pantry'], into: 'Workshop' }, { op: 'updateShape', shape: 'pantry', diagram: 'g1', label: 'Cold pantry' }))).toEqual([['g1', 'Cold pantry']])
  })
})
