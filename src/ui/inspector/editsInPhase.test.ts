import { afterEach, describe, expect, it } from 'vitest'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { withShapesAsOf } from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../model/phasesFixture'
import { movedShapesFromPhaseOnBreaks } from '../../model/testing/placesByPhase'
import type { ArchDocument, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { beginGesture, endGesture, setPosition } from './edits'
import { POSITION_LIMIT } from './limits'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
/** The shape that stands in another place from Pilot on in the drawing that says so. */
const REVIEW = FIXTURE_MOVED.shape
const AXES = ['x', 'z'] as const

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const undo = () => useDoc.getState().undo()
const drawnAt = (phase: string, id: string = REVIEW): Vec2 => ({ ...withShapesAsOf(doc(), phase).nodes[id].position })

/** Opens a drawing with that phase shown as a press on it shows it; null shows none. */
function open(made: ArchDocument, phase: string | null): ArchDocument {
  useDoc.getState().setDocument(made)
  pressPhase(phase)
  return doc()
}

afterEach(() => pressPhase(null))

describe('X and Y of the options with a later phase shown', () => {
  it.each(AXES)('a number set in %s moves the shape from that phase on, that axis alone: earlier phases draw every shape where they did, in one step of Undo that gives back the document of before', (axis) => {
    for (const drawing of [phasesFixtureMoved, phasesFixture]) {
      for (const phase of [PILOT, SCALE]) {
        const told = `${drawing.name} ${phase}`
        const was = open(drawing(), phase)
        const to = { ...drawnAt(phase), [axis]: 444 }
        setPosition([REVIEW], axis, 444)
        expect(drawnAt(phase), told).toEqual(to)
        expect(movedShapesFromPhaseOnBreaks(was, doc(), phase, { [REVIEW]: to }), told).toEqual([])
        expect(steps(), told).toBe(1)
        const left = doc()
        undo()
        expect(doc(), told).toBe(was)
        useDoc.getState().redo()
        expect(doc(), told).toBe(left)
      }
    }
  })

  it('with no phase shown and with the first phase shown the number is the place of the file, and no place of a later phase is written', () => {
    for (const phase of [null, TODAY]) {
      const was = open(phasesFixtureMoved(), phase)
      setPosition([REVIEW], 'x', 444)
      expect(doc().nodes[REVIEW].position, `${phase}`).toEqual({ x: 444, z: was.nodes[REVIEW].position.z })
      expect(doc().nodes[REVIEW].later, `${phase}`).toEqual(FIXTURE_MOVED.later)
      expect(steps(), `${phase}`).toBe(1)
    }
  })

  it('a zone set together with a shape of the first phase stands there from the phase shown on, as the shape does, and carries nothing along', () => {
    const made = phasesFixture()
    made.nodes.n_zone = { ...made.nodes.n_build, id: 'n_zone', kind: 'zone', concept: undefined, size: { width: 400, depth: 400, height: 0 } }
    const was = open(made, PILOT)
    setPosition(['n_zone', REVIEW], 'x', 444)
    expect(doc().nodes.n_zone).toEqual({ ...was.nodes.n_zone, later: [{ from: PILOT, position: { x: 444, z: was.nodes.n_zone.position.z } }] })
    expect(doc().nodes[REVIEW].position).toEqual(was.nodes[REVIEW].position)
    expect(drawnAt(PILOT).x).toBe(444)
    // A zone set by its field carries nothing along.
    expect(doc().nodes.n_build).toBe(was.nodes.n_build)
    expect(steps()).toBe(1)
  })

  it('passes over a locked shape, ignores what is no number and holds a number to what a file holds', () => {
    const made = phasesFixtureMoved()
    made.nodes.n_build.locked = true
    const was = open(made, PILOT)
    setPosition(['n_build'], 'x', 444)
    setPosition([REVIEW], 'x', Number.NaN)
    expect(doc()).toBe(was)
    setPosition([REVIEW, 'n_build'], 'x', 5 * POSITION_LIMIT)
    expect(drawnAt(PILOT).x).toBe(POSITION_LIMIT)
    expect(doc().nodes.n_build).toBe(was.nodes.n_build)
  })

  it('a scrub of many steps is one step of Undo, and the number that the phase shown draws, set again, is none', () => {
    const was = open(phasesFixtureMoved(), PILOT)
    setPosition([REVIEW], 'x', drawnAt(PILOT).x)
    expect(doc()).toBe(was)
    expect(steps()).toBe(0)
    beginGesture()
    for (const x of [401, 402, 403]) setPosition([REVIEW], 'x', x)
    endGesture()
    expect(drawnAt(PILOT).x).toBe(403)
    expect(steps()).toBe(1)
    undo()
    expect(doc()).toBe(was)
  })

  it('set onto the very place that a later phase says, the file reads back with no repair as the same text', () => {
    const made = phasesFixture()
    const to = { x: 360, z: 480 }
    made.nodes[REVIEW].later = [{ from: SCALE, position: { ...to } }]
    const was = open(made, PILOT)
    setPosition([REVIEW], 'x', to.x)
    setPosition([REVIEW], 'z', to.z)
    expect(movedShapesFromPhaseOnBreaks(was, doc(), PILOT, { [REVIEW]: to })).toEqual([])
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
  })
})
