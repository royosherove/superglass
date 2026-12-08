/**
 * The Bottleneck view's pure half (ai-factory-toc.md, T5, T6.1, T8.1 and T9.2): the playbook of the theory of
 * constraints as plays that fit a run or say why they do not, the one rule of what counts as a gain, the trials
 * of "Prove it", the rows of what was tried, and the bottleneck as text. Pure: no React, no three.js, no store.
 * It imports what work waits for (`../waits`), the findings, the words, the engine and Simulate's face.
 *
 * `types.ts` has the contract; `plays.ts` the playbook, `proof.ts` the trials, `sentences.ts` the view's own
 * sentences and the titles of its plates, `tried.ts` the rows of the dock, `text.ts` the text for the agent and
 * the export. This file only passes them on.
 */
export type * from './types'
export { gained, inHand, PLAYS, playsFor } from './plays'
export { holdsExactly } from './plays/most'
export { proofAsks, shownBy } from './proof'
export { cardSentence, PLATE_TITLES, pushFactor, sayAfter, saySure, saySureNamed, THE_FIVE } from './sentences'
export { bottleneckDocument, bottleneckText, inLineAt } from './text'
export { triedRows } from './tried'
