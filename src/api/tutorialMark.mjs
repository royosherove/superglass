/**
 * How the app marks the task in hand among the lines it says of a tutorial to an agent (src/tutorials/told.ts):
 * the line of that task ends with these words.
 *
 * A plain module, so that the stand-in agent (server/agent/fake-harness.mjs), which Node runs as it stands,
 * finds the task in hand by the same words the app writes.
 */
export const TASK_IN_HAND = 'THIS IS THE TASK IN HAND'

/**
 * The bounds of what is told of a tutorial in one turn: a server reads at most so many lines and cuts a longer
 * line, so the app's tab sends no more and breaks a long line between two words.
 */
export const MOST_TUTORIAL_LINES = 60
export const MOST_TUTORIAL_LINE = 240
