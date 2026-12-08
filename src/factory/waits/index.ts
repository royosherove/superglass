/**
 * What work waits for (ai-factory-toc.md, T2, T4 and T9.1): the one reader that says, from a run's record and the
 * drawing, where work stands still, why, and what it waits for at the end of its chain; the rule that names the
 * bottleneck; and the sentences for both. Pure: no React, no three.js, no store, no view's. It imports the
 * engine, the words and the findings, and nothing else of the app. The stage draws what it answers at a moment,
 * Story's caption and Observe's card say it, and the agent reads it.
 *
 * `types.ts` has the contract; `chain.ts` the reader, `words.ts` the words for why work waits, `say.ts` the
 * hover's sentences, `constraint.ts` the bottleneck and its sentences. This file only passes them on.
 */
export type * from './types'
export { heldLongest, waitingAt, worthTelling } from './chain'
export { cannotSay, constraintOf, KIND_WORDS, sayConstraint, sayFurtherOn, sayKind, sayPace } from './constraint'
export { changedShape, groundOf } from './ground'
export { sayHeld, sayInOne, sayLegend, sayStop, sayTie, sayWait, sayWorkCause, sayWorkWaits, waitingText } from './say'
export { CAUSE_WORD, signWords, STOP_WORDS, WAIT_WORDS } from './words'
