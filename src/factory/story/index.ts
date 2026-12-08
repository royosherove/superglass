/**
 * Story's pure half, by the names other modules call it by (docs/design/ai-factory-spec.md, 9.6 and 9.9): from
 * a path to steps a person can edit, the sentence of a step, and the one list of frames for slides and text.
 * Pure: no React, no three.js, no store, so the server imports it.
 *
 * Six names, each the one written in the file that holds it: the three ways to steps in steps.ts, the sentence
 * in captions.ts, the board in storyboard.ts and its text in script.ts. Nothing else is exported here: what
 * Story's own interface needs beyond these (the edits of a list of steps, the name of the lead, what recording
 * by clicking stands on) it imports from the file.
 */

export type * from './types'

/**
 * One sentence for a step, from the drawing. Its fourth argument takes the two kinds of 9.6 and, optionally,
 * what only a story knows (`StepContext`, path.ts).
 */
export { describeStep } from './captions'

/** The story as a numbered list in Markdown (9.9, "Text"). */
export { storyScript } from './script'

/**
 * The path one piece of work took, as steps a person can edit; a scenario told along the selected shapes, null
 * when nothing that takes part is selected; the step that takes a way on, with its sentence as its caption.
 */
export { stepFor, stepsFromRun, stepsFromSelection } from './steps'

/** The one list of frames for slides and text. */
export { buildStoryboard } from './storyboard'
