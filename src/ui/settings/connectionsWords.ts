import { NO_SERVER } from '../../api/connect.ts'
import { TRIAL_WHY } from '../../api/trialWhy.ts'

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

/** Under the rows wherever "Try it" stands, on one line: what a press does, and what it uses. */
export const TRY_WHAT = 'A press starts the agent once for one short question, as one chat message does.'

const seconds = (count: number): string => `${count} ${count === 1 ? 'second' : 'seconds'}`
const doesNotAnswer = (name: string, why: string): string => `${name} does not answer: ${why}.`
const notAsked = (name: string, why: string): string => `${name} was not asked: ${why}.`
const notKnown = (name: string, why: string): string => `Whether ${name} answers is not known: ${why}.`

/**
 * What the part says of a trial of the agent `name`: each sentence once. Every text reaches them ready to show:
 * the name as the list says it, `why` in the words of a cause, `quoted` and `line` between their quotation marks.
 */
export const TRIAL_SAYS = {
  asking: (name: string): string => `Asking ${name} one short question. This can take up to a minute.`,
  answers: (name: string): string => `${name} answers.`,
  notInstalled: (name: string): string => doesNotAnswer(name, TRIAL_WHY['not-installed']),
  signedOut: (name: string): string => doesNotAnswer(name, TRIAL_WHY['signed-out']),
  timedOut: (name: string): string => `${doesNotAnswer(name, 'it gave no answer in time')} A first start can be slow.`,
  refused: (name: string, why?: string): string => doesNotAnswer(name, why ?? 'it was refused'),
  fault: (name: string, why?: string): string => doesNotAnswer(name, `its program failed${why === undefined ? '' : ` (${why})`}`),
  /** A cause that the table of causes has no words for, as the server wrote it. */
  causeNamed: (quoted: string): string => `the server names the cause ${quoted}`,
  /** Under the sentence of a failed program: its first line. */
  said: (line: string): string => `It said: ${line}`,
  noPart: (name: string): string => notAsked(name, 'its id cannot stand in an address'),
  running: (name: string): string => notAsked(name, 'the server tries an agent right now'),
  resting: (name: string, left?: number): string => `${notAsked(name, 'the server tried an agent a moment ago')} Try again in ${left === undefined ? 'a moment' : seconds(left)}.`,
  closing: (name: string): string => notAsked(name, 'the server is closing'),
  unknownAgent: (name: string): string => `${notAsked(name, 'this server does not know the agent')} ${LOOK_AGAIN}.`,
  unread: (name: string): string => notKnown(name, 'the server answered what the page cannot read'),
  status: (name: string, status: number): string => notKnown(name, `the server answered ${status}`),
  silent: (name: string, within: number): string => notKnown(name, `no answer within ${seconds(within)}`),
  gone: (name: string): string => notKnown(name, 'the connection ended before its answer'),
  stopped: (name: string): string => `The trial of ${name} was stopped.`,
} as const

/** The speech services at the end of the part, only where the server said which it was handed: the small heading and what the services do. */
export const SPEECH_HEADING = 'Speech services'
export const SPEECH_WHAT = 'A service reads the last answer when you run its command.'

/** The state of a service that the server was started with a key for. */
export const SPEECH_READY = 'Ready'

/** The one button of a service that is ready: before a list is in, while the server is asked, and once a list is in. */
export const LIST_VOICES = 'List voices'
export const LIST_STOP = 'Stop listing'
export const LIST_AGAIN = 'List again'
/** What a screen reader hears of a button of one service, and of its list. */
export const listVoicesOf = (name: string, says: string): string => `${says}: ${name}`
export const voicesOf = (name: string): string => `Voices of ${name}`

/** Under the rows wherever such a button stands: what a press does, and what it uses. */
export const LIST_WHAT = 'A press asks that service for its voices, with the key of your server and no text.'

/** Under the open list of a service, beside "Hear it": what a press sends, and the word of the button while its sentence is asked or sounds. */
export const HEAR_WHAT = 'Hear it sends that service one sentence of the app, the marked voice and your key.'
export const HEAR_STOP = 'Stop'

/** Which voice reads for a service that is ready: with none chosen, with one chosen before its name is known, and before the name of the chosen voice. */
export const READS_FIRST = 'Reads with the first voice.'
export const READS_CHOSEN = 'Reads with a voice you chose.'
export const READS_WITH = 'Reads with'
/** Said where the list of the service does not hold the voice that is chosen: it stays chosen. */
export const CHOSEN_NOT_LISTED = 'The voice you chose is not among the voices listed.'

/** The first row of a list of voices: the way back to no choice. */
export const FIRST_VOICE = 'First voice'

/** Under a list that is not all of the voices of its service. */
export const NOT_ALL_VOICES = 'These are the first voices of the service, not all of them.'

/** What a press that failed says, where the server did not answer that it has no such service. */
export const LISTED_TOO_OFTEN = 'Asked too often. Try again in a moment.'
export const notListed = (name: string): string => `The voices of ${name} could not be listed.`
