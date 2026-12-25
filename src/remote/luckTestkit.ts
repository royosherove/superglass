import { useRun } from '../factory'
import { lineWithReviewer } from '../factory/engine/testcases'
import { factoryDoc, HOUR } from '../factory/engine/testkit'
import { tallyOf } from '../factory/lucks'
import type { LuckTally } from '../factory/lucks'
import { useLucks } from '../factory/lucks/live'
import { lucks } from '../factory/lucks/testkit'
import type { ArchDocument, Scenario } from '../model/types'
import { SWITCH_READS, SWITCH_REST_MS } from './switchAsked'

/*
 * For the rows of the verb `luck` of a playback: a drawing whose load leaves something to chance, and a count
 * of its forty runs written by hand and laid into the store of the count. How a count is made has rows of its own.
 * And the clock of the page with what it takes for a press of the person, both made: a row moves the one and
 * marks the other, and none waits.
 */

/** The run that the scenario of `shiftDrawing` ships with, and the worst and the best of `fortyRuns`. */
export const OWN_RUN = 3
export const WORST_RUN = 11
export const BEST_RUN = 26

/** A line with a reviewer and one shift of it. */
export function shiftDrawing(): ArchDocument {
  const spec = lineWithReviewer()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  const shift: Scenario = { id: 's_shift', name: 'A shift', about: '', load: 'stream', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 8 * HOUR, seed: OWN_RUN }, whatIfs: [] }
  doc.factory = { scenarios: [shift], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

/** Forty runs that all keep up: the slow lead time says which is the worst and which the best. */
export function fortyRuns(): LuckTally {
  return tallyOf(
    lucks(1, 40, (seed) => ({ kind: 'keepsUp', totals: { leadTime: { typical: 600, slow: seed === WORST_RUN ? 9000 : seed === BEST_RUN ? 700 : 1200 + seed } } })),
    { expects: [] },
  )
}

/** Lays a count into its store as one that is in, for the run on the stage. */
export function countIn(count: LuckTally = fortyRuns()): void {
  useLucks.setState({ state: 'in', tally: count, done: count.of, of: 40, stage: useRun.getState().run?.seed ?? null })
}

/** What the page itself reads of its clock and of an event. */
const pageReads = { ...SWITCH_READS }
let thousandths = 0
const ofPerson = new WeakSet<Event>()

/** Moves the made clock on, by the rest between two lucks of a program where nothing is said. */
export const later = (by: number = SWITCH_REST_MS): number => (thousandths += by)

/** The person presses a key of the page, or does what `event` says. */
export function personPresses(event: Event = new KeyboardEvent('keydown', { key: 'Shift' })): void {
  ofPerson.add(event)
  window.dispatchEvent(event)
}

/** Hands the page the made clock and the marks of a row; the function that it gives hands back what the page reads itself. */
export function madeClock(): () => void {
  SWITCH_READS.now = () => thousandths
  SWITCH_READS.ofPerson = (event) => ofPerson.has(event)
  return () => void Object.assign(SWITCH_READS, pageReads)
}
