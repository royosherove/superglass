import { describe, expect, it } from 'vitest'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import type { ArchDocument, ID, LaterShape } from '../model/types'
import { changeCounts } from './changeShape'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = 'n_review'
/** A shape that comes in with "Pilot". */
const NEWCOMER = 'n_reviewer_agent'

/** The drawing in three phases, with what "Review" is in the file and what it says of later phases. */
function drawing(concept: string, later?: LaterShape[], also?: (doc: ArchDocument) => void): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[REVIEW].concept = concept
  if (later) doc.nodes[REVIEW].later = later
  also?.(doc)
  return doc
}

const PLAIN = drawing('reviewer')
const DATABASE_FROM_PILOT = drawing('reviewer', [{ from: PILOT, concept: 'database' }])
const counts = (was: ArchDocument, now: ArchDocument, inHand: ID | undefined, ids: readonly ID[] = [REVIEW]) => changeCounts(was, now, ids, inHand)

describe('how a change of shape counts, asked of the drawing before the act and after it', () => {
  it('counts from the phase in hand on where every earlier phase draws the shape as it did and the phase in hand as another', () => {
    expect(counts(PLAIN, DATABASE_FROM_PILOT, PILOT)).toEqual({ how: 'fromPhaseOn', phase: 'Pilot' })
    const queueFromScale = drawing('reviewer', [
      { from: PILOT, concept: 'database' },
      { from: SCALE, concept: 'queue' },
    ])
    expect(counts(DATABASE_FROM_PILOT, queueFromScale, SCALE)).toEqual({ how: 'fromPhaseOn', phase: 'Scale' })
  })

  it('is the same in every phase again where the change was taken away and the shape says nothing else of later phases', () => {
    expect(counts(DATABASE_FROM_PILOT, PLAIN, PILOT)).toEqual({ how: 'sameAgain' })
  })

  it('still counts from the phase in hand on where the shape says something else of a later phase', () => {
    const elsewhere = { x: 120, z: 600 }
    const was = drawing('reviewer', [{ from: PILOT, concept: 'database', position: elsewhere }])
    expect(counts(was, drawing('reviewer', [{ from: PILOT, position: elsewhere }]), PILOT)).toEqual({ how: 'fromPhaseOn', phase: 'Pilot' })
    const scaleToo = drawing('reviewer', [
      { from: PILOT, concept: 'database' },
      { from: SCALE, concept: 'queue' },
    ])
    expect(counts(scaleToo, drawing('reviewer', [{ from: SCALE, concept: 'queue' }]), PILOT)).toEqual({ how: 'fromPhaseOn', phase: 'Pilot' })
  })

  it.each([
    ['no phase', undefined],
    ['the first phase', TODAY],
  ])('is of every phase with %s in hand', (_name, inHand) => {
    expect(counts(PLAIN, drawing('database'), inHand)).toEqual({ how: 'everyPhase' })
  })

  it('is of every phase where an earlier phase draws the shape as another than it did, and for a shape that came in with the phase in hand', () => {
    expect(counts(PLAIN, drawing('database'), PILOT)).toEqual({ how: 'everyPhase' })
    const newcomerChanged = drawing('reviewer', undefined, (doc) => void (doc.nodes[NEWCOMER].concept = 'database'))
    expect(counts(PLAIN, newcomerChanged, PILOT, [NEWCOMER])).toEqual({ how: 'everyPhase' })
  })

  it('counts from the phase in hand on for a shape of an earlier phase together with one that came in with the phase', () => {
    const both = drawing('reviewer', [{ from: PILOT, concept: 'database' }], (doc) => void (doc.nodes[NEWCOMER].concept = 'database'))
    expect(counts(PLAIN, both, PILOT, [REVIEW, NEWCOMER])).toEqual({ how: 'fromPhaseOn', phase: 'Pilot' })
  })

  it('names the later phase that still draws the one shape as another, and what it is there; for several shapes it names none', () => {
    const was = drawing('reviewer', [{ from: PILOT, concept: 'database' }])
    const now = drawing('queue', [{ from: PILOT, concept: 'database' }])
    expect(counts(was, now, undefined)).toEqual({ how: 'everyPhase', still: { phase: 'Pilot', sort: 'Database' } })
    expect(counts(was, now, TODAY)).toEqual({ how: 'everyPhase', still: { phase: 'Pilot', sort: 'Database' } })
    expect(counts(was, now, undefined, [REVIEW, 'n_build'])).toEqual({ how: 'everyPhase' })
  })
})
