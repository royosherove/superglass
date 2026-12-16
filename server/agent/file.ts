import { realpath, stat } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'
import { FILES_A_MESSAGE, fileName } from '../../src/api/chatFiles'
import type { WebStand } from '../../src/api/webStands'
import { NAME } from '../../src/name.mjs'
import { pressRefusal } from '../ownPage'
import type { PressRefusal } from '../ownPage'
import { brief } from './activity'
import { fileSecret } from './fileSecret'
import { fileFolder } from './folder'
import type { FileRefusal, PathAsk } from './folder'
import { veryFolder, withThoseAbove } from './folderRule'
import type { FolderIs } from './folderRule'

/**
 * The files a message of the chat is about (docs/agent.md, "The folder the agent works in").
 *
 * A turn may name files that lie under the folder its agent is started in. Who may name them, how many, that
 * each is a file the check takes (`fileFolder` of ./folder.ts) and lies under that folder, that its name and
 * the name of the file a link leads to are not those of a file of secrets (./fileSecret.ts), and that each is
 * still the very file in the moment before the start: all of it is here, with every sentence a refusal says.
 * The agent is told where each file lies under its folder and how large it is (./context.ts), and reads it
 * itself. Nothing here opens a file or reads a byte of one: the disk is asked where a path leads (`realpath`)
 * and what stands there (`stat`), and no more.
 */

/** Where a file of a message lies and what it is, as the check found it: its real path, that path said from the folder of the turn, its device and inode, and its size in bytes. */
export interface FilePlace {
  real: string
  under: string
  is: FolderIs
  size: number
}

/** One file a message is about: the name a person reads, which a chat keeps, and its place while the server that took the message runs; null in a turn read from a kept chat. */
export interface MessageFile {
  name: string
  place: FilePlace | null
}

export interface FilesRefusal {
  status: 400 | 403
  code: 'files-need-the-app' | 'files-need-this-computer' | 'bad-files' | 'too-many-files' | 'files-need-folder' | 'file-outside-folder' | 'files-no-whole-web'
  error: string
}

/** A message that is not taken for the name of one of its files: `file` is the place of that file in the list as it was sent, counted from 0. */
export interface SecretRefusal {
  status: 422
  code: 'file-seems-secret'
  error: string
  file: number
}

/** What a list of files is asked with: whether the server answers this computer alone, and whether the turn is about a tutorial. */
export interface FilesAsk {
  thisComputerOnly: boolean
  tutorial: boolean
}

/** The most of a file's name that a sentence says. */
const SAID_NAME = 80

const refused = (status: FilesRefusal['status'], code: FilesRefusal['code'], error: string): FilesRefusal => ({ status, code, error })

/** Why a request may not name files, by why it does not stand for a press in the app. */
const NOT_FROM: Record<PressRefusal, FilesRefusal> = {
  'needs-this-computer': refused(403, 'files-need-this-computer', 'This server can be reached from other computers, so it takes no files. Start it without --host.'),
  'needs-the-app': refused(403, 'files-need-the-app', `A message that names files is taken only from the ${NAME.display} app that this server serves. Send the message without files.`),
}

/**
 * The paths a request names in "files", or why they are not taken. Left out, null or an empty list is no files,
 * and nothing more is asked. Where files are named, who sent the request is asked FIRST, before the list is read
 * and before any path is looked at: a program learns nothing about a person's files from a refusal. Then the
 * list is held whole: a list of texts, at most as many as a message takes, and never for a tutorial.
 */
export function filesAsked(value: unknown, req: IncomingMessage, ask: FilesAsk): readonly string[] | FilesRefusal {
  if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) return []
  const notFrom = pressRefusal(req, ask.thisComputerOnly)
  if (notFrom !== null) return NOT_FROM[notFrom]
  if (!Array.isArray(value) || !value.every((entry): entry is string => typeof entry === 'string')) return refused(400, 'bad-files', '"files" must be a list of whole paths of files, each as text.')
  if (value.length > FILES_A_MESSAGE) return refused(400, 'too-many-files', `A message takes at most ${FILES_A_MESSAGE} files. Take some off, then send it again.`)
  if (ask.tutorial) return refused(400, 'bad-files', 'A chat about a tutorial takes no files.')
  return value
}

/** A turn with files is given no more of the web than the links of its message: the whole web is refused in a sentence, never lowered in silence. */
export function wholeWebRefused(paths: readonly string[], stand: WebStand): FilesRefusal | null {
  return paths.length > 0 && stand === 'web' ? refused(400, 'files-no-whole-web', 'A message with files can use the web only for links in the message. Choose "Links I paste" or "No web".') : null
}

/** A folder as the disk knows it now; one that cannot be asked about, by its path alone. */
async function folderNow(folder: string): Promise<FolderIs> {
  try {
    const { dev, ino } = await stat(folder, { bigint: true })
    return { path: folder, dev, ino }
  } catch {
    return { path: folder }
  }
}

/**
 * The path of a file said from a folder that holds it, or null where the folder does not hold it. `real` is the
 * real path of the file. The folder is known by what it is (its device and inode, `veryFolder`), never by how a
 * path begins: each folder above the file is asked what it is, and the path is said from the one that is the
 * folder, so that joined to the folder it is the very file.
 */
export async function pathUnder(real: string, folder: FolderIs): Promise<string | null> {
  const above = await Promise.all(withThoseAbove(path.dirname(real)).map(folderNow))
  const holds = above.find((now) => veryFolder(folder, now))
  return holds === undefined ? null : path.relative(holds.path, real)
}

/**
 * The files of a message, each checked whole in the order of the list and held under `folder` (the folder of
 * the turn as its check found it; null: the turn names none), or the refusal of the first that is not taken: one refused file and the message is not taken. A link is followed and the real file decides, so a link
 * in the folder that leads out of it is a file outside it. The names of a file under the folder are asked last.
 * The same file named twice is one file.
 */
export async function filesTaken(paths: readonly string[], folder: FolderIs | null, ask: PathAsk): Promise<MessageFile[] | FilesRefusal | FileRefusal | SecretRefusal> {
  if (paths.length === 0) return []
  if (folder === null) return refused(400, 'files-need-folder', 'A message with files needs a folder. Choose the folder that the files are in.')
  const files: MessageFile[] = []
  for (const [place, written] of paths.entries()) {
    const taken = await fileFolder(written, ask)
    if ('status' in taken) return taken
    const under = await pathUnder(taken.file, folder)
    if (under === null) return refused(403, 'file-outside-folder', `"${taken.written}" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`)
    const secret = fileSecret(written, taken.file, ask.platform)
    if (secret !== null) return { status: 422, code: 'file-seems-secret', error: secret, file: place }
    if (!files.some((file) => file.place !== null && veryFolder(file.place.is, taken.fileIs))) files.push({ name: fileName(written), place: { real: taken.file, under, is: taken.fileIs, size: taken.size } })
  }
  return files
}

/**
 * The files a turn was taken with, each asked once more in the moment before the agent is started: the sentence
 * the turn ends with, or null while each is there, a plain file, the very file of the first look (by device and
 * inode) and under the folder of the turn. The sentence names a file by its name alone: the end of a turn is
 * kept, and a path would be kept with it.
 */
export async function filesAtStart(files: readonly MessageFile[], folder: FolderIs): Promise<string | null> {
  for (const { name, place } of files) {
    if (place === null) continue
    const said = brief(name, SAID_NAME)
    const changed = `The file "${said}" changed after you sent the message. Send the message again.`
    try {
      // A link put at the path, or at a folder above it, leads elsewhere by now.
      if ((await realpath(place.real)) !== place.real) return changed
      const now = await stat(place.real, { bigint: true })
      if (!now.isFile() || !veryFolder(place.is, { path: place.real, dev: now.dev, ino: now.ino })) return changed
    } catch {
      return `The file "${said}" is gone. Send the message again without it.`
    }
    if ((await pathUnder(place.real, folder)) === null) return changed
  }
  return null
}
