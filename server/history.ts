import { constants } from 'node:fs'
import type { Stats } from 'node:fs'
import { lstat, mkdir, open, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { textUpTo } from '../cli/io'
import type { ArchDocument } from '../src/model/types'
import { DocumentError, parseDocument } from '../src/model/validate'
import { DIAGRAM_FILE_BYTES } from './diagramBytes'

/**
 * Undo for diagrams on disk: before a diagram file is rewritten, what it held is kept in a hidden folder next
 * to it, `.history/<id>/`, newest last. `stepBack` hands the newest copy to its writer and forgets it once the
 * diagram that it gives is written, so calling it again goes one step further back. Only the last `KEEP` states
 * are kept. A state that cannot be removed once its diagram is written stays the newest: the step is done and
 * says so, and the next one writes nothing (`saidOfAStep`).
 *
 * The states are kept, read and removed only in a real folder: where `.history` or the folder of a diagram in
 * it is a link, or no folder, nothing is kept and what stands there is left as it is. In that folder an earlier
 * state is a plain file (`isEarlierState`): anything else under a name there is not counted, read or removed.
 *
 * The folder starts with a dot, so the workspace does not list it and the file watcher ignores it.
 */

export const HISTORY_FOLDER = '.history'
const KEEP = 50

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
 * The text of an earlier state, or null where what is opened is none. The open follows no link and waits for no
 * pipe (a system without these flags reads them as nothing: there the look of `entries` holds), and the read
 * ends at the bound: a file may change or grow after the look.
 */
async function textOf(file: string): Promise<string | null> {
  const opened = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => null)
  if (opened === null) return null
  try {
    return isEarlierState(await opened.stat()) ? await textUpTo(opened.createReadStream({ autoClose: false }), DIAGRAM_FILE_BYTES) : null
  } catch {
    return null
  } finally {
    await opened.close()
  }
}

/** Keeps `text` (the diagram as it was) so that a later `stepBack` can bring it back. Never throws: undo is a convenience. */
export async function remember(dir: string, id: string, text: string): Promise<void> {
  const folder = await folderOf(dir, id)
  if (folder === null) return
  try {
    await mkdir(folder, { recursive: true })
    const known = await entries(folder)
    // Names sort by time; the counter keeps two saves within one millisecond apart.
    const name = `${String(Date.now()).padStart(15, '0')}-${String(known.length).padStart(4, '0')}.json`
    await writeFile(path.join(folder, name), text, 'utf8')
    for (const old of known.slice(0, Math.max(0, known.length + 1 - KEEP))) await rm(path.join(folder, old), { force: true })
  } catch {
    // A folder that cannot be written to costs the undo, not the change.
  }
}

/** The newest earlier state that is kept, with its file, or null when there is nothing to go back to. */
async function newestState(dir: string, id: string): Promise<{ file: string; text: string } | null> {
  const folder = await folderOf(dir, id)
  const newest = (await entries(folder)).at(-1)
  if (folder === null || newest === undefined) return null
  const file = path.join(folder, newest)
  const text = await textOf(file)
  return text === null ? null : { file, text }
}

/**
 * Said by an undo whose newest earlier state cannot be read as a drawing, for a file by its path and for a
 * workspace alike. It names no file and nothing that the state holds.
 */
export const EARLIER_STATE_NOT_READ =
  'The newest earlier state of this drawing could not be read as a drawing, so the drawing was not changed and that state was removed. If an earlier state is kept, undo again to go back to it.'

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
 * One step back: hands the diagram as it was before the last remembered change to `write`, and forgets that state
 * once `write` has ended. Where `write` refuses, the state stays kept, so the same step can be asked again. A
 * state that cannot be read as a diagram (it is longer than a drawing file may be, or it is no diagram) is
 * forgotten and refused with `EARLIER_STATE_NOT_READ`: the next step back reaches the one before it.
 * `write` answers null where the diagram already is as that state and it wrote nothing: the state is forgotten
 * all the same. A state that cannot be removed then is no failure of the step: it is told in `stays`.
 * Null when there is nothing to go back to.
 */
export async function stepBack<Written>(dir: string, id: string, write: (earlier: ArchDocument) => Promise<Written | null>): Promise<SteppedBack<Written> | null> {
  const state = await newestState(dir, id)
  if (state === null) return null
  const forget = (): Promise<void> => rm(state.file, { force: true })
  let earlier: ArchDocument
  try {
    earlier = parseDocument(state.text).doc
  } catch (error) {
    await forget()
    throw error instanceof DocumentError ? new DocumentError(EARLIER_STATE_NOT_READ, error.kind) : error
  }
  const written = await write(earlier)
  const stays = await forget().then(() => null, nameOf)
  return { written, stays }
}

const inBrackets = (why: string): string => (why === '' ? '' : ` (${why})`)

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

/** Forgets everything kept for a diagram (when the diagram itself is deleted). */
export async function forget(dir: string, id: string): Promise<void> {
  const folder = await folderOf(dir, id)
  if (folder !== null) await rm(folder, { recursive: true, force: true }).catch(() => undefined)
}
