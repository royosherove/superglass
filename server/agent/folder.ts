import { access, constants, readdir, realpath, stat } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import path from 'node:path'
import { UNSEEN } from '../../src/api/factoryText'
import { NAME } from '../../src/name.mjs'
import { brief } from './activity'
import { keepsKeys, refusedByAny, SYSTEM_PLACES, veryFolder, withoutDataVolume, withThoseAbove } from './folderRule'
import type { Checked, FolderIs, RefusedAs, RefusedPlaces } from './folderRule'
import { expandHome } from './harnesses'
import type { HarnessRecipe } from './harnesses'
import { notInFolder } from './inFolder'

/**
 * The folder a turn asks the agent to be started in (docs/agent.md, "The folder the agent works in").
 *
 * It is the one path a request may carry, and it is never part of a command: what `startFolder` answers is the
 * working folder of the agent's process and nothing else. So everything that decides whether a path is taken is
 * here, in one function that is asked before anything is started, and every sentence a refusal says is here too.
 * The folder the server itself writes into and removes (a chat's working folder, index.ts) is another thing and
 * never this one.
 */

/**
 * What a turn was asked to work in: the folder's real path, the text as it was sent, short enough for a sentence,
 * and the folder as the first look found it. A path can lead elsewhere a moment later; its device and inode
 * are the folder's own, and by them the look before the start knows it again.
 */
export interface TurnFolder {
  real: string
  written: string
  is: FolderIs
}

export interface FolderRefusal {
  status: number
  code: 'folder-needs-this-computer' | 'bad-folder' | 'harness-no-folder' | 'folder-not-found' | 'folder-too-wide'
  error: string
}

/** No folder, the folder to start in (its real path) with the text as it was sent and what the folder is at this look, or why the turn is refused. */
export type FolderAnswer = { folder: null } | { folder: string; written: string; is: FolderIs } | FolderRefusal

export interface FolderAsk {
  /** The turn is about a tutorial, which works in no folder. */
  tutorial: boolean
  /** This server answers this computer alone (it was not started with `--host`). */
  thisComputerOnly: boolean
  /** The recipe that will answer the turn. */
  recipe: Pick<HarnessRecipe, 'name' | 'files' | 'inFolder'>
  /** The home folders of the user who runs the server (`homeFolders`): what `~` means first. */
  homes: readonly string[]
  /** The system whose rule the folder is held against; left out, the one this server runs on. */
  platform?: NodeJS.Platform
}

/** What the path part of the check is held against: the home folders and the system. */
export type PathAsk = Pick<FolderAsk, 'homes' | 'platform'>

/**
 * One file that the check took: its real path and the real path of the folder it lies in, the text as it was
 * sent, short enough for a sentence, what the folder and the file are at this look (a later look knows each
 * again by its device and inode), and the size of the file in bytes as this look read it.
 */
export interface FileTaken {
  file: string
  folder: string
  written: string
  folderIs: FolderIs
  fileIs: FolderIs
  size: number
}

export interface FileRefusal {
  status: number
  code: 'bad-file' | 'file-not-found' | 'file-folder-too-wide'
  error: string
}

/** The longest text that is read as a path at all. */
export const MOST_PATH = 4096
/** The most of a path that a sentence says back. */
const SAID_PATH = 80
/** A control character or a break of the line, by any of the names Unicode has for one. */
export const CONTROL_CHARACTER = /[\p{Cc}\u2028\u2029]/u
const NOT_THIS_COMPUTER =
  'The agent is started in a folder of yours only by a server that answers this computer alone. This one was started with --host, so other computers can reach it: start it without --host, or empty the field Folder.'
const NOT_FOR_A_TUTORIAL = 'A chat about a tutorial works in no folder: send "folder" with "diagram" only.'
const NOT_A_PATH = '"folder" must be the whole path of a folder on the computer this server runs on, as text on one line and at most 4096 characters, or be left out.'

const ONE_PROJECT = 'Choose the folder of one project.'
/** What a folder that is not taken is told after its path, by why it is not. */
const NOT_TAKEN: Record<RefusedAs, string> = {
  'holds-home': `holds your whole home folder, with your keys and your settings in it. ${ONE_PROJECT}`,
  keys: `is where programs keep their keys and settings. ${ONE_PROJECT}`,
  // The person did choose one project: it stands where a Mac's cloud folders are kept, and the way on is another.
  library:
    'is your Library folder or inside it, where programs keep keys and settings. If iCloud Drive, Dropbox, OneDrive or Google Drive keeps the project there, work in a copy or a clone outside Library.',
  appdata: 'is your AppData folder or inside it, where programs keep keys and settings. Choose the folder of a project outside AppData.',
  system: `is the system's own place, not a project's: what running programs hold, their keys among it, can be read there. ${ONE_PROJECT}`,
}

const NOT_A_FILE =
  '"files" must be whole paths of files on the computer this server runs on, each as text on one line and at most 4096 characters, with no hidden mark that turns the direction of the text.'
/** What a file is told after its path when the folder it lies in is a home folder or holds one. */
const IN_HOME_ITSELF = 'lies in your home folder itself or above it, so its folder holds all your keys and settings. Move the file into the folder of a project, then send the message again.'

const refusal = (status: number, code: FolderRefusal['code'], error: string): FolderRefusal => ({ status, code, error })
const noFile = (status: number, code: FileRefusal['code'], error: string): FileRefusal => ({ status, code, error })

/** True for a text that holds a break of the line, a control character or a mark that turns the direction of text. `search` begins at the front whatever the pattern remembers. */
const hidesAMark = (text: string): boolean => CONTROL_CHARACTER.test(text) || text.search(UNSEEN) !== -1

/** The system this server runs on: read here alone, and handed on as a value. */
const runsOn = (): NodeJS.Platform => process.platform

/** A folder as the file system knows it now; one that is not there, or cannot be asked about, by its path alone. */
async function folderIs(folder: string): Promise<FolderIs> {
  const named = { path: withoutDataVolume(folder, runsOn()) }
  try {
    const { dev, ino } = await stat(folder, { bigint: true })
    return { ...named, dev, ino }
  } catch {
    return named
  }
}

/** The places no turn is started in, as they are at this moment: asked anew at every check, since a link or a mount can change them. */
async function refusedPlaces(home: string, platform: NodeJS.Platform): Promise<RefusedPlaces> {
  const real = await realpath(home).catch(() => path.resolve(home))
  const kept = (await readdir(real).catch(() => [])).filter((name) => keepsKeys(name, platform)).map((name) => path.join(real, name))
  const [homes, keys, system] = await Promise.all([withThoseAbove(real), kept, SYSTEM_PLACES].map((folders) => Promise.all(folders.map(folderIs))))
  return { home: homes, keys, system }
}

/** The places no turn is started in, for every home folder the user has. */
function placesOf(homes: readonly string[], platform: NodeJS.Platform): Promise<RefusedPlaces[]> {
  return Promise.all(homes.map((home) => refusedPlaces(home, platform)))
}

/** The folder at a real path, then each folder above it up to the root, as the file system knows them now. */
function chainOf(real: string): Promise<FolderIs[]> {
  return Promise.all(withThoseAbove(real).map(folderIs))
}

/**
 * The home folders rule H guards: what `HOME` says, which is what `~` means, and the system's own record of the
 * user who runs the server, where the two differ (a server started with `HOME` set to another folder must not
 * lose the guard of the user's own keys).
 */
export function homeFolders(): string[] {
  const said = homedir()
  try {
    const recorded = userInfo().homedir
    return recorded && recorded !== said ? [said, recorded] : [said]
  } catch {
    // A user the system has no record of: `HOME` is all there is.
    return [said]
  }
}

/** The system's own word for why a path could not be opened ("EACCES"), or a plain one where it gave none. */
function systemCode(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code: unknown }).code : undefined
  return typeof code === 'string' ? code : 'error'
}

/** The sentence a turn ends with when its folder was there as the message came and is not as the agent is started. */
function folderGone(written: string): string {
  return `The folder "${written}" was there when the message came and is gone now. Check the field Folder, then send the message again.`
}

/** The sentence a turn ends with when what stands at its folder's path as the agent is started is not the folder that was checked. */
export function folderChanged(written: string): string {
  return `The folder "${written}" is not the folder it was when the message came. Check the field Folder, then send the message again.`
}

/**
 * The folder a turn was taken with, held against the whole check once more in the moment before the agent is
 * started in it: the sentence the turn ends with, or, while it is still that folder, what the check took, for
 * the launcher. Between the message and the start a folder can go, or be taken away with another folder or a
 * link to another place put at its path: its real path must still be itself, a folder the server can read,
 * THE VERY FOLDER the first look took (by device and inode: a link put at the path while this asks would else
 * hand on the numbers of where it leads), and a place the check takes.
 *
 * The home folders are listed FIRST and the folder itself is asked LAST: listing is the long part, and a folder
 * that is swapped while the homes are listed is then still caught. A path can still lead elsewhere after this
 * answer: the launcher, which stands in the folder, holds where it stands against what is answered here
 * (./startInFolder.ts), so the places listed here are the ones it is handed.
 */
export async function folderAtStart(folder: TurnFolder, homes: readonly string[], platform: NodeJS.Platform = runsOn()): Promise<string | Checked> {
  const places = await placesOf(homes, platform)
  let now: string
  try {
    now = await realpath(folder.real)
    if (!(await stat(now)).isDirectory()) return folderGone(folder.written)
  } catch {
    return folderGone(folder.written)
  }
  if (now !== folder.real) return folderChanged(folder.written)
  const chain = await access(now, constants.R_OK | constants.X_OK).then(
    () => chainOf(now),
    () => null,
  )
  return chain !== null && veryFolder(folder.is, chain[0]) && refusedByAny(chain, places, platform) === null ? { folder: chain[0], places } : folderChanged(folder.written)
}

/**
 * Whether a turn is started in the folder its request names, checked in one fixed order, each check with its own
 * sentence. A folder is known by its real path and by what it is (./folderRule.ts), never by the text that was
 * written.
 */
export async function startFolder(written: unknown, ask: FolderAsk): Promise<FolderAnswer> {
  if (written === undefined || written === null || written === '') return { folder: null }
  if (!ask.thisComputerOnly) return refusal(403, 'folder-needs-this-computer', NOT_THIS_COMPUTER)
  if (ask.tutorial) return refusal(400, 'bad-folder', NOT_FOR_A_TUTORIAL)
  if (typeof written !== 'string' || written.length > MOST_PATH || CONTROL_CHARACTER.test(written)) return refusal(400, 'bad-folder', NOT_A_PATH)

  const { recipe } = ask
  const cannot = `${recipe.name} cannot work in a folder of yours yet`
  const instead = 'Choose another agent, or empty the field Folder.'
  if (notInFolder(recipe) === 'own-shell') {
    return refusal(422, 'harness-no-folder', `${cannot}: it has a shell of its own, which no folder holds in, and nobody has tried it with a whole turn. ${instead}`)
  }
  if (notInFolder(recipe) === 'needs-files') {
    return refusal(422, 'harness-no-folder', `${cannot}: it finds the ${NAME.display} tools through a file in the folder it is started in, and this server writes nothing into your folders. ${instead}`)
  }

  return folderOnDisk(written, ask)
}

/**
 * The path part of the check: whether what stands at a path is a folder that an agent may be started in, by its
 * real path and by what it is. `written` is text that the caller has held already (a string of at most
 * `MOST_PATH` characters with no `CONTROL_CHARACTER`): nothing here holds the text again. A caller that says a
 * refusal in words of its own hands in `why`, and reads there which kind of place refused.
 */
export async function folderOnDisk(written: string, ask: PathAsk, why?: { refused?: RefusedAs }): Promise<Exclude<FolderAnswer, { folder: null }>> {
  const said = brief(written, SAID_PATH)
  const whole = expandHome(written, ask.homes[0] ?? '')
  if (!path.isAbsolute(whole)) {
    return refusal(400, 'bad-folder', `"${said}" is not a whole path. Write the folder from the top, /Users/you/code/project, or from your home folder, ~/code/project.`)
  }

  const cannotOpen = (error: unknown): FolderRefusal =>
    refusal(422, 'folder-not-found', `This server cannot open "${said}" (${systemCode(error)}). Choose a folder that the user who started the server can read.`)
  let real: string
  try {
    real = await realpath(whole)
    if (!(await stat(real)).isDirectory()) return refusal(422, 'folder-not-found', `"${said}" is a file, not a folder. Name the folder it is in.`)
  } catch (error) {
    const code = systemCode(error)
    if (code !== 'ENOENT' && code !== 'ENOTDIR') return cannotOpen(error)
    return refusal(422, 'folder-not-found', `There is no folder at "${said}" on the computer this server runs on. Check the path, then send the message again.`)
  }
  try {
    await access(real, constants.R_OK | constants.X_OK)
  } catch (error) {
    return cannotOpen(error)
  }

  // Rule H, by what the folder and each folder above it are at this look. What the folder itself is goes with
  // the turn: the look before the start knows it again by that.
  const platform = ask.platform ?? runsOn()
  const places = await placesOf(ask.homes, platform)
  const chain = await chainOf(real)
  const refused = refusedByAny(chain, places, platform)
  if (why && refused !== null) why.refused = refused
  if (refused !== null) return refusal(403, 'folder-too-wide', `"${said}" ${NOT_TAKEN[refused]}`)
  return { folder: real, written: said, is: chain[0] }
}

/**
 * Whether one file is taken, checked in one fixed order, each check with its own sentence: the text, a whole
 * path, the file that is there, a plain file that can be read, and the folder it lies in. A link is followed and
 * the real file decides: its folder is the folder of its real path, held by the whole check of a folder
 * (`folderOnDisk`). The disk is asked where the file is, what stands there and whether it can be read: the file
 * is never opened. A sentence says the path as it was written and never where it leads.
 */
export async function fileFolder(written: unknown, ask: PathAsk): Promise<FileTaken | FileRefusal> {
  if (typeof written !== 'string' || written.length > MOST_PATH || hidesAMark(written)) return noFile(400, 'bad-file', NOT_A_FILE)
  const said = brief(written, SAID_PATH)
  const whole = expandHome(written, ask.homes[0] ?? '')
  if (!path.isAbsolute(whole)) {
    return noFile(400, 'bad-file', `"${said}" is not a whole path. Write the file from the top, /Users/you/code/project/page.html, or from your home folder, ~/code/project/page.html.`)
  }

  const notThere = (error: unknown): FileRefusal => {
    const code = systemCode(error)
    if (code !== 'ENOENT' && code !== 'ENOTDIR') return noFile(422, 'file-not-found', `This server cannot open "${said}" (${code}). Choose a file that the user who started the server can read.`)
    return noFile(422, 'file-not-found', `There is no file at "${said}" on the computer this server runs on. Check the path, then send the message again.`)
  }
  let real: string
  try {
    real = await realpath(whole)
  } catch (error) {
    return notThere(error)
  }
  if (hidesAMark(real)) return noFile(400, 'bad-file', `"${said}" leads to a name with a line break or a hidden mark in it. Rename that file or folder, then send the message again.`)
  let size: number
  let fileIs: FolderIs
  try {
    const at = await stat(real, { bigint: true })
    if (at.isDirectory()) return noFile(422, 'file-not-found', `"${said}" is a folder, not a file. Name a file in it.`)
    // A pipe, a device or a socket: told apart by what it is, so that nothing waits at one.
    if (!at.isFile()) return noFile(422, 'file-not-found', `"${said}" is not an ordinary file. Choose another file.`)
    await access(real, constants.R_OK)
    size = Number(at.size)
    fileIs = { path: withoutDataVolume(real, runsOn()), dev: at.dev, ino: at.ino }
  } catch (error) {
    return notThere(error)
  }

  const why: { refused?: RefusedAs } = {}
  const folder = await folderOnDisk(path.dirname(real), ask, why)
  if (!('status' in folder)) return { file: real, folder: folder.folder, written: said, folderIs: folder.is, fileIs, size }
  if (why.refused === undefined) return noFile(422, 'file-not-found', `This server cannot open the folder of "${said}". Choose a file in a folder that the user who started the server can read.`)
  return noFile(403, 'file-folder-too-wide', why.refused === 'holds-home' ? `"${said}" ${IN_HOME_ITSELF}` : `The folder of "${said}" ${NOT_TAKEN[why.refused]}`)
}

/**
 * A line of the chat with every path under the turn's folder said from that folder ("Read src/index.ts"), so
 * that what the chat shows and keeps does not hold the folder's own path. Every other line is as it was.
 */
export function saidFromFolder(line: string, folder: string): string {
  const under = folder.endsWith(path.sep) ? folder : folder + path.sep
  return line.split(under).join('')
}
