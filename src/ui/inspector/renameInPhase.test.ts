import { afterEach, describe, expect, it } from 'vitest'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { createNode } from '../../model/defaults'
import { phasesOf, shapeAsOf } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureTurned } from '../../model/phasesFixture'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { commitLabel } from '../../scene/overlay/labelCommit'
import { useDoc } from '../../store/docStore'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { setNodeLabel } from './edits'
import { LABEL_LIMIT } from './limits'

/*
 * A shape renamed while a later phase is shown, by the field on the stage and by the Name field of the options:
 * one law for both doors. The drawing has three phases; "Review" is a shape that the first phase draws.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = FIXTURE_TURNED.shape
/** A shape that comes in with Pilot. */
const LATE = 'n_reviewer_agent'
const NEW = 'Looked over twice'
const OF_SCALE = 'Looked over by four'

const DOORS: ReadonlyArray<[door: string, rename: (id: ID, name: string) => void]> = [
  ['the field on the stage', (id, name) => void commitLabel({ type: 'node', id }, name)],
  ['the Name field of the options', (id, name) => setNodeLabel([id], name)],
]

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
/** A shape as a phase draws it, without what it says of later phases. */
const drawn = (of: ArchDocument, id: ID, phase: ID | null): NodeItem => ({ ...shapeAsOf(of, of.nodes[id], phase), later: undefined })
const nameAt = (phase: ID | null, id: ID = REVIEW): string => drawn(doc(), id, phase).label

/** Opens a drawing with that phase shown as a press on it shows it; null shows none. */
function open(made: ArchDocument, phase: ID | null): ArchDocument {
  useDoc.getState().setDocument(made)
  pressPhase(phase)
  return doc()
}

/** The phases before that one, in their order. */
const before = (phase: ID): ID[] => {
  const ids = phasesOf(doc()).map((one) => one.id)
  return ids.slice(0, ids.indexOf(phase))
}

/** A shape of the first phase of that sort, laid into the drawing. */
function withShape(made: ArchDocument, kind: NodeItem['kind'], label: string): ID {
  const shape = { ...createNode({ kind, layerId: made.nodes[REVIEW].layerId }), label }
  made.nodes[shape.id] = shape
  return shape.id
}

afterEach(() => pressPhase(null))

describe.each(DOORS)('a shape renamed with a later phase shown, by %s', (_door, rename) => {
  it('bears the name from that phase on: every earlier phase draws every shape as it did, the phase shown draws the shape as it was but for its name, in one step of Undo', () => {
    for (const drawing of [phasesFixture, phasesFixtureTurned]) {
      for (const phase of [PILOT, SCALE]) {
        const told = `${drawing.name} ${phase}`
        const was = open(drawing(), phase)
        rename(REVIEW, NEW)
        expect(nameAt(phase), told).toBe(NEW)
        expect(drawn(doc(), REVIEW, phase), told).toEqual({ ...drawn(was, REVIEW, phase), label: NEW })
        for (const earlier of before(phase)) for (const id of Object.keys(was.nodes)) expect(drawn(doc(), id, earlier), `${told} ${earlier} ${id}`).toEqual(drawn(was, id, earlier))
        for (const id of Object.keys(was.nodes)) if (id !== REVIEW) expect(doc().nodes[id], `${told} ${id}`).toBe(was.nodes[id])
        expect(steps(), told).toBe(1)
        const left = doc()
        useDoc.getState().undo()
        expect(doc(), told).toBe(was)
        useDoc.getState().redo()
        expect(doc(), told).toBe(left)
        expect(readAgain(doc()), told).toMatchObject(READ_AS_WRITTEN)
      }
    }
  })

  it('a phase after the one shown bears the name too, and one that says a name of its own keeps it', () => {
    open(phasesFixture(), PILOT)
    rename(REVIEW, NEW)
    expect([TODAY, PILOT, SCALE].map((phase) => nameAt(phase))).toEqual(['Review', NEW, NEW])

    const made = phasesFixture()
    made.nodes[REVIEW].later = [{ from: SCALE, label: OF_SCALE }]
    open(made, PILOT)
    rename(REVIEW, NEW)
    expect([TODAY, PILOT, SCALE].map((phase) => nameAt(phase))).toEqual(['Review', NEW, OF_SCALE])
  })

  it('a later phase that says the very name given says nothing new and no longer says it, as a file read would have it', () => {
    const made = phasesFixture()
    made.nodes[REVIEW].later = [{ from: SCALE, label: NEW }]
    open(made, PILOT)
    rename(REVIEW, NEW)
    expect(doc().nodes[REVIEW].later).toEqual([{ from: PILOT, label: NEW }])
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
  })

  it('a name put back to what the phase before draws takes away what the shape says of the phase', () => {
    const was = open(phasesFixture(), PILOT)
    rename(REVIEW, NEW)
    expect(doc().nodes[REVIEW].later).toEqual([{ from: PILOT, label: NEW }])
    rename(REVIEW, 'Review')
    expect(doc().nodes[REVIEW]).toEqual(was.nodes[REVIEW])
  })

  it('an empty name from a phase on stands', () => {
    open(phasesFixture(), PILOT)
    rename(REVIEW, '')
    expect([TODAY, PILOT].map((phase) => nameAt(phase))).toEqual(['Review', ''])
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
  })

  it('a name pasted with one letter more than a file holds is cut, and a save and a read give back what was written', () => {
    open(phasesFixture(), PILOT)
    rename(REVIEW, 'n'.repeat(LABEL_LIMIT + 1))
    expect(nameAt(PILOT)).toBe('n'.repeat(LABEL_LIMIT))
    expect(nameAt(TODAY)).toBe('Review')
    const read = readAgain(doc())
    expect(read).toMatchObject(READ_AS_WRITTEN)
    expect(drawn(read.doc, REVIEW, PILOT).label).toHaveLength(LABEL_LIMIT)
  })

  it('with no phase shown and with the first phase shown the name is the name of the file, written as it always was', () => {
    for (const phase of [null, TODAY]) {
      const was = open(phasesFixture(), phase)
      rename(REVIEW, NEW)
      const expected = structuredClone(was)
      expected.nodes[REVIEW].label = NEW
      expect(JSON.stringify(doc()), `${phase}`).toBe(JSON.stringify(expected))
      expect(steps(), `${phase}`).toBe(1)
    }
  })

  it('a shape that came in with the phase shown is renamed in the file', () => {
    const was = open(phasesFixture(), PILOT)
    rename(LATE, NEW)
    const expected = structuredClone(was)
    expected.nodes[LATE].label = NEW
    expect(JSON.stringify(doc())).toBe(JSON.stringify(expected))
  })

  it('a zone and a sticky note have one name in every phase: theirs is written into the file', () => {
    for (const kind of ['zone', 'note'] as const) {
      const made = phasesFixture()
      const id = withShape(made, kind, 'Kept apart')
      open(made, PILOT)
      rename(id, NEW)
      expect(doc().nodes[id].label, kind).toBe(NEW)
      expect(doc().nodes[id].later, kind).toBeUndefined()
      expect(nameAt(TODAY, id), kind).toBe(NEW)
    }
  })

  it('a name that the phase shown draws already changes nothing and is no step', () => {
    const made = phasesFixture()
    made.nodes[REVIEW].later = [{ from: PILOT, label: NEW }]
    const was = open(made, PILOT)
    rename(REVIEW, NEW)
    expect(doc()).toBe(was)
    expect(steps()).toBe(0)
  })
})

describe('the Name field of the options with several shapes', () => {
  it('names each from the phase shown on and a zone among them in every phase, in one step of Undo', () => {
    const made = phasesFixture()
    const zone = withShape(made, 'zone', 'Kept apart')
    const box = withShape(made, 'box', 'Sorted')
    const was = open(made, PILOT)
    setNodeLabel([REVIEW, zone, box], NEW)
    expect([REVIEW, zone, box].map((id) => nameAt(PILOT, id))).toEqual([NEW, NEW, NEW])
    expect([REVIEW, zone, box].map((id) => nameAt(TODAY, id))).toEqual(['Review', NEW, 'Sorted'])
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(was)
  })
})
