import { NO_SERVER } from '../../api/connect.ts'

/** The words a person reads in the part "Connections" of Settings: each stands here once, for the part and for its cases. */

/** The part's id among Settings' parts: what leads to the part names it by this. */
export const CONNECTIONS_PART_ID = 'connections'

/** The part's heading. */
export const CONNECTIONS_TITLE = 'Connections'

/** What the part holds, under the heading. */
export const CONNECTIONS_WHOSE = 'What answers in the chat.'

/** Said while the server is asked for the first time. */
export const LOOKING_FOR_AGENTS = 'Looking for agents…'

/** Said where no server is behind the page: the chat has the command that starts one. */
export const NO_SERVER_HERE = `${NO_SERVER}. The chat says how to start it.`

/** Said where a server answered and gave no list (it is older than the app, or it failed): the chat has its sentence. */
export const NO_LIST = 'The server did not list its agents. The chat says why.'

/** Said where the server's list is empty. */
export const NO_AGENT_LISTED = 'The server lists no agent.'

/** The part's one button: before the first look, while the server is asked, and after a look. */
export const LOOK = 'Look for agents'
export const LOOKING = 'Looking'
export const LOOK_AGAIN = 'Look again'

/** Over the lines that are left to run for an agent that cannot answer yet: where they are run, and what to press after them. */
export const RUN_THESE = `The server lists these. Run them in a terminal on this computer, then press "${LOOK_AGAIN}":`

/** The name of the button beside such a line: it says what it copies. */
export const copyLineName = (line: string): string => `Copy: ${line}`
