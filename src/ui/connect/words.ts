/**
 * What the dialog "Connect your own agent" says and nothing else does. What the command line says too (the
 * state, the steps, the prompt) is in src/api/connect.ts.
 */
import { NAME } from '../../name.mjs'

export const DIALOG_TITLE = 'Connect your own agent'

/** The dialog's first part. */
export const PART_AGENT = 'Connect an agent'

/** The Agent tab's own words for the same door: a diagram that no agent outside can reach until it is saved. */
export const BROWSER_ONLY = 'This diagram lives only in this browser: an agent cannot reach it yet.'
export const SAVE = 'Save to the workspace'
export const SAVING = 'Saving to the workspace'

/** A tutorial's practice drawing is never saved: the prompt asks for a diagram of the person's own. */
export const PRACTICE = "This is a tutorial's practice drawing: it is not saved, and an agent does not see it."

export const THE_PROMPT = 'The prompt to give your agent'
export const COPY_PROMPT = 'Copy the prompt'
export const NEW_DIAGRAM = 'This prompt asks your agent to make a new diagram.'
export const FULL_PATH = 'Folders are drawn from ~ here. Copy takes the full path.'

export const SET_UP_ONCE = 'Set it up once'
export const YOUR_AGENT = 'Your agent'

export const TO_STOP = 'To stop your agent, stop it where it runs. Undo takes back what it did here.'

/** With no server behind the page. */
export const IN_THE_FOLDER = `In the folder where ${NAME.display} is installed:`
export const COPY_COMMAND = 'Copy the command'
export const CHECK_AGAIN = 'Check again'
export const CHECKING = 'Checking'
export const KEPT_IN_BROWSER = 'The diagrams of this page are kept in this browser, where no agent outside the app can reach them.'

/** What a resting pointer is told after the state, on the status of the top bar. */
export const PRESS_FOR = 'Press for the prompt and the steps to copy.'
