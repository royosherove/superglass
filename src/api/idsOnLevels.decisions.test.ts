import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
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

describe('the id of a thing that is gone and that a decision is about', () => {
  const GONE = [{ op: 'connect', from: 'Lamp', to: 'Table' }, { op: 'createSubDiagram', shape: 'Table', name: 'Drawer' }]
  const lamp = (): ArchDocument => {
    const drawn = after(createDocument('Room'), { op: 'addShape', label: 'Table' }, { op: 'addShape', label: 'Lamp' }, ...GONE)
    const decided = after(drawn, { op: 'addShape', label: 'Key', diagram: 'g1' }, { op: 'setDecision', title: 'Buy one', shapes: ['Lamp'], connectors: ['e1'] }, { op: 'setDecision', title: 'Lock it', shapes: ['Key'], diagram: 'g1' })
    return after(decided, { op: 'removeShape', shape: 'Lamp' }, { op: 'linkSubDiagram', shape: 'Table', to: null })
  }
  const abouts = (doc: ArchDocument) => about(doc)?.map((entry) => entry[1])

  it('is given to no other thing by a later batch', () => {
    const gone = lamp()
    expect([Object.keys(gone.nodes), Object.keys(gone.diagrams ?? {})]).toEqual([['n1'], []])
    const later = after(gone, { op: 'addShape', label: 'Chair' }, { op: 'connect', from: 'Chair', to: 'Table' }, { op: 'createSubDiagram', shape: 'Chair', name: 'Legs' })
    expect(Object.keys(later.nodes)).not.toContain('n2')
    expect(Object.keys(later.edges)).toEqual(['e2'])
    expect(Object.keys(later.diagrams ?? {})).toEqual(['g2'])
    expect(abouts(later)).toEqual(abouts(gone))
  })

  it('is given where an operation asks for it by its own id', () => {
    expect(Object.keys(after(lamp(), { op: 'addShape', id: 'n2', label: 'Lamp' }).nodes)).toEqual(['n1', 'n2'])
  })
})

describe('a decision about a shape that a batch moves', () => {
  it('follows the shape, and takes the name that it gets there', () => {
    expect(about(after(pantry(), { op: 'moveInto', shapes: ['pantry'], into: 'Workshop' }, { op: 'updateShape', shape: 'pantry', diagram: 'g1', label: 'Cold pantry' }))).toEqual([['g1', 'Cold pantry']])
  })
})
