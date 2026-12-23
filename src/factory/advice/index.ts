/**
 * Advice about a drawing (docs/design/ai-factory-build.md, 7.1): the one reading of a document as a factory that
 * Build, the other views, the agent and the command line stand on. Pure: no React, no three.js, no store.
 *
 * The three names of docs/design/ai-factory-spec.md, 8.5: `adviseFactory` and `fixesFor` (advice.ts), and
 * `readDrawing`, which is `drawingLines` of read.ts under the specification's name.
 */
export * from './types'
export * from './read'
export { drawingLines as readDrawing } from './read'
export * from './place'
export * from './advice'
export * from './rules'
// Of the rulebook, what a file outside this folder reads: Build asks its list again when a rule comes or goes,
// and the taker of a rule that is added puts it in force.
export { onRulesChanged, registerRule } from './rulebook'
export * from './fixes'
export * from './intendedForAll'
