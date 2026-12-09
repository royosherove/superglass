import { rowName, saidAlone } from '../drop/words'
import type { ID } from '../model/types'
import { whenSaid } from '../model/whenSaid'
import { useDoc } from '../store/docStore'
import { isBuiltInExample, isExample, keptIsExample } from './builtInExample'
import { forgetRecent, openFromSlot, openRecent, previousInWorkspace, slotElsewhere } from './documents'
import { showPicked } from './files'
import { dropHandle, handleOf, readAgain } from './handles'
import { notify } from './notify'
import { clearOpened, forgetOpened, linkedPlace, listOpened, OPENED_LIMIT, openedKey, workspaceDocuments } from './opened'
import type { Opened } from './opened'
import { listOfOtherWords, removeListed } from './otherWords'
import { hasRecent, listRecent } from './recent'
import { putAwayStage } from './replace'
import { useKeeping } from './status'
import type { RecentDiagram } from './status'
import { hasNoShapes } from './wholeDocument'

/**
 * The rows of File, Recent diagrams: every diagram a person had open lately, the one on the stage first, then
 * the most recent first, each once, each with where it lives and when it was open. The one place that answers
 * "what are the rows of the list", for the menu and for the commands (`file.recent.<n>`).
 *
 * Two things are joined here. The diagrams the browser keeps whole (`recent.ts`: the safety net, five of them,
 * untouched by this file) open as they always did. The references (`opened.ts`) say where a diagram lives and
 * add the rows that need no kept copy: a workspace diagram is opened as the workspace has it now, and a file
 * the browser gave a handle to is read again from disk. The list is the same list wherever the tab stands: on
 * a diagram of its own, or on a workspace diagram. So the browser's one kept drawing (the autosave slot) is a row
 * too while the tab stands on a workspace diagram (`slotElsewhere`): a drawing made at the app's own address is
 * listed on a workspace diagram that was opened by its address, before and after the page is loaded anew.
 *
 * A diagram has one row. The open row stands for the diagram on the stage and for the place it lives in, a
 * workspace diagram's own row for the copy the browser kept of it, and one row for a built-in example that nobody
 * changed, however often it was opened. The one exception is a kept copy with changes that were never saved:
 * that copy is the only one, so it is a row of its own, which opens it and nothing else.
 */

/**
 * How many rows of the list the menu draws. The first place is the stage's, also when its diagram is nothing to
 * list (an empty one): each of the others opens a diagram and has its command, `file.recent.<1 to RECENT_ROWS - 1>`.
 * The list itself may be longer (work that was never saved is never left out): the dialog "All recent diagrams"
 * (`file.recent.all`) has every row.
 */
export const RECENT_ROWS = OPENED_LIMIT

/** How choosing a row opens its diagram. */
type Opens =
  | { from: 'kept'; id: ID }
  /** The browser's one kept drawing, while this tab stands on a workspace diagram. */
  | { from: 'slot' }
  | { from: 'workspace'; place: string }
  /** `kept`: the browser has a copy to fall back to when the file cannot be read. */
  | { from: 'file'; id: ID; place: string; kept: boolean }

export interface RecentRow {
  /** Tells the row from every other row of the list: what its reference is listed under, or its kept copy. */
  key: string
  /**
   * Its place among the rows that open something, counted from 1: the command `file.recent.<slot>` opens it.
   * Null for the diagram on the stage, whose row does nothing.
   */
  slot: number | null
  name: string
  /** Where it lives and when it was open, or that it is open now: "Checkout.superglass.json · 07:10". */
  detail: string
  /** Null for the diagram on the stage. */
  opens: Opens | null
  /** Set where the row opens work that was never saved to a file: this browser alone keeps it. */
  unsaved?: true
}

/** A row that opens something, before it has its place among the others. */
interface Other {
  key: string
  name: string
  /** Where it lives, in a word or two: the file's name, "workspace", "example", "not saved". */
  lives: string
  /** When it was last open (milliseconds since 1970). */
  at: number
  opens: Opens
  /** It is work that was never saved to a file. */
  unsaved: boolean
}

const WORKSPACE = 'workspace'

/** What a diagram that is in no file and no workspace is said to be: work that was never saved, an example, or the browser's own copy. */
function keptAs(unsaved: boolean, example: () => boolean): string {
  if (unsaved) return 'not saved'
  return example() ? 'example' : 'in this browser'
}

/** Where a kept copy lives. One that is in this tab's memory alone (it did not fit in the browser's storage) says so. */
function copyLives(kept: RecentDiagram): string {
  const lives = keptAs(kept.unsaved, () => keptIsExample(kept))
  return kept.where === 'here' ? `${lives}, this tab only` : lives
}

/** The diagram on the stage as the first row; null when it is nothing to list (an empty one, a session that keeps no list). */
function openRow(): RecentRow | null {
  const { doc, dirty } = useDoc.getState()
  const { browserCopy, fileName } = useKeeping.getState()
  const linked = linkedPlace() !== null
  if (hasNoShapes(doc) || (!linked && (browserCopy === 'example' || browserCopy === 'practice'))) return null
  // What the tab is linked to says where it lives, not what the lists hold: a copy that the browser keeps is
  // no workspace's and no file's, whatever it is a copy of.
  const lives = linked ? WORKSPACE : fileName === null ? keptAs(dirty, () => isExample(doc)) : fileSaid(fileName)
  return { key: 'open', slot: null, name: doc.name, detail: `${lives} · open now`, opens: null }
}

/** Whether a reference is the place the diagram on the stage lives in: the workspace diagram or the file the tab is linked to. */
function isOpenPlace(entry: Opened): boolean {
  if (entry.lives === 'workspace') return entry.place === linkedPlace()
  return entry.id === useDoc.getState().doc.id && entry.place === useKeeping.getState().fileName
}

/** Where a diagram lives that is in a file: the file's name as a row says it. */
const fileSaid = (place: string): string => rowName(place, 'a file')

/** Where a copy lives that the browser keeps of a file it cannot read again. */
const copyOf = (file: Opened): string => `copy of ${fileSaid(file.place)}`

/** A kept copy as a row that opens that copy. */
function copyRow(kept: RecentDiagram, lives: string): Other {
  return { key: `kept:${kept.id}`, name: kept.name, lives, at: kept.keptAt, opens: { from: 'kept', id: kept.id }, unsaved: kept.unsaved }
}

/**
 * The row of a kept copy whose diagram is in a file: the file is read again where the browser gave a handle to
 * it; where it gave none the copy is what opens, and the row says that it is a copy.
 */
function fileCopyRow(kept: RecentDiagram, file: Opened): Other {
  const at = Math.max(kept.keptAt, file.at)
  if (!file.handle) return { ...copyRow(kept, copyOf(file)), at }
  return { key: openedKey(file), name: kept.name, lives: fileSaid(file.place), at, opens: { from: 'file', id: kept.id, place: file.place, kept: true }, unsaved: false }
}

/** A reference with no kept copy as a row; null when nothing could open it (a file the browser gave no handle to). */
function referenceRow(reference: Opened): Other | null {
  const row = { key: openedKey(reference), name: reference.name, at: reference.at, unsaved: false }
  if (reference.lives === 'workspace') return { ...row, lives: WORKSPACE, opens: { from: 'workspace', place: reference.place } }
  return reference.handle ? { ...row, lives: fileSaid(reference.place), opens: { from: 'file', id: reference.id, place: reference.place, kept: false } } : null
}

function placed(row: Other, slot: number, now: Date): RecentRow {
  // A copy that a build before this list kept has no time to say.
  const detail = row.at > 0 ? `${row.lives} · ${whenSaid(new Date(row.at).toISOString(), now)}` : row.lives
  return { key: row.key, slot, name: row.name, detail, opens: row.opens, ...(row.unsaved && { unsaved: true as const }) }
}

/**
 * Says of each diagram the browser keeps, asked the newest first, whether it is the first of its example: a
 * built-in example that nobody changed has one row however often it was opened, the stage's own when it is on the
 * stage as the examples give it, else its newest copy. One that is no such example is always the first of its kind.
 *
 * @param listed the diagram on the stage has a row
 */
function oncePerExample(listed: boolean): (name: string, example: boolean) => boolean {
  const { doc, dirty } = useDoc.getState()
  const named = new Set<string>(listed && !dirty && isExample(doc) ? [doc.name] : [])
  return (name, example) => {
    if (!example) return true
    if (named.has(name)) return false
    named.add(name)
    return true
  }
}

/** Whether the slot's text is a built-in example that nobody changed: looked at once for each text. */
let slotExample: { text: string; example: boolean } | null = null

/**
 * The browser's one kept drawing as a row, while this tab stands on a workspace diagram (`slotElsewhere`). It
 * says when it left this stage; a tab that never showed it has no time to say.
 */
function slotRow(files: readonly Opened[], firstOfItsExample: (name: string, example: boolean) => boolean): Other | null {
  const slot = slotElsewhere()
  if (!slot) return null
  const row = (lives: string): Other => ({ key: 'slot', name: slot.name, lives, at: slot.leftAt, opens: { from: 'slot' }, unsaved: slot.meta.dirty })
  const file = slot.meta.dirty ? undefined : files.find((entry) => entry.lives === 'file' && entry.id === slot.id)
  // A file the browser can read again has a row of its own, which reads it from disk.
  if (file) return file.handle ? null : row(copyOf(file))
  if (slotExample?.text !== slot.text) slotExample = { text: slot.text, example: !slot.meta.dirty && isBuiltInExample(slot.name, () => slot.text) }
  const { example } = slotExample
  return firstOfItsExample(slot.name, example) ? row(keptAs(slot.meta.dirty, () => example)) : null
}

/**
 * The drawings under the keys of a word that is not in use (`listOfOtherWords`), less each that the browser shows
 * as a copy of its own under the word in use: the one in the row of its one kept drawing (`slotElsewhere`), and
 * the one on the stage where that drawing lives in no file and no workspace. Beside an open row that names a
 * file or the workspace, such a drawing is listed by the rule of every kept copy.
 */
function ofOtherWords(stage: ID | null): RecentDiagram[] {
  const theirs = listOfOtherWords()
  if (theirs.length === 0) return theirs
  const inSlot = slotElsewhere()?.id
  const browsersOwn = linkedPlace() === null && useKeeping.getState().fileName === null ? stage : null
  return theirs.filter((kept) => kept.id !== inSlot && kept.id !== browsersOwn)
}

/** The rows of the list as they are at `now`: the diagram on the stage first, then the most recent first. */
export function recentRows(now: Date = new Date()): RecentRow[] {
  const open = openRow()
  const stage = open ? useDoc.getState().doc.id : null
  const references = listOpened()
  const elsewhere = open ? references.filter((entry) => !isOpenPlace(entry)) : references
  const inWorkspace = workspaceDocuments(elsewhere)
  const joined = new Set<string>()
  const firstOfItsExample = oncePerExample(open !== null)
  const others: Other[] = []
  for (const kept of [...listRecent(), ...ofOtherWords(stage)]) {
    if (kept.unsaved) {
      others.push(copyRow(kept, copyLives(kept)))
      continue
    }
    // A copy with nothing of its own is no second row: not of the diagram on the stage, nor of a workspace
    // diagram, which is told by its place (two of them may go by one document) and opened as it is now.
    if (kept.id === stage || inWorkspace.has(kept.id) || !firstOfItsExample(kept.name, keptIsExample(kept))) continue
    const file = elsewhere.find((entry) => entry.lives === 'file' && entry.id === kept.id)
    if (file) joined.add(openedKey(file))
    others.push(file ? fileCopyRow(kept, file) : copyRow(kept, copyLives(kept)))
  }
  const slot = slotRow(elsewhere, firstOfItsExample)
  if (slot) others.push(slot)
  // A row of what the browser keeps is never left out for want of room; the references fill the places that are left.
  const room = RECENT_ROWS - 1
  for (const reference of elsewhere) {
    const row = joined.has(openedKey(reference)) ? null : referenceRow(reference)
    if (row && others.length < room) others.push(row)
  }
  const rows = others.sort((a, b) => b.at - a.at).map((row, index) => placed(row, index + 1, now))
  return open ? [open, ...rows] : rows
}

/**
 * How a workspace diagram is put on the stage: the link to the local server (src/remote), which persistence lies
 * under. The server may take its time, so the link calls `leaving` when the answer has come, the moment before
 * the stage changes: what the stage holds then is what leaves it. It resolves to whether the diagram took the
 * stage; null where the person went on meanwhile (to another drawing, or to another open) and the link let the
 * answer go, which is no failure to tell them of.
 */
export type OpensInWorkspace = (place: string, leaving: () => void) => Promise<boolean | null>

/**
 * Opens the workspace diagram at `place` (the id it goes by in the workspace) as the workspace has it now, in
 * place of whatever is on the stage: the one road for a row of the list and for whoever knows the diagram by its
 * id alone (`openDiagramOfWorkspace` of src/remote). Resolves to whether the diagram took the stage. Where it
 * could not be had, the link has said why when the workspace answered, and a diagram that has a row is told what
 * became of it. Where the person went on before the workspace answered (null), nothing is said.
 */
export async function openFromWorkspace(place: string, inWorkspace: OpensInWorkspace): Promise<boolean | null> {
  const isListed = (reference: Opened): boolean => reference.lives === 'workspace' && reference.place === place
  // Read before the link is asked: when the diagram is gone from the workspace the link takes its row off the list.
  const reference = listOpened().find(isListed)
  // The link puts the workspace's diagram on the stage by its own road, with nobody watching: the one that is
  // there as the answer comes is put away as before any replacement.
  const took = await inWorkspace(place, putAwayStage)
  if (took !== false || !reference) return took
  const named = `"${reference.name.slice(0, 60)}"`
  if (listOpened().some(isListed)) {
    // It could not be had for a reason that may pass (a server that does not answer for a moment): its row stays.
    notify(`${named} could not be opened from the workspace just now. It stays on the list of recent diagrams.`, 'error')
  } else if (hasRecent(reference.id)) {
    // The link has said that the diagram is gone from the workspace, and took its row off the list
    // (`forgetWorkspaceDiagram`). What is left to say is the good news: a copy this browser kept is still to be had.
    notify(`The copy this browser kept of ${named} stays on the list of recent diagrams.`)
  }
  return false
}

async function openFromFile(row: RecentRow, opens: Extract<Opens, { from: 'file' }>): Promise<void> {
  const handle = await handleOf(opens.id)
  const file = handle ? await readAgain(handle) : null
  if (handle && file instanceof File) {
    await showPicked({ file, handle })
    return
  }
  const forgetFile = (): void => {
    forgetOpened(row.key)
    void dropHandle(opens.id)
  }
  if (opens.kept) {
    // A file that is gone is no second row beside the copy that opens in its place. One that only could not be
    // read this time (the person said no to the browser's question) keeps its row: the next press may allow it.
    if (file === 'gone') forgetFile()
    openRecent(opens.id)
    notify(`${saidAlone(opens.place, 'The file')} could not be read again, so this is the copy this browser kept.`)
    return
  }
  forgetFile()
  notify(`${saidAlone(opens.place, 'The file')} could not be read again: the file is gone, or the browser may not read it. Open it with File, Open diagram.`, 'error')
}

/**
 * Opens a row's diagram, by where it lives: a workspace diagram as the workspace has it now, a file as it is on
 * disk now (the copy the browser kept when the file cannot be read), a kept copy as it was put away, the
 * browser's one kept drawing as the slot holds it. Whatever
 * is on the stage is put away as in any replacement. The row of the diagram on the stage does nothing.
 */
export async function openRecentRow(row: RecentRow, inWorkspace: OpensInWorkspace): Promise<void> {
  const { opens } = row
  if (opens === null) return
  if (opens.from === 'kept') openRecent(opens.id)
  else if (opens.from === 'slot') openFromSlot()
  else if (opens.from === 'workspace') await openFromWorkspace(opens.place, inWorkspace)
  else await openFromFile(row, opens)
}

/**
 * "Reopen previous diagram" for a previous diagram that the workspace holds (`previousInWorkspace` of
 * ./documents): it comes back as the workspace has it now, by the road of its row in this list
 * (`openFromWorkspace`). The tab is linked to its own file again and its chat is the one it had; brought back as
 * the copy this browser kept, it would be saved as one more file by the first way into its chat. Answers whether
 * that road was taken: any other diagram comes back as this browser kept it (`reopenPrevious` of ./index).
 */
export function reopenPreviousFromWorkspace(inWorkspace: OpensInWorkspace): boolean {
  const place = previousInWorkspace()
  if (place !== null) void openFromWorkspace(place, inWorkspace)
  return place !== null
}

/** What "Clear this list" leaves, for the row to say before it is chosen. */
export const CLEAR_KEEPS = 'Work that was never saved to a file stays'

/**
 * Takes off the list what can be had again: the references with their handles, the copies of the diagrams they
 * name and the copies of built-in examples that nobody changed. What this browser alone holds stays (work that
 * was never saved, a diagram that is in no file, whatever name it goes by), and so does the place the diagram
 * on the stage lives in: its row is the open one, and names its file or the workspace again once another
 * diagram takes the stage.
 */
export function clearRecentList(): void {
  const cleared = clearOpened(isOpenPlace)
  for (const reference of cleared) if (reference.handle) void dropHandle(reference.id)
  const named = new Set(cleared.map((reference) => reference.id))
  for (const kept of listRecent()) if (!kept.unsaved && (named.has(kept.id) || keptIsExample(kept))) forgetRecent(kept.id)
  for (const kept of listOfOtherWords()) if (!kept.unsaved && (named.has(kept.id) || keptIsExample(kept))) removeListed(kept.id)
  const stays = recentRows().some((row) => row.slot !== null)
  notify(`The list of recent diagrams is cleared.${stays ? ` ${CLEAR_KEEPS}.` : ''}`)
}
