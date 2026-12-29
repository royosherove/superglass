import { createHash, randomBytes } from 'node:crypto'
import { closeSync, existsSync, openSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { AGENT_LABEL } from '../src/api/agentLabel.mjs'
import { listingOf, tryExtension } from '../src/api/extensions'
import { isRecord, showBare, showLines } from '../src/api/fields'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { takeIconSetsHere } from '../src/extend/icons/here'
import { iconsKind } from '../src/extend/icons/kind'
import { isExtensionId, parseExtension, serializeExtension, textAsJson } from '../src/extend/format'
import type { Extension } from '../src/extend/format'
import { kinds, workOf } from '../src/extend/kinds'
import { lookBeforeKnown, setKnown } from '../src/extend/known'
import type { Known, TakenOut } from '../src/extend/known'
import { SET_ID_TAKEN } from '../src/extend/packs/leftSays'
import { faultsSaid, ONLY_THE_PERSON, Shelf } from '../src/extend/shelf'
import type { Asker, Pile, ShelfAnswer, ShelfKeeper, ShelfOptions, StreamNews } from '../src/extend/shelf'
import { settle } from '../src/extend/taking'
import { fileNameParts, fileNameWritten, fileNamesRead } from '../src/model/fileEnds'
import type { ArchDocument } from '../src/model/types'
import { noRouteSaid } from './addressWritten'
import { HISTORY_FOLDER } from './history'
import { inFileHeld, inFolderHeld, isOwnFolder, seenAt } from './keptFolder'
import { packWithSet } from './packs'
import { EXTENSIONS_FOLDER, fileMark, FilesRead, namesIn, PILE_SUFFIX, pileOf, shelfFileText } from './shelfFiles'
import { StepFolders } from './stepFolders'

/**
 * The workspace's shelf of extensions: `<workspace>/extensions/<id>.superglass-ext.json`, one extension a file, and
 * the routes under `/api/extensions` (docs/api.md).
 *
 * - The RULES are `Shelf` of src/extend/shelf.ts, the class a tab with no workspace runs in memory: what is kept
 *   as offered, who may add, what a put back brings. Here is only WHERE the states lie: a keeper on a folder.
 * - A file's name is made from the checked id and from nothing a request chose (`agent.json` in the workspace
 *   starts programs). It is written through a temporary file and a rename, so a reader never sees half of one.
 * - Before a file changes or goes, what it held is kept under `extensions/.history/<id>/`, newest last, in a file
 *   that was not there; where it cannot be kept, nothing is changed and the answer says so. There are as many
 *   states as the kind says (10 of a view, 3 of an icon set), so that the folder a person copies stays small.
 *   What a put back replaced lies beside them (`….ahead.json`), as many again, until a new change. Of what was
 *   taken out, the last ten ids keep their states.
 * - The folder is looked at again at every question, and a file is read again when its time or size changed:
 *   one laid there by hand is seen at the next question, by the shelf and by this process's own list (which
 *   looks before it is read, once in a turn of the process). One that does not pass the door is listed with
 *   its fault and taken in nowhere; one whose name is not its id is passed over.
 * - A file is found under every ending that is read (src/model/fileEnds.ts) and is written and removed under the
 *   name that it has; a new one gets the ending that is written. An id that has more than one file is listed
 *   once, with a fault that names its files, and none of them is read or written: the earlier states are kept
 *   by id.
 * - Every step is done when it returns (the files are read and written in place), so two requests never
 *   interleave a read and a write of one extension.
 * - Two icon sets never share an id: no state of an icon set is kept under the id that the icon set of a pack
 *   of this workspace goes by while that set stands (`packSetInTheWay`; ./packs.ts leaves the set of a pack
 *   where the shelf was first).
 */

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
  /** The mark of the file that was read (`fileMark`); null where there was none, or several. */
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
class FolderKeeper implements ShelfKeeper {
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
    const has = inFileHeld(path.join(at, lying[0]), (handle, info) => {
      step.file = fileMark(info)
      return this.seen.lookAt(this.fileOf(step.id, lying), info, (size) => looked(step.id, handle, size))
    })
    if (has === 'unread') return false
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

  write(extension: Extension): string | null {
    const { id } = extension
    const { folders } = this.running
    const text = serializeExtension(extension)
    try {
      const at = folders.made(SHELF)
      const lying = this.lying(id, at)
      if (lying.length > 1) return severalFiles(`"${id}"`, lying)
      const file = this.fileOf(id, lying)
      const lies = path.join(at, path.basename(file))
      const temporary = path.join(at, `.${id}.${randomBytes(6).toString('hex')}.tmp`)
      try {
        writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' })
        folders.mustStand()
        if (!this.hasStill(lies)) {
          drop(temporary)
          return changedMeanwhile(id)
        }
        renameSync(temporary, lies)
      } catch (error) {
        drop(temporary)
        throw error
      }
      const has: Looked = { entry: entryOf(id, text), mark: markOf(text) }
      this.seen.wrote(file, has, lies)
      this.running.has = has
      return null
    } catch {
      return this.inTheWay(id) ?? CANNOT_WRITE
    }
  }

  remove(id: string): string | null {
    const { folders } = this.running
    const at = folders.at(SHELF)
    if (at === null) return null
    try {
      const lying = this.lying(id, at)
      if (lying.length > 1) return severalFiles(`"${id}"`, lying)
      const file = this.fileOf(id, lying)
      const lies = path.join(at, path.basename(file))
      folders.mustStand()
      if (!this.hasStill(lies)) return changedMeanwhile(id)
      rmSync(lies, { force: true })
      this.seen.forget(file)
      this.running.has = undefined
      return null
    } catch {
      return this.inTheWay(id) ?? CANNOT_WRITE
    }
  }

  /**
   * Whether the file of the step's id is still what the step read, or still none. It is opened as it was for that
   * read: a system may name the disk of a file otherwise by its path than by the open file. Where its mark is
   * another one all the same, its text decides: not every disk says the same number and time at each look.
   */
  private hasStill(lies: string): boolean {
    const { id, file, has } = this.running
    const still = inFileHeld(lies, (handle, info) => fileMark(info) === file || (has !== undefined && has.mark !== '' && looked(id, handle, info.size).mark === has.mark))
    return still === 'absent' ? file === null : still === true
  }

  remember(pile: Pile, state: Extension, lastOfAll = false): string | null {
    const { id } = state
    try {
      return this.rememberIn(this.running.folders.made(PILES), pile, state, lastOfAll)
    } catch {
      return this.inTheWay(id) ?? cannotKeep(id)
    }
  }

  /** Keeps a state in the folder of the piles of its id, which is held open as `at`. */
  private rememberIn(at: string, pile: Pile, state: Extension, lastOfAll: boolean): string | null {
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
      return numberTooLarge(last.id)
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
        return null
      }
      this.dropState(id, name)
      break
    }
    this.tidy(id)
    return cannotKeep(id)
  }

  /** The state that this keeper laid last, for as long as a state can come after it: one whose number is too large counts only while it lies there, so that its folder can be moved out. */
  private laidLast(): { id: string; stamp: number }[] {
    const laid = this.lastLaid
    if (laid === null) return []
    const lies = Number.isSafeInteger(laid.stamp + 1) || this.states(laid.pile, laid.id).some((name) => stampOf(name) === laid.stamp)
    return lies ? [laid] : []
  }

  trim(pile: Pile, id: string, most: number): void {
    const kept = this.states(pile, id)
    for (const old of kept.slice(0, Math.max(0, kept.length - most))) this.dropState(id, old)
  }

  recall(pile: Pile, id: string): Extension | undefined {
    let found: Extension | null | undefined
    // A state that no longer passes the door (a file changed by hand) is dropped, and the one before it is tried.
    // One that cannot be read now is no such state: it stays, and may be read at another time.
    for (const name of this.states(pile, id).reverse()) {
      found = this.stateIn(id, name)
      if (found !== undefined) this.dropState(id, name)
      if (found) break
    }
    this.tidy(id)
    return found ?? undefined
  }

  newest(pile: Pile, id: string): Extension | undefined {
    for (const name of this.states(pile, id).reverse()) {
      const state = this.stateIn(id, name)
      if (state) return state
    }
    return undefined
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
    for (const name of this.states(pile, id)) this.dropState(id, name)
    this.tidy(id)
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
      if (seen.isSymbolicLink()) return linkSaid(path.relative(path.dirname(this.dir), folder).split(path.sep).join('/'))
      if (!seen.isDirectory()) return CANNOT_WRITE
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

/** What an icon set would share its id with in this workspace: the icon set of a pack that stands, said in one sentence; null for any other extension. */
function packSetInTheWay(workspaceDir: string, { id, kind }: Extension): string | null {
  const pack = kind === iconsKind.id ? packWithSet(workspaceDir, id) : null
  return pack === null ? null : SET_ID_TAKEN(id, pack)
}

/**
 * The shelf of one workspace. The door is asked at every put and does not wait for a kind's work: open the shelf
 * with `openExtensionShelf`, which has every kind's work at hand first.
 */
export class ExtensionShelf extends Shelf {
  private readonly folder: FolderKeeper

  constructor(workspaceDir: string, options: Pick<ShelfOptions, 'now'> = {}) {
    const dir = path.resolve(workspaceDir)
    const folder = new FolderKeeper(path.join(dir, EXTENSIONS_FOLDER))
    super(folder, 'workspace', { ...options, elsewhere: (next) => packSetInTheWay(dir, next) })
    this.folder = folder
  }

  /**
   * A mark that moves with everything the file of an id holds. The list carries it, and a tab that holds the
   * state reads it anew when the mark differs: a file changed by hand, every stamp as it was, is shown too.
   */
  markOf(id: string): string | undefined {
    return this.folder.markOf(id)
  }
}

/** What a shelf holds at one look: its list, and what was taken out of it. */
interface Held {
  list: Known[]
  out: TakenOut[]
}

/** The shelf whose list this process holds (the one that was laid last), with what it held at its last look. */
let laid: { shelf: ExtensionShelf; held: Held } | null = null
/** Whether a folder was looked at in this turn of the process: one look a turn, however many read the list in it. */
let lookedThisTurn = false

/** What the shelf holds now. This is the turn's look at its folder. */
function lookAt(shelf: ExtensionShelf): Held {
  if (!lookedThisTurn) {
    lookedThisTurn = true
    setImmediate(() => {
      lookedThisTurn = false
    })
  }
  return { list: shelf.list(), out: shelf.takenOut() }
}

/** Whether two looks found the same: a file that did not change is read once, so its state is the same object. */
function sameHeld(a: Held, b: Held): boolean {
  return (
    a.list.length === b.list.length &&
    a.out.length === b.out.length &&
    a.list.every((entry, i) => entry.id === b.list[i].id && entry.extension === b.list[i].extension && entry.fault === b.list[i].fault && entry.canPutBack === b.list[i].canPutBack && entry.canPutNewer === b.list[i].canPutNewer) &&
    a.out.every((one, i) => one.id === b.out[i].id && one.kind === b.out[i].kind && one.name === b.out[i].name && one.accepted === b.out[i].accepted)
  )
}

/**
 * Lays what a shelf holds as this process's own list (`known` of src/extend/known.ts) and settles what is taken
 * in here: a taker that is pure runs in the server too, so that what the server answers of views and of icon
 * sets is what a tab shows.
 */
function layHeld(shelf: ExtensionShelf, held: Held): Held {
  laid = { shelf, held }
  setKnown(held.list, held.out)
  void settle()
  return held
}

function lay(shelf: ExtensionShelf): Held {
  return layHeld(shelf, lookAt(shelf))
}

/**
 * Before this process's list is read (`lookBeforeKnown`): the folder is looked at again, and the list laid anew
 * where it holds something else than at the last look, so that the server answers of a file that was laid,
 * changed or removed by hand what its shelf would. A look is a listing of the folder and a stat of each file,
 * so it is made once in a turn of the process.
 */
function lookAgain(): void {
  if (!laid || lookedThisTurn) return
  const held = lookAt(laid.shelf)
  if (!sameHeld(held, laid.held)) layHeld(laid.shelf, held)
}

/**
 * The shelf of a workspace, ready to be asked: the kinds this build reads are registered, the work of each is at
 * hand, and this process's own list follows the shelf from now on. For the server, and for the command line on a
 * folder with no server.
 */
export async function openExtensionShelf(workspaceDir: string): Promise<ExtensionShelf> {
  registerBuiltInKinds()
  // What this process answers of icon sets (the catalogue, a drawing put in a set) is what a tab shows: the taker is pure.
  takeIconSetsHere()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
  const shelf = new ExtensionShelf(workspaceDir)
  lay(shelf)
  shelf.on(() => lay(shelf))
  lookBeforeKnown(lookAgain)
  return shelf
}

export interface ExtensionRoutes {
  shelf: ExtensionShelf
  /** The diagram a try names, with the scenario its tab has in hand; refuses for one that is not there. */
  diagram: (id: string) => Promise<{ document: ArchDocument; scenario?: string }>
  /** Sends the news of a change to every open stream. */
  tell: (news: StreamNews) => void
  maxBody: number
  send: (res: ServerResponse, status: number, body: unknown) => void
  readJson: (req: IncomingMessage, limit: number) => Promise<unknown>
  /** Refuses the request; never returns. */
  fail: (status: number, message: string, details?: Record<string, unknown>) => never
}

/** Who asks, by the label of a request (`X-Superglass-Client`): `mcp` is an agent, anything else a person. */
export const askerOf = (label: string): Asker => (label === AGENT_LABEL ? 'agent' : 'person')

/** Why the shelf takes no accept of whoever asks under this label, in its own sentence; null where it takes one. */
export const acceptRefusal = (label: string): string | null => (askerOf(label) === 'agent' ? ONLY_THE_PERSON : null)

/** One step on the shelf that a request with this label asks: the news of it goes to every open stream with the label. */
export function toldOf({ shelf, tell }: Pick<ExtensionRoutes, 'shelf' | 'tell'>, label: string, step: () => ShelfAnswer): ShelfAnswer {
  const stop = shelf.on((news) => tell({ ...news, from: label }))
  try {
    return step()
  } finally {
    stop()
  }
}

/** What `POST …/state` may say: a switch, and from a person's own page that what was offered is added. */
function stateAsked(body: unknown): { on?: boolean; accepted?: boolean } | null {
  if (!isRecord(body)) return null
  const { on, accepted } = body
  const said = [on, accepted].filter((value) => value !== undefined)
  if (said.length === 0 || said.some((value) => typeof value !== 'boolean')) return null
  return { ...(typeof on === 'boolean' ? { on } : {}), ...(typeof accepted === 'boolean' ? { accepted } : {}) }
}

/**
 * Everything under `/api/extensions`, after the checks every API request goes through. `parts` is the address
 * after `extensions`; `label` is who asks (`askerOf`).
 */
export function extensionRoutes(routes: ExtensionRoutes): (req: IncomingMessage, res: ServerResponse, parts: string[], query: URLSearchParams, label: string) => Promise<void> {
  const { shelf, send, fail } = routes

  // An answer may quote a file or what was sent: its notes, its sentence and its faults go through `showLines`, as a tool says them.
  const answered = (res: ServerResponse, answer: ShelfAnswer | Extract<Awaited<ReturnType<typeof tryExtension>>, { ok: true }>): void => {
    if (answer.ok) send(res, 200, { ...answer, notes: answer.notes.map(showLines) })
    else send(res, answer.status, { error: showLines(answer.error), ...(answer.problems ? { problems: answer.problems.map(showLines) } : {}) })
  }

  return async (req, res, parts, query, label) => {
    const method = req.method ?? 'GET'
    const by = askerOf(label)
    const [id, action] = parts
    const allow = (...methods: string[]): void => {
      if (!methods.includes(method)) fail(405, `${method} is not supported here. Use ${methods.join(' or ')}.`, { allow: methods })
    }
    const told = (step: () => ShelfAnswer): ShelfAnswer => toldOf(routes, label, step)

    if (id === undefined) {
      allow('GET')
      const { list, out } = lay(shelf)
      const listing = listingOf(list, out)
      // Beside what a script reads of each: which ways are open, and the mark under which a tab holds its state.
      const extensions = listing.extensions.map((row, index) => {
        const { extension, canPutBack, canPutNewer } = list[index]
        return { ...row, canPutBack: canPutBack === true, canPutNewer: canPutNewer === true, ...(extension ? { mark: shelf.markOf(row.id) } : {}) }
      })
      // `?whole=x-a,x-b`: those extensions as kept, in the same answer as their list. A tab reads what is new to
      // it this way: the list and the states are of one moment, and an id that went meanwhile is not asked for.
      const asked = new Set((query.get('whole') ?? '').split(',').filter(Boolean))
      const whole = Object.fromEntries(list.flatMap((entry) => (entry.extension && asked.has(entry.id) ? [[entry.id, entry.extension]] : [])))
      return send(res, 200, { ...listing, extensions, ...(asked.size > 0 ? { whole } : {}) })
    }

    if (action === undefined) {
      allow('GET', 'PUT', 'DELETE')
      if (method === 'GET') {
        const kept = shelf.read(id)
        return kept ? send(res, 200, kept) : fail(404, shelf.noSuch(id))
      }
      if (method === 'DELETE') return answered(res, told(() => shelf.remove(id, by)))
      const body = await routes.readJson(req, routes.maxBody)
      if (query.get('try') === '1') {
        const of = query.get('diagram')
        const tried = await tryExtension(body, of === null ? undefined : await routes.diagram(of))
        // What passes the door is asked what a put of it is asked: an id that is taken outside the shelf is refused in the put's own sentence.
        const sent = tried.ok ? parseExtension(body) : undefined
        return answered(res, (sent?.ok ? shelf.refusedElsewhere(sent.extension) : null) ?? tried)
      }
      // An extension is kept under its own id: one that says another id than the address is not taken, so that
      // nothing is written where the caller did not look. One with no usable id is the door's to refuse, whole.
      const says = isRecord(body) ? body.id : undefined
      if (isExtensionId(says) && says !== id) {
        const problem = `The address names "${isExtensionId(id) ? id : 'another id'}" and the extension says "${says}": send it to its own id.`
        return answered(res, { ok: false, status: 422, error: faultsSaid([problem]), problems: [problem] })
      }
      return answered(res, told(() => shelf.put(body, by, { accept: query.get('accept') === '1', merge: query.get('merge') === '1' })))
    }

    if (action === 'state' && parts.length === 2) {
      allow('POST')
      const change = stateAsked(await routes.readJson(req, routes.maxBody))
      if (!change) return fail(400, 'Send { "on": true } or { "on": false } to switch an extension. The app itself sends { "accepted": true } when its person adds one.')
      return answered(res, told(() => shelf.setState(id, change, by)))
    }

    // A state back, and forward again: what a put back replaced is kept ahead until a new change.
    if ((action === 'undo' || action === 'redo') && parts.length === 2) {
      allow('POST')
      return answered(res, told(() => (action === 'undo' ? shelf.putBack(id, by) : shelf.putNewer(id, by))))
    }

    return fail(404, noRouteSaid(method, `/api/extensions/${parts.join('/')}`))
  }
}
