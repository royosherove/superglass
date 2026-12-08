/**
 * Build's own pure half (docs/design/ai-factory-build.md, 3.4, 3.5 and 7.5 to 7.8): what is usual and what is a
 * person's own, the rows of "In a run" and their words, what is typed, and what changes when a connector's role
 * is chosen. The reading of a drawing and the advice about it are in `src/factory/advice/`; the colourings are
 * the lenses of `src/factory/lenses/`, and a scenario from the selection is Story's `stepsFromSelection`
 * (`src/factory/story`), both everybody's (the specification's 2.7, 8.10 and 9.6). Pure: no React, no three.js,
 * no store.
 *
 * NOT exported here: the `RunField` and `runFields` that the other views borrow to edit a run number
 * (docs/design/ai-factory-spec.md, 8.4). Those are in `./fields` and are imported by that path. The two of the
 * same names that this file exports are usual.ts's, the rows Build's own panel stands on, and have another shape.
 */
export * from './usual'
export * from './words'
export * from './connect'
export * from './turned'
export * from './loopRound'
