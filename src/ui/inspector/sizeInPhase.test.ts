import { afterEach, describe, expect, it } from 'vitest'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureTurned } from '../../model/phasesFixture'
import { drawnSized, sizedFromPhaseOnBreaks } from '../../model/testing/sizesByPhase'
import type { ArchDocument, Size3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { setSize } from './edits'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
/** A shape that the first phase draws; in the drawing that says so it is another sort of shape from Pilot on. */
const REVIEW = FIXTURE_TURNED.shape
const MEASURES = ['width', 'depth', 'height'] as const
/** By how much a number typed differs from the one that stands. */
const MORE = 20

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const sizeAt = (phase: string, id: string = REVIEW): Size3 => drawnSized(doc(), phase, id).size

/** Opens a drawing with that phase shown as a press on it shows it; null shows none. */
function open(made: ArchDocument, phase: string | null): ArchDocument {
  useDoc.getState().setDocument(made)
  pressPhase(phase)
  return doc()
}

afterEach(() => pressPhase(null))

describe('Width, Depth and Height of the options with a later phase shown', () => {
  it.each(MEASURES)('a number set in %s sizes the shape from that phase on: earlier phases draw every shape as they did, in one step of Undo that gives back the document of before', (measure) => {
    for (const drawing of [phasesFixture, phasesFixtureTurned]) {
      for (const phase of [PILOT, SCALE]) {
        const told = `${drawing.name} ${phase}`
        const was = open(drawing(), phase)
        const to = sizeAt(phase)[measure] + MORE
        setSize([REVIEW], measure, to)
        expect(sizeAt(phase)[measure], told).toBe(to)
        expect(sizedFromPhaseOnBreaks(was, doc(), phase, [REVIEW]), told).toEqual([])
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

  it('a number set back to what the phase before draws takes away what the shape says of the phase', () => {
    const was = open(phasesFixture(), PILOT)
    const { width } = sizeAt(PILOT)
    setSize([REVIEW], 'width', width + MORE)
    expect(doc().nodes[REVIEW].later).toEqual([{ from: PILOT, size: { width: width + MORE } }])
    setSize([REVIEW], 'width', width)
    expect(doc().nodes[REVIEW]).toEqual(was.nodes[REVIEW])
  })

  it('a later phase that says a size of its own keeps it', () => {
    const made = phasesFixture()
    made.nodes[REVIEW].later = [{ from: SCALE, size: { width: 333 } }]
    open(made, PILOT)
    setSize([REVIEW], 'width', 222)
    expect(sizeAt(PILOT).width).toBe(222)
    expect(sizeAt(SCALE).width).toBe(333)
  })

  it('with no phase shown and with the first phase shown the number is the size of the file, and the shape says nothing of a later phase', () => {
    for (const phase of [null, TODAY]) {
      const was = open(phasesFixture(), phase)
      const to = was.nodes[REVIEW].size.width + MORE
      setSize([REVIEW], 'width', to)
      expect(doc().nodes[REVIEW].size.width, `${phase}`).toBe(to)
      expect(doc().nodes[REVIEW].later, `${phase}`).toBeUndefined()
      expect(steps(), `${phase}`).toBe(1)
    }
  })

  it('a zone set together with a shape of the first phase has its new size in the file, and the shape from the phase shown on', () => {
    const made = phasesFixture()
    made.nodes.n_zone = { ...made.nodes.n_build, id: 'n_zone', kind: 'zone', concept: undefined, size: { width: 400, depth: 400, height: 0 } }
    const was = open(made, PILOT)
    setSize(['n_zone', REVIEW], 'width', 444)
    expect(doc().nodes.n_zone.size.width).toBe(444)
    expect(doc().nodes.n_zone.later).toBeUndefined()
    expect(doc().nodes[REVIEW].size).toEqual(was.nodes[REVIEW].size)
    expect(sizeAt(PILOT).width).toBe(444)
    expect(sizeAt(TODAY)).toEqual(was.nodes[REVIEW].size)
    expect(steps()).toBe(1)
  })
})
