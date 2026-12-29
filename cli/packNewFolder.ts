import { randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, realpathSync, renameSync, rmdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { takeAway } from '../server/packInstall/foldersHeld'
import { lookHeld } from '../server/packInstall/look'
import { again } from '../server/packInstall/write'
import { PACKS_FOLDER, standingAt } from '../server/packs'
import { notWrittenAs, passedOver, refusedByFolder } from '../src/extend/packs/card'
import { NOT_A_NAME_TO_KEEP } from '../src/extend/packs/leftSays'
import { PACK_FILE } from '../src/extend/packs/manifest'
import { onADisk } from '../src/extend/packs/packPath'
import { canNameShapes } from '../src/packs/id'
import { failureSaid } from './pathSaid'

/**
 * THE NEW FOLDER OF A PACK (`superglass pack new`): the files of the starter pack of this copy of the app,
 * written into one folder that was not there. It looks before it writes: the name must be one that a pack with
 * shapes can go by, the folder that will hold the new one must stand and must not be `packs` of a workspace,
 * and nothing may stand at the path. The folder lands whole or not at all: its files are written under a name
 * of its own beside the new one, and one rename lands them. It asks no server and no network, starts no
 * program, and makes no folder on the way to the new one.
 */

/** One file of the starter pack: its path inside the pack, with "/" between its parts, and its bytes. */
interface PackStarterFile {
  path: string
  bytes: Buffer
}

/**
 * Why no new pack was made. `left` is the folder in the making that stands beside an empty folder at the path:
 * what a run that was stopped between its last two steps leaves.
 */
export type NewPackRefused =
  | { refused: 'name'; why: string }
  | { refused: 'no-holder' | 'holder-is-a-file' | 'in-packs' | 'no-starter' }
  | { refused: 'stands'; what: Standing; left?: string }
  | { refused: 'disk'; said: string }

/** What was made: the folder, the id of the pack, which is the folder's name, and the files inside it. */
export interface NewPack {
  folder: string
  id: string
  files: string[]
}

type Standing = 'folder' | 'file' | 'link'

/** The files of the starter pack as the app ships it, by their paths inside the pack: the one list of them. */
export const PACK_STARTER_FILES: readonly string[] = [
  PACK_FILE,
  'shapes/crate.json',
  'shapes/router.json',
  'shapes/router.svg',
  'icons/crate.svg',
  'icons/lighthouse.svg',
  'icons/router.svg',
]

/** Where the starter pack lies in a copy of the app. */
export const packStarterIn = (root: string): string => path.join(root, 'examples', 'packs', 'hello')

/**
 * The files of the starter pack as the look of an install lists them, each with the bytes that lie on the disk:
 * never the form that an install writes of a picture. Null where the folder is not one pack that the look takes,
 * where the look lists other files than the ones that the app ships (one more, one fewer, or one that it leaves
 * out because it is a link or cannot be read as what it is), or a file is no longer the one that the look read.
 */
function packStarterFiles(starter: string): PackStarterFile[] | null {
  // The folders that the look opened are held until each file was read again through them.
  const { look: looked, close } = lookHeld(starter)
  try {
    if ('refused' in looked || looked.several || looked.packs.length !== 1) return null
    const listed = looked.packs[0].files
    if (listed.length !== PACK_STARTER_FILES.length || !PACK_STARTER_FILES.every((name) => listed.some((file) => file.as === name))) return null
    const files = listed.map((file) => ({ path: file.as, bytes: again(file) }))
    return files.every((file): file is PackStarterFile => file.bytes !== null) ? files : null
  } finally {
    close()
  }
}

/** Why no pack with shapes goes by a folder's name, in the sentence of the first judge that refuses it; null where one can. */
function packNameRefused(id: string): string | null {
  const keepsShapes = canNameShapes(id) ? null : `A drawing keeps a shape under its pack's folder's name, and ${NOT_A_NAME_TO_KEEP}`
  return passedOver(id) ?? refusedByFolder(id).at(0) ?? notWrittenAs(id) ?? keepsShapes
}

/** What stands at a path, asked without following a link; null where nothing does. */
function standing(file: string): Standing | null {
  const there = standingAt(file)
  return !there ? null : there.isSymbolicLink() ? 'link' : there.isDirectory() ? 'folder' : 'file'
}

/** The name that a run writes its files under, beside the new folder: this word, then twelve letters of its own. */
const IN_THE_MAKING = '.new-pack-'
const IN_THE_MAKING_OF_A_RUN = /^\.new-pack-[0-9a-f]{12}$/

/**
 * The folder in the making that a run which was stopped left beside the empty folder that it claimed the name
 * with; null where the folder at the name holds anything or no such folder stands beside it.
 */
function leftBeside(folder: string): string | null {
  try {
    if (readdirSync(folder).length > 0) return null
    const left = readdirSync(path.dirname(folder), { withFileTypes: true }).find((entry) => entry.isDirectory() && IN_THE_MAKING_OF_A_RUN.test(entry.name))
    return left ? path.join(path.dirname(folder), left.name) : null
  } catch {
    return null
  }
}

/** Whether a folder goes by the name that a workspace gives its installed packs, also in the letters that a disk holds as the same name. */
const namedPacks = (folder: string): boolean => onADisk(path.basename(folder)) === onADisk(PACKS_FOLDER)

/** Why nothing is made in the folder that would hold the new one; null where it is a folder to make a pack in. */
function holderRefused(holder: string): 'no-holder' | 'holder-is-a-file' | 'in-packs' | null {
  try {
    if (!statSync(holder).isDirectory()) return 'holder-is-a-file'
    // By the name that was typed and by the name that a link on the way leads to: the name alone decides.
    return namedPacks(holder) || namedPacks(realpathSync(holder)) ? 'in-packs' : null
  } catch {
    return 'no-holder'
  }
}

/**
 * A rename of a folder takes the place of an empty folder that stands at the new name, on every system but
 * Windows. So the new name is claimed first, by a call that fails where anything stands, and the rename takes
 * the place of that empty folder alone.
 */
const RENAME_REPLACES = process.platform !== 'win32'

/** Makes one folder; fails where its name stands. `made` gets the name. */
function make(folder: string, made: string[]): string {
  mkdirSync(folder)
  made.push(folder)
  return folder
}

/**
 * Writes the files under a name of its own in the holder and lands them at `folder` by one rename. A failed step
 * takes away what this run made and nothing else: the files and folders under the name of its own, and the claim
 * only where this run made it, by a call that removes an empty folder alone. A file, a link or a folder with
 * anything in it that another hand lays at the name stays, whenever it comes. An empty folder that another hand
 * lays in the place of the claim cannot be told from the claim, and is taken for it.
 */
function land(folder: string, files: readonly PackStarterFile[]): NewPackRefused | null {
  const made: string[] = []
  let claimed = false
  try {
    const incoming = make(path.join(path.dirname(folder), `${IN_THE_MAKING}${randomBytes(6).toString('hex')}`), made)
    for (const file of files) {
      const to = path.join(incoming, ...file.path.split('/'))
      if (!made.includes(path.dirname(to))) make(path.dirname(to), made)
      // Noted before it is written: a write that the system refuses in the middle has made the file.
      made.push(to)
      writeFileSync(to, file.bytes, { flag: 'wx' })
    }
    if (RENAME_REPLACES) {
      mkdirSync(folder)
      claimed = true
    }
    renameSync(incoming, folder)
    return null
  } catch (error) {
    if (claimed) leaveClaim(folder)
    takeAway(made)
    // What came to stand at the name in the meantime is never replaced: it is why nothing was made.
    const there = standing(folder)
    return there ? { refused: 'stands', what: there } : { refused: 'disk', said: failureSaid(error) }
  }
}

/** Takes the claim of a name away again: the empty folder that this run made there. What is no empty folder stays. */
function leaveClaim(folder: string): void {
  try {
    rmdirSync(folder)
  } catch {
    // No empty folder stands at the name: what stands there is not of this run.
  }
}

/**
 * Makes the folder of a new pack at a path that was resolved, with the files of the starter pack in `starter`.
 * Every refusal comes before anything is made, but for what the disk refuses and what came to stand at the
 * path while the files were written: then what was made is taken away.
 */
export function newPackFolder(folder: string, starter: string): NewPack | NewPackRefused {
  const id = path.basename(folder)
  const why = packNameRefused(id)
  if (why !== null) return { refused: 'name', why }
  const holder = holderRefused(path.dirname(folder))
  if (holder !== null) return { refused: holder }
  const there = standing(folder)
  const left = there === 'folder' ? leftBeside(folder) : null
  if (there !== null) return left === null ? { refused: 'stands', what: there } : { refused: 'stands', what: there, left }
  const files = packStarterFiles(starter)
  if (files === null) return { refused: 'no-starter' }
  return land(folder, files) ?? { folder, id, files: files.map((file) => file.path) }
}
