import { afterEach, describe, expect, it } from 'vitest'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { shapeAsOf } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { shapeOnStage, wearOnStage } from '../../store/shapeOnStage'
import type { EditingTarget } from '../../store/uiStore'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { commitLabel, currentLabel, keepLabel } from './labelCommit'

/*
 * The field on the stage for a shape's name while a later phase is shown: what it opens with, what it keeps
 * on the way and what one rename leaves. The drawing has three phases; "Review" is a shape of the first.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = FIXTURE_TURNED.shape
const FIELD: EditingTarget = { type: 'node', id: REVIEW }
const OF_PILOT = 'Looked over twice'
const TYPED = 'Looked over by four'

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const nameAt = (phase: ID | null): string => shapeAsOf(doc(), doc().nodes[REVIEW], phase).label

/** Opens a drawing with that phase shown as a press on it shows it; null shows none. */
function open(made: ArchDocument, phase: ID | null): ArchDocument {
  useDoc.getState().setDocument(made)
  pressPhase(phase)
  return doc()
}

/** The drawing in which "Review" bears another name from Pilot on. */
function renamedFromPilot(): ArchDocument {
  const made = phasesFixture()
  made.nodes[REVIEW].later = [{ from: PILOT, label: OF_PILOT }]
  return made
}

afterEach(() => {
  wearOnStage(NOTHING_WORN)
  pressPhase(null)
})

describe('the field on the stage for the name of a shape, with a later phase shown', () => {
  it('opens with the name as the phase shown draws it', () => {
    for (const [phase, name] of [[null, 'Review'], [TODAY, 'Review'], [PILOT, OF_PILOT], [SCALE, OF_PILOT]] as const) {
      open(renamedFromPilot(), phase)
      expect(currentLabel(FIELD), `${phase}`).toBe(name)
    }
  })

  it('opens with the name of the drawing while a step of a story gives the shape another name', () => {
    open(renamedFromPilot(), PILOT)
    wearOnStage(new Map([[REVIEW, { label: 'Told otherwise' }]]))
    expect(shapeOnStage(doc(), doc().nodes[REVIEW]).label).toBe('Told otherwise')
    expect(currentLabel(FIELD)).toBe(OF_PILOT)
  })

  it('a rename whose text was kept twice on the way is one step of Undo, and Undo gives back the drawing of before', () => {
    const was = open(phasesFixture(), PILOT)
    expect(keepLabel(FIELD, 'Looked')).toBe(true)
    expect(nameAt(PILOT)).toBe('Looked')
    expect(nameAt(TODAY)).toBe('Review')
    expect(keepLabel(FIELD, 'Looked over')).toBe(true)
    expect(steps()).toBe(0)
    expect(commitLabel(FIELD, TYPED, { from: 'Review' })).toBe('changed')
    expect([TODAY, PILOT, SCALE].map(nameAt)).toEqual(['Review', TYPED, TYPED])
    expect(steps()).toBe(1)
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
    useDoc.getState().undo()
    expect(JSON.stringify(doc())).toBe(JSON.stringify(was))
  })

  it('a text kept on the way and then typed back to the name that the edit began with leaves the drawing as it was', () => {
    const was = open(renamedFromPilot(), PILOT)
    keepLabel(FIELD, 'Looked')
    expect(commitLabel(FIELD, OF_PILOT, { from: OF_PILOT })).toBe('unchanged')
    expect(JSON.stringify(doc())).toBe(JSON.stringify(was))
    expect(steps()).toBe(0)
  })

  it('a later phase that says the very words typed so far keeps its name until the edit ends', () => {
    const made = phasesFixture()
    made.nodes[REVIEW].later = [{ from: SCALE, label: 'Looked' }]
    open(made, PILOT)
    keepLabel(FIELD, 'Looked')
    keepLabel(FIELD, 'Looked over')
    expect(nameAt(SCALE)).toBe('Looked')
    commitLabel(FIELD, TYPED, { from: 'Review' })
    expect([TODAY, PILOT, SCALE].map(nameAt)).toEqual(['Review', TYPED, 'Looked'])
  })

  it('the first name of a shape that was only just made under the phase goes into the step that made it, in the file', () => {
    open(phasesFixture(), PILOT)
    const id = useDoc.getState().addNode({ kind: 'box', layerId: doc().nodes[REVIEW].layerId })
    expect(steps()).toBe(1)
    expect(commitLabel({ type: 'node', id }, TYPED)).toBe('changed')
    expect(steps()).toBe(1)
    expect(doc().nodes[id]).toMatchObject({ label: TYPED, phase: PILOT })
    expect(doc().nodes[id].later).toBeUndefined()
  })

  it('an emptied free text is removed from every phase, as with no phase shown', () => {
    const made = phasesFixture()
    made.nodes[REVIEW] = { ...made.nodes[REVIEW], kind: 'text', concept: undefined }
    open(made, PILOT)
    expect(commitLabel(FIELD, '  ')).toBe('removed')
    expect(doc().nodes[REVIEW]).toBeUndefined()
  })

  it('a connector has one name in every phase: its text is written into the file', () => {
    open(phasesFixture(), PILOT)
    const id = Object.keys(doc().edges)[0]
    expect(commitLabel({ type: 'edge', id }, TYPED)).toBe('changed')
    expect(doc().edges[id].label).toBe(TYPED)
  })
})
