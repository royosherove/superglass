/**
 * Findings about a run (docs/design/ai-factory-spec.md, 10.5): the rules of thumb the verdict and the findings
 * share, and the one list of what is worth a look that Simulate and Observe both show, so that the two views say
 * a fact in the same words and a fact about the drawing behind it brings Build's fixes with it. Pure: no React,
 * no three.js, no store, no document.
 *
 * `thresholds.ts` has the rules of thumb, `findings.ts` the eight rules of the table and `servedBy`,
 * `sentences.ts` every sentence as a function of its numbers and names, with `sayExpectation` and `sayAnswer`.
 */
export type * from './types'
export { THRESHOLDS } from './thresholds'
export { findingsOf, servedBy } from './findings'
export { sayAnswer, sayExpectation, unitWords } from './sentences'
