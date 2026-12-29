import { createHash, randomBytes } from 'node:crypto'
import { closeSync, existsSync, openSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { isRecord, showBare } from '../src/api/fields'
import { isExtensionId, parseExtension, serializeExtension, textAsJson } from '../src/extend/format'
import type { Extension } from '../src/extend/format'
import type { Known } from '../src/extend/known'
import type { InTheWay, NewestRead, Pile, ShelfAnswer, ShelfKeeper } from '../src/extend/shelf'
import { fileNameParts, fileNameWritten, fileNamesRead } from '../src/model/fileEnds'
import { HISTORY_FOLDER } from './history'
import { inFileHeld, inFolderHeld, isOwnFolder, seenAt } from './keptFolder'
import { EXTENSIONS_FOLDER, fileMark, FilesRead, namesIn, PILE_SUFFIX, pileOf, shelfFileText } from './shelfFiles'
import { StepFolders } from './stepFolders'

/** The keeper of the workspace's shelf: where its states lie on the disk, and what is in the way there. What the shelf is and how its files are named is said in ./extensions.ts. */

/** How many names are tried for one state: another process may lay one of the same id in the same moment. */
const STATE_NAMES_TRIED = 8

/** The number that the name of a state begins with, by which the states of a pile are ordered; 0 for a name with none. */
const stampOf = (name: string | undefined): number => Number.parseInt(name ?? '', 10) || 0

/** Two names of states, the older first. */
const byStamp = (a: string, b: string): number => Math.sign(stampOf(a) - stampOf(b)) || a.localeCompare(b)

/** Writes a file that is not there yet, and never writes over what bears its name. "taken" where the name is borne; "failed" where it could not be written whole: then nothing of it is left. */
function layNew(file: string, text: string): 'laid' | 'taken' | 'failed' {
  let handle: number
  try {
    handle = openSync(file, 'wx')
  } catch (error) {
    return (error as { code?: unknown } | null)?.code === 'EEXIST' ? 'taken' : 'failed'
  }
  try {
    writeFileSync(handle, text, 'utf8')
    return 'laid'
  } catch {
    drop(file)
    return 'failed'
  } finally {
    closeSync(handle)
  }
}

/** Removes a file that may not be there, or may not be removable: what is left behind is passed over when the folder is read. */
function drop(file: string): void {
  try {
    rmSync(file, { force: true })
  } catch {
    // Left where it is.
  }
}

/** The id that a name of the folder holds: none for a name that begins with a dot, or that has no ending of an extension's file. */
function idOfFile(name: string): string | undefined {
  return name.startsWith('.') ? undefined : fileNameParts('extension', name)?.stem
}

/** The stamps that the shelf writes into a file that it keeps. */
const STAMPS = ['by', 'made', 'changed', 'accepted', 'on'] as const

/** Whether a text that is not read as a kept file was never added: it holds no stamp of the shelf, and the door takes it as a file that is sent. */
function neverAdded(text: string): boolean {
  const held = textAsJson(text)
  if (!('value' in held) || !isRecord(held.value)) return false
  const said = held.value
  return STAMPS.every((stamp) => !Object.hasOwn(said, stamp)) && parseExtension(text).ok
}

/** What a kept file's text is, under the id its name gives: null for a file whose name is not its id. */
function entryOf(id: string, text: string): Known | null {
  const read = parseExtension(text, { kept: true })
  if (!read.ok) return { id, extension: null, fault: neverAdded(text) ? COPIED_NOT_ADDED : read.problems[0] }
  return read.extension.id === id ? { id, extension: read.extension } : null
}

/** In the order they came (when each was made); what is not read comes last, by its name. */
function byArrival(a: Known, b: Known): number {
  if (!a.extension || !b.extension) return a.extension ? -1 : b.extension ? 1 : a.id.localeCompare(b.id)
  return a.extension.made.localeCompare(b.extension.made) || a.id.localeCompare(b.id)
}

/** What the keeper answers where the folder cannot take a file: the machine's own error and path stay out of it. */
const CANNOT_WRITE = `This workspace cannot keep extensions: "${EXTENSIONS_FOLDER}" in its folder cannot be read or written to. Make it a folder that this server may read and write to, then send this again.`

/** What the keeper answers where what stood could not be kept before a change of it. `id` is that of an extension, so it is said as it is. */
const cannotKeep = (id: string): string =>
  `The state of "${id}" before this change could not be kept in "${EXTENSIONS_FOLDER}/${HISTORY_FOLDER}", so nothing was changed. Make that a folder that this server may read and write to, or move it out of "${EXTENSIONS_FOLDER}", then send this again.`

/** What the keeper answers where a state in the history has so large a number that none comes after it. `holds` is the id whose folder of states has it. */
const numberTooLarge = (holds: string): string =>
  `A file in "${EXTENSIONS_FOLDER}/${HISTORY_FOLDER}/${holds}" has so large a number in its name that no state can be kept after it, so nothing was changed. Move that folder out of "${EXTENSIONS_FOLDER}/${HISTORY_FOLDER}", then send this again.`

/** What the keeper answers where a step cannot read what its id has now: the file is a link, no file or closed to the server. `id` is that of an extension, as in `cannotKeep`. */
const cannotRead = (id: string): string =>
  `What "${EXTENSIONS_FOLDER}" holds under "${id}" is a link or cannot be read, so nothing was changed. Put the file itself there or move it away, then send this again.`

/** What the keeper answers where the file of an id is another one at the write than the step read. */
const changedMeanwhile = (id: string): string => `The file of "${id}" in "${EXTENSIONS_FOLDER}" was changed by something else in the same moment, so nothing was changed here. Send this again.`

/** What the keeper answers where one of its folders is a link: each is a folder of the workspace itself. `named` is that folder from the workspace. */
const linkSaid = (named: string): string => `"${named}" in the workspace is a link, not a real folder, so nothing is kept there.`

/** What the keeper answers where a file stands in the place of a folder inside the shelf's own. `named` as in `linkSaid`. */
const noFolderSaid = (named: string): string => `"${named}" in the workspace is not a folder, so nothing is kept there. Move it away, then send this again.`

/**
 * What is said of a file that a person copied into the folder: the shelf never wrote it, and a put over it is
 * refused. A tool reads this sentence as the page does, so it says who can move the file out and add it.
 */
const COPIED_NOT_ADDED = 'This file was copied here and is not added. A person can move it out of this folder and add it with "Add from a file".'

/**
 * What is said of an id that has more than one file in the folder: its files by their names, each as `showBare`
 * names a text, and a way on that loses none of them. `whose` is what the sentence is said of: "It" behind the
 * id in a list, or the id between quotation marks.
 */
function severalFiles(whose: string, names: readonly string[]): string {
  const said = names.map((name) => showBare(name))
  return `${whose} has ${names.length} files in the workspace's folder "${EXTENSIONS_FOLDER}", ${said.slice(0, -1).join(', ')} and ${said.at(-1)}: the app reads none of them until only one is left (move the others out or rename them).`
}

/** A short mark of a file's text: another text, another mark. A tab that holds a state reads it anew when its mark differs. */
function markOf(text: string): string {
  return createHash('sha1').update(text).digest('base64url').slice(0, 16)
}

/** What the file of an id is: an extension, or a fault, or neither where its name is not its id; with the mark of its text. */
interface Looked {
  entry: Known | null
  mark: string
}

/** The step that is running: its id, the folders it holds, and what the id had when it began. */
interface Step {
  id: string
  folders: StepFolders
  /** What the id has, read once as the step begins; undefined where it has no file. */
  has: Looked | undefined
  /** The mark of the file that was read, or that the step wrote since (`fileMark`); null where there was none, or several. */
  file: string | null
}

/** The folders of a step by their place in `StepFolders`: the shelf's, the history's and that of the id's piles. */
const SHELF = 0
const PAST = 1
const PILES = 2

/**
 * Where the workspace's shelf keeps its states: the folder `extensions/`, and `.history/<id>/` inside it.
 *
 * Each of the three folders is a folder of the workspace itself, or is not there yet. Of a link in place of one
 * nothing is written, taken out or read of the history through it. An extension in a folder `extensions` that is
 * a link is still read and listed.
 *
 * A STEP HOLDS ITS FOLDERS OPEN FROM ITS BEGINNING TO ITS END (`during`, ./stepFolders.ts): it reads the state
 * before it beneath the folders that it opened, never through a link, and keeps, writes and takes out beneath the
 * same ones. A folder that is a link when the step begins refuses it. Right before a file gets its name, is kept or
 * goes, the step asks whether its folders still stand under their names, and before what the id has is written over
 * or taken out, whether its file is still the one that was read. Where one of them is not so, nothing is.
 */
export class FolderKeeper implements ShelfKeeper {
  private readonly dir: string
  /** The folder of the earlier states, inside the folder of the shelf. */
  private readonly history: string
  /** The files of the shelf as they were last read: what each is to the list, and the mark of its text. */
  private readonly seen = new FilesRead<Looked>()
  /** The states of the piles that were read: the last state of what was taken out is asked for at every list. */
  private readonly seenStates = new FilesRead<Extension | null>()
  /** The state this keeper laid last, on whatever pile, by the stamp in its name. */
  private lastLaid: { pile: Pile; id: string; stamp: number } | null = null
  /** The step that is running; null between steps, where the list and the piles are read by the paths of their folders. */
  private step: Step | null = null

  constructor(dir: string) {
    this.dir = dir
    this.history = path.join(dir, HISTORY_FOLDER)
  }

  during(id: string, step: () => ShelfAnswer, refused: (inTheWay: string) => ShelfAnswer): ShelfAnswer {
    // An id that is none has no file and no folder: the step finds nothing.
    if (!isExtensionId(id)) return step()
    let folders: StepFolders
    try {
      folders = new StepFolders(this.dir, HISTORY_FOLDER, id)
    } catch {
      return refused(this.inTheWay(id) ?? CANNOT_WRITE)
    }
    const around = this.step
    try {
      const began: Step = { id, folders, has: undefined, file: null }
      if (!this.readInto(began)) return refused(cannotRead(id))
      this.step = began
      return step()
    } finally {
      this.step = around
      folders.letGo()
    }
  }

  /** Reads what the id of a step has now, beneath the folder that the step holds. False where something lies there that is not read: a link, no file, or one that may not be opened. */
  private readInto(step: Step): boolean {
    const at = step.folders.at(SHELF)
    const lying = at === null ? [] : this.lying(step.id, at)
    if (at === null || lying.length === 0) return true
    if (lying.length > 1) {
      step.has = severalLooked(step.id, lying)
      return true
    }
    const lies = path.join(at, lying[0])
    const has = inFileHeld(lies, (handle, info) => {
      step.file = fileMark(info)
      return this.seen.lookAt(this.fileOf(step.id, lying), info, (size) => looked(step.id, handle, size))
    })
    // One that went since the folder was looked at is a file that is not there.
    if (has === 'unread') return seenAt(lies) === undefined
    if (has !== 'absent') step.has = has
    return true
  }

  /** The step that is running: a state is written, kept and taken out by a step alone. */
  private get running(): Step {
    if (this.step === null) throw new Error('What this shelf holds changes in a step alone.')
    return this.step
  }

  entries(): Known[] {
    const ids = new Set(namesIn(this.step ? this.step.folders.at(SHELF) : this.dir).flatMap((name) => idOfFile(name) ?? []))
    return [...ids].flatMap((id) => this.look(id)?.entry ?? []).sort(byArrival)
  }

  read(id: string): Extension | undefined {
    // An id that is none names no file: nothing a request wrote ever becomes a path.
    return isExtensionId(id) ? (this.look(id)?.entry?.extension ?? undefined) : undefined
  }

  /** The mark of what the file of an id holds now; undefined where no file is there. */
  markOf(id: string): string | undefined {
    return isExtensionId(id) ? this.look(id)?.mark : undefined
  }

  write(extension: Extension): InTheWay | null {
    const { id } = extension
    const { folders } = this.running
    const text = serializeExtension(extension)
    try {
      const at = folders.made(SHELF)
      const lying = this.lying(id, at)
      if (lying.length > 1) return { says: severalFiles(`"${id}"`, lying), overtaken: true }
      const file = this.fileOf(id, lying)
      const lies = path.join(at, path.basename(file))
      const temporary = path.join(at, `.${id}.${randomBytes(6).toString('hex')}.tmp`)
      const has: Looked = { entry: entryOf(id, text), mark: markOf(text) }
      try {
        writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' })
        // Asked before the file gets its name: what lies under that name after it may be another program's.
        const mark = inFileHeld(temporary, (_handle, info) => fileMark(info))
        folders.mustStand()
        if (!this.hasStill(lies)) {
          drop(temporary)
          return { says: changedMeanwhile(id), overtaken: true }
        }
        renameSync(temporary, lies)
        this.seen.wrote(file, has, mark)
        this.running.file = mark
      } catch (error) {
        drop(temporary)
        throw error
      }
      this.running.has = has
      return null
    } catch {
      return { says: this.inTheWay(id) ?? CANNOT_WRITE }
    }
  }

  remove(id: string): InTheWay | null {
    const { folders } = this.running
    const at = folders.at(SHELF)
    if (at === null) return null
    try {
      const lying = this.lying(id, at)
      if (lying.length > 1) return { says: severalFiles(`"${id}"`, lying), overtaken: true }
      const file = this.fileOf(id, lying)
      const lies = path.join(at, path.basename(file))
      folders.mustStand()
      if (!this.hasStill(lies)) return { says: changedMeanwhile(id), overtaken: true }
      rmSync(lies, { force: true })
      this.seen.forget(file)
      this.running.has = undefined
      return null
    } catch {
      return { says: this.inTheWay(id) ?? CANNOT_WRITE }
    }
  }

  stillHolds(id: string): boolean {
    const at = this.running.folders.at(SHELF)
    if (at === null) return false
    const lying = this.lying(id, at)
    return lying.length === 1 && this.hasStill(path.join(at, lying[0]))
  }

  /**
   * Whether the file of the step's id is still what the step read, or wrote since, or still none. It is opened as it
   * was for that read: a system may name the disk of a file otherwise by its path than by the open file. Where its
   * mark is another one all the same, its text decides: not every disk says the same number and time at each look.
   */
  private hasStill(lies: string): boolean {
    const { id, file, has } = this.running
    const still = inFileHeld(lies, (handle, info) => fileMark(info) === file || (has !== undefined && has.mark !== '' && looked(id, handle, info.size).mark === has.mark))
    return still === 'absent' ? file === null : still === true
  }

  remember(pile: Pile, state: Extension, lastOfAll = false): { name: string } | InTheWay {
    const { id } = state
    try {
      return this.rememberIn(this.running.folders.made(PILES), pile, state, lastOfAll)
    } catch {
      return { says: this.inTheWay(id) ?? cannotKeep(id) }
    }
  }

  /** Keeps a state in the folder of the piles of its id, which is held open as `at`. */
  private rememberIn(at: string, pile: Pile, state: Extension, lastOfAll: boolean): { name: string } | InTheWay {
    const { id } = state
    const text = serializeExtension(state)
    // Names are ordered by time, and never twice the same: two states of one millisecond stay two, and of two ids
    // whose piles were laid on in one millisecond the later still comes last (`remembered`). What must come last of
    // all does so too where a name in the history says a later time than the clock.
    const before = [id, ...(lastOfAll ? this.remembered(pile).slice(-1) : [])].map((one) => ({ id: one, stamp: stampOf(this.states(pile, one).at(-1)) }))
    const last = [...before, ...this.laidLast()].reduce((one, other) => (other.stamp > one.stamp ? other : one))
    const first = Math.max(Date.now(), last.stamp + 1)
    if (!Number.isSafeInteger(first)) {
      this.tidy(id)
      return { says: numberTooLarge(last.id) }
    }
    for (let stamp = first; stamp < first + STATE_NAMES_TRIED && Number.isSafeInteger(stamp); stamp += 1) {
      const name = `${String(stamp).padStart(15, '0')}${PILE_SUFFIX[pile]}`
      this.running.folders.mustStand()
      const laid = layNew(path.join(at, name), text)
      if (laid === 'taken') continue
      if (laid === 'failed') break
      // Kept is what a put back would find: the newest of its pile, and one that reads.
      if (this.states(pile, id).at(-1) === name && this.stateIn(id, name)) {
        this.lastLaid = { pile, id, stamp }
        return { name }
      }
      this.dropState(id, name)
      break
    }
    this.tidy(id)
    return { says: cannotKeep(id) }
  }

  /** The state that this keeper laid last, for as long as a state can come after it: one whose number is too large counts only while it lies there, so that its folder can be moved out. */
  private laidLast(): { id: string; stamp: number }[] {
    const laid = this.lastLaid
    if (laid === null) return []
    const lies = Number.isSafeInteger(laid.stamp + 1) || this.states(laid.pile, laid.id).some((name) => stampOf(name) === laid.stamp)
    return lies ? [laid] : []
  }

  liesBefore(pile: Pile, state: Extension, name: string): boolean {
    const text = serializeExtension(state)
    return this.states(pile, state.id)
      .filter((one) => byStamp(one, name) < 0)
      .flatMap((one) => this.stateIn(state.id, one) ?? [])
      .some((older) => serializeExtension(older) === text)
  }

  trim(pile: Pile, id: string, most: number): void {
    const kept = this.states(pile, id)
    for (const old of kept.slice(0, Math.max(0, kept.length - most))) this.dropState(id, old)
  }

  newest(pile: Pile, id: string): NewestRead {
    const names: string[] = []
    // A state that no longer passes the door (a file changed by hand) is named too, and the one before it is tried.
    // One that cannot be read now is no such state: it stays, and may be read at another time.
    for (const name of this.states(pile, id).reverse()) {
      const state = this.stateIn(id, name)
      if (state === undefined) continue
      names.push(name)
      if (state) return { state, names }
    }
    return { state: undefined, names }
  }

  drop(id: string, names: readonly string[]): void {
    for (const name of names) this.dropState(id, name)
    this.tidy(id)
  }

  remembered(pile: Pile): string[] {
    if (this.step === null && !(isOwnFolder(this.dir) && isOwnFolder(this.history))) return []
    return namesIn(this.step ? this.step.folders.at(PAST) : this.history)
      .flatMap((id) => {
        const newest = this.states(pile, id).at(-1)
        return newest === undefined ? [] : [{ id, newest }]
      })
      .sort((a, b) => stampOf(a.newest) - stampOf(b.newest) || a.id.localeCompare(b.id))
      .map((one) => one.id)
  }

  forget(pile: Pile, id: string): void {
    this.drop(id, this.states(pile, id))
  }

  /** The names of an id's files that lie in the folder, in the order in which the endings are read. The disk is asked at each call. In a folder that a step holds (`at`) a link lies there too, wherever it leads. */
  private lying(id: string, at?: string): string[] {
    return fileNamesRead('extension', id).filter((name) => (at === undefined ? existsSync(path.join(this.dir, name)) : seenAt(path.join(at, name)) !== undefined))
  }

  /** The file of an id as it lies: the first of its files that are there, else the name that a new file is written with. */
  private fileOf(id: string, lying: readonly string[]): string {
    return path.join(this.dir, lying[0] ?? fileNameWritten('extension', id))
  }

  /** The folders that the states of an id lie in, each inside the one before it: the shelf's, the history's and that of the id's piles. */
  private foldersOf(id: string): string[] {
    return [this.dir, this.history, this.pilesOf(id)]
  }

  /** The folder that holds both piles of an id. */
  private pilesOf(id: string): string {
    return path.join(this.history, id)
  }

  /**
   * Runs a read on the folder of an id's piles, by the way to it: in a step the folder that the step holds, or for
   * another id the one inside the history that it holds, open for as long as the read lasts. Undefined where the id
   * has none, or a link stands on the way to it.
   */
  private inPiles<T>(id: string, read: (at: string) => T): T | undefined {
    if (!isExtensionId(id)) return undefined
    if (this.step === null) return this.holdsPiles(id) ? read(this.pilesOf(id)) : undefined
    const at = this.step.folders.at(id === this.step.id ? PILES : PAST)
    if (at === null) return undefined
    if (id === this.step.id) return read(at)
    try {
      return inFolderHeld(path.join(at, id), read)
    } catch {
      return undefined
    }
  }

  /** Whether the piles of an id lie in the workspace itself: each folder on the way to them is there, and none is a link. */
  private holdsPiles(id: string): boolean {
    return this.foldersOf(id).every(isOwnFolder)
  }

  /** Why nothing is written for an id: the first of its folders that is there and is no folder of its own. Null where there is none. */
  private inTheWay(id: string): string | null {
    for (const folder of this.foldersOf(id)) {
      const seen = seenAt(folder)
      if (seen === undefined) return null
      if (seen === 'unseen') return CANNOT_WRITE
      const named = path.relative(path.dirname(this.dir), folder).split(path.sep).join('/')
      if (seen.isSymbolicLink()) return linkSaid(named)
      if (!seen.isDirectory()) return folder === this.dir ? CANNOT_WRITE : noFolderSaid(named)
    }
    return null
  }

  /** The names of the states on a pile of an id, oldest first. */
  private states(pile: Pile, id: string): string[] {
    const names = this.inPiles(id, (at) => namesIn(at)) ?? []
    return names.filter((name) => pileOf(name) === pile).sort(byStamp)
  }

  /** A state of an id as its file holds it: null where the file was read and does not pass the door, undefined where it could not be read, as of a link. */
  private stateIn(id: string, name: string): Extension | null | undefined {
    const state = this.inPiles(id, (at) =>
      inFileHeld(path.join(at, name), (handle, info) =>
        this.seenStates.lookAt(path.join(this.pilesOf(id), name), info, (size) => {
          const read = shelfFileText(handle, size)
          return 'text' in read ? (entryOf(id, read.text)?.extension ?? null) : null
        }),
      ),
    )
    return typeof state === 'string' ? undefined : state
  }

  private dropState(id: string, name: string): void {
    this.inPiles(id, (at) => {
      if (!this.running.folders.stand()) return
      drop(path.join(at, name))
      this.seenStates.forget(path.join(this.pilesOf(id), name))
    })
  }

  /** The folder of an id's piles goes with its last state. */
  private tidy(id: string): void {
    const { folders, id: own } = this.running
    const at = folders.at(PAST)
    if (at === null || !folders.stand()) return
    try {
      rmdirSync(path.join(at, id))
    } catch {
      // Not there, or not empty: nothing to tidy.
      return
    }
    if (id === own) folders.letGo(PILES)
  }

  /**
   * What the file of an id is now; undefined where no file is there. Where more than one file lies, none is read:
   * the fault names them. Of the id of a step it is what the step read as it began, or wrote since.
   */
  private look(id: string): Looked | undefined {
    if (this.step?.id === id) return this.step.has
    const at = this.step ? this.step.folders.at(SHELF) : this.dir
    if (at === null) return undefined
    const lying = this.lying(id, this.step ? at : undefined)
    if (lying.length > 1) return severalLooked(id, lying)
    const file = this.fileOf(id, lying)
    if (this.step === null) return this.seen.look(file, (size) => looked(id, file, size))
    const has = inFileHeld(path.join(at, path.basename(file)), (handle, info) => this.seen.lookAt(file, info, (size) => looked(id, handle, size)))
    return typeof has === 'string' ? undefined : has
  }
}

/** What the text of a file of an id is to the list: `from` is the file by its path, or held open. */
function looked(id: string, from: string | number, size: number): Looked {
  const read = shelfFileText(from, size)
  return 'text' in read ? { entry: entryOf(id, read.text), mark: markOf(read.text) } : { entry: { id, extension: null, fault: read.unread }, mark: '' }
}

/** What an id with several files is to the list: none of them is read. */
const severalLooked = (id: string, names: readonly string[]): Looked => ({ entry: { id, extension: null, fault: severalFiles('It', names) }, mark: '' })
