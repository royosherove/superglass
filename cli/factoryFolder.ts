import { randomBytes } from 'node:crypto'
import { closeSync, constants, fstatSync, linkSync, lstatSync, mkdirSync, opendirSync, openSync, readSync, renameSync, unlinkSync, writeSync } from 'node:fs'
import type { BigIntStats } from 'node:fs'
import { byCodeUnit, FACTORY_FILE, FACTORY_FOLDER_LIMITS, factoryTree, filesForADisk, isPlace, ledByADot, withoutUnopened } from '../src/openFactory'
import type { Because, FactoryFolderLimits, FactoryTree, FolderFile, FolderListing, FolderRefused, FolderWritten, InTheWay, Left, NotListed, OpenedFile, TreeRefused, Unopened, WriteStopped } from '../src/openFactory'

/**
 * A factory folder (Open Factory Spec) as the disk has it: the one place that looks at the disk for one, and the
 * one that writes one (`writeFactoryFolder`, at the foot, by the same steps). It lists names and sizes, and
 * opens the files that are read and no other. What it reads may be a stranger's folder, and one that changes
 * while it is looked at, so:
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
 *   link), its bytes may stand outside the folder as well: none of them is read, and the file is left and said,
 *   with each of its names beside it that has the form of a file under way of a write (`ownSecondNames`).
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
 * was opened is asked again; a file that is another one by then, or of another size, ends the look. `anyNames`:
 * a file with more than one name is read as well: its bytes are held against others and handed to nobody.
 */
function bytesOf(name: string, looked: BigIntStats, anyNames = false): Buffer | Omit<Unopened, 'path'> {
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
    if (info.nlink > 1n && !anyNames) {
      const leftover = ownSecondNames(info)
      return leftover.length === 0 ? { severalNames: true } : { severalNames: true, leftover }
    }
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

/**
 * The steps between the folders below the top of a folder that was looked at. `stands`: the folder that the
 * process stands in, as the names from the top to it; `sawAt`: what the look saw at a path from the top. The
 * answer steps from that folder to the folder `to`, by bare names, each asked as it was looked at.
 */
function goingBy(stands: string[], sawAt: (path: string) => BigIntStats): (to: readonly string[]) => void {
  return (to) => {
    let shared = 0
    while (shared < stands.length && shared < to.length && stands[shared] === to[shared]) shared += 1
    while (stands.length > shared) {
      stands.pop()
      stepBack(sawAt(stands.join('/')))
    }
    while (stands.length < to.length) {
      const name = to[stands.length]
      // A folder that could be entered when it was looked at and cannot be now is not the folder that was looked at.
      if (stepInto(name, sawAt([...stands, name].join('/'))) !== 'in') throw new Changed()
      stands.push(name)
    }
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
    const go = goingBy([], sawAt)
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
 * What `work` answers, which may step the process into folders: 'changed' where a folder was another one than
 * was looked at. It is begun only where the process can come back, and the process stands where it stood
 * before, whatever the end: where it cannot be put back there, this fails and answers nothing.
 */
function andBack<Answer>(work: () => Answer): Answer | 'changed' {
  const start = wayBack()
  if (start === null) throw new Error(NO_WAY_BACK)
  try {
    return work()
  } catch (error) {
    if (error instanceof Changed) return 'changed'
    throw error
  } finally {
    // Only work that left the folder is put back: no path is stepped into where the process stands in it still.
    if (!standsIn(start.stood) && !putBack(start)) throw new Error(MOVED)
  }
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

  return andBack(() => {
    const looked = lookedAt(folder, top, limits)
    return typeof looked === 'string' ? looked : look(looked)
  })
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

/** Whether the folder that the process stands in holds nothing; else why it cannot be listed. */
function holdsNothing(): boolean | Unlisted {
  try {
    const opened = opendirSync('.')
    try {
      return opened.readSync() === null
    } finally {
      opened.closeSync()
    }
  } catch (error) {
    return withReason('unlisted', becauseOf(error))
  }
}

/**
 * What stands at `name` of the folder that the process stands in, where a file with these bytes belongs:
 * nothing; a plain file with the same bytes; a plain file with other bytes, as what it is; or what is in the
 * way. A file of another size is not opened.
 */
function heldAgainst(name: string, bytes: Uint8Array): 'nothing' | 'same' | BigIntStats | InTheWay {
  const info = standingAt(name)
  if (info === 'nothing') return 'nothing'
  if (typeof info === 'string') return 'unread'
  if (info.isSymbolicLink()) return 'link'
  if (info.isDirectory()) return 'folder'
  if (!info.isFile()) return 'notAFile'
  if (info.size !== BigInt(bytes.length)) return info
  const there = bytesOf(name, info, true)
  if (!Buffer.isBuffer(there)) return 'unread'
  return there.equals(bytes) ? 'same' : info
}

/**
 * Makes the file `name` in the folder that the process stands in, a new file and never one that is there, and
 * hands it open for writing. A program may be run by whoever the mask of the person lets; no file gets another bit.
 */
const openedNew = (name: string, program: OpenedFile['program']): number => openSync(name, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, program === true ? 0o777 : 0o666)

/** Writes these bytes into the file that was opened and closes it. It hands back which file that is, as the system says of what is open and not of a name. */
function filled(opened: number, bytes: Uint8Array): BigIntStats {
  try {
    for (let at = 0; at < bytes.length; ) at += writeSync(opened, bytes, at, bytes.length - at)
    return fstatSync(opened, { bigint: true })
  } finally {
    closeSync(opened)
  }
}

/**
 * A name of the writer's own for a file under way, in the folder of the file: short whatever the file is
 * called, so that every name that may be written can be, and led by a dot, so that a look passes it over.
 */
const ownName = (): string => `.${randomBytes(6).toString('hex')}.tmp`

/** The form of `ownName`. */
const OWN_NAME = /^\.[0-9a-f]{12}\.tmp$/

/**
 * The names of the writer's own form, in the folder that the process stands in, that are second names of the
 * very file `file`: a write that was cut after the file had its name leaves one. None is touched.
 */
function ownSecondNames(file: BigIntStats): string[] {
  const names: string[] = []
  try {
    const opened = opendirSync('.')
    try {
      for (let entry = opened.readSync(), looked = 0; entry !== null && looked < FACTORY_FOLDER_LIMITS.names; entry = opened.readSync(), looked += 1) {
        if (OWN_NAME.test(entry.name) && isTheSame(standingAt(entry.name), file)) names.push(entry.name)
      }
    } finally {
      opened.closeSync()
    }
  } catch {
    // A folder that cannot be listed names what it gave until then.
  }
  return names.sort(byCodeUnit)
}

/** Takes away a file that the writer made under a name of its own. False where it still stands. */
function takenAway(name: string): boolean {
  try {
    unlinkSync(name)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
  }
}

/** What a disk says where it gives a file no second name. */
const NO_SECOND_NAME = ['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS']

/**
 * Gives the whole file `written` the name `name`, at which nothing stood when the folder was looked at: as a
 * second name, which the system refuses where something stands there by now, and the first name is then taken
 * away. Nothing is written over: where something stands there, the write ends.
 */
function takeNewName(written: string, name: string): void {
  try {
    linkSync(written, name)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? ''
    if (code === 'EEXIST') throw new Changed()
    if (!NO_SECOND_NAME.includes(code)) throw error
    // Such a disk has no step that refuses a name that is taken: the name is asked once more, then taken.
    if (standingAt(name) !== 'nothing') throw new Changed()
    renameSync(written, name)
    return
  }
  unlinkSync(written)
}

/** A file as it is written: what stood at its path when the folder was looked at. */
interface Planned {
  file: OpenedFile
  /** The folders of its path, from the top. */
  folders: string[]
  name: string
  stood: 'nothing' | 'same' | BigIntStats
}

/** The work of `writeFactoryFolder` once the folder stands. `top`: what stood at `folder` when it was looked at. `newOrEmpty`: the folder must hold nothing. It leaves the process in whatever folder it ended in. */
function writtenInto(folder: string, top: BigIntStats, files: readonly OpenedFile[], replace: boolean, moved: ReadonlyArray<{ from: string }>, newOrEmpty: boolean): FolderWritten | FolderRefused | WriteStopped {
  const step = stepInto(folder, top)
  if (step !== 'in') return { refused: 'folder', why: step === 'gone' ? 'changed' : step }
  if (newOrEmpty) {
    const empty = holdsNothing()
    if (empty !== true) return { refused: 'folder', why: empty === false ? 'notEmpty' : empty }
  }
  // A folder that holds other things and no factory.yaml is somebody's own: it gets no file unless writing over is asked.
  else if (!replace && standingAt(FACTORY_FILE) === 'nothing') {
    const empty = holdsNothing()
    if (empty !== true) return { refused: 'folder', why: empty === false ? 'otherThings' : empty }
  }

  /** What each folder was when it was looked at or made, by its path from the top. */
  const seen = new Map<string, BigIntStats>([['', top]])
  const stands: string[] = []
  const go = goingBy(stands, (path) => {
    const saw = seen.get(path)
    if (saw === undefined) throw new Changed()
    return saw
  })
  /** Steps to the folder `to` as far as its folders were looked at. */
  const goKnown = (to: readonly string[]): void => {
    let known = 0
    while (known < to.length && seen.has(to.slice(0, known + 1).join('/'))) known += 1
    go(to.slice(0, known))
  }
  /** Steps to the folder `to` and makes nothing: 'there'; 'nothing' where a folder of it is not there; else what stands in the way of the next step. */
  const reach = (to: readonly string[]): 'there' | 'nothing' | InTheWay => {
    goKnown(to)
    while (stands.length < to.length) {
      const name = to[stands.length]
      const info = standingAt(name)
      if (info === 'nothing') return 'nothing'
      if (typeof info === 'string') return 'unread'
      if (info.isSymbolicLink()) return 'link'
      if (!info.isDirectory()) return 'notAFolder'
      if (stepInto(name, info) !== 'in') return 'unread'
      stands.push(name)
      seen.set(stands.join('/'), info)
    }
    return 'there'
  }
  /** Steps to the folder `to` and makes each folder of it that is not there. A name at which something stands that was not looked at ends the write. */
  const goMaking = (to: readonly string[]): void => {
    goKnown(to)
    while (stands.length < to.length) {
      const name = to[stands.length]
      try {
        mkdirSync(name)
      } catch (error) {
        throw (error as NodeJS.ErrnoException).code === 'EEXIST' ? new Changed() : error
      }
      const info = standingAt(name)
      if (typeof info === 'string' || !info.isDirectory() || stepInto(name, info) !== 'in') throw new Changed()
      stands.push(name)
      seen.set(stands.join('/'), info)
    }
  }

  // The whole folder is looked at before a folder is made or a byte is written.
  const inTheWay = new Map<string, InTheWay>()
  const plan: Planned[] = []
  for (const file of files) {
    const folders = file.path.split('/')
    const name = folders.pop() ?? ''
    const reached = reach(folders)
    if (reached === 'nothing') plan.push({ file, folders, name, stood: 'nothing' })
    else if (reached !== 'there') inTheWay.set([...stands, folders[stands.length]].join('/'), reached)
    else {
      const stood = heldAgainst(name, file.bytes)
      if (typeof stood === 'string' && stood !== 'nothing' && stood !== 'same') inTheWay.set(file.path, stood)
      else plan.push({ file, folders, name, stood })
    }
  }
  if (inTheWay.size > 0) return { refused: 'inTheWay', inTheWay: [...inTheWay].map(([path, is]) => ({ path, is })) }
  const differ = plan.flatMap(({ file, stood }) => (typeof stood === 'string' ? [] : [file.path]))
  if (differ.length > 0 && !replace) return { refused: 'differ', differ }

  /** Every file and every folder that this write has under its own path: none of them stays under an old name. */
  const own = new Set(files.flatMap(({ path }) => path.split('/').map((_, depth, parts) => parts.slice(0, depth + 1).join('/'))))
  const standsUnder = (old: string): boolean => {
    const folders = old.split('/')
    const name = folders.pop() ?? ''
    return ![...folders, name].some((part) => part === '' || ledByADot(part)) && reach(folders) === 'there' && typeof standingAt(name) !== 'string'
  }
  const done: FolderWritten = { made: [], replaced: [], unchanged: [], programs: [], stays: [...new Set(moved.map(({ from }) => from))].filter((old) => !own.has(old) && standsUnder(old)) }

  const written: string[] = []
  for (const [nth, { file, folders, name, stood }] of plan.entries()) {
    if (stood === 'same') {
      done.unchanged.push(file.path)
      continue
    }
    let underway: string | undefined
    try {
      // The folder that was named is asked by its path before each file: where another stands there by now, the write ends.
      if (!isTheSame(standingAt(folder), top)) throw new Changed()
      goMaking(folders)
      const own = ownName()
      const opened = openedNew(own, file.program)
      // The name is this write's own only now that the open has made the file: what stood there before is never taken away.
      underway = own
      const whole = filled(opened, file.bytes)
      if (stood === 'nothing') takeNewName(underway, name)
      else {
        // The file that is written over is the one that was looked at: one rename puts the whole new file in its place.
        if (!isTheSame(standingAt(name), stood)) throw new Changed()
        renameSync(underway, name)
      }
      // The name is held against the file that was opened: where something else was put under the name under way, the write ends.
      if (!isTheSame(standingAt(name), whole)) throw new Changed()
    } catch (error) {
      const leftBehind = underway !== undefined && !takenAway(underway) ? [...folders, underway].join('/') : undefined
      const left = plan.slice(nth).filter((one) => one.stood !== 'same').length
      return { stopped: { at: file.path, ...(error instanceof Changed ? { changed: true as const } : { error }), written, left, ...(leftBehind === undefined ? {} : { leftBehind }) } }
    }
    written.push(file.path)
    ;(stood === 'nothing' ? done.made : done.replaced).push(file.path)
    if (file.program === true) done.programs.push(file.path)
  }
  const leftover: NonNullable<FolderWritten['leftover']> = []
  try {
    for (const { file, folders, name, stood } of plan) {
      if (stood !== 'same' || reach(folders) !== 'there') continue
      const whole = standingAt(name)
      if (typeof whole === 'string' || whole.nlink < 2n) continue
      for (const second of ownSecondNames(whole)) leftover.push({ file: file.path, name: [...folders, second].join('/') })
    }
  } catch {
    // A folder that changed or cannot be listed has its names said by the next write: every file is written.
  }
  return leftover.length === 0 ? done : { ...done, leftover }
}

/**
 * Writes the files of a factory folder into `folder`, a path of this computer, and nowhere else. `handed`: the
 * files, by their paths from the top: each is asked once more whether it may stand on a disk
 * (`filesForADisk`), and where one may not, nothing is written. `moved`: the folders and files that stand under
 * another name now: one that is still there under its old name is named in the answer and left.
 * - A FOLDER THAT IS NOT THERE IS MADE, with the folders above it; a link or a file under that name is refused.
 * - THE WHOLE FOLDER IS LOOKED AT FIRST, by the steps of the look above: no link is followed. Where a link, a
 *   folder or anything that is no plain file stands where a file belongs, or a file or a link where a folder
 *   belongs, nothing is written. A file with the same bytes is left and never opened for writing.
 * - NOTHING IS WRITTEN OVER UNLESS `replace` IS SET: where a file differs, nothing at all is written. With it,
 *   the files that differ are written over, and no other file is touched.
 * - A FILE HAS ITS NAME ONLY WHEN IT IS WHOLE: it is made new under a name of the writer, in its own folder,
 *   and then takes its name in one step. A name at which something stands that was not looked at is not
 *   written over: the write ends there. So it does where the name, once taken, is not the file that was opened.
 * - WITH `newOrEmpty` THE FOLDER MUST BE NOT THERE OR HOLD NOTHING AT ALL, asked in the same look: a file that
 *   begins with a dot, an empty folder and a factory.yaml of an earlier write each count as something, and
 *   `replace` is never honoured.
 * - NOTHING IS DELETED but a file that this write made under a name of its own. A name of that form that an
 *   earlier write, cut on the way, left as a second name of a file that stands whole is named and left.
 * - THE FIRST WRITE THAT THE SYSTEM REFUSES ENDS IT: the files before it are whole, and the same call again
 *   writes the rest.
 * It steps the process as a look does, so a process whose other threads read by a relative path must not call it.
 */
export function writeFactoryFolder(
  folder: string,
  handed: readonly OpenedFile[],
  { replace = false, moved = [], newOrEmpty = false }: { replace?: boolean; moved?: ReadonlyArray<{ from: string }>; newOrEmpty?: boolean } = {},
): FolderWritten | FolderRefused | WriteStopped {
  const asked = filesForADisk(handed)
  if ('unwritable' in asked) return { refused: 'names', unwritable: asked.unwritable }
  let top = standingAt(folder)
  if (top === 'nothing') {
    try {
      mkdirSync(folder, { recursive: true })
    } catch (error) {
      return { stopped: { at: '', error, written: [], left: asked.files.length } }
    }
    top = standingAt(folder)
  }
  if (typeof top === 'string') return { refused: 'folder', why: top === 'nothing' ? 'changed' : top }
  if (top.isSymbolicLink()) return { refused: 'folder', why: 'link' }
  if (!top.isDirectory()) return { refused: 'folder', why: 'notAFolder' }
  const stood = top
  const answer = andBack(() => writtenInto(folder, stood, asked.files, replace && !newOrEmpty, moved, newOrEmpty))
  return answer === 'changed' ? { refused: 'folder', why: 'changed' } : answer
}
