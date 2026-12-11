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

/** A diagram's name alone, between the curly marks that say where a stranger's text begins and ends: `name` as ./elsewhere.ts shows it, which cannot close them. The line of the unfolded card above its one button. */
export const nameAlone = (name: string): string => `“${name}”`

/** What the sign says of one agent that works in another diagram. */
export const atWorkIn = (name: string): string => `Agent at work in ${nameAlone(name)}`

/** What the sign says of one agent that works in another diagram which the workspace's list does not name: never `SIGN_SAYS.working`, which means the diagram on the stage. */
export const AT_WORK_ELSEWHERE = 'Agent at work in another diagram'

/** What the sign says of several agents: one of them on this diagram, or all of them in other diagrams. */
export const agentsAtWork = (count: number): string => `${count} agents at work`
export const agentsElsewhere = (count: number): string => `${count} agents at work in other diagrams`

/** What a screen reader hears as the sign of agents in other diagrams comes: no name and no number. */
export const HEARD_ELSEWHERE = {
  one: 'An agent is at work in another diagram.',
  several: 'Agents are at work in other diagrams.',
} as const

/** What a press does on the sign of agents that all work in other diagrams: its card unfolds with the way to each, and folds. */
export const SHOW_WAY = 'Show how to get there'
export const HIDE_WAY = 'Hide how to get there'

/** The card's button for the one agent that works in another diagram, which the sign names. */
export const OPEN_DIAGRAM = 'Open the diagram'

/** The card's button for one diagram of several agents: the button names the diagram. */
export const openNamed = (name: string): string => `Open ${nameAlone(name)}`
