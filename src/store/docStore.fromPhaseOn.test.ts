// @vitest-environment jsdom
import { original, produce } from 'immer'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { editFromPhase } from '../model/phaseEdit'
import { shapeAsOf, thereIn, withShapesAsOf } from '../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from '../model/phasesFixture'
import { becoming, PHASE_EDITS, phasesFixtureScaleSays, SCALE_SAYS } from '../model/testing/phaseEdits'
import type { ArchDocument, ID } from '../model/types'
import { serializeDocument } from '../model/validate'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { movedInEveryPhase } from '../ui/phases/statusVoice'
import { useDoc } from './docStore'
import { withShapesOnStage } from './shapeOnStage'
import { useUI } from './uiStore'

/*
 * `apply` with the word `fromPhaseOn`: an edit made while a later phase is in hand is written from that phase
 * on. The drawing: "Today", "Pilot" and "Scale"; "Review" is a shape of "Today".
 */

const s = () => useDoc.getState()
const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = 'n_review'
const FROM_PHASE_ON = { fromPhaseOn: true } as const

type Recipe = (draft: ArchDocument) => void

const placed =
  (id: ID, x: number, z: number): Recipe =>
  (draft) => {
    Object.assign(draft.nodes[id].position, { x, z })
  }

const toElsewhere = placed(REVIEW, 360, 480)

function opened(doc: ArchDocument, inHand: ID | null): ArchDocument {
  s().setDocument(doc)
  s().setPhaseForNew(inHand)
  return s().doc
}

afterEach(() => {
  s().setPhaseForNew(null)
  useUI.getState().holdPhase(null)
})

describe('an edit without the word while a later phase is in hand', () => {
  it('goes to the shape of the file, and the app still says that the shape moved in every phase', () => {
    const before = opened(phasesFixture(), PILOT)
    s().apply(toElsewhere)
    expect(s().doc).toEqual(produce(before, toElsewhere))
    expect(s().doc.nodes[REVIEW]).not.toHaveProperty('later')
    expect(movedInEveryPhase(before, s().doc, PILOT)).toEqual([REVIEW])
  })

  it('is the same act through updateNode as the recipe of the table of edits', () => {
    const before = opened(phasesFixture(), PILOT)
    s().updateNode(REVIEW, { position: { x: 360, z: 480 } })
    expect(s().doc).toEqual(produce(before, PHASE_EDITS[0].recipe))
  })
})

describe('an edit with the word and no later phase in hand', () => {
  it.each([null, TODAY, 'no such phase'])('is written as without the word with %s in hand: the same document, and every shape that it did not touch the same object', (inHand) => {
    const before = opened(phasesFixtureMoved(), inHand)
    s().apply(toElsewhere)
    const without = s().doc
    s().undo()
    expect(s().doc).toBe(before)
    s().apply(toElsewhere, FROM_PHASE_ON)
    expect(s().doc).toEqual(without)
    expect(serializeDocument(s().doc)).toBe(serializeDocument(without))
    for (const id of Object.keys(before.nodes)) if (id !== REVIEW) expect(s().doc.nodes[id]).toBe(without.nodes[id])
    expect(s().past).toHaveLength(1)
  })
})

describe('an edit with the word while a later phase is in hand', () => {
  beforeEach(() => void opened(phasesFixture(), PILOT))

  it('is what the writer of the model answers for the document of the store, that phase and that recipe', () => {
    const before = s().doc
    expect(s().apply(toElsewhere, FROM_PHASE_ON)).toBeUndefined()
    expect(s().doc).toEqual(editFromPhase(before, PILOT, (drawn) => produce(drawn, toElsewhere)).doc)
    expect(s().doc.nodes[REVIEW].position).toEqual(before.nodes[REVIEW].position)
    expect(shapeAsOf(s().doc, s().doc.nodes[REVIEW], PILOT).position).toEqual({ x: 360, z: 480 })
    expect(movedInEveryPhase(before, s().doc, PILOT)).toEqual([])
    expect(Object.isFrozen(s().doc.nodes[REVIEW].later?.[0])).toBe(true)
    expect(readAgain(s().doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it.each([
    ['stands in another place', phasesFixtureMoved],
    ['is another shape', phasesFixtureTurned],
  ])('hands the recipe the drawing that the stage draws, shape for shape, where a shape %s from that phase on', (_, drawing) => {
    opened(drawing(), PILOT)
    const { shapes, gone } = thereIn(s().doc, PILOT, null)
    useUI.getState().holdPhase({ phase: PILOT, shapes, gone })
    const onStage = withShapesOnStage(s().doc)
    let met: ArchDocument | undefined
    s().apply((draft) => {
      met = original(draft)
      draft.nodes.n_build.position.z = 480
    }, FROM_PHASE_ON)
    for (const id of Object.keys(onStage.nodes)) expect(met?.nodes[id]).toBe(onStage.nodes[id])
  })

  it('is one step of Undo outside a gesture, and Undo gives back the same bytes', () => {
    const before = s().doc
    const text = serializeDocument(before)
    s().apply(toElsewhere, FROM_PHASE_ON)
    expect(s().past).toHaveLength(1)
    s().undo()
    expect(s().doc).toBe(before)
    expect(serializeDocument(s().doc)).toBe(text)
  })

  it('is one step for a gesture of many steps; cancel gives back the document of before, and Redo lays the same bytes again', () => {
    const before = s().doc
    const steps = [placed(REVIEW, 200, 400), placed(REVIEW, 300, 440), toElsewhere]
    s().begin()
    for (const step of steps) s().apply(step, FROM_PHASE_ON)
    s().cancel()
    expect(s().doc).toBe(before)
    expect(s().past).toHaveLength(0)

    s().begin()
    for (const step of steps) s().apply(step, FROM_PHASE_ON)
    s().commit()
    expect(s().past).toHaveLength(1)
    const text = serializeDocument(s().doc)
    expect(s().doc.nodes[REVIEW].later).toEqual([{ from: PILOT, position: { x: 360, z: 480 } }])
    s().undo()
    expect(s().doc).toBe(before)
    s().redo()
    expect(serializeDocument(s().doc)).toBe(text)
  })

  it('is no step where the edit changes nothing', () => {
    const before = opened(phasesFixtureMoved(), PILOT)
    const { x, z } = FIXTURE_MOVED.later[0].position
    s().apply(placed(REVIEW, x, z), FROM_PHASE_ON)
    expect(s().doc).toBe(before)
    expect(s().past).toHaveLength(0)
  })

  it('keeps the place that "Scale" says while a drag under "Pilot" passes over that very place', () => {
    const before = opened(phasesFixtureScaleSays(), PILOT)
    const ofScale = before.nodes[REVIEW].later?.[0]
    s().begin()
    for (const step of [placed(REVIEW, 200, 400), placed(REVIEW, SCALE_SAYS.x, SCALE_SAYS.z), placed(REVIEW, 40, 700)]) {
      s().apply(step, FROM_PHASE_ON)
      expect(s().doc.nodes[REVIEW].later?.at(-1)).toEqual(ofScale)
    }
    s().commit()
    expect(shapeAsOf(s().doc, s().doc.nodes[REVIEW], SCALE).position).toEqual(SCALE_SAYS)
    expect(shapeAsOf(s().doc, s().doc.nodes[REVIEW], PILOT).position).toEqual({ x: 40, z: 700 })
    expect(withShapesAsOf(s().doc, TODAY)).toBe(s().doc)
    expect(s().doc.nodes[REVIEW].position).toEqual(before.nodes[REVIEW].position)
    expect(readAgain(s().doc)).toMatchObject(READ_AS_WRITTEN)
    expect(s().past).toHaveLength(1)
  })
})

describe('a change of shape by the store’s one action', () => {
  const later = (): unknown => s().doc.nodes[REVIEW].later
  /** The drawing in which "Review" is a database from that phase on. */
  function saying(from: ID): ArchDocument {
    const doc = phasesFixture()
    doc.nodes[REVIEW].later = [{ from, concept: 'database' }]
    return doc
  }

  it.each([
    ['a ready-made shape', { concept: 'database' } as const],
    ['a plain outline', { kind: 'cylinder' } as const],
  ])('with "Pilot" in hand makes the shape %s from "Pilot" on: the file says so and nothing else of the shape differs', (_name, choice) => {
    const before = opened(phasesFixture(), PILOT)
    s().becomeShape([REVIEW], choice)
    expect(s().doc.nodes[REVIEW]).toEqual({ ...before.nodes[REVIEW], later: [{ from: PILOT, ...choice }] })
    expect(withShapesAsOf(s().doc, TODAY)).toBe(s().doc)
    expect(readAgain(s().doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it('is one step: Undo gives back the drawing of before and Redo lays the same bytes again', () => {
    const before = opened(saying(SCALE), PILOT)
    s().becomeShape([REVIEW], { concept: 'queue' })
    const made = s().doc
    expect(s().past).toHaveLength(1)
    s().undo()
    expect(s().doc).toBe(before)
    s().redo()
    expect(serializeDocument(s().doc)).toBe(serializeDocument(made))
    expect(s().past).toHaveLength(1)
  })

  it('leaves no entry of "Scale" that says what the shape is already from "Pilot" on, in the same step', () => {
    opened(saying(SCALE), PILOT)
    s().becomeShape([REVIEW], { concept: 'database' })
    expect(later()).toEqual([{ from: PILOT, concept: 'database' }])
    expect(readAgain(s().doc)).toMatchObject(READ_AS_WRITTEN)
    expect(s().past).toHaveLength(1)
  })

  it.each([null, TODAY])('with %s in hand changes the shape of the file, and an entry of "Pilot" that says what the shape now is goes in the same step', (inHand) => {
    const before = opened(saying(PILOT), inHand)
    s().becomeShape([REVIEW], { concept: 'database' })
    expect(s().doc.nodes[REVIEW].concept).toBe('database')
    expect(later()).toBeUndefined()
    expect(readAgain(s().doc)).toMatchObject(READ_AS_WRITTEN)
    expect(s().past).toEqual([before])
  })

  it('makes no step for a change that changes nothing, and none for a choice that is no shape', () => {
    const before = opened(saying(PILOT), PILOT)
    s().becomeShape([REVIEW], { concept: 'database' })
    s().becomeShape([REVIEW], { concept: 'no such shape' })
    s().becomeShape(['no such shape'], { concept: 'queue' })
    expect(s().doc).toBe(before)
    expect(s().past).toHaveLength(0)
  })

  it('takes the change away where the shape becomes under "Pilot" what the file has: the file is the text of before', () => {
    const plain = serializeDocument(opened(phasesFixture(), PILOT))
    s().becomeShape([REVIEW], { concept: 'database' })
    s().becomeShape([REVIEW], { concept: 'reviewer' })
    expect(serializeDocument(s().doc)).toBe(plain)
    expect(s().past).toHaveLength(2)
  })

  it('writes a change into a zone into the file, as with no phase in hand', () => {
    const before = opened(phasesFixture(), PILOT)
    s().becomeShape([REVIEW], { kind: 'zone' })
    expect(s().doc).toEqual(produce(before, becoming([REVIEW], { kind: 'zone' })))
    expect(s().doc.nodes[REVIEW].kind).toBe('zone')
    expect(later()).toBeUndefined()
  })
})
