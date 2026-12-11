import { closeSync, constants, fstatSync, lstatSync, opendirSync, openSync, readSync } from 'node:fs'
import type { BigIntStats } from 'node:fs'
import { byCodeUnit, FACTORY_FILE, FACTORY_FOLDER_LIMITS, factoryTree, isPlace, ledByADot, withoutUnopened } from '../src/openFactory'
import type { Because, FactoryFolderLimits, FactoryTree, FolderFile, FolderListing, Left, NotListed, OpenedFile, TreeRefused, Unopened } from '../src/openFactory'

/**
 * A factory folder (Open Factory Spec) as the disk has it: the one place that looks at the disk for one. It
 * lists names and sizes, and opens the files that are read and no other. What it reads may be a stranger's
 * folder, and one that changes while it is looked at, so:
 * - NO PATH IS WALKED TWICE: the look steps into each folder and asks each name of the folder that it stands in,
 *   by the name alone. No folder above a name can be exchanged under it. A file is opened the same way: from
 *   inside its own folder, by its name.
 * - NO LINK IS FOLLOWED: the folder itself, a folder inside and a file are each asked what they are themselves.
 *   Where the system has it (Linux), a folder is stepped into through a descriptor that follows no link; and
 *   after each step the look asks whether it stands in the folder that it looked at. Where it does not (the
 *   name became a link, the folder was moved), the look ends and nothing is listed.
 * - A FILE IS THE ONE THAT WAS LISTED: it is opened as no link and without waiting, and what was opened is asked
 *   again: a plain file, the same one, of the same size. No more bytes are read from it than were listed and
 *   one, and where another count comes the look ends: nothing that was read before is kept.
 * - A FILE HAS ONE NAME: where the system says of the file that was opened that it has more than one (a hard
 *   link), its bytes may stand outside the folder as well: none of them is read, and the file is left and said.
 * - ONLY THE SPEC'S FOLDERS ARE ENTERED: a folder under which the spec names no file costs one name, whatever it
 *   holds, and a name that begins with a dot (`.git`, `.env`) is passed over at every depth.
 * - THE LOOK HAS AN END: names are taken one at a time and no more than `limits.names` of them in all, and a
 *   folder that would be one more than `limits.depth` in a path is not entered.
 * - ONE LOOK AT A TIME IN A PROCESS: a look steps the process into each folder that it lists and puts it back
 *   where it stood when it ends; it asks before its first step whether it can come back. It runs in one go, so
 *   nothing else of its thread runs meanwhile; a process whose other threads read by a relative path (a
 *   server) must not look at a folder this way.
 * Everything that is passed over is handed on with its reason: which files are read is decided by the one rule
 * of src/openFactory/tree.ts, here as everywhere.
 */

/** Why the system kept the look from something, where its word is one that a person can act on. */
function becauseOf(error: unknown): Because | undefined {
  const code = (error as NodeJS.ErrnoException).code
  if (code === 'EACCES' || code === 'EPERM') return 'noPermission'
  return code === 'ENAMETOOLONG' ? 'tooLong' : code === 'ELOOP' ? 'linkLoop' : undefined
}

/** A word of what went wrong, with the system's reason where there is one. */
const withReason = <Word extends string>(word: Word, because: Because | undefined): Word | `${Word}:${Because}` => (because === undefined ? word : `${word}:${because}`)

type Unseen = 'unseen' | `unseen:${Because}`
type Unlisted = 'unlisted' | `unlisted:${Because}`

/** What stands under a name, the name itself and not what a link points at; else whether nothing stands there or it could not be told. */
function standingAt(name: string): BigIntStats | 'nothing' | Unseen {
  try {
    return lstatSync(name, { bigint: true })
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'nothing' : withReason('unseen', becauseOf(error))
  }
}

/** A file as it is listed. `info`: what stands at its path; it may be run as a program where anybody may run it. */
function fileAt(path: string, info: BigIntStats): FolderFile {
  const bytes = Number(info.size)
  return (info.mode & 0o111n) === 0n ? { path, bytes } : { path, bytes, program: true }
}

/** The folder changed while it was looked at: the look ends. */
class Changed extends Error {}

/** Whether `found` is what `looked` saw: the disk tells two folders, and two files, apart by these two numbers. */
const isTheSame = (found: BigIntStats | 'nothing' | Unseen, looked: BigIntStats): boolean => typeof found !== 'string' && found.dev === looked.dev && found.ino === looked.ino

/** Whether the process stands in the folder that `looked` saw. */
const standsIn = (looked: BigIntStats): boolean => isTheSame(standingAt('.'), looked)

/** Whether this system lets a process step into a folder that it holds open: the step then follows no link. */
const STEPS_THROUGH_A_DESCRIPTOR = process.platform === 'linux'

/** Moves the process into `name`. It fails as the system does: with the code of what kept it out. */
function enter(name: string): void {
  if (!STEPS_THROUGH_A_DESCRIPTOR) {
    process.chdir(name)
    return
  }
  const opened = openSync(name, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
  try {
    process.chdir(`/proc/self/fd/${opened}`)
  } catch (error) {
    // Where the system keeps no folder of the descriptors that are open, the step goes by the name, as on other systems.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    process.chdir(name)
  } finally {
    closeSync(opened)
  }
}

/**
 * Steps into `name`: a name of the folder that the process stands in, or the path of the folder that is looked
 * at. Where the step is refused: 'gone' where nothing stands there any more, else that it could not be listed,
 * with the system's reason. A name that became a link is refused so where the step follows none. `looked`:
 * what stood there when it was looked at: where the process then stands in another folder, the look ends.
 */
function stepInto(name: string, looked: BigIntStats): 'in' | 'gone' | Unlisted {
  try {
    enter(name)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    // A link that is not followed is no loop of links: the system has one word for both.
    return code === 'ENOENT' ? 'gone' : withReason('unlisted', code === 'ELOOP' ? undefined : becauseOf(error))
  }
  if (!standsIn(looked)) throw new Changed()
  return 'in'
}

/** Steps back out of a folder. `from`: the folder that the look came from: a folder that was moved meanwhile leads to another. */
function stepBack(from: BigIntStats): void {
  try {
    process.chdir('..')
  } catch {
    throw new Changed()
  }
  if (!standsIn(from)) throw new Changed()
}

/**
 * The bytes of the file `name` of the folder that the process stands in, or why they are not handed on. `looked`:
 * what stood there when it was listed. The file is opened as no link and without waiting for a pipe, and what
 * was opened is asked again; a file that is another one by then, or of another size, ends the look.
 */
function bytesOf(name: string, looked: BigIntStats): Buffer | Omit<Unopened, 'path'> {
  let opened: number
  try {
    opened = openSync(name, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  } catch (error) {
    const because = becauseOf(error)
    // Only a file that gives no permission is left where it stands: anything else is no longer the file that was listed.
    if (because !== 'noPermission') throw new Changed()
    return { because }
  }
  try {
    const info = fstatSync(opened, { bigint: true })
    if (!info.isFile() || !isTheSame(info, looked) || info.size !== looked.size) throw new Changed()
    // A system that counts no names says 0 or 1: such a file is read.
    if (info.nlink > 1n) return { severalNames: true }
    const size = Number(looked.size)
    // One byte more than was listed is asked for: a file that grew since is seen, and no more of it is read.
    const bytes = Buffer.alloc(size + 1)
    let read = 0
    for (let came = -1; came !== 0 && read < bytes.length; read += came) came = readSync(opened, bytes, read, bytes.length - read, null)
    if (read !== size) throw new Changed()
    return bytes.subarray(0, size)
  } finally {
    closeSync(opened)
  }
}

/** A name as a folder hands it, read as text. `isText`: false where its bytes are no text, so that the text may be the name of another file. */
interface Listed {
  name: string
  isText: boolean
}

/** What a look found, and the way to the files of it that are read. */
interface Looked {
  listing: FolderListing
  /** The files `chosen` of the listing as they are opened now, and those that could not be or that have more than one name. The process stands at the folder's top before and after. */
  open: (chosen: readonly FolderFile[]) => { files: OpenedFile[]; unopened: Unopened[] }
}

/** The look itself. `top`: what stood at `folder` when it was looked at. It leaves the process in whatever folder it ended in. */
function lookedAt(folder: string, top: BigIntStats, limits: FactoryFolderLimits): Looked | 'missing' | Unlisted {
  const files: FolderFile[] = []
  const passed: Left[] = []
  /** What each folder and each file of the listing was when it was looked at, by its path from the top. */
  const seen = new Map<string, BigIntStats>([['', top]])
  let looked = 0
  let cut = false

  /**
   * The names of the folder that the process stands in, in the order of their code units, as many as the look
   * still takes; else why the folder cannot be listed. `asked`, `askedIs`: a name that stands there and was
   * asked for before the listing, and what it is: it is taken whatever the order of the disk, and counted once,
   * also where the disk hands the same file under other capitals.
   */
  const namesHere = (asked?: string, askedIs?: BigIntStats): Listed[] | Unlisted => {
    const names: Listed[] = asked === undefined ? [] : [{ name: asked, isText: true }]
    looked += names.length
    try {
      // Each unit of a name that is listed so is one byte of it: the name comes whole, text or not.
      const opened = opendirSync('.', { encoding: 'latin1' })
      try {
        for (let entry = opened.readSync(); entry !== null && !cut; entry = opened.readSync()) {
          const bytes = Buffer.from(entry.name, 'latin1')
          const name = bytes.toString()
          if (name === asked) continue
          if (askedIs !== undefined && name.toLowerCase() === asked && isTheSame(standingAt(name), askedIs)) continue
          if (looked < limits.names) {
            looked += 1
            names.push({ name, isText: Buffer.from(name).equals(bytes) })
          } else cut = true
        }
      } finally {
        opened.closeSync()
      }
    } catch (error) {
      return withReason('unlisted', becauseOf(error))
    }
    return names.sort((a, b) => byCodeUnit(a.name, b.name))
  }

  /** Lists the folder that the process stands in. `self`: what it is; `at`: its path from the top, with "/" between its parts; `depth`: how many folders that is. */
  const walk = (self: BigIntStats, names: readonly Listed[], at: string, depth: number): void => {
    for (const { name, isText } of names) {
      if (!isText) {
        // A name whose bytes are no text is not asked for by its text and keeps no path: that text may be the name of another file.
        passed.push({ why: ledByADot(name) ? 'dot' : 'unseen' })
        continue
      }
      const here = at === '' ? name : `${at}/${name}`
      if (ledByADot(name)) {
        passed.push({ path: here, why: 'dot' })
        continue
      }
      const info = standingAt(name)
      // A name that is gone since the folder was listed cannot be told of.
      if (typeof info === 'string') passed.push({ path: here, why: 'unseen' })
      else if (info.isSymbolicLink()) passed.push({ path: here, why: 'link' })
      else if (info.isFile()) {
        files.push(fileAt(here, info))
        seen.set(here, info)
      } else if (!info.isDirectory()) passed.push({ path: here, why: 'notAFile' })
      else if (!isPlace(here)) passed.push({ path: here, why: 'notPartOfTheSpec' })
      else if (depth >= limits.depth) passed.push({ path: here, why: 'tooDeep' })
      else if (stepInto(name, info) !== 'in') passed.push({ path: here, why: 'unlisted' })
      else {
        seen.set(here, info)
        const inside = namesHere()
        if (typeof inside === 'string') passed.push({ path: here, why: 'unlisted' })
        else walk(info, inside, here, depth + 1)
        stepBack(self)
      }
    }
  }

  /** What the look saw at a path of its own listing. */
  const sawAt = (path: string): BigIntStats => {
    const saw = seen.get(path)
    if (saw === undefined) throw new Changed()
    return saw
  }

  const open: Looked['open'] = (chosen) => {
    const opened = new Map<string, OpenedFile>()
    const unopened: Unopened[] = []
    /** The folder that the process stands in, as the names from the top to it. */
    const stands: string[] = []
    /** Steps from that folder to the folder `to`, by bare names, each asked as in the listing. */
    const go = (to: readonly string[]): void => {
      let shared = 0
      while (shared < stands.length && shared < to.length && stands[shared] === to[shared]) shared += 1
      while (stands.length > shared) {
        stands.pop()
        stepBack(sawAt(stands.join('/')))
      }
      while (stands.length < to.length) {
        const name = to[stands.length]
        // A folder that could be entered when it was listed and cannot be now is not the folder that was listed.
        if (stepInto(name, sawAt([...stands, name].join('/'))) !== 'in') throw new Changed()
        stands.push(name)
      }
    }
    for (const file of [...chosen].sort((a, b) => byCodeUnit(a.path, b.path))) {
      const parts = file.path.split('/')
      const name = parts.pop() ?? ''
      go(parts)
      const bytes = bytesOf(name, sawAt(file.path))
      if (!Buffer.isBuffer(bytes)) unopened.push({ path: file.path, ...bytes })
      else opened.set(file.path, { path: file.path, bytes, ...(file.program === true ? { program: true } : {}) })
    }
    go([])
    // The files are opened folder by folder and handed on in the order in which they were chosen.
    return { files: chosen.flatMap((file) => opened.get(file.path) ?? []), unopened }
  }

  // A folder that is gone since it was looked at is said as any folder that is not there; one that may not be entered is not listed.
  const step = stepInto(folder, top)
  if (step !== 'in') return step === 'gone' ? 'missing' : step
  // factory.yaml is asked for by its own name: a folder is not told that it has none because the look ended before the disk handed it.
  const factoryFile = standingAt(FACTORY_FILE)
  const names = factoryFile === 'nothing' ? namesHere() : namesHere(FACTORY_FILE, typeof factoryFile === 'string' ? undefined : factoryFile)
  if (typeof names === 'string') return names
  walk(top, names, '', 0)
  return { listing: { files, passed, cut }, open }
}

/** The folder that a look comes back to: its path, and what stood there before the look. */
interface Start {
  path: string
  stood: BigIntStats
}

/** What a look that is not made fails with: the process could not come back to the folder that it stands in. */
const NO_WAY_BACK = 'The folder that the command runs in cannot be entered by its own path, so a factory folder cannot be looked at from it. Run the command from another folder.'

/** What a look fails with where the process cannot be put back in the folder that it stood in: that folder is gone from its path, or another stands there. */
const MOVED = 'The folder that the command runs in was moved or replaced while a factory folder was looked at. Run the command again.'

/** Steps back into the folder `start`. False where the step is refused. */
function putBack(start: Start): boolean {
  try {
    process.chdir(start.path)
  } catch {
    return false
  }
  if (!standsIn(start.stood)) throw new Error(MOVED)
  return true
}

/**
 * The folder that the process stands in, where the process can come back to it by its path; null where it
 * cannot: the system does not name the folder, or its path leads nowhere or to another folder (a folder above
 * gives no permission to pass, a name on the way is no text). The path is asked before it is stepped into, so
 * that nothing moves where it leads elsewhere; the step itself moves nothing where it leads here.
 */
function wayBack(): Start | null {
  let path: string
  try {
    path = process.cwd()
  } catch {
    return null
  }
  const stood = standingAt('.')
  if (typeof stood === 'string' || !isTheSame(standingAt(path), stood)) return null
  const start = { path, stood }
  return putBack(start) ? start : null
}

/**
 * What `look` answers of the folder at `folder`, or why the folder was not listed. A look steps the process
 * into the folder, so it is made only where the process can come back, and the process stands where it stood
 * before, whatever the look's end: where it cannot be put back there, the look fails and answers nothing.
 */
function inALook<Answer>(folder: string, limits: FactoryFolderLimits, look: (looked: Looked) => Answer): Answer | NotListed {
  // These four ends make no step: they are the same wherever the process stands.
  const top = standingAt(folder)
  if (top === 'nothing') return 'missing'
  if (typeof top === 'string') return top
  if (top.isSymbolicLink()) return 'link'
  if (!top.isDirectory()) return 'notAFolder'

  const start = wayBack()
  if (start === null) throw new Error(NO_WAY_BACK)
  try {
    const looked = lookedAt(folder, top, limits)
    return typeof looked === 'string' ? looked : look(looked)
  } catch (error) {
    if (error instanceof Changed) return 'changed'
    throw error
  } finally {
    // Only a look that left the folder is put back: no path is stepped into where the process stands in it still.
    if (!standsIn(start.stood) && !putBack(start)) throw new Error(MOVED)
  }
}

/**
 * What a folder holds by its names and sizes, or why it was not listed: no file is opened. `folder`: a path of
 * this computer; `limits`: the bounds of the look (the others are held where the files are chosen).
 */
export function listFactoryFolder(folder: string, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): FolderListing | NotListed {
  return inALook(folder, limits, ({ listing }) => listing)
}

/** A factory folder as it was read: which files are read and what is left, or why it is no factory folder that can be read; and those files as they were opened. */
export interface FolderRead {
  tree: FactoryTree | TreeRefused
  /** The files of the tree, with their bytes; none where the tree is refused. */
  files: OpenedFile[]
}

/**
 * A folder, listed, and the files of it that are read, opened in the same look. `leaveOut`: paths that are not
 * to be opened. A file that is listed and gives no permission to be opened, or that has more than one name, is
 * left and said with the rest.
 */
export function readFactoryFolder(folder: string, { leaveOut = [], limits = FACTORY_FOLDER_LIMITS }: { leaveOut?: readonly string[]; limits?: FactoryFolderLimits } = {}): FolderRead | NotListed {
  return inALook(folder, limits, ({ listing, open }): FolderRead => {
    const tree = factoryTree(listing, { limits, leaveOut })
    if ('refused' in tree) return { tree, files: [] }
    const { files, unopened } = open(tree.files)
    const kept = withoutUnopened(tree, unopened)
    return { tree: kept, files: 'refused' in kept ? [] : files }
  })
}
