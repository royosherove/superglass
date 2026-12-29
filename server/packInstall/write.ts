import { randomBytes } from 'node:crypto'
import { mkdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { describe, inMarks } from '../../src/extend/format'
import { CARD_SAYS, notWrittenAs, passedOver } from '../../src/extend/packs/card'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { ORIGIN_FOLDER, originFile, writeOrigin } from '../../src/extend/packs/origin'
import type { OriginFile, PackOrigin } from '../../src/extend/packs/origin'
import { BYTES_MOST, ICON_SET, ICONS, onADisk, SHAPES } from '../../src/extend/packs/packPath'
import { formatCount } from '../../src/factory/words'
import { folderHeld, ownFolderAt } from '../keptFolder'
import type { HeldFolder } from '../keptFolder'
import { sha256Of } from '../linkedCopies'
import { bytesOf, entriesOf, PACKS_FOLDER, readPack, standingAt, standingIn } from '../packs'
import { cardOf, listedBytes, LOOK_LIMITS } from './look'
import type { LookedFile, LookedPack, LookEntry, MemoryPack } from './look'

/**
 * Writes the packs that a look showed into `packs/` of a workspace: the only code that writes there.
 *
 * - A PACK LANDS WHOLE OR NOT AT ALL. Its files are written into `packs/.incoming-<12 hex>/`, a name that no
 *   reader of packs looks at, and one rename makes that folder `packs/<id>`. Where a step fails, the pack that
 *   stood is put back and what this step wrote is taken away, each file by its own name.
 * - WHAT IS WRITTEN IS WHAT WAS SHOWN. Every file is opened again without following a link and without waiting,
 *   and must be the file that the look listed, within the bound of its kind, with the bytes that the look read
 *   (their SHA-256). The written folder is then read as the app reads a pack that stands in this
 *   workspace, its icon set through the check of an icon set once more, and where its row or its card is not
 *   the one that was shown, nothing moves.
 * - ONE INSTALL WRITES AS MANY BYTES AS ONE LOOK READS, COUNTED AS THEY ARE WRITTEN: a picture may be larger in
 *   the form that the app keeps than in its file. A pack that does not fit is left out whole, by the plan
 *   (`withRoom`) and by the writer alike, before anything of it is made, and it takes no room from another.
 * - A PICTURE IS WRITTEN AS THE APP KEEPS IT. Of a picture, and of a file of an icon set, the look says the text
 *   that is written (`LookedFile.writes`): the form that the app writes out, never a text of the file that is
 *   no part of a drawing. The file itself is still opened again and held to the bytes that the look read. The
 *   small file and a shape's file are written as they were read. A note of where a pack came from says each
 *   file as it was written.
 * - A PACK OF MEMORY IS WRITTEN AS A PACK OF A FOLDER. Its bytes are asked again of the one place that the look
 *   asked (`listedBytes`) and held to the same bound and the same SHA-256. It has no folder, so nothing of a
 *   disk is asked where it lies; every path that is made for it is one of this workspace.
 * - NOTHING IS MADE THROUGH A LINK, AND NO PATH COMES FROM A TEXT. `packs`, `.removed` and a pack's folder are
 *   asked what they are before they are used, and a folder is made by a call that fails where its name stands.
 *   A path is the workspace's folder, a fixed name, an id that the look listed and a name that the judge of a
 *   pack made. No folder above `packs` is ever made.
 * - AN INSTALL HOLDS THE FOLDERS THAT IT WRITES IN (`Holding`): `packs` from the first step of a pack to its
 *   last, the folder that it unpacks into with each folder in it from the moment they are made (`Unpacked`),
 *   `packs/.origin` from before the pack lands, and the folder of `packs/.removed` that takes what moves aside.
 *   Files are made, moved and taken away again beneath the opened folders. A pack that is replaced moves only
 *   while the folder that takes it stands under its name; a pack lands, and its note is written, only while
 *   all of them do. How far each system lets a folder be held: ../keptFolder.ts.
 * - A PACK IS NEVER DELETED. One that is replaced or removed moves, by one rename, to
 *   `packs/.removed/<time>-<4 hex>/` under its own folder's name. A removal holds `packs` and that folder too, and
 *   the pack moves from the one into the other, only while both stand under their names.
 * - A PACK OF AN ADDRESS KEEPS A NOTE OF WHERE IT CAME FROM, `packs/.origin/<id>.json`, written here once the
 *   pack stands (`keepOrigin`), in the folder that was opened before it landed, and made of what the caller hands
 *   as parts, never of a path or of a word of the pack. A note is of ONE install: what stands under the name of a
 *   pack's note moves into `packs/.removed` with the pack, or before another pack lands under that name, and is
 *   never deleted. A pack that stands without its note says nothing of where it came from, so no half state says
 *   something untrue.
 * - TWO NAMES THAT ONE DISK HOLDS AS ONE (`onADisk`) ARE ONE PACK: a pack is held against every name that
 *   stands in `packs/` before a byte is written, and lands only where the list said what it does there.
 * - AN ID IS THE NAME OF ONE FOLDER IN `packs/`, and the writer asks that itself, whoever made the pack that it
 *   is handed: an id that a list of packs passes over, or that not every disk keeps, is left out by the plan
 *   and stops a write before anything is made.
 */

const REMOVED = '.removed'
const INCOMING = /^\.incoming-[0-9a-f]{12}$/
/** How long a folder that an install left half written stays where it is, in milliseconds. */
const LEFT_BEHIND_AFTER = 60 * 60 * 1000
/** How often the last rename is tried where the system says that the folder is in use, and the wait between two tries in milliseconds. */
const RENAME = { tries: 3, wait: 100 } as const
const IN_USE = new Set(['EPERM', 'EBUSY', 'EACCES'])

/** What stands under a name of the workspace where a folder of its own should, and what that stops. */
const notAFolder = (named: string, so: string): string => `${named} in the workspace is a link or a file, not a real folder, so ${so}.`
const MB = 1024 * 1024
const refusedByDisk = (what: string, code: string): string => `The disk refused to ${what} it (${code}).`

export const WRITE_SAYS = {
  notOwn: (name: string): string => notAFolder(`"${name}"`, 'nothing is installed there'),
  /** `named` is a name under the workspace in its marks: a pack's folder is a stranger's text. */
  notMoved: (named: string): string => notAFolder(named, 'nothing was moved'),
  noPack: (typed: string): string => `There is no pack ${describe(typed)} in the folder "${PACKS_FOLDER}" of this workspace.`,
  crowded: `"${PACKS_FOLDER}" holds more than ${formatCount(PACK_LIMITS.names)} files and folders, so nothing is installed there.`,
  taken: `${PACKS_FOLDER}/ holds a file, a link or several folders under this name. Take them out of "${PACKS_FOLDER}" first.`,
  full: `A workspace holds ${PACK_LIMITS.packs} packs. Take one out of "${PACKS_FOLDER}" first.`,
  moved: `${PACKS_FOLDER}/ changed after the list was shown. Run the command again.`,
  changed: "Its folder changed after it was shown. Run the command again; if it says this again, copy the folder to this computer's own disk first.",
  /** Of a pack that would fit in an install of its own. */
  noRoom: `One install writes ${LOOK_LIMITS.bytes / MB} MB at the most, and the packs before it leave too little of that. Install this pack by itself.`,
  /** Of a pack that no install has room for. */
  tooLarge: `As the app writes it, this pack is more than ${LOOK_LIMITS.bytes / MB} MB: that is the most a pack brings.`,
  inUse: 'The folder is in use. Close what has it open and try again.',
  disk: (code: string): string => refusedByDisk('write', code),
  diskKept: (code: string): string => refusedByDisk('move', code),
  aside: (where: string): string => `The old pack could not be put back: it is in ${inMarks(where)}.`,
} as const

/** A pack that a look showed: of a folder of this computer, or of memory. */
export type ShownPack = LookedPack | MemoryPack

/** What an install does with one pack of a look. */
export type Planned = { does: 'install' } | { does: 'replace'; replaces: string } | { does: 'same' } | { does: 'left-out'; why: string }

/** True where an install would write the pack. */
export const isWritten = ({ does }: Planned): boolean => does === 'install' || does === 'replace'

/** Where the packs of an address came from: the repository as the reader of addresses answered it, the folder that was named, and the commit that was read. */
export type CameFrom = Pick<PackOrigin, 'from' | 'folder' | 'commit'>

/** `originNotKept`: the pack stands, and the note of where it came from could not be written. */
export type Written = { ok: true; moved: string | null; originNotKept?: true } | { ok: false; said: string }

/** A rename that one step made, to be undone where the step fails. */
interface Moved {
  from: string
  to: string
}

/**
 * What a remove did: where the pack lies now, under the name that the list of packs gave; or why nothing moved.
 * `none`: the workspace lists no pack of this name. `refused`: what stands under a name is no folder of its
 * own. `no`: the caller's answer. `failed`: the system refused a step.
 */
export type Removed = { ok: true; id: string; moved: string } | { ok: false; why: 'none' | 'refused' | 'no' | 'failed'; said: string }

/** One install: where it writes, and the bytes it has written so far. */
export interface Installing {
  workspace: string
  bytes: number
  swept: boolean
}

export const startInstall = (workspace: string): Installing => ({ workspace, bytes: 0, swept: false })

/** A step that cannot go on, with the sentence that says why. */
class Stopped extends Error {}

/** What a step lets go at its end: one folder, or several as one. */
type Held = Pick<HeldFolder, 'letGo'>

/** Lets each go, the last first. An error of one is passed over: the answer of the step is what a person reads, and the others are let go all the same. */
function letEachGo(held: readonly Held[]): void {
  for (const one of held.toReversed()) {
    try {
      one.letGo()
    } catch {
      // The step is done, whatever the system says of a folder that is closed.
    }
  }
}

/** The folders that one step holds open, all let go at its end. */
class Holding {
  private readonly held: Held[] = []

  /** Lets this go too when the step ends. */
  keep<T extends Held>(opened: T): T {
    this.held.push(opened)
    return opened
  }

  /** Opens a folder of its own until the step ends; throws where none stands there or it may not be opened. */
  open(folder: string): HeldFolder {
    return this.keep(folderHeld(folder))
  }

  /** Makes a folder and holds it until the step ends (`madeHeld`). */
  make(folder: string): HeldFolder {
    return this.keep(madeHeld(folder))
  }

  letGo(): void {
    letEachGo(this.held.splice(0))
  }
}

function whatIs(file: string): 'folder' | 'nothing' | 'other' {
  const there = standingAt(file)
  return !there ? 'nothing' : there.isDirectory() ? 'folder' : 'other'
}

/** What a person is shown of a pack: `mark` moves with a file's time, and `left` is of the folder that was read. */
const shown = ({ id, name, about, release, icons, shapes, iconSet, faults }: PackRow): string => JSON.stringify({ id, name, about, release, icons, shapes, iconSet, faults })

/** What a pack's card says to a person, but for what was left out of the folder that was read, and for what became of the words of its icon set and of its pictures: they are written without words. */
const said = (card: LookedPack['card']): string => JSON.stringify({ ...card, left: [], iconSetWords: undefined, picturesWords: undefined })

/** The names in `packs/` that a disk may hold as one name with `id`; null where the folder holds more names than are looked at. */
function namesLike(packs: string, id: string): string[] | null {
  const { entries, cut } = entriesOf(packs)
  return cut ? null : entries.filter(({ name }) => onADisk(name) === onADisk(id)).map(({ name }) => name)
}

/**
 * Why no pack is written under this id; null where it is a name that a look gives a pack. The folder is held to
 * lie directly in `packs/` besides, so that it does whatever the rules of a name become.
 */
function notAnId(packs: string, id: string): string | null {
  const word = passedOver(id) ?? notWrittenAs(id)
  if (word !== null) return word
  const folder = path.join(packs, id)
  return path.dirname(folder) === packs && path.basename(folder) === id ? null : CARD_SAYS.noName
}

/** The path of a file inside a pack's folder: the judge's own folder word and name. */
const inside = (folder: string, as: string): string => path.join(folder, ...as.split('/'))

/** The bytes of a file of the look, read again; null where it is not the file that the look read any more: by what its listing said of it, or by its bytes. */
export function again(file: LookedFile<LookEntry>): Buffer | null {
  const bytes = listedBytes(file)
  return bytes !== null && sha256Of(bytes) === file.sha256 ? bytes : null
}

/** What an install writes of a file of the look, whose bytes were read again: the text that the look said for it, or those bytes where it said none. */
const meant = (file: LookedFile<LookEntry>, bytes: Buffer): Buffer => (file.writes === undefined ? bytes : Buffer.from(file.writes))

/**
 * Whether the pack that stands under the id is the pack of the look: the same row, and every file byte for byte
 * as it would be written, or as the look read it: a pack that stands with its files as they came is not written
 * again.
 */
function standsAlready(packs: string, pack: ShownPack): boolean {
  const folder = path.join(packs, pack.row.id)
  const files: readonly LookedFile<LookEntry>[] = pack.files
  const sameBytes = files.every((file) => {
    const there = bytesOf(inside(folder, file.as), BYTES_MOST[file.kind])
    const here = again(file)
    return there !== null && here !== null && (there.equals(meant(file, here)) || there.equals(here))
  })
  return sameBytes && shown(readPack(folder, pack.row.id, bytesOf, path.dirname(packs)).row) === shown(pack.row)
}

/**
 * What an install into this workspace does with each pack of a look, in their order; or why nothing can be
 * installed there. Nothing is written. A pack with a fault is left out; so is one whose id is no folder's name,
 * one under a name that is taken by something else than one folder, and one that would stand past the packs
 * that a workspace reads.
 */
export function planInstall(workspace: string, packs: readonly ShownPack[]): Planned[] | { refused: string } {
  const folder = path.join(workspace, PACKS_FOLDER)
  if (whatIs(folder) === 'other') return { refused: WRITE_SAYS.notOwn(PACKS_FOLDER) }
  let read = standingIn(folder).read
  const planned: Planned[] = []
  for (const pack of packs) {
    const { id, faults } = pack.row
    const unwritable = notAnId(folder, id)
    if (unwritable !== null) {
      planned.push({ does: 'left-out', why: unwritable })
      continue
    }
    const like = namesLike(folder, id)
    if (like === null) return { refused: WRITE_SAYS.crowded }
    if (faults.length > 0) planned.push({ does: 'left-out', why: faults.join(' ') })
    else if (like.length > 1 || (like.length === 1 && whatIs(path.join(folder, like[0])) !== 'folder')) planned.push({ does: 'left-out', why: WRITE_SAYS.taken })
    else if (like.length === 1) planned.push(like[0] === id && standsAlready(folder, pack) ? { does: 'same' } : { does: 'replace', replaces: like[0] })
    else if (read >= PACK_LIMITS.packs) planned.push({ does: 'left-out', why: WRITE_SAYS.full })
    else {
      read += 1
      planned.push({ does: 'install' })
    }
  }
  return planned
}

/** How many bytes an install writes of a pack: of a file with a text of its own that text, of every other the file as the look listed it. */
export function bytesToWrite({ files }: ShownPack): number {
  const all: readonly LookedFile<LookEntry>[] = files
  return all.reduce((sum, { writes, entry }) => sum + (writes === undefined ? (entry.bytes ?? 0) : Buffer.byteLength(writes)), 0)
}

/** Why a pack of so many bytes does not fit after what an install has written; null where it fits. */
function noRoomFor(bytes: number, written: number): string | null {
  if (bytes > LOOK_LIMITS.bytes) return WRITE_SAYS.tooLarge
  return written + bytes > LOOK_LIMITS.bytes ? WRITE_SAYS.noRoom : null
}

/** Why no install writes this pack, however few are installed with it; null where one that writes it alone has room for it. What the plan and the writer hold a pack to is asked here too. */
export const tooLargeAlone = (pack: ShownPack): string | null => noRoomFor(bytesToWrite(pack), 0)

/** Why one install has no room for each of the packs that it would write, in their order, by the bytes that it writes of each; null for one that fits, and for one that it does not write (null bytes): that one takes no room. */
export function noRoomTogether(bytes: readonly (number | null)[]): (string | null)[] {
  let written = 0
  return bytes.map((more) => {
    const why = more === null ? null : noRoomFor(more, written)
    if (more !== null && why === null) written += more
    return why
  })
}

/**
 * The plan with the packs left out that one install has no room for, in the order of the list: what is asked of
 * a person is then what is written. A pack that is not written, for whatever reason, takes no room.
 */
export function withRoom(packs: readonly ShownPack[], plan: readonly Planned[]): Planned[] {
  const noRoom = noRoomTogether(plan.map((planned, at) => (isWritten(planned) ? bytesToWrite(packs[at]) : null)))
  return plan.map((planned, at) => {
    const why = noRoom[at]
    return why === null ? planned : { does: 'left-out', why }
  })
}

/** The time as a folder's name says it: 20261212T101500Z. */
const stamp = (now: Date): string => now.toISOString().replace(/[-:]|\.\d+/g, '')

/** Makes one folder and holds it open; fails where its name stands. One that cannot be opened is taken away again, and no other that came to stand there. */
function madeHeld(folder: string): HeldFolder {
  mkdirSync(folder)
  const made = ownFolderAt(folder)
  try {
    return folderHeld(folder)
  } catch (error) {
    if (made !== null && ownFolderAt(folder) === made) takeAway([folder])
    throw error
  }
}

/** A folder of the workspace's own that an install writes in: made where nothing stands under its name, refused where that is no folder of its own. */
function ownFolder(folder: string, said: string): string {
  if (whatIs(folder) === 'nothing') {
    try {
      mkdirSync(folder)
    } catch (error) {
      // Another install may have made it in this moment: the next look says what stands there.
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
  if (whatIs(folder) !== 'folder') throw new Stopped(WRITE_SAYS.notOwn(said))
  return folder
}

/** A folder in `packs/.removed` that one step moves things into: its name there, its path beneath the held `packs/.removed`, the way into it while it is held itself, and whether both still stand under their names. */
interface Aside {
  name: string
  folder: string
  at: string
  stands: () => boolean
}

/** Makes a new folder in `packs/.removed` for what is moved aside at this moment, and holds both open. */
function asideFolder(packs: string, now: Date, holding: Holding): Aside {
  const removed = holding.open(ownFolder(path.join(packs, REMOVED), `${PACKS_FOLDER}/${REMOVED}`))
  const name = `${stamp(now)}-${randomBytes(2).toString('hex')}`
  const folder = path.join(removed.at, name)
  const own = holding.make(folder)
  return { name, folder, at: own.at, stands: () => own.stands() && removed.stands() }
}

/** Moves a folder that an earlier install left half written out of the way, once it is old. What cannot be moved stays: it is in nobody's way. */
function sweep(packs: string, now: Date): void {
  for (const { name } of entriesOf(packs).entries.filter((entry) => INCOMING.test(entry.name))) {
    const left = path.join(packs, name)
    const there = standingAt(left)
    if (!there?.isDirectory() || now.getTime() - there.mtimeMs < LEFT_BEHIND_AFTER) continue
    const holding = new Holding()
    try {
      renameSync(left, path.join(asideFolder(packs, now, holding).at, name))
    } catch {
      // It stays where it is.
    } finally {
      holding.letGo()
    }
  }
}

/** The word for the folder of a pack itself beside the folders in it, as `path.dirname` says it of a file that lies in none of them. */
const ITSELF = '.'

/**
 * The new folder that one pack is unpacked into, and the folder in it for each kind of file. Each is held open from
 * the moment it is made: a file is written, and taken away again, beneath the folder that holds it.
 */
class Unpacked {
  /** Its path beneath the held `packs/`. */
  readonly folder: string
  /** The folders that are held, by their word in the pack, the folder itself first; and which folder of the disk each one is. */
  private readonly held = new Map<string, HeldFolder & { which: string | null }>()
  /** The files that were written, as the pack names them. */
  private readonly files: string[] = []

  constructor(packs: string) {
    this.folder = path.join(packs, `.incoming-${randomBytes(6).toString('hex')}`)
    this.hold(ITSELF, madeHeld(this.folder))
  }

  write(as: string, bytes: Buffer): void {
    const kind = path.dirname(as)
    const folder = this.held.get(kind) ?? this.hold(kind, madeHeld(this.pathOf(kind)))
    // Noted before it is written: a write that the system refuses in the middle has made the file.
    this.files.push(as)
    try {
      writeFileSync(path.join(folder.at, path.basename(as)), bytes, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      // What stood under the name before is not this step's: it is not taken away.
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') this.files.pop()
      throw error
    }
  }

  /** Whether each folder that is held still stands under its name. */
  stands(): boolean {
    return [...this.held.values()].every((folder) => folder.stands())
  }

  /**
   * Moves the folder while none of its folders is open, for a system that moves no open folder. Where the move
   * fails they are opened again, so that what was written can be taken away beneath them.
   */
  moveLetGo(move: () => void): void {
    const were = [...this.held]
    this.letGo()
    try {
      move()
    } catch (error) {
      for (const [kind, { which }] of were) this.openAgain(kind, which)
      throw error
    }
  }

  /** Takes away what was written, and each folder that still stands under its name where it is empty then. A file whose folder is reached by its path alone stays where that path leads to another folder. */
  takeAway(): void {
    const folders = [...this.held].filter(([, folder]) => folder.stands()).map(([kind]) => this.pathOf(kind))
    const files = this.files.flatMap((as) => {
      const folder = this.held.get(path.dirname(as))
      return folder !== undefined && (folder.stands() || whichFolder(folder.at) === folder.which) ? [path.join(folder.at, path.basename(as))] : []
    })
    takeAway([...folders, ...files])
  }

  letGo(): void {
    const held = [...this.held.values()]
    this.held.clear()
    letEachGo(held)
  }

  /** The path of one of its folders, beneath the folder around it. */
  private pathOf(kind: string): string {
    const itself = this.held.get(ITSELF)
    return kind === ITSELF || itself === undefined ? this.folder : path.join(itself.at, kind)
  }

  /** Opens one of its folders again; throws where it is not the one that was held before. */
  private openAgain(kind: string, which: string | null): void {
    const folder = folderHeld(this.pathOf(kind))
    if (whichFolder(folder.at) !== which) {
      letEachGo([folder])
      throw new Stopped(WRITE_SAYS.moved)
    }
    this.hold(kind, folder)
  }

  private hold(kind: string, opened: HeldFolder): HeldFolder & { which: string | null } {
    const folder = { ...opened, which: whichFolder(opened.at) }
    this.held.set(kind, folder)
    return folder
  }
}

/** Which folder a way into a held folder leads to: the way itself may be a link of the system's, so it is asked for what lies at its end. */
const whichFolder = (at: string): string | null => ownFolderAt(`${at}/.`)

/** Stops where the folder of the pack is not as it was shown, or where this install has no room for it: before anything of the pack is made. */
function mayUnpack(into: Installing, pack: ShownPack): void {
  const files: readonly LookedFile<LookEntry>[] = pack.files
  // Whether the folder of the pack still stands is asked of a pack of a disk alone: a pack of memory has none.
  const { folder } = pack
  if (folder !== null) {
    const from = [folder, ...[ICONS, SHAPES, ICON_SET].filter((kind) => files.some(({ as }) => as.startsWith(`${kind}/`))).map((kind) => path.join(folder, kind))]
    if (from.some((held) => whatIs(held) !== 'folder') || pack.stayed?.() === false) throw new Stopped(WRITE_SAYS.changed)
  }
  const noRoom = noRoomFor(bytesToWrite(pack), into.bytes)
  if (noRoom !== null) throw new Stopped(noRoom)
}

/** The pack's files, read again and written into the new folder; answers each file as a note says it. */
function unpack(workspace: string, pack: ShownPack, unpacked: Unpacked): OriginFile[] {
  const files: readonly LookedFile<LookEntry>[] = pack.files
  const rows = files.map((file): OriginFile => {
    const read = again(file)
    if (read === null) throw new Stopped(WRITE_SAYS.changed)
    const bytes = meant(file, read)
    unpacked.write(file.as, bytes)
    return { path: file.as, bytes: bytes.length, sha256: sha256Of(bytes) }
  })
  const written = readPack(unpacked.folder, pack.row.id, bytesOf, workspace)
  if (shown(written.row) !== shown(pack.row) || said(cardOf(written)) !== said(pack.card)) throw new Stopped(WRITE_SAYS.changed)
  return rows
}

/** The last rename, tried again where the system says that the folder is in use; `mayMove` is asked right before each try and throws where nothing may move. `letGo` makes a move that is tried again while the folder that moves is not held. */
async function land(from: string, to: string, mayMove: () => void, letGo: (move: () => void) => void = (move) => move()): Promise<void> {
  const move = (): void => renameSync(from, to)
  for (let tried = 1; ; tried += 1) {
    mayMove()
    try {
      if (tried === 1) move()
      else letGo(move)
      return
    } catch (error) {
      if (!IN_USE.has((error as NodeJS.ErrnoException).code ?? '')) throw error
      if (tried === RENAME.tries) throw new Stopped(WRITE_SAYS.inUse)
      await wait(RENAME.wait)
    }
  }
}

/** Takes away what one step made, the last first: a file by its name, a folder only where it is empty. */
export function takeAway(made: readonly string[]): void {
  for (const name of made.toReversed()) {
    try {
      if (standingAt(name)?.isDirectory()) rmdirSync(name)
      else unlinkSync(name)
    } catch {
      // What cannot be taken away stays under a name that no reader of packs looks at.
    }
  }
}

/**
 * Opens `packs/.origin` where the notes under these ids are kept; null where it is no folder of its own, and where
 * it may not be opened: nothing is asked or written through a link. Throws where it may not be opened though a
 * note stands there: no pack lands beside a note of another install.
 */
function notesHeld(packs: string, ids: ReadonlySet<string>, holding: Holding): HeldFolder | null {
  const folder = path.join(packs, ORIGIN_FOLDER)
  if (whatIs(folder) !== 'folder') return null
  try {
    return holding.open(folder)
  } catch (error) {
    if ([...ids].some((id) => whatIs(path.join(folder, originFile(id))) !== 'nothing')) throw error
    return null
  }
}

/** The same for a pack that keeps a note and found no folder for it: it is made where nothing stands under its name, and noted in `made`. */
function notesMade(packs: string, holding: Holding, made: string[]): HeldFolder | null {
  const folder = path.join(packs, ORIGIN_FOLDER)
  try {
    if (whatIs(folder) === 'nothing') made.push(ownFolder(folder, `${PACKS_FOLDER}/${ORIGIN_FOLDER}`))
    return holding.open(folder)
  } catch {
    return null
  }
}

/** What stands under the name of a pack's note in the folder of the notes; null where nothing does, or where that folder is not held. */
function noteStanding(notes: HeldFolder | null, id: string): string | null {
  if (notes === null) return null
  const note = path.join(notes.at, originFile(id))
  return whatIs(note) !== 'nothing' ? note : null
}

/**
 * Moves a note into a folder of `packs/.removed`, by one rename, as `.origin/<id>.json` there: beside the pack
 * where the pack moved there too. A name with a dot first is no pack to an install from that folder.
 */
function noteAside(note: string, aside: string, holding: Holding): Moved {
  const folder = path.join(aside, ORIGIN_FOLDER)
  const held = whatIs(folder) === 'nothing' ? holding.make(folder) : holding.open(folder)
  const to = path.join(held.at, path.basename(note))
  renameSync(note, to)
  return { from: note, to }
}

/**
 * Writes the note of where a pack came from, once the pack stands: a new file of its user alone, made by a call
 * that fails where its name stands and follows no link, in the folder that was opened before the pack landed and
 * while that one and `packs` stand under their names. False where the note could not be written, or would not be
 * read back: the pack stands without it, and nothing is tried again.
 */
function keepOrigin(packs: HeldFolder, notes: HeldFolder | null, id: string, text: string | null): boolean {
  if (text === null || notes === null || !packs.stands() || !notes.stands()) return false
  try {
    writeFileSync(path.join(notes.at, originFile(id)), text, { flag: 'wx', mode: 0o600 })
    return true
  } catch {
    return false
  }
}

/**
 * Writes one pack as the plan said: `replaces` is the folder in `packs/` that the list showed as replaced, null
 * where it showed none. The pack stands whole under its id afterwards, or `packs/` is as it was but for the
 * empty folders `packs` and `packs/.removed` that this may have made and for what could not be put back, which
 * lies in a folder of `packs/.removed`. `cameFrom` is handed for a pack of an
 * address alone: its note is written once the pack stands, at the moment `now`.
 */
export async function writePack(into: Installing, pack: ShownPack, replaces: string | null, now = new Date(), cameFrom: CameFrom | null = null): Promise<Written> {
  const holding = new Holding()
  try {
    return await writeHeld(into, pack, replaces, now, cameFrom, holding)
  } finally {
    holding.letGo()
  }
}

/** `writePack` in the folders that `holding` opens: what it made and moved is undone beneath them too. */
async function writeHeld(into: Installing, pack: ShownPack, replaces: string | null, now: Date, cameFrom: CameFrom | null, holding: Holding): Promise<Written> {
  const unwritable = notAnId(path.join(into.workspace, PACKS_FOLDER), pack.row.id)
  if (unwritable !== null) return { ok: false, said: unwritable }
  const made: string[] = []
  let unpacked: Unpacked | null = null
  /** The new folder of `packs/.removed` for what this step moves aside: the pack that is replaced, and the notes. */
  let aside: { to: Aside; pack: (Moved & { lies: string }) | null; notes: Moved[] } | null = null
  try {
    const held = holding.open(ownFolder(path.join(into.workspace, PACKS_FOLDER), PACKS_FOLDER))
    const packs = held.at
    if (!into.swept) sweep(packs, now)
    into.swept = true
    const like = namesLike(packs, pack.row.id)
    if (like === null) throw new Stopped(WRITE_SAYS.crowded)
    if (like.length !== (replaces === null ? 0 : 1) || (replaces !== null && like[0] !== replaces)) throw new Stopped(WRITE_SAYS.moved)
    mayUnpack(into, pack)
    const incoming = (unpacked = holding.keep(new Unpacked(packs)))
    const rows = unpack(into.workspace, pack, incoming)
    if (replaces !== null) {
      const from = path.join(packs, replaces)
      aside = { to: asideFolder(packs, now, holding), pack: null, notes: [] }
      if (whatIs(from) !== 'folder' || !aside.to.stands()) throw new Stopped(WRITE_SAYS.moved)
      const to = path.join(aside.to.at, replaces)
      renameSync(from, to)
      // Where it lies is told by the workspace's own path: the way through an opened folder ends with this step.
      aside.pack = { from, to, lies: path.join(into.workspace, PACKS_FOLDER, REMOVED, aside.to.name, replaces) }
    }
    // A note is of one install: what stands under the name of this id, or of the pack that moved, moves aside too.
    const ids = new Set([pack.row.id, replaces ?? pack.row.id])
    let notes = notesHeld(packs, ids, holding)
    for (const id of ids) {
      const note = noteStanding(notes, id)
      if (note === null) continue
      aside ??= { to: asideFolder(packs, now, holding), pack: null, notes: [] }
      aside.notes.push(noteAside(note, aside.to.at, holding))
    }
    const text = cameFrom && writeOrigin({ ...cameFrom, at: now.toISOString(), files: rows })
    if (text !== null) notes ??= notesMade(packs, holding, made)
    const as = path.join(packs, pack.row.id)
    const takes = aside?.to ?? null
    const mayLand = (): void => {
      // `packs/` last: every other name is asked beneath it.
      if (!incoming.stands() || takes?.stands() === false || whatIs(as) !== 'nothing' || !held.stands()) throw new Stopped(WRITE_SAYS.moved)
    }
    await land(incoming.folder, as, mayLand, (move) => incoming.moveLetGo(move))
    into.bytes += rows.reduce((sum, { bytes }) => sum + bytes, 0)
    const kept = cameFrom === null || keepOrigin(held, notes, pack.row.id, text)
    return { ok: true, moved: aside?.pack?.lies ?? null, ...(!kept && { originNotKept: true as const }) }
  } catch (error) {
    const said = error instanceof Stopped ? error.message : WRITE_SAYS.disk((error as NodeJS.ErrnoException).code ?? 'unknown')
    takeAway(made)
    unpacked?.takeAway()
    if (aside === null) return { ok: false, said }
    const { to, pack: old } = aside
    notesBack(aside.notes, to.at)
    if (old !== null) {
      try {
        renameSync(old.to, old.from)
      } catch {
        // Only a pack that lies aside is said: a note there says nothing.
        return { ok: false, said: `${said} ${WRITE_SAYS.aside(old.lies)}` }
      }
    }
    emptyAway(to.folder)
    return { ok: false, said }
  }
}

/** Takes a folder that one step made away where it stands empty; what holds something stays, under a name that no reader of packs looks at. */
function emptyAway(folder: string): void {
  if (whatIs(folder) === 'folder') takeAway([folder])
}

/**
 * Puts the notes that one step moved aside back, the last first, each only where nothing stands under its name:
 * a note is never laid over another. Takes the folder that was made for them away where it is empty.
 */
function notesBack(notes: readonly Moved[], aside: string): void {
  try {
    for (const { from, to } of notes.toReversed()) if (whatIs(from) === 'nothing') renameSync(to, from)
  } catch {
    // What cannot be put back stays in `packs/.removed`.
  }
  emptyAway(path.join(aside, ORIGIN_FOLDER))
}

/** The note of a pack that moved aside follows it. Where it cannot, it stays beside no pack and says nothing, and moves before a pack lands under its name. */
function noteFollows(packs: string, id: string, aside: Aside, holding: Holding): void {
  try {
    const notes = notesHeld(packs, new Set([id]), holding)
    const note = noteStanding(notes, id)
    if (note !== null) noteAside(note, aside.at, holding)
  } catch {
    // It stays where it is.
  }
}

/** Why a listed pack does not move: nothing stands under its name any more, or what stands there is no folder of its own. Null where it is one. */
function staysBecause(packs: string, id: string, typed: string): Removed | null {
  const what = whatIs(path.join(packs, id))
  if (what === 'folder') return null
  return what === 'nothing' ? { ok: false, why: 'none', said: WRITE_SAYS.noPack(typed) } : { ok: false, why: 'refused', said: WRITE_SAYS.notMoved(inMarks(`${PACKS_FOLDER}/${id}`)) }
}

/**
 * Takes one pack out of a workspace: its folder moves, whole and by one rename, to `packs/.removed/<time>-<4 hex>/`
 * under its own name, with whatever it holds; nothing of it is listed, opened, copied or deleted. Its note of
 * where it came from, where it has one, follows it into that folder.
 *
 * `typed` is looked up, by equality, among the names that the list of packs gives (`standingIn`), and the path
 * of the pack is made of the name that the list gave: no letter of the typed text becomes part of a path.
 * Nothing is made before that name is a folder of its own and `sure` has said yes to it; the name is asked again
 * right before the rename, so that a link that took its place meanwhile is not moved.
 */
export async function removePack(workspace: string, typed: string, sure: (id: string) => Promise<boolean>, now = new Date()): Promise<Removed> {
  const packs = path.join(workspace, PACKS_FOLDER)
  const { packs: listed, unread } = standingIn(packs)
  if (unread !== null) return { ok: false, why: 'refused', said: unread }
  const id = listed.find((pack) => pack.id === typed)?.id
  if (id === undefined) return { ok: false, why: 'none', said: WRITE_SAYS.noPack(typed) }
  const stays = staysBecause(packs, id, typed)
  if (stays !== null) return stays
  if (!(await sure(id))) return { ok: false, why: 'no', said: '' }
  const holding = new Holding()
  try {
    return await moveOut(packs, id, typed, now, holding)
  } finally {
    holding.letGo()
  }
}

/** The move of `removePack`, once the answer was yes. */
async function moveOut(packs: string, id: string, typed: string, now: Date, holding: Holding): Promise<Removed> {
  let held: HeldFolder
  let aside: Aside
  try {
    held = holding.open(packs)
    aside = asideFolder(held.at, now, holding)
  } catch (error) {
    if (error instanceof Stopped) return { ok: false, why: 'refused', said: WRITE_SAYS.notMoved(`"${PACKS_FOLDER}/${REMOVED}"`) }
    return { ok: false, why: 'failed', said: WRITE_SAYS.diskKept((error as NodeJS.ErrnoException).code ?? 'unknown') }
  }
  const mayMove = (): void => {
    if (!aside.stands() || !held.stands()) throw new Stopped(WRITE_SAYS.moved)
  }
  let stopped: Removed | null
  try {
    stopped = staysBecause(held.at, id, typed)
    if (stopped === null) {
      await land(path.join(held.at, id), path.join(aside.at, id), mayMove)
      noteFollows(held.at, id, aside, holding)
      // Where it lies is told by the workspace's own path, as an install tells it.
      return { ok: true, id, moved: path.join(packs, REMOVED, aside.name, id) }
    }
  } catch (error) {
    stopped = { ok: false, why: 'failed', said: error instanceof Stopped ? error.message : WRITE_SAYS.diskKept((error as NodeJS.ErrnoException).code ?? 'unknown') }
  }
  try {
    // The folder that this step made for the pack, and only where it is empty: the pack did not move into it.
    rmdirSync(aside.folder)
  } catch {
    // It stays: an empty folder under a name that no reader of packs looks at.
  }
  return stopped
}
