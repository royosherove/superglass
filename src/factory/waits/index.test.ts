import { describe, expect, it } from 'vitest'
import type { FactoryRun, RunSpan, Seconds, StationId } from '../../model/types'
import type { FactoryGraph, RunReader } from '../engine'
import { HOUR } from '../engine/testkit'
import * as waits from './index'
import { cannotSay, constraintOf, heldLongest, sayConstraint, sayFurtherOn, sayHeld, sayKind, sayLegend, sayPace, sayStop, sayTie, sayWait, sayWorkWaits, STOP_WORDS, WAIT_WORDS, waitingAt, waitingText, worthTelling } from './index'
import type { Constraint, ConstraintKind, SayContext, Stop, Wait, WaitCard, WaitCause, WaitEnd, Waiting } from './index'
import { lineAtReviewer } from './testkit'

/**
 * The contract of what work waits for (ai-factory-toc.md, T9.1): every name, with its signature, as the
 * foundation of that chapter lays it. What each function answers once it is written is tested beside the code
 * that answers it; the tests beside the stand-ins (chain, words, say, constraint) hold the empty answers.
 */

/** Every cause, every end and every kind of the unions, once: a missing or an extra key does not compile. */
const EVERY_CAUSE: Record<WaitCause, true> = { full: true, closed: true, machine: true, answer: true, parts: true, batch: true, timer: true, crash: true, budget: true }
const EVERY_END: Record<WaitEnd, true> = { at: true, open: true, working: true, never: true }
const EVERY_KIND: Record<ConstraintKind, true> = {
  hours: true,
  onPurpose: true,
  keepsPlace: true,
  budget: true,
  laps: true,
  limit: true,
  noWayOn: true,
  tooFew: true,
  burst: true,
  never: true,
}

/** The signatures of T9.1: an export that takes or gives anything else does not compile. */
const SIGNATURES = {
  waitingAt: waitingAt satisfies (
    run: FactoryRun,
    graph: FactoryGraph,
    reader: RunReader,
    time: Seconds,
    opts?: { scope?: StationId; follow?: number; least?: Seconds; orVisit?: boolean },
  ) => Waiting,
  worthTelling: worthTelling satisfies (waited: Seconds, took: Seconds, least?: Seconds) => boolean,
  heldLongest: heldLongest satisfies (run: FactoryRun, graph: FactoryGraph, reader: RunReader, caseId: number, n: number) => readonly Wait[],
  sayHeld: sayHeld satisfies (wait: Wait, ctx: SayContext) => string,
  // The card of a shape that waits may be handed the reader's whole answer of the moment;
  // the status bar's one sentence of a card and why a piece of work waits, alone, are passed on too.
  sayWait: sayWait satisfies (wait: Wait, ctx: SayContext, waiting?: Waiting) => WaitCard,
  sayInOne: waits.sayInOne satisfies (card: WaitCard) => string,
  sayWorkCause: waits.sayWorkCause satisfies (caseId: number, waiting: Waiting, ctx: SayContext) => string | null,
  sayTie: sayTie satisfies (wait: Wait, ctx: SayContext) => WaitCard,
  sayStop: sayStop satisfies (stop: Stop, waiting: Waiting, ctx: SayContext) => WaitCard,
  sayWorkWaits: sayWorkWaits satisfies (caseId: number, waiting: Waiting, ctx: SayContext) => string | null,
  sayLegend: sayLegend satisfies (stop: Stop, waiting: Waiting, ctx: SayContext, pace: boolean) => string,
  waitingText: waitingText satisfies (waiting: Waiting, ctx: SayContext, opts: { for: 'agent' | 'person' }) => string,
  constraintOf: constraintOf satisfies (run: FactoryRun, graph: FactoryGraph, reader: RunReader, verdict: { kind: string; at?: StationId }) => Constraint,
  sayConstraint: sayConstraint satisfies (c: Constraint, run: FactoryRun, graph: FactoryGraph, shown?: { rule?: boolean; both?: StationId }) => string,
  sayKind: sayKind satisfies (c: Constraint, run: FactoryRun, graph: FactoryGraph, form?: 'named' | 'short') => string,
  sayFurtherOn: sayFurtherOn satisfies (c: Constraint, graph: FactoryGraph) => string,
  sayPace: sayPace satisfies (c: Constraint, at: StationId, graph: FactoryGraph, opts: { key: string | null; tried?: { done: number; was: number } }) => string | null,
  cannotSay: cannotSay satisfies (run: FactoryRun, graph: FactoryGraph) => string[],
  // The fingerprint of a round's ground has one writer, `ground.ts`, passed on here.
  groundOf: waits.groundOf satisfies (scenario: Pick<FactoryRun['scenario'], 'changes'>) => string,
  // The one shape a what-if changes has one reading, beside `groundOf`, passed on here.
  changedShape: waits.changedShape satisfies (whatIf: { changes: FactoryRun['scenario']['changes'] } | null | undefined, graph: FactoryGraph) => StationId | undefined,
  // The short text beside a sign has one writer beside `CAUSE_WORD`, which the stage calls.
  signWords: waits.signWords satisfies (sign: 'holds' | 'waits', cause: WaitCause, say?: { count?: number; places?: number; line?: boolean }) => string,
}
const WORDS: { wait: Record<'line' | NonNullable<RunSpan['reason']>, string>; stop: Record<WaitCause, string> } = { wait: WAIT_WORDS, stop: STOP_WORDS }

describe('what work waits for: the contract', () => {
  it('exports the names of T9.1 and no other', () => {
    // The cause in a word (`CAUSE_WORD`) stands with the other words, and is passed on here.
    // The ten kinds of bottleneck in bare words (`KIND_WORDS`) have one table, passed on here.
    expect(Object.keys(waits).sort()).toEqual([...Object.keys(SIGNATURES), 'CAUSE_WORD', 'KIND_WORDS', 'STOP_WORDS', 'WAIT_WORDS'].sort())
    expect(waits.CAUSE_WORD satisfies Record<WaitCause, string>).toBe(waits.CAUSE_WORD)
    expect(Object.keys(waits.KIND_WORDS satisfies Record<ConstraintKind, string>).sort()).toEqual(Object.keys(EVERY_KIND).sort())
    expect(Object.keys(WORDS.wait)).toHaveLength(9)
  })

  it('has nine causes, four ends and ten kinds of bottleneck', () => {
    expect(Object.keys(EVERY_CAUSE)).toHaveLength(9)
    expect(Object.keys(EVERY_END)).toHaveLength(4)
    expect(Object.keys(EVERY_KIND)).toHaveLength(10)
  })

  it('is tried on a record in which work plainly waits: a line grows in front of the one reviewer', () => {
    const { run, reader } = lineAtReviewer()
    expect(run.part).toBe('load')
    expect(run.ended).toBe(4 * HOUR)
    expect(run.stations.reviewer.longestLine).toBeGreaterThan(10)
    expect(run.stations.reviewer.waited).toBeGreaterThan(HOUR)
    expect(reader.series('waiting', 'reviewer', 4).at(-1)).toBeGreaterThan(10)
  })
})
