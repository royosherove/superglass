import { constants } from 'node:fs'
import type { Stats } from 'node:fs'
import { access, link, lstat, mkdir, open, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { textUpTo } from '../cli/io'
import type { ArchDocument } from '../src/model/types'
import { DocumentError, LIMITS, parseDocument } from '../src/model/validate'
import { DIAGRAM_FILE_BYTES } from './diagramBytes'

/**
 * Undo for diagrams on disk: before a diagram file is rewritten, what it held is kept in a hidden folder next
 * to it, `.history/<id>/`, newest last. `stepBack` hands the newest copy to its writer and forgets it once the
 * diagram that it gives is written, so calling it again goes one step further back. Only the last `KEEP` states
 * are kept. A state that cannot be removed once its diagram is written stays the newest: the step is done and
 * says so, and the next one writes nothing (`saidOfAStep`).
 *
 * A state that is longer than a diagram's file may be is no step of an undo: the undo that meets it is refused
 * and moves it aside in the same folder, under a name that is made here (`asideName`), and the refusal names
 * that file. At the most `KEEP_ASIDE` of them lie there for a diagram: only a state that was moved counts, not
 * any other file under such a name. A newest state that cannot be opened stops the undo, which says so and
 * changes nothing, until the file can be read or is taken out of the folder.
 *
 * A drawing whose own file is too large to open is stepped back from all the same (`stepBackFromShut`): its file
 * gets a name of its own in the same folder, made here too, before the earlier state is written in its place.
 * A newest earlier state that is too large to open is moved aside under such a name too, whether the drawing
 * itself is read or not, and the undo after it reaches the state before. At the most `KEEP_ASIDE` such names stand for a diagram, and none of those
 * files is ever removed here.
 *
 * The states are kept, read and removed only in a real folder: where `.history` or the folder of a diagram in
 * it is a link, or no folder, nothing is kept and what stands there is left as it is. In that folder an earlier
 * state is a plain file (`isEarlierState`): anything else under a name there is not counted, read or removed.
 *
 * The folder starts with a dot, so the workspace does not list it and the file watcher ignores it.
 */

export const HISTORY_FOLDER = '.history'
const KEEP = 50
/** The most states that lie moved aside for a diagram. Each is at the most three bytes a character of a diagram's text. */
const KEEP_ASIDE = 3

/** What the name of a state that was moved aside begins and ends with. It does not end .json, so `entries` never counts it. */
const ASIDE = ['too-long-to-undo-', '.json.aside'] as const

/** The name of a state that was moved aside: fixed letters and a number, never a part of the name of a state or of a diagram. */
const asideName = (number: number): string => `${ASIDE[0]}${number}${ASIDE[1]}`

/** What the name of a drawing that was moved aside begins and ends with: like `ASIDE`, it does not end .json. */
const SHUT_ASIDE = ['too-large-to-open-', '.json.aside'] as const

/** The name of a drawing's file that was moved aside: fixed letters and a number, as `asideName`. */
const shutAsideName = (number: number): string => `${SHUT_ASIDE[0]}${number}${SHUT_ASIDE[1]}`

/** The number between those two ends of a name (nine digits at the most), or null for any other name. */
function numberBetween(name: string, [begins, ends]: readonly [string, string]): number | null {
  const digits = name.startsWith(begins) && name.endsWith(ends) ? name.slice(begins.length, -ends.length) : ''
  return /^[1-9]\d{0,8}$/.test(digits) ? Number(digits) : null
}

/** The number in a name that `asideName` makes, or null for any other name. */
const asideNumber = (name: string): number | null => numberBetween(name, ASIDE)

/** The first number, from 1 up, that is none of those. */
function firstFree(numbers: number[]): number {
  const taken = new Set(numbers)
  let free = 1
  while (taken.has(free)) free += 1
  return free
}

/** True where a folder stands that is no link, or nothing stands there yet. */
const isFolderOrFree = (at: string): Promise<boolean> =>
  lstat(at).then(
    (found) => found.isDirectory(),
    (error: NodeJS.ErrnoException) => error.code === 'ENOENT',
  )

/** The folder of a diagram's earlier states, or null where none are kept: `id` is one name right under `.history`, and both folders are real or not made yet. */
async function folderOf(dir: string, id: string): Promise<string | null> {
  const all = path.join(dir, HISTORY_FOLDER)
  const folder = path.join(all, id)
  if (path.dirname(folder) !== all) return null
  return (await isFolderOrFree(all)) && (await isFolderOrFree(folder)) ? folder : null
}

/** What an earlier state is, by a look at what stands under its name or at what was opened there: a plain file of no more bytes than a diagram's file holds. */
const isEarlierState = (found: Stats): boolean => found.isFile() && found.size <= DIAGRAM_FILE_BYTES

/** The names of the earlier states in a folder, oldest first: each ends .json, and the name itself is asked, not what a link leads to. */
async function entries(folder: string | null): Promise<string[]> {
  if (folder === null) return []
  try {
    const names = (await readdir(folder)).filter((name) => name.endsWith('.json')).sort()
    const states = await Promise.all(names.map((name) => lstat(path.join(folder, name)).then(isEarlierState, () => false)))
    return names.filter((_, at) => states[at])
  } catch {
    return []
  }
}

/**
 * The text of an earlier state, or why it was not read: the short name that the system gives where the file
 * cannot be opened or read, and an empty text where it gives none or what is opened is no earlier state. The
 * open follows no link and waits for no pipe (a system without these flags reads them as nothing: there the look
 * of `entries` holds), and the read ends at the bound: a file may change or grow after the look.
 */
async function textOf(file: string): Promise<string | { why: string }> {
  try {
    const opened = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      return isEarlierState(await opened.stat()) ? await textUpTo(opened.createReadStream({ autoClose: false }), DIAGRAM_FILE_BYTES) : { why: '' }
    } finally {
      await opened.close()
    }
  } catch (error) {
    return { why: nameOf(error) }
  }
}

/** How many names are tried for an earlier state where other states of the same millisecond have the first ones. */
const NAMES_TRIED = 100

/** Writes an earlier state under a name that no file has, and takes away what was written of it where the write fails. Names sort by time; the counter keeps two saves within one millisecond apart. */
async function writeState(folder: string, count: number, text: string): Promise<void> {
  const time = String(Date.now()).padStart(15, '0')
  for (let number = count; ; number += 1) {
    const file = path.join(folder, `${time}-${String(number).padStart(4, '0')}.json`)
    const opened = await open(file, 'wx').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'EEXIST' && number < count + NAMES_TRIED) return null
      throw error
    })
    if (opened === null) continue
    try {
      await opened.writeFile(text, 'utf8').finally(() => opened.close())
    } catch (error) {
      await rm(file, { force: true }).catch(() => undefined)
      throw error
    }
    return
  }
}

/**
 * Keeps `text` (the diagram as it was) so that a later `stepBack` can bring it back. Never throws: a folder that
 * cannot be written to costs the undo, not the change. Null where the text is kept; else why it is not: the short
 * name that the system gives, or an empty text. A state past the last `KEEP` that cannot be removed stays.
 */
export async function remember(dir: string, id: string, text: string): Promise<{ why: string } | null> {
  const folder = await folderOf(dir, id)
  if (folder === null) return { why: '' }
  let known: string[]
  try {
    await mkdir(folder, { recursive: true })
    known = await entries(folder)
    await writeState(folder, known.length, text)
  } catch (error) {
    return { why: nameOf(error) }
  }
  for (const old of known.slice(0, Math.max(0, known.length + 1 - KEEP))) await rm(path.join(folder, old), { force: true }).catch(() => undefined)
  return null
}

/** Said of a drawing that was not replaced, as the one that stands could not be kept. `why`: the short name that the system gives, or an empty text. */
export const notReplacedNotKept = (why: string): string =>
  `The drawing that stands could not be kept for an undo${inBrackets(why)}, so it was left as it is. Its earlier states go under ${HISTORY_FOLDER} beside it, which must be a plain folder that can be written to, on a disk with room. Then do the same again.`

/** Said of a drawing that was not replaced, as an undo could not put back the one that stands: written out it is longer than a drawing file may be. */
export const NOT_REPLACED_TOO_LONG = 'The drawing that stands is too long to be kept for an undo, so it was left as it is.'

/** What `keepReplaced` would say, by a look at the folders alone: nothing is written, so a disk that is full is not seen. */
export async function askToKeepReplaced(dir: string, id: string, text: string): Promise<string | null> {
  if (text.length > LIMITS.text) return NOT_REPLACED_TOO_LONG
  const folder = await folderOf(dir, id)
  if (folder === null) return notReplacedNotKept('')
  // The first of them that stands is the one in which something is made.
  for (const at of [folder, path.dirname(folder), dir]) {
    const why = await access(at, constants.W_OK | constants.X_OK).then(() => null, nameOf)
    if (why !== 'ENOENT') return why === null ? null : notReplacedNotKept(why)
  }
  return null
}

/** Keeps the drawing that a new one is about to replace whole. Null where it is kept; else what to say of the replace, which must not be done then. */
export async function keepReplaced(dir: string, id: string, text: string): Promise<string | null> {
  if (text.length > LIMITS.text) return NOT_REPLACED_TOO_LONG
  const failed = await remember(dir, id, text)
  return failed === null ? null : notReplacedNotKept(failed.why)
}

/**
 * The newest state went between the look at its folder and the step: another undo took it at that moment, or what
 * stands under its name is no earlier state any more. The next look at the folder does not meet it.
 */
const TAKEN = 'taken'

/**
 * The newest earlier state that is kept, with its file; null when there is nothing to go back to; `TAKEN` where
 * it is gone since the look at the folder, or where what stands under its name by then is no earlier state (a
 * link, a folder, a file past the size): that is not followed, read or removed.
 * @throws DocumentError where a plain file of a diagram's size stands there and cannot be opened and read:
 *   nothing is moved or removed, and no older state is taken in its place, which would put back another drawing
 *   than was asked for
 */
async function newestState(dir: string, id: string): Promise<{ file: string; text: string } | typeof TAKEN | null> {
  const folder = await folderOf(dir, id)
  const newest = (await entries(folder)).at(-1)
  if (folder === null || newest === undefined) return null
  const file = path.join(folder, newest)
  const text = await textOf(file)
  if (typeof text === 'string') return { file, text }
  // One more look at the name itself, only after a refusal: the sentence is said of a file that the next undo meets again.
  if (text.why === 'ENOENT' || !(await lstat(file).then(isEarlierState, () => false))) return TAKEN
  throw new DocumentError(earlierStateNotOpened(text.why), 'unreadable')
}

/**
 * Said by an undo whose newest earlier state cannot be read as a drawing, for a file by its path and for a
 * workspace alike. It names no file and nothing that the state holds.
 */
export const EARLIER_STATE_NOT_READ =
  'The newest earlier state of this drawing could not be read as a drawing, so the drawing was not changed and that state was removed. If an earlier state is kept, undo again to go back to it.'

const inBrackets = (why: string): string => (why === '' ? '' : ` (${why})`)

const TOO_LONG = 'The newest earlier state of this drawing is longer than a drawing file may be'
const AMONG_THE_STATES = `among its earlier states, under ${HISTORY_FOLDER} beside the drawing`
const UNDO_AGAIN = 'If an earlier state is kept, undo again to go back to it.'

/** Said by an undo that moved its newest earlier state aside, as it is too long. `name` is what `asideName` made: the only name in the sentence. */
export const earlierStateMovedAside = (name: string): string =>
  `${TOO_LONG}, so the drawing was not changed. That state was moved aside as ${name} ${AMONG_THE_STATES}. ${UNDO_AGAIN}`

/** Said by an undo whose newest earlier state is too long where `KEEP_ASIDE` states lie aside already: this one is not kept. */
export const EARLIER_STATE_TOO_LONG_NOT_KEPT = `${TOO_LONG}, so the drawing was not changed. That state was removed, as ${KEEP_ASIDE} such states already lie aside ${AMONG_THE_STATES}. ${UNDO_AGAIN}`

/** Said by an undo whose newest earlier state is too long and stays where it is. `why`: the short name that the system gives, or an empty text. */
export const earlierStateNotMoved = (why: string): string =>
  `${TOO_LONG} and could not be moved aside${inBrackets(why)}, so nothing was changed. An undo goes no further back until it can be moved.`

/** Said by an undo whose newest earlier state is too long and stays where it is, as `KEEP_ASIDE` states lie aside already and it cannot be removed. `why`: as for `earlierStateNotMoved`. */
export const earlierStateNotRemoved = (why: string): string =>
  `${TOO_LONG} and could not be removed${inBrackets(why)}, so nothing was changed: ${KEEP_ASIDE} such states already lie aside ${AMONG_THE_STATES}. An undo goes no further back until it can be removed.`

/** Said by an undo whose newest earlier state cannot be opened and read: nothing is moved or removed. `why`: the short name that the system gives, or an empty text. */
export const earlierStateNotOpened = (why: string): string =>
  `The newest earlier state of this drawing could not be opened${inBrackets(why)}, so nothing was changed. An undo goes no further back until that file can be read or is taken out of the earlier states of this drawing, under ${HISTORY_FOLDER} beside the drawing.`

const TOO_LARGE_TO_OPEN = 'This drawing is too large to open'

/** Said by an undo that stepped back from a drawing that was too large to open. `name` is what `shutAsideName` made: the only name in the sentence. */
export const shutDrawingMovedAside = (name: string): string =>
  `This drawing was too large to open, so it was put back as it was before its last change, and the file that was too large was moved aside as ${name} ${AMONG_THE_STATES}.`

/** Said by an undo of a drawing that is too large to open whose file stays where it is. `why`: the short name that the system gives, or an empty text. */
export const shutDrawingNotMoved = (why: string): string => `${TOO_LARGE_TO_OPEN} and its file could not be moved aside${inBrackets(why)}, so nothing was changed.`

/** Said by an undo of a drawing that is too large to open where `KEEP_ASIDE` such files lie aside already: none of them is removed here. */
export const SHUT_DRAWING_NOT_KEPT_ASIDE = `${TOO_LARGE_TO_OPEN} and was not put back as it was before: ${KEEP_ASIDE} such files already lie aside ${AMONG_THE_STATES}, so nothing was changed. Take one of them out of that folder, then undo again.`

/** Said by an undo of a drawing that is too large to open whose newest earlier state is too large as well, once that state is moved aside. `name`: as for `shutDrawingMovedAside`. */
export const earlierStateTooLargeMovedAside = (name: string): string =>
  `The newest earlier state of this drawing was too large to open as well and was moved aside as ${name} ${AMONG_THE_STATES}, and the drawing was not changed: undo again to go back to the state before it.`

const STATE_TOO_LARGE = 'The newest earlier state of this drawing is too large to open'

/** Said by an undo of a drawing that is read whose newest earlier state is too large to open, once that state is moved aside. `name`: as for `shutDrawingMovedAside`. */
const tooLargeStateMovedAside = (name: string): string =>
  `The drawing was not changed: its newest earlier state was too large to open and was moved aside as ${name} ${AMONG_THE_STATES}; undo again to go back to the state before it, where one is kept.`

/** Said by an undo of a drawing that is read whose newest earlier state is too large to open and stays where it is. `why`: the short name that the system gives, or an empty text. */
const tooLargeStateNotMoved = (why: string): string =>
  `${STATE_TOO_LARGE} and could not be moved aside${inBrackets(why)}, so nothing was changed. An undo goes no further back until it can be moved.`

/** Said by an undo of a drawing that is read whose newest earlier state is too large to open where `KEEP_ASIDE` files lie aside already: none of them is removed here, and neither is the state. */
const TOO_LARGE_STATE_NOT_KEPT_ASIDE = `${STATE_TOO_LARGE} and was not moved aside: ${KEEP_ASIDE} such files already lie aside ${AMONG_THE_STATES}, so nothing was changed. Take one of them out of that folder, then undo again.`

/** What an undo says of a file that is too large to open and gets no name aside: `why` as for `shutDrawingNotMoved`. */
interface NotAside {
  notMoved: (why: string) => string
  notKept: string
}

const SHUT_DRAWING: NotAside = { notMoved: shutDrawingNotMoved, notKept: SHUT_DRAWING_NOT_KEPT_ASIDE }

/** What an undo says of a newest earlier state that is too large to open: of a drawing that is read, and of one that is shut as well, which is not put back. */
const TOO_LARGE_STATE = {
  read: { moved: tooLargeStateMovedAside, notMoved: tooLargeStateNotMoved, notKept: TOO_LARGE_STATE_NOT_KEPT_ASIDE },
  shut: { moved: earlierStateTooLargeMovedAside, ...SHUT_DRAWING },
} as const

/** What a step back came to. */
export interface SteppedBack<Written> {
  /** What `write` handed back; null where it wrote nothing, as the diagram already was as that state. */
  written: Written | null
  /**
   * Null where the state is forgotten. Where it could not be removed, why: the short name that the system gives
   * the failure (`EACCES`), or an empty text where it gives none. Never the system's sentence, which names a path.
   */
  stays: string | null
}

/** The short name of a failure of the file system, where it has one. */
function nameOf(failure: unknown): string {
  const code = typeof failure === 'object' && failure !== null ? (failure as { code?: unknown }).code : undefined
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(code) ? code : ''
}

/**
 * True where a state that was moved aside lies under that name: a plain file that is longer, in bytes, than a
 * diagram's file may have characters, as every state that is moved is. The length is the one that the system
 * says of the file, whatever the file holds.
 */
const isMovedState = (at: string): Promise<boolean> =>
  lstat(at).then(
    (found) => found.isFile() && found.size > LIMITS.text,
    () => false,
  )

/** True where two names stand for one file. */
const areOneFile = (one: string, other: string): Promise<boolean> =>
  Promise.all([lstat(one, { bigint: true }), lstat(other, { bigint: true })]).then(
    ([a, b]) => a.ino === b.ino && a.dev === b.dev,
    () => false,
  )

/**
 * The name aside that a state lies under already, where another undo of it gave it one at that moment: one file
 * under two names. Null where the state has one name: a state that is moved for the first time pays one look.
 */
async function nameAsideOf(file: string, folder: string, numbers: number[]): Promise<string | null> {
  const names = await lstat(file).then(
    (found) => found.nlink,
    () => 1,
  )
  if (names === 1) return null
  for (const number of numbers) if (await areOneFile(file, path.join(folder, asideName(number)))) return asideName(number)
  return null
}

/**
 * Takes a state that is too long out of the steps of an undo: the name that it lies under now, in its own folder,
 * or null where `KEEP_ASIDE` moved states lie aside already (`isMovedState`): the state is then left as it is,
 * for `setAside` to remove. A state that lies under a name aside already gets no second one, whatever the count
 * is: its first name ends and that name is the answer. The name
 * takes the first number, from 1 up, under which nothing stands in the folder. The move is a second name
 * for the same file and then the end of the first: nothing is copied or opened for writing, and the system gives
 * no second name where anything stands under it, so nothing is written over. Where a name was laid there since
 * the look, by another undo of this state, that name is the answer; by another hand, the folder is looked at again.
 * @throws what the system says where the state cannot be moved: it stays where it is
 */
async function movedAside(file: string, looks = 3): Promise<string | null> {
  const folder = path.dirname(file)
  const numbers = (await readdir(folder)).map(asideNumber).filter((number) => number !== null)
  const lies = await nameAsideOf(file, folder, numbers)
  if (lies !== null) {
    // Only the first name ends: a name aside that this undo did not give is never taken back.
    await rm(file, { force: true })
    return lies
  }
  const moved = await Promise.all(numbers.map((number) => isMovedState(path.join(folder, asideName(number)))))
  if (moved.filter(Boolean).length >= KEEP_ASIDE) return null
  const name = asideName(firstFree(numbers))
  if (asideNumber(name) === null) throw new Error('No number is left for a name aside.')
  const aside = path.join(folder, name)
  try {
    await link(file, aside)
  } catch (error) {
    if (nameOf(error) !== 'EEXIST' || looks === 1) throw error
    if (!(await areOneFile(file, aside))) return movedAside(file, looks - 1)
  }
  await rm(file, { force: true }).catch(async (error: unknown) => {
    // The state keeps its first name, so it is not left under two.
    await rm(aside, { force: true }).catch(() => undefined)
    throw error
  })
  return name
}

/** What an undo says of a state that is too long, once it is moved aside, removed or left where it is; `TAKEN` where it is there no more. */
async function setAside(file: string): Promise<string> {
  const unlessGone = (error: unknown, said: (why: string) => string): string => (nameOf(error) === 'ENOENT' ? TAKEN : said(nameOf(error)))
  try {
    const name = await movedAside(file)
    if (name !== null) return earlierStateMovedAside(name)
  } catch (error) {
    return unlessGone(error, earlierStateNotMoved)
  }
  // No force: a state that another undo took at this moment is not said removed.
  return rm(file).then(
    () => EARLIER_STATE_TOO_LONG_NOT_KEPT,
    (error: unknown) => unlessGone(error, earlierStateNotRemoved),
  )
}

/**
 * One step back: hands the diagram as it was before the last remembered change to `write`, and forgets that state
 * once `write` has ended. Where `write` refuses, the state stays kept, so the same step can be asked again. A
 * state that is no diagram is forgotten and refused with `EARLIER_STATE_NOT_READ`; one whose text is longer than
 * a diagram's file may be is refused and moved aside (`setAside`), and is not read as a diagram at all. The
 * next step back reaches the state before it. A newest state that cannot be opened is refused in a sentence of
 * its own and stays (`newestState`).
 * `write` answers null where the diagram already is as that state and it wrote nothing: the state is forgotten
 * all the same. A state that cannot be removed then is no failure of the step: it is told in `stays`.
 * Null when there is nothing to go back to.
 * A state that the reader refuses as too large, by its count of shapes or the like, is a drawing of a person: it
 * is refused and moved aside (`tooLargeStateAside`), never removed. `drawing` chooses the sentence: of a drawing
 * that is `read`, or of one that is `shut` as well, as `stepBackFromShut` asks.
 */
export async function stepBack<Written>(
  dir: string,
  id: string,
  write: (earlier: ArchDocument) => Promise<Written | null>,
  drawing: keyof typeof TOO_LARGE_STATE = 'read',
): Promise<SteppedBack<Written> | null> {
  const stepped = await step(dir, id, write, drawing)
  // One more look where the newest state was taken or was no earlier state any more at that moment; after it, nothing is said to be kept.
  const again = stepped === TAKEN ? await step(dir, id, write, drawing) : stepped
  return again === TAKEN ? null : again
}

async function step<Written>(
  dir: string,
  id: string,
  write: (earlier: ArchDocument) => Promise<Written | null>,
  drawing: keyof typeof TOO_LARGE_STATE,
): Promise<SteppedBack<Written> | typeof TAKEN | null> {
  const state = await newestState(dir, id)
  if (state === null || state === TAKEN) return state
  if (state.text.length > LIMITS.text) {
    const said = await setAside(state.file)
    if (said === TAKEN) return TAKEN
    throw new DocumentError(said, 'too-large')
  }
  const forget = (): Promise<void> => rm(state.file, { force: true })
  let earlier: ArchDocument
  try {
    earlier = parseDocument(state.text).doc
  } catch (error) {
    if (error instanceof DocumentError && error.kind === 'too-large') throw new DocumentError(await tooLargeStateAside(dir, id, state.file, TOO_LARGE_STATE[drawing]), 'too-large')
    await forget()
    throw error instanceof DocumentError ? new DocumentError(EARLIER_STATE_NOT_READ, error.kind) : error
  }
  const written = await write(earlier)
  const stays = await forget().then(() => null, nameOf)
  return { written, stays }
}

/**
 * Gives the file of a drawing that is too large to open a second name among its earlier states, so that what is
 * written over its first name leaves its bytes there. The name takes the first number, from 1 up, that no such
 * name in the folder has; the system gives no second name where anything stands under it, so nothing is written
 * over. `takenBack` ends the second name for as long as both still stand for one file. An earlier state that is
 * too large to open gets its name aside here as well (`tooLargeStateAside`), counted with those of the drawing.
 * @throws DocumentError `too-large`, in the words of `said`, where the file is no plain file, `KEEP_ASIDE` such
 *   names stand already or the system gives no second name: nothing was changed
 */
async function shutDrawingAside(dir: string, id: string, file: string, said: NotAside): Promise<{ name: string; takenBack: () => Promise<void> }> {
  const refusal = (sentence: string): DocumentError => new DocumentError(sentence, 'too-large')
  const folder = await folderOf(dir, id)
  if (folder === null) throw refusal(said.notMoved(''))
  try {
    if (!(await lstat(file)).isFile()) throw refusal(said.notMoved(''))
    const numbers = (await readdir(folder)).map((name) => numberBetween(name, SHUT_ASIDE)).filter((number) => number !== null)
    if (numbers.length >= KEEP_ASIDE) throw refusal(said.notKept)
    const name = shutAsideName(firstFree(numbers))
    const aside = path.join(folder, name)
    await link(file, aside)
    return { name, takenBack: async () => void ((await areOneFile(file, aside)) && (await rm(aside, { force: true }).catch(() => undefined))) }
  } catch (error) {
    throw error instanceof DocumentError ? error : refusal(said.notMoved(nameOf(error)))
  }
}

/**
 * Moves an earlier state that is too large to open aside, under a name as the file of such a drawing gets and
 * counted with those: what the undo that met it says, in the words of `said`. The state is a drawing of a person,
 * so it is never removed.
 * @throws DocumentError `too-large` as `shutDrawingAside`, and where the first name of the state does not end: it stays a step
 */
async function tooLargeStateAside(dir: string, id: string, file: string, said: NotAside & { moved: (name: string) => string }): Promise<string> {
  const aside = await shutDrawingAside(dir, id, file, said)
  await rm(file, { force: true }).catch(async (error: unknown) => {
    await aside.takenBack()
    throw new DocumentError(said.notMoved(nameOf(error)), 'too-large')
  })
  return said.moved(aside.name)
}

/**
 * One step back from a drawing whose file the reader refuses as too large, which no `stepBack` can read first:
 * the newest earlier state is read as every step reads it, the file of the drawing is given a name aside
 * (`shutDrawingAside`), and `write` then lays that state where the drawing lay. Where `write` refuses, the name
 * aside is taken back and the state stays kept: nothing was changed. `note` says what was done and under which
 * name the file lies, and what `saidOfAStep` says of a state that could not be removed. A newest state that is too
 * large to open as well is moved aside and refused (`tooLargeStateAside`): the drawing keeps its bytes.
 * Null when there is nothing to go back to.
 */
export async function stepBackFromShut<Written>(dir: string, id: string, file: string, write: (earlier: ArchDocument) => Promise<Written>): Promise<{ written: Written; note: string } | null> {
  let name = ''
  const stepped = await stepBack(dir, id, async (earlier) => {
    const aside = await shutDrawingAside(dir, id, file, SHUT_DRAWING)
    name = aside.name
    return write(earlier).catch(async (error: unknown) => {
      await aside.takenBack()
      throw error
    })
  }, 'shut')
  if (stepped === null || stepped.written === null) return null
  const stays = saidOfAStep(stepped).note
  return { written: stepped.written, note: stays === undefined ? shutDrawingMovedAside(name) : `${shutDrawingMovedAside(name)} ${stays}` }
}

/**
 * What an undo adds to its answer where the step did not end as most do, worded once for a file by its path and
 * for a workspace. `note`: with a diagram that was put back, that its earlier state could not be removed; with
 * one that already was as its newest earlier state, that nothing was changed and that state is removed.
 * `unchanged`: nothing was written. `nothingToUndo`: why there is nothing to undo, where nothing was written and
 * the state could not be removed either; the caller refuses with it.
 */
export function saidOfAStep(stepped: SteppedBack<unknown>): { note?: string; unchanged?: true; nothingToUndo?: string } {
  const { written, stays } = stepped
  if (written === null) {
    if (stays === null) return { unchanged: true, note: 'Nothing was changed: the drawing was already as its newest earlier state, which is now removed.' }
    return { nothingToUndo: `it is already as its newest earlier state, and that state could not be removed${inBrackets(stays)}, so an undo goes no further back until it can be removed.` }
  }
  return stays === null ? {} : { note: `Its earlier state could not be removed${inBrackets(stays)}, so another undo goes no further back until it can be removed.` }
}

/** How many steps back are kept. */
export async function depth(dir: string, id: string): Promise<number> {
  return (await entries(await folderOf(dir, id))).length
}

/**
 * The refusal of a drawing whose file the reader refuses as too large, as every door says it: the sentence as it
 * is, and after it the way out where an earlier state of the drawing is kept (`stepBackFromShut`).
 */
export async function withWayOut(refusal: string, dir: string, id: string): Promise<string> {
  return (await depth(dir, id)) > 0 ? `${refusal} An undo steps back to the drawing as it was before.` : refusal
}

/** Forgets everything kept for a diagram (when the diagram itself is deleted). */
export async function forget(dir: string, id: string): Promise<void> {
  const folder = await folderOf(dir, id)
  if (folder !== null) await rm(folder, { recursive: true, force: true }).catch(() => undefined)
}
