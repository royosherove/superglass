import { FILES_A_MESSAGE, fileNameOfPath } from '../../api/chatFiles'
import { pickFiles } from '../../commands/images'
import { FOLDER } from '../../drop/words'
import { seemsSecret } from '../../fromFile/secrets'
import { AgentApiError, agentApi } from '../../remote/agent'
import type { FilePlace, FilePlacesAnswer, FileToFind } from '../../remote/agent'
import { useUI } from '../../store/uiStore'
import { agentTabForward, focusAgentChat, goToAgentFolder } from './actions'
import { agent } from './agent'
import { folderFromDialog, sayDialogIsOpen } from './folderDialog'
import type { DialogAsking } from './folderDialog'
import { folderInUse, harnessInUse, sameFile, TUTORIAL_CHAT } from './store'
import type { Agent, AgentState, FilesSaid, WaitingFile } from './store'
import { chooseFolderOf, FILES_NOT_LOOKED_FOR, FOLDER_FIRST, NO_CHAT_FOR_FILES, NO_FILE_SEARCH, NO_FILES_HERE, NO_FILES_IN_TUTORIAL, noFolderForAgent, notInFolder, notInSearched, secretByName, serverSaid } from './words'

/**
 * "Add files to the message" (the chat's menu and the command; docs/agent.md, "The folder the agent works in"):
 * the browser's own file chooser, then the server's search for each chosen file in the folder of the chat. Files
 * that are let go on the tab (./filesHeld.ts) go the same road from where the chooser hands its files over. A file
 * that is found waits above the message box as a path; the agent reads it itself. A file that has no place
 * (no folder stands in the field, or the folder does not hold it) waits there for its folder: it is looked for
 * again whenever the chat gets another folder, and by the button that chooses one. A picture that has no place
 * does not wait: it is handed to the chat as a pasted picture is, with what the search asks of its file beside
 * it, and "Use its path…" beside it sends that file in its place once the folder holds it (`sendAsFile`). Of a chosen file this page reads its name, its
 * size and the time of its last change, and here never a byte of what it holds: a picture that is handed over is
 * read where pasted pictures are (the store's `addPictures`). A file whose NAME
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
  /** Hears every change of the store, until what it answers is called. */
  hear: (heard: (now: AgentState, was: AgentState) => void) => () => void
  /** The store's own doings: which chat is on the stage, the files it lays there, the search it counts, the folder it takes, the pictures it is handed and the one it takes off. */
  chat: Pick<Agent, 'chatKey' | 'layFiles' | 'layWaiting' | 'lookForFiles' | 'chooseFolder' | 'addPictures' | 'removePicture'>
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
  hear: (heard) => agent.store.subscribe(heard),
  chat: agent,
  say: (words) => useUI.getState().toast(words),
  // Asked when it is called, not when this file is loaded: a row that stands in for the actions need not name it.
  goToField: () => goToAgentFolder(),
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

/** What the search asks of a file: its name, its size and the time of its last change. */
const toFind = (file: File): FileToFind => ({ name: file.name, size: file.size, modified: file.lastModified })

/** Whether a file says that it is a picture. One that says no type is none here: let go from a folder, it is far more often a text. */
const saysPicture = (file: File): boolean => file.type.startsWith('image/')

/** The whole path of a file: the folder that was searched and the place the server answered, with one slash between. */
export function pathIn(folder: string, place: string): string {
  return folder.endsWith('/') ? `${folder}${place}` : `${folder}/${place}`
}

/** Whether a place that the server answered is the file that was asked there: its last name is the asked name, both spelled as the server's search compares them. */
function isTheFile(folder: string, place: string, asked: FileToFind | undefined): boolean {
  return asked !== undefined && fileNameOfPath(pathIn(folder, place)).normalize('NFC') === asked.name.normalize('NFC')
}

/**
 * What a search came to: the paths of the files that were found, in the order chosen, and the files that have no
 * place and wait, each with whether the whole folder was looked through for it. A place that is not the file
 * that was asked there (another file, a folder, a dot) is no place: its file counts as one that was not found
 * where the server looked.
 */
export function found(folder: string, asked: readonly FileToFind[], answered: readonly FilePlace[]): { paths: string[]; waits: WaitingFile[] } {
  const places = answered.map((one, at): FilePlace => (one.place === null || isTheFile(folder, one.place, asked[at]) ? one : { place: null, whole: false }))
  const paths = places.flatMap((one) => (one.place === null ? [] : [pathIn(folder, one.place)]))
  return { paths, waits: places.flatMap((one, at) => (one.place === null ? [{ ...asked[at], whole: one.whole }] : [])) }
}

/**
 * The one line above the box about the files that wait for their folder. With a folder in the field, a file that
 * the whole folder does not hold is named before one that the server could not look for everywhere; with none,
 * and for files that were not looked for in it, the line asks for the folder.
 */
export function lineOfWaiting(waiting: readonly WaitingFile[], folder: string | null): string {
  const names = (whole: boolean): string[] => waiting.filter((file) => file.whole === whole).map((file) => file.name)
  const [missing, unsearched] = [names(true), names(false)]
  if (folder === null || missing.length + unsearched.length === 0) return chooseFolderOf(waiting.map((file) => file.name))
  return missing.length > 0 ? notInFolder(missing) : notInSearched(unsearched)
}

/**
 * The files of one asking that have no place (`without`, of `asked`). A picture among the files in hand goes as
 * the picture: it is handed to the chat as a pasted one is, with every check, bound and sentence of that road,
 * where its chat is still on the stage. Every other file waits for its folder, in place of what waited of it
 * before; those that find no room are counted with what the step left out before them (`said`).
 */
function keepWithoutPlace(key: string, asked: readonly FileToFind[], without: readonly WaitingFile[], inHand: readonly File[], { state, chat }: FilesAsking, said: FilesSaid): void {
  const [looked, placeless] = [new Set(asked.map(sameFile)), new Set(without.map(sameFile))]
  const pictures = chat.chatKey() === key ? inHand.filter((file) => saysPicture(file) && placeless.has(sameFile(toFind(file)))) : []
  const shown = new Set(pictures.map((file) => sameFile(toFind(file))))
  chat.layWaiting(key, [...(state().waitingFiles[key] ?? []).filter((file) => !looked.has(sameFile(file))), ...without.filter((file) => !shown.has(sameFile(file)))], said)
  if (pictures.length > 0) void chat.addPictures(pictures, pictures.map(toFind))
}

/** What one search answered: the paths that were found, the files without a place (null where the search failed), and the sentence to say. */
interface Searched {
  paths: string[]
  waits: WaitingFile[] | null
  said: FilesSaid | null
}

/**
 * One search for `asked` in `folder`, counted for the chat `key` while it runs, and nothing laid. A search that
 * failed says the one sentence `first`, or its own. Null where the search was given up meanwhile.
 */
async function search(key: string, folder: string, asked: readonly FileToFind[], first: FilesSaid | null, { find, state, chat }: FilesAsking): Promise<Searched | null> {
  const ended = chat.lookForFiles(key)
  let outcome: Searched
  try {
    const answer = await find(folder, asked, harnessInUse(state())?.id)
    outcome = answer.search === 'none' ? { paths: [], waits: null, said: NO_FILE_SEARCH } : { ...found(folder, asked, answer.files), said: first }
  } catch (error) {
    // A refusal is the server's own sentence, on its one bounded line.
    outcome = { paths: [], waits: null, said: error instanceof AgentApiError ? serverSaid(error.message) : FILES_NOT_LOOKED_FOR }
  }
  return ended() ? outcome : null
}

/**
 * One search for `asked` in the folder of the chat `key`. Each file that is found is laid with its place; each
 * that is not is kept as a file without a place is (`inHand`: the files themselves, where the asking has them).
 * A search that failed leaves what waits as it is. False where the search was given up meanwhile: nothing is
 * laid then.
 *
 * A place is laid only under the folder that the chat has when the answer comes. Where the chat has another by
 * then, nothing of the answer is laid: the files in hand wait, and are looked for once in the folder that stands
 * (with none in the field they wait, and `first` is said). A file that waited before stays as it waits: whoever
 * hears the folder change has asked for it.
 */
async function lookIn(key: string, folder: string, asked: readonly FileToFind[], first: FilesSaid | null, inHand: readonly File[], asking: FilesAsking): Promise<boolean> {
  const { state, chat } = asking
  const outcome = await search(key, folder, asked, first, asking)
  if (outcome === null) return false
  const stands = folderInUse(state(), key)
  if (stands === folder) {
    const said = chat.layFiles(key, outcome.paths, outcome.said)
    if (outcome.waits !== null) keepWithoutPlace(key, asked, outcome.waits, inHand, asking, said)
    return true
  }
  const waiting = state().waitingFiles[key] ?? []
  const known = new Set(waiting.map(sameFile))
  const fresh = inHand.map(toFind).filter((file) => !known.has(sameFile(file)))
  if (fresh.length > 0) chat.layWaiting(key, [...waiting, ...fresh.map((file) => ({ ...file, whole: null }))])
  if (fresh.length > 0 && stands !== null) return lookIn(key, stands, fresh, first, [], asking)
  if (first !== null) chat.layFiles(key, [], first)
  return true
}

/**
 * Asks for files and lays those that the server finds above the message box of the chat on the stage; a file
 * that has no place waits there for its folder. Where the chat takes no files the app says why and nothing
 * opens. With no folder in the field the chooser does not open: the app says to choose one, and the keyboard
 * goes to the field; files that were let go (`letGo`) are in hand already, and wait. The files are for the chat
 * that was on the stage at the press, and their paths begin with the folder that the search was asked with.
 */
export async function addFilesToMessage(asking: FilesAsking = own(), letGo?: File[]): Promise<void> {
  const { choose, state, chat, say, goToField, toBox } = asking
  const key = chat.chatKey()
  const why = whyNoFiles(state(), key)
  if (key === null || why !== null) return say(why ?? NO_CHAT_FOR_FILES)
  if (letGo === undefined && folderInUse(state(), key) === null) {
    say(FOLDER_FIRST)
    return goToField()
  }
  const picked = letGo ?? (await choose())
  if (picked.length === 0) return
  const { files: chosen, said: secret } = withoutSecrets(picked)
  // No more is asked for than the message still has room for: the server refuses a longer list whole.
  const room = Math.max(0, FILES_A_MESSAGE - (state().files[key]?.length ?? 0) - (state().waitingFiles[key]?.length ?? 0))
  const taken = chosen.slice(0, room)
  const asked = taken.map(toFind)
  const over = chosen.length - asked.length
  // One sentence: a refused name is said before what found no room, which the store counts with what it cuts.
  const first = secret ?? (over > 0 ? over : null)
  const folder = folderInUse(state(), key)
  if (asked.length === 0 || folder === null) {
    keepWithoutPlace(key, asked, asked.map((file) => ({ ...file, whole: null })), taken, asking, chat.layFiles(key, [], first))
    return toBox()
  }
  // A search that was given up meanwhile moves nothing: the keyboard is where the person has it.
  if (await lookIn(key, folder, asked, first, taken, asking)) toBox()
}

/**
 * Files that were let go on the Agent tab go the road of chosen ones, handed over where the chooser hands its
 * own: every check before and after it is the same line. A folder among them is no file: it is said once, and
 * the files beside it are taken.
 */
export function addFilesLetGo({ files, folders }: { files: File[]; folders: number }, asking: FilesAsking = own()): Promise<void> {
  if (folders > 0) asking.say(FOLDER)
  return addFilesToMessage(asking, files)
}

/**
 * Looks once in the folder of the chat `key` for every file that waits for it. What was known of them was of
 * another folder, or of a search before this one: until this one answers, nothing is known.
 */
export async function lookForWaiting(key: string, asking: FilesAsking = own()): Promise<void> {
  const { state, chat } = asking
  const [folder, waiting] = [folderInUse(state(), key), state().waitingFiles[key] ?? []]
  if (folder === null || waiting.length === 0) return
  chat.layWaiting(key, waiting.map((file) => ({ ...file, whole: null })))
  await lookIn(key, folder, waiting.map(({ name, size, modified }) => ({ name, size, modified })), null, [], asking)
}

/**
 * The ONE place that hears the folder of a chat change, by whatever road it came (the field, a recent folder, the
 * folder button, the button of the waiting files, another tab of this browser): the files that wait for that chat
 * are looked for in it, once. A field that was emptied asks nothing. What it answers ends the hearing.
 */
export function hearFolders(asking: FilesAsking = own()): () => void {
  return asking.hear((now, was) => {
    for (const chat of Object.keys(now.waitingFiles)) if (folderInUse(now, chat) !== folderInUse(was, chat)) void lookForWaiting(chat, asking)
  })
}

/** True while the folder dialog stands open for the button of the waiting files: a second press opens no second one. */
let choosing = false

/**
 * The press of "Choose its folder": the computer's folder dialog, as the folder button asks for it, and the
 * chosen folder handed to the chat as that button hands it. The files that wait are then looked for in it once:
 * by the hearing above where the folder is another one, and here where it is the one that stood already. The
 * keyboard goes to the message box.
 */
export async function chooseItsFolder(asking: FilesAsking = own(), dialog?: DialogAsking): Promise<void> {
  const { state, chat, say, toBox } = asking
  if (choosing) return sayDialogIsOpen(say)
  const key = chat.chatKey()
  choosing = true
  const folder = await folderFromDialog(dialog).finally(() => (choosing = false))
  if (key === null || folder === null) return
  const was = folderInUse(state(), key)
  chat.chooseFolder(folder)
  toBox()
  if (folderInUse(state(), key) === was) await lookForWaiting(key, asking)
}

/**
 * The press of "Use its path…" beside a waiting picture (`picture`, by its key) that came from `file`: the file
 * goes with the message in place of the picture. With no folder in the field the folder dialog is asked first,
 * as "Choose its folder" asks it. The file is then looked for once in the folder of the chat, and it never waits:
 * the picture is taken off in the step that lays the file with its place, and nowhere else. Where the folder
 * does not hold the file the line above the box says so, as it says it of a file that waits; there, and where
 * the dialog is closed, the search fails or is given up, or the chat has another folder by the answer, the
 * picture stands as it stood. A picture that left meanwhile (sent, or taken off) is followed by no search.
 * Where the message has no room for one more file, or the chat takes none by now, the picture stays and the app
 * says so.
 */
export async function sendAsFile(picture: string, file: FileToFind, asking: FilesAsking = own(), dialog?: DialogAsking): Promise<void> {
  const { state, chat, say, toBox } = asking
  const key = chat.chatKey()
  const why = whyNoFiles(state(), key)
  if (key === null || why !== null) return say(why ?? NO_CHAT_FOR_FILES)
  const isIt = (one: FileToFind): boolean => sameFile(one) === sameFile(file)
  const waiting = (): readonly WaitingFile[] => state().waitingFiles[key] ?? []
  if (!waiting().some(isIt) && (state().files[key]?.length ?? 0) + waiting().length >= FILES_A_MESSAGE) return void chat.layFiles(key, [], 1)
  if (folderInUse(state(), key) === null) await chooseItsFolder(asking, dialog)
  else toBox()
  const folder = folderInUse(state(), key)
  const stands = (): boolean => chat.chatKey() === key && (state().pictures[key] ?? []).some((one) => one.key === picture)
  if (folder === null || !stands()) return
  const outcome = await search(key, folder, [file], null, asking)
  if (outcome === null || folderInUse(state(), key) !== folder || !stands()) return
  chat.layFiles(key, outcome.paths, outcome.said ?? (outcome.waits?.length ? lineOfWaiting(outcome.waits, folder) : null))
  if (!outcome.paths.some((path) => state().files[key]?.includes(path))) return
  chat.removePicture(picture)
  if (waiting().some(isIt)) chat.layWaiting(key, waiting().filter((one) => !isIt(one)))
}

/** What the command and the row of the chat's menu run: the Agent tab comes forward, then the asking. */
export function addFilesFromChooser(): void {
  agentTabForward()
  void addFilesToMessage()
}
