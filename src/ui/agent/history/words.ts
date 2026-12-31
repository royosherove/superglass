import { nameInMarksWhole } from '../../../api/labelSaid'
import { NAME } from '../../../name.mjs'
import type { Chat } from '../chat'

/**
 * Every sentence of "New chat" and of the chat history (a person can clear the chat, start a new one and go
 * back to an earlier one), each in one place: what a press of "New
 * chat" will do and what it did, by what it leaves behind; what History is and why it is greyed; what the
 * dialog says in each state; what an agent will know of a chat that is gone on with.
 */

/**
 * What "New chat" leaves behind:
 * - nothing: the chat was empty, or the page has not looked for its server yet and cannot say
 * - kept:    the server keeps the chat, and History brings it back
 * - gone:    nothing keeps it (the tutor's chat, a server that keeps none, a chat the server took no turn of)
 */
export type Left = 'nothing' | 'kept' | 'gone'

export interface Leaving {
  /** The chat of the stage as the page holds it; undefined where it holds none yet. */
  chat: Chat | undefined
  /** True where the tab remembers a chat of the stage's diagram that the page has not brought back yet. */
  remembered: boolean
  /** True for a chat about a workspace diagram: the tutor's chat is kept nowhere. */
  ofDiagram: boolean
  /** Whether the server keeps chats; null where the page has not looked for its server yet. */
  keeps: boolean | null
  /** True where the server refused the message that was on its way when the chat was left. */
  refused?: boolean
}

/**
 * What a press of "New chat" leaves behind. A chat is kept from the first turn the server took: a turn with
 * the server's name. A message the server refused is no such turn. One that is still on its way counts as
 * taken until the server has refused it: the server takes it before the chat is ended there, and keeps the chat
 * with that turn in it.
 */
export function whatIsLeft({ chat, remembered, ofDiagram, keeps, refused = false }: Leaving): Left {
  if (keeps === null) return 'nothing'
  const empty = chat ? chat.turns.length === 0 && (chat.said?.length ?? 0) === 0 : !remembered
  if (empty) return 'nothing'
  const taken = chat ? chat.turns.some((turn) => turn.id !== null || (turn.status === 'sending' && !refused)) : remembered
  return ofDiagram && keeps && taken ? 'kept' : 'gone'
}

/**
 * What the app says after "New chat", as a toast and to a screen reader alike. `stopped`: an agent was working
 * in the chat that was left, and was stopped. `tutor`: it was a tutorial's chat, in which an agent changes nothing.
 */
export function newChatSays(left: Left, stopped: boolean, tutor: boolean): string {
  const last = stopped ? 'The last chat' : 'The last one'
  return [
    stopped ? 'Stopped the agent and started a new chat.' : 'New chat.',
    ...(left === 'kept' ? [`${last} is in History.`] : left === 'gone' ? [`${last} was not kept.`] : []),
    ...(stopped && !tutor ? ['What the agent had changed stays, and undo takes it back.'] : []),
  ].join(' ')
}

/** The word on the header's first button, and the name of its row in the chat's menu. */
export const NEW_CHAT = 'New chat'

/** What a resting pointer is told on "New chat" while the chat is empty, and the button greyed. */
export const NOTHING_TO_CLEAR = 'This chat is empty: there is nothing to clear.'

/** What a press of "New chat" will do, and what becomes of the chat that is left. */
export function newChatDoes(left: Left): string {
  const does = 'Clear this chat and start a new one.'
  if (left === 'nothing') return does
  return `${does} ${left === 'kept' ? 'This chat is kept: History brings it back.' : 'This chat is not kept.'}`
}

/** The word on the header's second button, and the first word of everything about it. */
export const HISTORY = 'History'

/** What "History" is, for a resting pointer. */
export const HISTORY_DOES = 'Chat history: your earlier chats with the agent'

/** Why there is no history on a server from before chats were kept, and the way out. */
export const KEEPS_NONE = 'This server does not keep chats: it is older than this page. Stop the server and start it again.'

/** Why there is no history in a tutorial's practice tab, and where a person's own chats are. */
export const NONE_IN_PRACTICE = "A tutorial's chat is not kept. Your own chats are in History when a diagram of yours is open."

/**
 * Why "History" is greyed in the chat, or null where it is lit: a practice tab holds nothing of a person's own,
 * and an older server keeps no chat.
 */
export function historyGreyed(practice: boolean, keeps: boolean): string | null {
  if (practice) return NONE_IN_PRACTICE
  return keeps ? null : KEEPS_NONE
}

/** The dialog's title, and the name of its row in a menu. */
export const CHAT_HISTORY = 'Chat history'
export const CHAT_HISTORY_ROW = `${CHAT_HISTORY}…`

/**
 * Under the title: how many chats are kept, where, and who else may come to read them. `folder` is the full path
 * the server gives; a server that names none keeps them where every server does.
 */
export function whereKept(most: number, folder: string): string {
  const where = folder || 'the workspace’s folder “.chats”'
  return `Your chats with the agent in this workspace: the last ${most}. They are kept in ${where}, and git does not take them. Where that folder is synced or shared, the chats go with it.`
}

/** The list's name, for a screen reader. */
export const LIST_NAME = 'Earlier chats'

/** The two groups of the list. */
export const THIS_DIAGRAM = 'This diagram'
export const otherDiagrams = (n: number): string => `Other diagrams (${n})`

/** The row of the other diagrams as a screen reader says it: whether it is open, and what Enter does. */
export function othersRowSays(n: number, open: boolean): string {
  return `${otherDiagrams(n)}, ${open ? 'open. Enter closes it.' : 'closed. Enter opens it.'}`
}

/** What stands in the list's place while there is no list, each state in plain words. */
export const LOOKING_FOR_SERVER = `Looking for the local ${NAME.display} server`
export const LOOKING_FOR_CHATS = 'Looking for your chats'
export const NO_CHATS_YET = 'No earlier chats yet. A chat is kept from the first message the agent took.'
export const NONE_OF_THIS_DIAGRAM = 'No earlier chats about this diagram yet.'
/** In the place of "This diagram" where the diagram on the stage is not in the workspace: whose chats the list holds. */
export const ONLY_IN_BROWSER = 'This diagram lives only in this browser: these are the chats about the workspace’s diagrams.'
/** In the reader's place, for a chat the list has and the server does not give to read. */
export const CHAT_NOT_READ = 'This chat cannot be read: it was deleted, it made room for a newer one, or its file is too large.'
export const GETTING_CHAT = 'Getting this chat'

const NOT_KEPT_NOW = 'Chats are not being kept right now.'

/** Above the rows, where the server says that it cannot keep chats now. `problem` is its own sentence. */
export function notBeingKept(problem: string): string {
  return `${NOT_KEPT_NOW} ${problem} They stay until the server stops.`
}

/** The same in the chat itself, in one line, for a person who has not opened the dialog: it says why. */
export const NOT_KEPT_SAYS_CHAT = `${NOT_KEPT_NOW} ${HISTORY} says why.`

/** A row's second line: when, how many questions, what answered; under "Other diagrams" the diagram's name first. */
export function rowFacts(when: string, questions: number, answeredBy: string, diagramName: string | null): string {
  const asked = questions === 1 ? '1 question' : `${questions} questions`
  return [...(diagramName ? [diagramName] : []), ...(when ? [when] : []), asked, ...(answeredBy ? [answeredBy] : [])].join(' · ')
}

/** At a row's end: the chat that is on the stage, and one an agent is working in. */
export const OPEN_NOW = 'open now'
export const WORKING = 'working'

/** Above the chat that is read, where it no longer begins with its first question: how many made room for the later ones. */
export function beginningNotKept(questions: number): string {
  return `The beginning of this chat is no longer kept: ${questions === 1 ? 'its first question' : `its first ${questions} questions`} made room for the later ones.`
}

/** In the box to read: who speaks, and what stands for the answer of a turn an agent is still on. */
export const YOU = 'You:'
export const STILL_WORKING = 'The agent is still working on this.'

/** The buttons under the chat in hand. */
export const GO_ON = 'Go on with this chat'
export const COPY = 'Copy the conversation'
export const DELETE = 'Delete this chat'
export const DELETE_IT = 'Delete it'
export const KEEP_IT = 'Keep it'

/** What a delete asks, in the buttons' place. `running`: an agent is working in the chat. */
export function deleteAsks(running: boolean): string {
  return running ? 'This chat will be gone for good, and the agent working in it is stopped.' : 'This chat will be gone for good.'
}

/** Under the buttons, where the server still has a chat after its delete. */
export const NOT_DELETED = 'This chat could not be deleted. It is still kept.'

/** At the dialog's foot: every chat of the workspace deleted at once, and what that asks in the foot's place. */
export const DELETE_ALL = 'Delete all chats…'
export function deleteAllAsks(n: number): string {
  return `Delete ${n === 1 ? 'the 1 chat' : `all ${n} chats`} of this workspace for good? An agent that is working is stopped.`
}
export const deleteAllOf = (n: number): string => (n === 1 ? DELETE_IT : `Delete all ${n}`)
export const keepAllOf = (n: number): string => (n === 1 ? KEEP_IT : 'Keep them')

/** The same after a delete of all, where the server still has some. */
export function notAllDeleted(n: number): string {
  return n === 1 ? '1 chat could not be deleted. It is still kept.' : `${n} chats could not be deleted. They are still kept.`
}

/** At the dialog's foot: what a delete does not reach. */
export const DELETE_REACH = `A delete removes what ${NAME.display} kept. Your agent may keep a record of its own: Claude Code does.`

/**
 * Why a kept chat cannot be gone on with, each said under the greyed button.
 */
export const IS_OPEN = 'This is the chat you have open.'
export const AGENT_IS_WORKING = 'The agent is working in the chat you have open. Stop it, or wait for it to finish.'
export const ofAnother = (diagramName: string): string => `This chat is about ${nameInMarksWhole(diagramName)}.`
export const ofOneGone = (diagramName: string): string => `This chat is about ${nameInMarksWhole(diagramName)}, which is no longer in the workspace. It can be read, copied and deleted.`
export const ofEarlierOne = (diagramName: string): string => `This chat is about an earlier diagram called ${nameInMarksWhole(diagramName)}: the one in the workspace now took its place. It can be read, copied and deleted.`

/** Beside the reason for a chat of another diagram: the one press that opens that diagram on this stage and goes on there. */
export const openAndGoOn = (diagramName: string): string => `Open ${nameInMarksWhole(diagramName)} and go on with this chat`

/** Under the buttons, where that press could not open the chat's diagram: the stage is as it was. */
export const notOpened = (diagramName: string): string => `${nameInMarksWhole(diagramName)} could not be opened from the workspace. This chat can be read and copied.`

const RETOLD = 'again, shortened, and sees the diagram as it is now.'

/**
 * What the agent will know of a chat a person went back to, said in the chat as a line of the app's own.
 * `remembers`: the agent in use holds the chat in a session of its own; otherwise it is told the last part again.
 * A message that then goes with another folder is told again as well, and the line of the folder says so.
 */
export function backInChat(agentName: string, remembers: boolean): string {
  return remembers ? `You are back in this chat. ${agentName} remembers it.` : `You are back in this chat. ${agentName} is told the last part of it ${RETOLD}`
}

/** The same for a chat that came back by itself when the page was loaded again, where the agent in use does not remember it. */
export function retoldAfterReload(agentName: string): string {
  return `${agentName} is told the last part of this chat ${RETOLD}`
}

/** At the dialog's foot, beside the keys that have no button: what the arrows and Esc do. */
export const CHOOSE = 'Choose a chat'
export const CLOSE = 'Close'

/** What stands for the agent's name where the server offers no agent. */
export const THE_AGENT = 'The agent'
