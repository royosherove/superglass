/**
 * What the sign over the diagram says of the agent's run, for each state of the run: its own words, never the
 * agent's. At work it says what the simple interface's line says of the same run (`AGENT_AT_WORK` of
 * src/factory/words/leanLines.ts, which that interface's folder alone may import): ./says.test.ts holds the two equal.
 */
export const SIGN_SAYS = {
  working: 'Agent at work',
  stopping: 'Stopping the agent',
  done: 'Agent is done',
  failed: 'Agent did not finish',
  stopped: 'Agent was stopped',
} as const

/** What a screen reader hears as the sign comes. */
export const HEARD_AT_WORK = 'The agent is at work on this diagram.'

/** What a screen reader hears as the run ends. */
export const HEARD_AT_END = {
  done: 'The agent is done.',
  failed: 'The agent did not finish.',
  stopped: 'The agent was stopped.',
} as const

/** What a press on the sign of an agent at work does: its card unfolds with the last things that the agent did, and folds. */
export const SHOW_WORK = 'Show what it is doing'
export const HIDE_WORK = 'Hide what it is doing'

/** What the first press on the sign of a failure does, where there is something to show. */
export const SHOW_WHY = 'Show why'

/** What a press on the sign of a failure does once it has shown why, or where it has nothing to show: the tip of a message that waits to be pressed says the same. */
export const DISMISS = 'Dismiss'
