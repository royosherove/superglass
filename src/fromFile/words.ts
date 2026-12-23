import { show, showSome } from '../api/fields'
import { ADD_FILE } from '../drop/words'
import type { Cut } from './bounds'
import type { Seems } from './secrets'

/**
 * Every sentence of "Draw from a file": the plate's, the server's refusals, the message of what was drawn and
 * the words an agent is asked to say. The word is "draw from a file": "import" is a recorded run's.
 */

/** The command's title, and the words the list of commands finds it by. */
export const DRAW_TITLE = 'Draw from a file…'
export const STOP_TITLE = 'Stop reading the file'
export const STOP = 'Stop'
export const SEND_ANYWAY = 'Send it anyway'
export const OPEN_IT = 'Open it'
export const CLOSE = 'Close'
/** Beside "Open it" where the strip of tabs is full: the press takes a tab, and the person is told before it. */
export const OPENS_IN_PLACE = 'The tabs are full: it opens in place of the diagram in front, which is kept.'
/** The agent, until the chat has found which one answers. */
export const YOUR_AGENT = 'your agent'
export const NOTHING_DRAWN = 'Nothing was drawn.'

/** Why the stop is greyed. */
export const NOT_READING = 'No file is being read'

/** What an agent is asked to say, to the letter, of a file it cannot place. */
export const CANNOT_TELL = 'I cannot tell what this file is.'

/**
 * A name that a stranger wrote (a file's, a drawing's), as the app says every text back: sixty units of it, on
 * one line, with every mark that no person sees written out, between marks that it cannot close.
 */
const quoted = (name: string): string => show(name)

/** An agent's name by the same rule, without the marks around it: as the app's sentences say an agent everywhere. */
const agentNamed = (agent: string): string => show(agent).slice(1, -1)
const count = (n: number): string => n.toLocaleString('en-US')
const counted = (n: number, one: string): string => (n === 0 ? `no ${one}s` : `${count(n)} ${one}${n === 1 ? '' : 's'}`)

/** Why the draw is greyed: with no file's shape selected (and what makes one), and while the chat has not found its agent. */
export const SELECT_FIRST = `Select a file's shape first: “${ADD_FILE}” brings one in`
export const LOOKING = 'Still looking for your agent'

export const fileNamed = quoted
export const drawWith = (agent: string): string => `Draw it with ${agentNamed(agent)}`
/** Under the offer. Of a file over the bound it says how much goes: the page has no byte, so the line of the cut is the server's to say (`cutSays`). */
export const sendsAsItIs = (agent: string, bytes: number, most: number): string =>
  `Sends this file's text to ${agentNamed(agent)} as it is${bytes > most ? `, up to ${count(most)} of its ${count(bytes)} bytes` : ''}.`
export const reading = (agent: string, file: string): string => `${agentNamed(agent)} is reading ${quoted(file)}…`
export const stillReading = (agent: string, file: string): string => `${agentNamed(agent)} is still reading ${quoted(file)}.`
export const cannotTell = (agent: string, file: string): string => `${agentNamed(agent)} cannot tell what ${quoted(file)} is. ${NOTHING_DRAWN}`
export const notPlainText = (file: string, agent: string): string => `${quoted(file)} is not plain text: it cannot be handed to ${agentNamed(agent)} yet.`
export const stoppedEarly = (agent: string): string => `${agentNamed(agent)} stopped before it finished.`
/** A line of a turn of the chat that drew the file of its message as a new diagram and laid no note on it. */
export const leftNoNote = (agent: string): string => `${agentNamed(agent)} left no note on the new drawing of what it left out.`

/**
 * The message the press sends: what a chat's turn holds of a file's turn. It holds no character of the file's
 * text and not its name: it stands as the person's own words, and a name there would be a stranger speaking as the person.
 */
export const DRAW_MESSAGE = 'Draw the file that was handed over.'

/** The name of the drawing made from a file. */
export const draftName = (file: string): string => `${file}, as it is today`

/**
 * Where and what, never the value: "line 9: a password set to a plain value", "its name: a key file". `ofLink`:
 * the name is that of the file which a link leads to, and the words say so without saying that name.
 */
const seemsWhere = (seems: Seems, ofLink: boolean): string => `${seems.line === null ? (ofLink ? 'the name of the file it leads to' : 'its name') : `line ${count(seems.line)}`}: ${seems.looks}`

/** The head of every sentence about a file that seems to hold a secret: which file, where and what. */
const seemsToHold = (file: string, seems: Seems, ofLink = false): string => `${quoted(file)} seems to hold a secret (${seemsWhere(seems, ofLink)})`

/** Said after it of the two kinds for which no way on is offered: the sentence says so and offers nothing. */
const NEVER_SENT = "A Terraform state and a private key's file are never handed to an agent: there is no way to send this one."

export const seemsSecretSays = (file: string, seems: Seems, agent: string): string =>
  `${seemsToHold(file, seems)}. Nothing was sent to ${agentNamed(agent)}.${seems.mayBeSent ? '' : ` ${NEVER_SENT}`}`

/** How the one sentence of a chat's file ends, by where it is said: where the message is sent, and where the file is added to it. */
const STOPPED = { send: 'so nothing was sent', add: 'so it was not added to the message' }

/** Said after the sentence of a message that is stopped once: the same message goes when it is sent again. */
const SEND_AGAIN = 'Send the message again to send it all the same.'

/** How many more files of a message seem to hold a secret, beside the one that the sentence names. */
const moreSeem = (more: number): string => `${count(more)} more ${more === 1 ? 'file seems' : 'files seem'} to hold one`

/**
 * THE ONE SENTENCE of a file of a chat's message that seems to hold a secret, for every kind: it names the file
 * by its name alone and names no agent. `ofLink`: see `seemsWhere`. `again`: the message goes when it is sent
 * again, which a second sentence says, and `more` of its other files seem to hold a secret too; without it the
 * sentence offers nothing.
 */
export const seemsSecretStops = (file: string, seems: Seems, at: keyof typeof STOPPED, ofLink = false, again?: { more: number }): string =>
  `${seemsToHold(file, seems, ofLink)}${again !== undefined && again.more > 0 ? `, and ${moreSeem(again.more)}` : ''}, ${STOPPED[at]}.${again === undefined ? '' : ` ${SEND_AGAIN}`}`

/** THE ONE SENTENCE of a text that was cut: on the plate, in the fence's head and on the drawing's note. */
export function cutSays(cut: Cut): string {
  const bytes = `${count(cut.read)} of ${count(cut.of)} bytes.`
  return cut.line === null ? `Read the first ${bytes}` : `Read up to line ${count(cut.line)}: ${bytes}`
}

/** What stands in the new drawing, counted by the app. */
export const drawnSays = (file: string, shapes: number, connectors: number): string => `Drawn from ${quoted(file)}: ${counted(shapes, 'shape')} and ${counted(connectors, 'connector')}.`

/** A drawing that stands and could not be read just now: nothing is counted of it. */
export const drawnUnread = (file: string): string => `A drawing was made from ${quoted(file)}.`

/** Several new drawings and none under the reserved id: they are named, five at the most, and none is opened. */
export const severalDrawn = (agent: string, names: readonly string[]): string => `${agentNamed(agent)} made ${count(names.length)} drawings (${showSome(names)}): open the one you want from File, Recent diagrams.`

/** The server's refusals of a file's turn. */
export const refusals = {
  shape: '"file" must be { "hash": "<the stored file\'s 64 characters>", "name": "<its name>" }: POST /api/files stores a file and answers its hash.',
  withDiagram: 'Send "file" without "diagram" and without "tutorial": a file is drawn as a new diagram of its own.',
  sendAnyway: '"sendAnyway" must be true or left out.',
  notStored: (file: string): string => `${quoted(file)} is not in this workspace's store: send it to POST /api/files first.`,
  empty: (file: string): string => `${quoted(file)} is empty: there is nothing to draw from.`,
  notHandedOver: (file: string): string => `${quoted(file)} is not a text an agent can be handed: a shape is drawn from it, or it is a picture or a 3D model.`,
}
