/**
 * Observe's pure half, by the names other modules call it by (docs/design/ai-factory-spec.md, 11.5): the rows
 * of one piece of work, a visit in words, what happened at a shape, and the trace as text. Pure: no React, no
 * three.js, no store, so the server imports it. The one door: the view, automation, the export dialog and
 * scripts take what they need from here.
 *
 * Every name of 11.5 is here with its signature. Three of them have a second form, which the first wave's
 * callers use and which stays: `sayRun(run, ctx)`, `sayWork(work: WorkRow, ctx)` and `traceText({ run,
 * findings, rows })`. `logOf` takes the drawing as a fourth, optional argument.
 *
 * Two names of the folder are said twice, so one of each has another name here: the list of what went wrong
 * for all work (problems.ts) is `problemsOfRun`, beside 11.5's `problemsOf(trace, run)`; the view's own
 * findings (findings.ts) are `ownFindingsOf` and `OwnFinding`, beside the shared `findingsOf` and `RunFinding`
 * of src/factory/findings.
 */

/* trace.ts (the `TraceRow` and `Trace` of Observe 6.4, as they are in the tree) */
export { findRow, GONE_TITLE, listRows, opensAtFirst, placeOf, problemsOf, rowAt, rowAtPlace, rowIdOf, traceOf, workRowId } from './trace'
export type { Trace, TraceRow } from './trace'

/* problems.ts: what went wrong for all work, or for one piece of work with what it became part of */
export { problemsOf as problemsOfRun } from './problems'
export type { Problem } from './problems'

/* say.ts: the one writer of a visit in words */
export { cells, HELD, JOINED, sayRow, sayRun, sayShape, sayWork, waitsForAnswerSince, workedOnUpTo } from './say'
export type { SayContext } from './say'

/* shape.ts */
export { logOf, tookOf, visitsAt } from './shape'
export type { LogLine, ShapeVisit } from './shape'

/* text.ts */
export { traceText } from './text'
export type { TraceTextInput } from './text'

/* looks.ts, work.ts, findings.ts: the looks, the list of all work and the view's own findings, as they are */
export { callsWords, countOf, hasRecordKeeper, kindAt, leavesRecord, LOOK_ORDER, LOOKS, timesWords } from './looks'
export type { Look, LookCallout, LookContext, LookInfo, LookTable } from './looks'
export { workOf } from './work'
export type { WorkRow } from './work'
export { findingsOf as ownFindingsOf } from './findings'
export type { Finding as OwnFinding, FindingRule, FindingShow } from './findings'
