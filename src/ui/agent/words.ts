/**
 * Words the agent panel says in more than one place, and the ones worth testing.
 */
import { FILES_A_MESSAGE, fileNameOfPath } from '../../api/chatFiles'
import { PICTURE_BYTES, PICTURE_FILE_BYTES, PICTURE_PIXELS, PICTURES_A_MESSAGE } from '../../api/chatPictures.mjs'
import { showLines } from '../../api/fields'
import { oneLine } from '../../api/labelSaid'
import { sizeWords } from '../../files/words'
import type { Seems } from '../../fromFile/secrets'
import { fileNamed, seemsSecretSays } from '../../fromFile/words'
import { NAME } from '../../name.mjs'

/** The one command that starts the local server and opens the app from it. */
export const SERVE_COMMAND = `${NAME.npx} start`

/**
 * What the tab says where no server is behind the page; "Set up the agent" says it too. The command line's words:
 * one place. And what it says where a server is expected and the page stopped waiting for its answer.
 */
export { NO_SERVER, WAITING_FOR_SERVER, WAITING_SAYS, waitingHint } from '../../api/connect'

/** Things to ask when the chat is empty. Choosing one puts it in the message box. */
export const SUGGESTIONS = [
  'Explain this diagram',
  'Add a review agent between the pull request and the pipeline',
  'Show only the people and what they talk to',
  'Make every database a cylinder and colour the agents by how often they run',
  'Draw what happens inside the orchestrator',
]

/** "2.1.330" out of "2.1.330 (Claude Code)" or "kiro-cli 3.5.0"; the text as it is when it holds no number. */
function versionNumber(version: string): string {
  return /\d+(?:\.\d+)+/.exec(version)?.[0] ?? version.trim().slice(0, 24)
}

/**
 * The second line of a harness in the picker: "Installed, version 2.1.330, the default", "Not installed", and
 * for one that is installed but not ready to run, why ("Installed, version 3.5.0. Not signed in yet: …").
 */
export function harnessDescription(harness: { installed: boolean; version?: string; note?: string }, isDefault: boolean): string {
  const parts = [harness.installed ? 'Installed' : 'Not installed']
  if (harness.installed && harness.version?.trim()) parts.push(`version ${versionNumber(harness.version)}`)
  if (isDefault) parts.push('the default')
  const line = parts.join(', ')
  // How to get a missing harness is said where it matters, when it is chosen; what is wrong with one that is
  // there belongs here, before it is chosen.
  return harness.installed && harness.note ? `${line}. ${harness.note}` : line
}

/** What a select offers first, and what a turn gets that names nothing: the program answers as the person has set it up. */
export const AS_SET_UP = 'As it is set up'

/**
 * An effort's name inside a sentence: "high effort" out of "High", "extra high effort" out of "Extra high". A
 * name that is an abbreviation keeps its capitals ("XL effort").
 */
export function effortWords(name: string): string {
  const first = name.slice(0, 1)
  const abbreviation = name.length > 1 && name.slice(0, 2) === name.slice(0, 2).toUpperCase() && /[A-Z]/.test(name.slice(1, 2))
  return `${abbreviation ? name : first.toLowerCase() + name.slice(1)} effort`
}

/**
 * What answers, in words a person reads at a glance: "Claude Code · Opus · high effort", "Claude Code · Opus",
 * "Claude Code · high effort", and "Claude Code, as it is set up" when neither a model nor an effort is chosen.
 * The names are the ones the selects show.
 */
export function answeredBy(agent: string, model: string | null, effort: string | null): string {
  if (!model && !effort) return `${agent}, as it is set up`
  return [agent, ...(model ? [model] : []), ...(effort ? [effortWords(effort)] : [])].join(' · ')
}

/**
 * What the header says in place of who will answer, for an agent that cannot answer as things stand (it is not
 * on this computer, or nobody is signed in to it). Why, and what to do about it, is said once, in the sentence
 * that has the way out: the notice above the message box, or the note under these words; where commands are
 * left to run for the agent, a button after these words opens them in Settings (`SET_IT_UP`).
 */
export function cannotAnswerWords(agent: string): string {
  return `${agent} cannot answer yet`
}

/** The button that ends those words where the server lists commands that are left to run for the agent. */
export const SET_IT_UP = 'Set it up…'

/** Where that button leads, for a resting pointer and a screen reader. */
export const SET_IT_UP_DOES = 'Opens Settings at Connections: the commands to run in a terminal, each with a button that copies it.'

/**
 * The quiet line of an empty chat while the agent in use cannot answer: that it cannot, in the header's words,
 * and where another agent is chosen. An agent that can answer has no such line: the three selects of the header
 * say who answers.
 */
export function cannotAnswerLine(agent: string): string {
  return `${cannotAnswerWords(agent)}. Change the agent above.`
}

/* ------------------------------------------------------------ the folder the agent works in */

/** The word in front of the header's field for the folder, and the field's name for a screen reader. */
export const FOLDER = 'Folder'
export const FOLDER_FIELD = 'Folder the agent works in'
/** The name of the button beside the field, for a screen reader and a resting pointer. */
export const CHOOSE_A_FOLDER = 'Choose a folder…'
/** What the app says where the button's press brings no folder dialog of the computer's own: the keyboard is then in the field. */
export const NO_FOLDER_DIALOG = `This computer has no folder dialog that ${NAME.display} can open. Type or paste the folder's whole path, or take one chosen before.`
/** What a second press on the button says while its dialog is open: the dialog may stand behind the browser's window. */
export const FOLDER_DIALOG_IS_OPEN = 'The folder dialog is open on this computer. Look for it among your windows.'
/** What the app says where another diagram was opened while the dialog stood open. */
export const FOLDER_FOR_ANOTHER_DIAGRAM = 'You chose a folder while another diagram was open, and nothing was set. Choose it again for this diagram.'
/** The word of the button at the row's right end. A press writes the request for a new diagram of the folder's architecture (src/api/describeRepo.ts) into the message box. */
export const DESCRIBE_REPO = 'Describe repo'
/** What a resting pointer is told on that button: with a path in the field, and with none, where a press asks for the folder first. */
export const describeRepoDoes = (folderNamed: boolean): string =>
  folderNamed ? "Writes the request into the message box: a new diagram of this folder's architecture. Enter sends it." : "Asks for the repo's folder, then writes the request into the message box."
/** The name of the list that hangs under the field: the folders chosen before, the newest first. */
export const RECENT_FOLDERS = 'Recent folders'
/** The field's description, there the whole time, and what a resting pointer is told on the empty row. */
export const FOLDER_DESCRIPTION =
  `The agent is started in this folder, on the computer that runs ${NAME.display}, and may read the files in it. What it reads is sent to its provider. Write the whole path: /Users/you/code/project or ~/code/project. Empty: the agent sees the diagram and no files.`

/**
 * What a resting pointer is told on the row when a folder is set: the text, whole, and what the next message
 * does with it; of a text the server has just refused, that it was not taken, and nothing of starting.
 */
export function folderSetWords(folder: string, refused: boolean): string {
  if (refused) return `${folder}. The server did not take your last message with this folder: its sentence under the message says why. Nothing is started in it until a message is taken.`
  return `${folder}. With your next message the agent is started in this folder, if it is there, and may read the files in it. What it reads is sent to its provider.`
}

/**
 * The note in the header while a folder is set and the server has said nothing of it yet: what leaves the
 * computer, said before the first message. It says what the next message ASKS for and nothing of the folder as
 * a fact: the server checks it when the message comes. It names no tool, so that it is true of every agent;
 * what one agent is given is that agent's own sentence, from the server.
 */
export function folderNoteWords(folder: string): string {
  return `Your next message asks to start the agent in ${folder}, if it is there and may be used. What it reads there is sent to its provider, as your messages are, and may be quoted in its answers, kept with this chat.`
}

/** The note as the one line of a low tab: who is sent what, before anything else. It says nothing that the note does not say. */
export function folderNoteLine(folder: string): string {
  return `The agent's provider gets what the agent reads in ${folder}.`
}

/** The most of a path that the note and the app's own line show: a longer one is cut in its middle, where a path says least. */
const MOST_OF_A_PATH = 40

/** A path as the chat shows it to the eyes: whole, or its beginning and its end with what is between them left out. The field has it whole. */
export function folderInBrief(folder: string): string {
  if (folder.length <= MOST_OF_A_PATH) return folder
  const head = Math.ceil((MOST_OF_A_PATH - 1) / 2)
  return `${folder.slice(0, head)}…${folder.slice(folder.length - (MOST_OF_A_PATH - 1 - head))}`
}

/**
 * The app's own line above a message that the server took with another folder than the chat's last, or with a
 * folder where the page does not know the last (a chat's first message, and the first after a reload or in a chat
 * taken up from History), where the agent is not told the chat again.
 * Whoever says it hands it the path as the line is to show it: cut in its middle for the eyes (`folderInBrief`), or whole.
 */
export function worksIn(folder: string): string {
  return `From this message on the agent works in ${folder}.`
}

/**
 * The same where the agent is told the last part of the chat again. The server says which of the two holds at
 * the start of the turn; where it says nothing, the agent is taken to be told again after a folder that the page knows.
 */
export function worksInAnother(folder: string): string {
  return `${worksIn(folder)} It is told the last part of this chat again.`
}

/** The same above a message taken with no folder after one with a folder. */
export const WORKS_IN_NONE = 'From this message on the agent works in no folder of yours. It is told the last part of this chat again.'

/** What a screen reader hears when a text is handed over as the folder: nothing is said of it as a fact before the server took a message with it. */
export function folderChosen(folder: string): string {
  return `Folder for this diagram: ${folder}. It is checked when you send a message.`
}

/** What it hears when the field is emptied. */
export const NO_FOLDER_CHOSEN = 'No folder for this diagram: the agent sees the diagram and no files.'

/** The row of the chat's menu that goes to the field. */
export const FOLDER_ROW = 'Folder the agent works in…'

/** What the command that goes to the field says where the header has no such field, and in a chat about a tutorial. */
export const NO_FOLDER_HERE = 'This server starts the agent in no folder of yours: it is an older server, or one that other computers can reach.'
export const NO_FOLDER_IN_TUTORIAL = 'A chat about a tutorial works in no folder.'

/** The empty chat's second sentence, where the server starts an agent in a folder. */
export const NAME_A_FOLDER = 'It reads a folder you name.'

/* ------------------------------------------------------------ pictures that go with a message */

/** The strip of waiting pictures above the message box, for a screen reader. */
export const PICTURES_WAIT = 'Pictures to go with your next message'

/** A waiting picture, by its place among them. */
export const waitingName = (n: number, of: number): string => `Picture ${n} of ${of} for your next message`

/** A count of px as a person reads it: a comma at the thousands. */
const px = (count: number): string => count.toLocaleString('en-US')

/**
 * What a resting pointer is told on a waiting picture: what the page made of it, and where it goes with the
 * next message. `agent`: the name of the agent in use; null where there is none.
 */
export function waitingTitle(n: number, of: number, made: { width: number; height: number; bytes: number; from?: { width: number; height: number } }, agent: string | null): string {
  const smaller = made.from ? `, made smaller from ${px(made.from.width)} x ${px(made.from.height)}` : ''
  return `Picture ${n} of ${of}: ${px(made.width)} x ${px(made.height)} px, ${sizeWords(made.bytes)}${smaller}. With your next message it goes to ${agent ?? 'the agent'} and to the service that runs its model.`
}

/** The x beside a waiting picture. */
export const removePicture = (n: number): string => `Remove picture ${n}`
/**
 * The small button beside a waiting picture that came from a file, which may open the computer's folder dialog as
 * "${CHOOSE_A_FOLDER}" does; and its name for a screen reader, which tells two such buttons apart by their files.
 */
export const USE_ITS_PATH = `Use its path${CHOOSE_A_FOLDER.slice(-1)}`
export const useItsPathOf = (name: string): string => `${USE_ITS_PATH} ${fileNamed(name)}`
/** What a resting pointer and a screen reader are told on it. `folder`: whether the chat has one; with none the press asks for it, and the chosen folder is the one the agent works in. */
export const asFileNotPicture = (name: string, folder: boolean): string =>
  `Send ${fileNamed(name)} as a file, not as a picture: the agent opens ${folder ? 'the file itself' : 'it in the folder you choose and then works in that folder'}.`

/**
 * Under the box while pictures wait and the box holds no word: a picture alone is no message. Shorter than the
 * line's usual sentence, whose room the line keeps (./Composer.tsx): it takes no line more, so a paste moves nothing.
 */
export const sayWhatToDo = (count: number): string => `Say what to do with the ${count === 1 ? 'picture' : 'pictures'}.`

/** Under the box while the door reads what was pasted. */
export const readingPictures = (count: number): string => `Reading the ${count === 1 ? 'picture' : 'pictures'}…`

/** A picture that is over the bound even made smaller. (One the door could not read at all says the Explain dialog's sentence.) */
export const PICTURE_TOO_LARGE = `That picture is over ${sizeWords(PICTURE_BYTES)} even made smaller, so it was not added. Crop it and paste again.`

/** A picture the door was not asked to read: of more pixels than a page draws, or a file of more bytes than it reads for a message. */
export const PICTURE_TOO_HEAVY = `That picture is too large to read here (over ${PICTURE_PIXELS / 1_000_000} million pixels, or a file of over ${sizeWords(PICTURE_FILE_BYTES)}), so it was not added. Crop it, or save it smaller, and paste again.`

/** A paste that brought more pictures than a message has room for. */
export const tooManyPictures = (left: number): string => `A message takes ${PICTURES_A_MESSAGE} pictures: ${left === 1 ? '1 more was' : `${left} more were`} not added.`

/** A paste that carries neither a file nor words. */
export const NOTHING_TO_PASTE = 'Nothing this page can read is on the clipboard. A screenshot copied to the clipboard always works.'

/** A paste of a picture where the server says no word of pictures, and in a chat about a tutorial. */
export const NO_PICTURES_HERE = 'This server does not take pictures: it is older than this page. Stop the server and start it again.'
export const NO_PICTURES_IN_TUTORIAL = 'A chat about a tutorial takes no pictures.'

/** Under the box, beside that refusal, while pictures wait for a server that takes none: the way out that is the person's own at the page. */
export const takeOffToSend = (count: number): string =>
  count === 1 ? 'To send your words without it, take the picture off (its x).' : 'To send your words without them, take the pictures off (the x on each).'

/** What a screen reader hears as pictures come and go: heard, not seen. */
export const picturesAdded = (count: number): string => `${count === 1 ? '1 picture' : `${count} pictures`} added to your next message.`
export const pictureRemoved = (n: number): string => `Picture ${n} removed.`

/** A picture of a message, by its place among them. */
export const sentName = (n: number, of: number): string => `Picture ${n} of ${of}`

/** What the large viewer is told a picture shows. No count: the viewer says which of how many it is itself. */
export const PICTURE_OF_MESSAGE = 'Picture of your message'
export const PICTURE_TO_SEND = 'Picture for your next message'

/**
 * What the viewer is told of a message's picture where not every picture of that message is shown here: the
 * viewer's own count is then of those it shows, so the picture says its place in the message, as its square does.
 */
export const sentLargeName = (n: number, of: number): string => `${sentName(n, of)} of your message`

/** Under a message's pictures, where the server has some of them no more. */
export const picturesGone = (count: number): string => (count === 1 ? '1 picture of this message is no longer here.' : `${count} pictures of this message are no longer here.`)

/** Under a message's pictures, where some are here and this page does not show them: the server has them, and the agent is shown them. */
export const picturesNotShown = (count: number): string =>
  count === 1
    ? '1 picture of this message is not shown here: it is too large, or the browser cannot read it.'
    : `${count} pictures of this message are not shown here: they are too large, or the browser cannot read them.`

/** Where "Try again" or "Ask again" would stand, under a message whose pictures this page does not hold. */
export const pasteToAskAgain = (count: number): string => `To ask this again, paste the ${count === 1 ? 'picture' : 'pictures'} again.`

/** A message's words where they are read as text alone (a copied conversation, the history's box to read): how many pictures came with them first. */
export const withPictures = (count: number, words: string): string => `[${count === 1 ? '1 picture' : `${count} pictures`}] ${words}`

/** What the tab says while it saves a drawing of the browser to the workspace: by itself as its chat opens, or at the button of the state that stands where it does not. */
export const SAVING_TO_WORKSPACE = 'Saving this diagram to the workspace'

/**
 * What the app says when the chat has saved its drawing to the workspace, as a toast and to a screen reader
 * alike: the name the server gave it there (with a number, where the name was taken), and that it is a copy
 * where it was an example nobody had changed.
 */
export const savedToWorkspace = (id: string, example: boolean): string => `Saved to the workspace as “${id}”${example ? ': your copy of the example' : ''}.`

/**
 * What the app says when the save that a chat needs has failed, as a toast of the error's tone and to a screen
 * reader alike: that the chat has not started, then the reason, which the state goes on showing under its button.
 * By its first sentence that toast is known again, and taken down once a save has come through (./agent.ts).
 */
/**
 * Files of the chat's folder that go with the next message (./files.ts, ./FilesAbove.tsx; docs/agent.md, "The
 * folder the agent works in"). The row of the chat's menu, which is the title of the command as well.
 */
export const ADD_FILES_ROW = 'Add files to the message…'
/** What the command says of itself in the list of commands. */
export const ADD_FILES_HINT = 'Pick files for your next message'

/** What the frame says while files are held over the tab, by how many the browser says they are (it may say none before they are let go). */
export function dropToAdd(count: number): string {
  if (count === 1) return 'Drop to add this file to your message'
  return count > 1 ? `Drop to add ${count} files to your message` : 'Drop to add to your message'
}

/** What the command says where the chat takes no files, and opens nothing. */
export const NO_FILES_HERE = 'This server takes no files with a message: it is an older server, or one that other computers can reach.'
export const NO_FILES_IN_TUTORIAL = 'A chat about a tutorial takes no files.'
export const NO_CHAT_FOR_FILES = 'Files go with a message about a diagram of the workspace. The Agent tab says what is missing.'
export const noFolderForAgent = (agentName: string): string => `${agentName} works in no folder, so a message to it takes no files. Choose another agent.`
/** With no folder in the field: said as the keyboard goes there. */
export const FOLDER_FIRST = 'First choose the folder your files are in: type or paste it here.'

/** The name of the list of files above the message box. */
export const FILES_WAIT = 'Files to go with your next message'
/** The x of a waiting file: its name stands in the marks of the app, as in every sentence about a file. */
export const removeFile = (name: string): string => `Remove ${fileNamed(name)}`
/** What a screen reader is told of a waiting file after its name: where it lies. */
export const fileLiesAt = (path: string): string => `at ${path}`
/** What a screen reader hears of the files of a sent message, before its words: each name in the marks of the app. */
export const wentWithFiles = (names: readonly string[]): string => `With the ${names.length === 1 ? 'file' : 'files'} ${names.map(fileNamed).join(', ')}: `
/** Under the box while files wait and the box holds no word: files alone are no message. */
export const sayWhatToDoWithFiles = (files: number, pictures: number): string =>
  pictures > 0 ? 'Say what to do with the files and pictures.' : `Say what to do with the ${files === 1 ? 'file' : 'files'}.`
/** Above the box while the server looks for the chosen files: the waiting line. */
export const LOOKING_FOR_FILES = 'Looking for the files in the folder…'
/** The x of the waiting line: it gives the search up. */
export const STOP_LOOKING = 'Stop looking for the files'
/** Under the box meanwhile: the key that does what the x does. */
export const ESC_STOPS_LOOKING = 'Esc stops looking for the files.'
/** What a screen reader hears as a search is given up. */
export const STOPPED_LOOKING = 'Stopped looking for the files.'
/** What a screen reader hears as files come and go: heard, not seen. */
export const filesAdded = (count: number): string => `${count === 1 ? '1 file' : `${count} files`} added to your next message.`
export const fileRemoved = (name: string): string => `${fileNamed(name)} removed.`

/** The first of some files by its name, and how many more there are. */
const firstAndMore = (names: readonly string[]): string => (names.length === 1 ? fileNamed(names[0]) : `${fileNamed(names[0])} and ${names.length - 1} more`)
const isOrAre = (names: readonly string[], one: string, several: string): string => (names.length === 1 ? one : several)
/** What the line of files that wait for their folder ends with: the way to add them. */
const chooseTheFolder = (names: readonly string[]): string => `Choose the folder ${isOrAre(names, 'it is', 'they are')} in.`
/** Above the box, beside the button that chooses their folder: files that the server did not find in the whole folder of the chat. */
export const notInFolder = (names: readonly string[]): string => `${firstAndMore(names)} ${isOrAre(names, 'is', 'are')} not in the folder of this chat. ${chooseTheFolder(names)}`
/** The most of a sentence of the server that the chat shows or says, in UTF-16 units. */
const MOST_OF_A_SERVER_SENTENCE = 400
/**
 * A sentence that the server sends back with a message, as the chat shows and says it. It is the words of a
 * stranger: on one line, its first 400 units and an ellipsis where it is longer, every mark that no person sees
 * written out by its number, as a label of a drawing is said.
 */
export const serverSaid = (sentence: string): string => showLines(oneLine(sentence, MOST_OF_A_SERVER_SENTENCE))
/**
 * Above the box, where the server did not take a message because one of its files is not in the folder of the
 * chat: the server's sentence, as `serverSaid` gives it. The server says a long path by its first letters and an ellipsis,
 * and the name of the file is then gone: where one file that was sent has a path that begins so, it is named
 * after the sentence. Where more than one begins so, which of them the server meant is not known here, and the
 * sentence stands alone. `came` is the sentence as the server sent it: the server says a path on one line, each
 * run of blanks as one, so the paths that were sent are compared in that spelling, and with the sentence as it
 * came, before a mark in it is written out.
 */
export function outsideFolderSays(came: string, sent: readonly string[]): string {
  const sentence = serverSaid(came)
  const cut = /^"(.+)…" /u.exec(came)
  const meant = cut === null ? [] : sent.filter((path) => oneLine(path, Number.POSITIVE_INFINITY).startsWith(cut[1]))
  return meant.length !== 1 ? sentence : `${sentence} The file is ${fileNamed(fileNameOfPath(meant[0]))}.`
}
/** There: files that were not found in the part of the folder that the server looked through. */
export const notInSearched = (names: readonly string[]): string => `${firstAndMore(names)} ${isOrAre(names, 'was', 'were')} not found in what the server could search of the folder. ${chooseTheFolder(names)}`
/** There: files that no folder was looked through for yet. */
export const chooseFolderOf = (names: readonly string[]): string => `Choose the folder ${firstAndMore(names)} ${isOrAre(names, 'is', 'are')} in.`
/** The button of that line, which opens the computer's folder dialog as "${CHOOSE_A_FOLDER}" does, and what a resting pointer and a screen reader are told on it. */
export const chooseTheirFolder = (files: number): string => `Choose ${files === 1 ? 'its' : 'their'} folder${CHOOSE_A_FOLDER.slice(-1)}`
export const CHAT_WORKS_THERE = 'The chat then works in the folder you choose.'
/** What a resting pointer and a screen reader are told of a file that waits, where a file with a place says where it lies. */
export const WAITS_FOR_FOLDER = 'waits for its folder'
/** Under the box while files wait for their folder: no message goes without them, and these are the two ways out. */
export const folderFirstOrOff = (files: number): string => `Choose the folder first, or take the ${files === 1 ? 'file off (its x)' : 'files off (the x on each)'}.`
/**
 * Above the box: a file whose name reads as one that holds a secret is not added. The sentence begins as the one
 * for a file that is drawn from (src/fromFile/words.ts) and ends with what is true here: the file was read by nobody.
 */
export const secretByName = (name: string, seems: Seems): string => {
  const said = seemsSecretSays(name, seems, '')
  return `${said.slice(0, said.lastIndexOf('. Nothing was sent'))}, so it was not added to the message.`
}
/** Above the box: what found no room. */
export const tooManyFiles = (left: number): string => `A message takes ${FILES_A_MESSAGE} files: ${left === 1 ? '1 more was' : `${left} more were`} not added.`
/** Above the box: a server from before the search, and a search that got no answer. */
export const NO_FILE_SEARCH = 'This server cannot look for files: it is older than this page. Stop the server and start it again.'
export const FILES_NOT_LOOKED_FOR = 'The server did not answer about the files. Add them again.'
/** Above the box at "Try again" or "Ask again" under a message that went with files: the field holds no folder for them. */
export const FILES_WENT_NEED_FOLDER = 'This message went with files. Choose the folder they are in, then try again.'
/** Above the box at such a press in a chat that came back after the page was loaded again: its messages show the names of their files, and the page holds no path. */
export const FILES_NOT_HELD = 'This page no longer holds the files of this message. Add them and send it again.'
/** Above the box at Enter: the files wait for a folder that the field no longer holds. */
export const FILES_NEED_FOLDER = 'These files need a folder. Choose the folder they are in, or take them off (the x on each).'

export const CHAT_COULD_NOT_START = 'The chat could not start on this diagram.'
export const chatCouldNotStart = (why: string): string => `${CHAT_COULD_NOT_START} ${why}`

/** Where the reference for the agent chat is read: the local server hands out docs/agent.md as text. */
export const AGENT_DOCS = '/api/agent/docs'
