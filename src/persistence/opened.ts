import type { ID } from '../model/types'
import { OPENED_KEY, OPENED_WORKSPACE_KEY, readItem, removeItem, writeItem } from './storage'

/**
 * Where the diagrams a person opened lately live: a file on disk, a diagram of the local server's workspace.
 * References only (a name and a place), never a diagram's text. What the browser keeps whole is the recent
 * diagrams' (`recent.ts`); the two are joined into the rows of File, Recent diagrams in `recentList.ts`.
 *
 * The files and the workspace's diagrams are each under a storage key of their own, and are one list to
 * whoever reads it: what was opened lately is listed wherever the tab stands, on a diagram of its own or on a
 * workspace diagram. A session that keeps nothing (an example opened from a link, a tutorial's practice
 * session) sees no list and notes no file.
 *
 * The link to the local server (src/remote) also says here which workspace diagram the tab is linked to, and
 * when that ends: where the diagram on the stage lives is read from that, not from what the lists hold.
 */

/** How many references a list holds: as many as File, Recent diagrams has rows. */
export const OPENED_LIMIT = 10

/** The storage keys of the two lists: the files, the workspace's diagrams. */
const LISTS = [OPENED_KEY, OPENED_WORKSPACE_KEY]

export interface Opened {
  /** The document's id: what a kept copy of the same diagram is listed under (`recent.ts`). */
  id: ID
  name: string
  lives: 'file' | 'workspace'
  /** The file's name ("Checkout.superglass.json"), or the diagram's name in the workspace ("checkout"). */
  place: string
  /** When it was opened, or saved there, last (milliseconds since 1970). */
  at: number
  /** The browser gave a handle to the file, which is kept (`handles.ts`): the file can be read again. */
  handle?: boolean
}

/** False in a session that keeps nothing: see the head of this file. */
let listing = true

/** The tab's link to a diagram of the workspace, as the link itself says it (src/remote). */
interface Link {
  /** The diagram's name in the workspace ("checkout"). */
  place: string
  /** The document's id: what a copy of that diagram the browser kept goes by. */
  id: ID
  /** Cuts the link and says why. */
  leave: (reason: string) => void
}

/** Null while the tab works on its own. */
let linked: Link | null = null
/** True while persistence itself has the tab let go of a diagram that the workspace still has (`leaveWorkspaceOf`). */
let lettingGo = false

/** Puts the list in sight, or out of it for a session that keeps nothing. */
export function setOpenedListing(on: boolean): void {
  listing = on
}

/**
 * The workspace diagram this tab is linked to, as the link itself said it (`noteWorkspaceDiagram`,
 * `noteWorkspaceLeft`): where the diagram on the stage lives then, whatever the lists hold.
 */
export function linkedPlace(): string | null {
  return linked?.place ?? null
}

/** The document id of the workspace diagram this tab is linked to: what a copy of it the browser kept goes by. */
export function linkedDocumentId(): ID | null {
  return linked?.id ?? null
}

/** What tells one reference from another: a workspace diagram is its place, a file is the diagram in it. */
export function openedKey(entry: Pick<Opened, 'id' | 'lives' | 'place'>): string {
  return `${entry.lives}:${entry.lives === 'workspace' ? entry.place : entry.id}`
}

function isOpened(value: unknown): value is Opened {
  if (typeof value !== 'object' || value === null) return false
  const { id, name, lives, place, at } = value as Record<string, unknown>
  const text = (field: unknown): boolean => typeof field === 'string' && field !== ''
  return text(id) && typeof name === 'string' && (lives === 'file' || lives === 'workspace') && text(place) && typeof at === 'number' && Number.isFinite(at)
}

/** One stored list, most recent first. Read afresh each time: other tabs change it too. */
function read(key: string): Opened[] {
  try {
    const value: unknown = JSON.parse(readItem(key) ?? '[]')
    return Array.isArray(value) ? value.filter(isOpened) : []
  } catch {
    // A list that cannot be read lists nothing.
    return []
  }
}

function write(key: string, entries: readonly Opened[]): void {
  if (entries.length === 0) removeItem(key)
  else writeItem(key, JSON.stringify(entries.slice(0, OPENED_LIMIT)))
}

function note(key: string, entry: Opened): void {
  write(key, [entry, ...read(key).filter((other) => openedKey(other) !== openedKey(entry))])
}

/**
 * A diagram was opened from a file, or saved to one.
 *
 * @param handle the browser gave a handle to the file, and it is kept
 */
export function noteFile(id: ID, name: string, place: string, handle: boolean): void {
  if (!listing) return
  const entry: Opened = { id, name, lives: 'file', place, at: Date.now() }
  // The name of a file is said again after a reload, when its handle is still where it was kept.
  const before = read(OPENED_KEY).find((other) => openedKey(other) === openedKey(entry))
  if (handle || (before?.place === place && before.handle)) entry.handle = true
  note(OPENED_KEY, entry)
}

/**
 * The name of the file that a diagram was opened from or saved to last, as the list holds it under the
 * diagram's id; null where it holds none.
 */
export function fileNoted(id: ID): string | null {
  return listOpened().find((entry) => entry.lives === 'file' && entry.id === id)?.place ?? null
}

/**
 * A diagram of the workspace has its row among what was opened lately, whether or not this tab is linked to it:
 * one that the tab saved there and that left the stage before the workspace had answered is listed so.
 */
export function listWorkspaceDiagram(id: ID, name: string, place: string): void {
  note(OPENED_WORKSPACE_KEY, { id, name, lives: 'workspace', place, at: Date.now() })
}

/**
 * A diagram of the workspace was opened and this tab is linked to it.
 *
 * @param leave cuts that link and says why (`leaveWorkspaceOf`)
 */
export function noteWorkspaceDiagram(id: ID, name: string, place: string, leave: Link['leave']): void {
  linked = { place, id, leave }
  listWorkspaceDiagram(id, name, place)
}

/**
 * The workspace holds the diagram at `place` under this name now: it was renamed in the app, and the link says
 * that the file has it. Its row says the name the diagram goes by, not the one it was opened under.
 */
export function noteWorkspaceName(place: string, name: string): void {
  const entries = read(OPENED_WORKSPACE_KEY)
  const renamed = entries.map((entry) => (entry.place === place ? { ...entry, name } : entry))
  if (entries.some((entry, at) => entry.name !== renamed[at].name)) write(OPENED_WORKSPACE_KEY, renamed)
}

/**
 * The link to the workspace diagram was cut: the tab works on its own again.
 *
 * @param stage the document on the stage as the link is cut. When it is the very diagram the tab was linked to
 *   and the link cut itself (persistence did not ask it to, `leaveWorkspaceOf`), the workspace no longer has that
 *   diagram: it was deleted there, or takes no more saves. Its reference goes with the link, so that nothing
 *   says the diagram can be had again from the workspace; the one on the stage is the browser's own.
 * @returns whether the workspace no longer has the diagram on the stage (that case)
 */
export function noteWorkspaceLeft(stage?: ID): boolean {
  const gone = linked !== null && linked.id === stage && !lettingGo
  if (linked && gone) forgetWorkspaceDiagram(linked.place)
  linked = null
  return gone
}

/**
 * Has the tab let go of the workspace diagram it is linked to, when that is the very diagram `id`, before a
 * copy of it that this browser kept takes the stage: the link takes whatever goes by that id for an edit and
 * would write the copy over the workspace's file. A copy of another diagram is the link's own to let go for.
 */
export function leaveWorkspaceOf(id: ID): void {
  if (linked?.id !== id) return
  lettingGo = true
  try {
    linked.leave(`This tab now shows the copy this browser kept, so it is no longer linked to "${linked.place}" in the workspace.`)
  } finally {
    lettingGo = false
  }
}

/** A diagram is gone from the workspace, the link found: its reference goes with it. */
export function forgetWorkspaceDiagram(place: string): void {
  forgetOpened(openedKey({ id: '', lives: 'workspace', place }))
}

/** The references in sight, most recent first. */
export function listOpened(): Opened[] {
  if (!listing) return []
  return LISTS.flatMap(read).sort((a, b) => b.at - a.at)
}

/**
 * The documents of the workspace's diagrams among these references. A copy the browser kept of one, with
 * nothing unsaved in it, can be had again from the workspace as it is there now: its place's row stands for it
 * in File, Recent diagrams (`recentList.ts`).
 */
export function workspaceDocuments(references: readonly Opened[]): Set<ID> {
  return new Set(references.filter((entry) => entry.lives === 'workspace').map((entry) => entry.id))
}

/**
 * The documents among these references that a place still holds, whatever becomes of the copy the browser kept:
 * a diagram of the workspace, a file the browser can read again (`Opened.handle`). Such a copy is never a
 * person's only copy of its diagram: it makes way before a diagram that is in no such place, and takes no place
 * from one (`recent.ts`).
 */
export function placedDocuments(references: readonly Opened[]): Set<ID> {
  return new Set(references.filter((entry) => entry.lives === 'workspace' || entry.handle === true).map((entry) => entry.id))
}

/** Takes one reference off its list. */
export function forgetOpened(key: string): void {
  for (const list of LISTS) {
    const entries = read(list)
    const rest = entries.filter((entry) => openedKey(entry) !== key)
    if (rest.length !== entries.length) write(list, rest)
  }
}

/**
 * Takes the references in sight off their lists, all but the ones `spare` says to leave: the person's own
 * decision. Answers the ones it took off.
 */
export function clearOpened(spare: (entry: Opened) => boolean): Opened[] {
  if (!listing) return []
  return LISTS.flatMap((list) => {
    const entries = read(list)
    write(list, entries.filter(spare))
    return entries.filter((entry) => !spare(entry))
  })
}
