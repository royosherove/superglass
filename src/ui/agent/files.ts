import { FILES_A_MESSAGE, fileNameOfPath } from '../../api/chatFiles'
import { pickFiles } from '../../commands/images'
import { FOLDER } from '../../drop/words'
import { seemsSecret } from '../../fromFile/secrets'
import { AgentApiError, agentApi } from '../../remote/agent'
import type { FilePlace, FilePlacesAnswer, FileToFind } from '../../remote/agent'
import { useUI } from '../../store/uiStore'
import { agentTabForward, focusAgentChat, goToAgentFolder } from './actions'
import { agent } from './agent'
import { folderInUse, harnessInUse, TUTORIAL_CHAT } from './store'
import type { Agent, AgentState } from './store'
import { FILES_NOT_LOOKED_FOR, FOLDER_FIRST, NO_CHAT_FOR_FILES, NO_FILE_SEARCH, NO_FILES_HERE, NO_FILES_IN_TUTORIAL, noFolderForAgent, notInFolder, notInSearched, secretByName, tooManyFiles } from './words'

/**
 * "Add files to the message" (the chat's menu and the command; docs/agent.md, "The folder the agent works in"):
 * the browser's own file chooser, then the server's search for each chosen file in the folder of the chat. Files
 * that are let go on the tab (./filesHeld.ts) go the same road from where the chooser hands its files over. A file
 * that is found waits above the message box as a path; the agent reads it itself. Of a chosen file this page
 * reads its name, its size and the time of its last change, and never a byte of what it holds. A file whose NAME
 * reads as one that holds a secret (a key file, a file of settings for a program) is not added, and not looked
 * for. A search can be given up before the server answers (the x of the waiting line, Esc in the message box):
 * its answer then lays nothing. Nothing here throws.
 */

/** The parts of the asking that a test replaces. */
export interface FilesAsking {
  /** Opens the browser's file chooser, and settles with what was chosen (nothing where it was closed). */
  choose: () => Promise<File[]>
  /** Asks the server where each file lies under the folder. */
  find: (folder: string, files: readonly FileToFind[], harness?: string) => Promise<FilePlacesAnswer>
  /** The chat's store as it stands. */
  state: () => AgentState
  /** The store's own doings: which chat is on the stage, the files it lays there, the search it counts. */
  chat: Pick<Agent, 'chatKey' | 'layFiles' | 'lookForFiles'>
  /** The app says a sentence. */
  say: (words: string) => void
  /** The keyboard goes to the folder's field. */
  goToField: () => void
  /** The keyboard goes to the message box: what is typed next says what to do with the files. */
  toBox: () => void
}

/** The app's own parts, read at the press: a test of a command that stands in for the chat's actions never asks for them. */
const own = (): FilesAsking => ({
  choose: () => pickFiles(''),
  find: (folder, files, harness) => agentApi.filePlaces(folder, files, harness),
  state: () => agent.store.getState(),
  chat: agent,
  say: (words) => useUI.getState().toast(words),
  goToField: goToAgentFolder,
  toBox: focusAgentChat,
})

/** Why the chat on the stage takes no files, in one sentence; null where it takes them. */
export function whyNoFiles(state: AgentState, chat: string | null): string | null {
  if (chat === TUTORIAL_CHAT) return NO_FILES_IN_TUTORIAL
  if (chat === null || state.service !== 'ready') return NO_CHAT_FOR_FILES
  if (!state.takesFiles || !state.takesFolders) return NO_FILES_HERE
  const inUse = harnessInUse(state)
  return inUse?.inFolder === false ? noFolderForAgent(inUse.name) : null
}

/**
 * The chosen files without those whose name reads as a secret's, and the sentence about the first of those. The
 * name alone is asked (the table of names of src/fromFile/secrets.ts): the text handed over is empty.
 */
export function withoutSecrets(chosen: readonly File[]): { files: File[]; said: string | null } {
  const named = chosen.map((file) => ({ file, seems: seemsSecret(file.name, '') }))
  const first = named.find((one) => one.seems !== null)
  return { files: named.flatMap((one) => (one.seems === null ? [one.file] : [])), said: first?.seems ? secretByName(first.file.name, first.seems) : null }
}

/** The whole path of a file: the folder that was searched and the place the server answered, with one slash between. */
export function pathIn(folder: string, place: string): string {
  return folder.endsWith('/') ? `${folder}${place}` : `${folder}/${place}`
}

/** Whether a place that the server answered is the file that was asked there: its last name is the asked name, both spelled as the server's search compares them. */
function isTheFile(folder: string, place: string, asked: FileToFind | undefined): boolean {
  return asked !== undefined && fileNameOfPath(pathIn(folder, place)).normalize('NFC') === asked.name.normalize('NFC')
}

/**
 * What a search came to: the paths of the files that were found, in the order chosen, and the one sentence that
 * is due. A file that is not in the folder is said before one that the server could not look for everywhere,
 * and that before what found no room (`over`). A place that is not the file that was asked there (another file,
 * a folder, a dot) is no place: its file counts as one that was not found where the server looked.
 */
export function found(folder: string, asked: readonly FileToFind[], answered: readonly FilePlace[], over: number): { paths: string[]; said: string | null } {
  const places = answered.map((one, at): FilePlace => (one.place === null || isTheFile(folder, one.place, asked[at]) ? one : { place: null, whole: false }))
  const paths = places.flatMap((one) => (one.place === null ? [] : [pathIn(folder, one.place)]))
  const names = (whole: boolean): string[] => asked.filter((_, at) => places[at]?.place === null && places[at].whole === whole).map((file) => file.name)
  const [missing, unsearched] = [names(true), names(false)]
  if (missing.length > 0) return { paths, said: notInFolder(missing) }
  if (unsearched.length > 0) return { paths, said: notInSearched(unsearched) }
  return { paths, said: over > 0 ? tooManyFiles(over) : null }
}

/**
 * Asks for files and lays those that the server finds above the message box of the chat on the stage. Where the
 * chat takes no files the app says why and nothing opens; with no folder in the field it says to choose one, and
 * the keyboard goes to the field. The files are for the chat that was on the stage at the press, and their paths
 * begin with the folder that the search was asked with.
 */
export async function addFilesToMessage({ choose, find, state, chat, say, goToField, toBox }: FilesAsking = own()): Promise<void> {
  const key = chat.chatKey()
  const why = whyNoFiles(state(), key)
  if (key === null || why !== null) return say(why ?? NO_CHAT_FOR_FILES)
  const folder = folderInUse(state(), key)
  if (folder === null) {
    say(FOLDER_FIRST)
    return goToField()
  }
  const harness = harnessInUse(state())?.id
  const picked = await choose()
  if (picked.length === 0) return
  const { files: chosen, said: secret } = withoutSecrets(picked)
  // No more is asked for than the message still has room for: the server refuses a longer list whole.
  const room = Math.max(0, FILES_A_MESSAGE - (state().files[key]?.length ?? 0))
  const asked = chosen.slice(0, room).map((file) => ({ name: file.name, size: file.size, modified: file.lastModified }))
  const over = chosen.length - asked.length
  if (asked.length === 0) {
    chat.layFiles(key, [], secret ?? tooManyFiles(over))
    return toBox()
  }
  const ended = chat.lookForFiles(key)
  let outcome: { paths: string[]; said: string | null }
  try {
    const answer = await find(folder, asked, harness)
    const { paths, said } = answer.search === 'none' ? { paths: [], said: NO_FILE_SEARCH } : found(folder, asked, answer.files, over)
    // One sentence: a refused name is said before a file that was not found.
    outcome = { paths, said: answer.search === 'none' ? said : (secret ?? said) }
  } catch (error) {
    // A refusal is the server's own sentence, to the letter.
    outcome = { paths: [], said: error instanceof AgentApiError ? error.message : FILES_NOT_LOOKED_FOR }
  }
  // A search that was given up meanwhile lays nothing and moves nothing: the keyboard is where the person has it.
  if (!ended()) return
  chat.layFiles(key, outcome.paths, outcome.said)
  toBox()
}

/**
 * Files that were let go on the Agent tab go the road of chosen ones, handed over where the chooser hands its
 * own: every check before and after it is the same line. A folder among them is no file: it is said once, and
 * the files beside it are taken.
 */
export function addFilesLetGo({ files, folders }: { files: File[]; folders: number }, asking: FilesAsking = own()): Promise<void> {
  if (folders > 0) asking.say(FOLDER)
  return addFilesToMessage({ ...asking, choose: () => Promise.resolve(files) })
}

/** What the command and the row of the chat's menu run: the Agent tab comes forward, then the asking. */
export function addFilesFromChooser(): void {
  agentTabForward()
  void addFilesToMessage()
}
