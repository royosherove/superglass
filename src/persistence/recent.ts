import { marksPattern } from '../model/formatMarks'
import { newId } from '../model/ids'
import type { ArchDocument, ID } from '../model/types'
import { LIMITS, serializeDocument } from '../model/validate'
import { listOpened, placedDocuments, setOpenedListing } from './opened'
import { useKeeping } from './status'
import type { RecentDiagram } from './status'
import {
  declaredKey,
  keysDeclared,
  PREVIOUS_KEY,
  PREVIOUS_META_KEY,
  readItem,
  readStoredItem,
  RECENT_KEY,
  recentKey,
  removeItem,
  removeStoredItem,
  storedKey,
  writeItem,
  writeStoredItem,
} from './storage'
import { hasNoShapes } from './wholeDocument'

/**
 * The recent diagrams: the few that were open before the one on the stage, each kept whole so that it can be
 * opened again. It is what lets a diagram be replaced without an "are you sure?" first: whatever was there can
 * be reopened (File, Reopen previous diagram; File, Recent diagrams).
 *
 * The list is keyed by document id: putting a diagram away replaces the copy of that same diagram, and never
 * anything else. There is room for `RECENT_LIMIT` of them that can be had again (an untouched example, a diagram
 * that was saved to a file): when one has to go it is one of those, oldest first. A diagram with changes that
 * were never saved exists nowhere else, so it never makes way: with nothing left that can be had again the list
 * grows past its places, as far as the browser's storage holds (otherwise a switch between tabs could say
 * that a copy is gone). And a diagram that is open in a tab of this window is no put-away copy: it takes
 * none of the places and nothing leaves the list for it (`takesNoPlace`).
 *
 * A copy of a diagram that a place still holds (`placedDocuments`: the workspace, a file the browser can read
 * again) is never a person's only copy of it. With nothing unsaved in it, it is the surest to be had again: its
 * row in File, Recent diagrams opens it from its place. It is on the list for "Reopen previous diagram" only, so
 * it goes before every other. Such a copy takes a place only while one is free or another such copy with nothing
 * unsaved in it holds one: nothing else ever leaves the list for it. Where no place can be had, one with nothing
 * unsaved in it is left off the list, and one with a change its place never took is kept beyond the places.
 *
 * Replacing the copy of the same diagram has one exception. Two files of one diagram (made with Save as), a
 * file opened a second time, an example opened again: each puts a diagram on the stage whose id is already on
 * the list. When the listed one and the one the person is putting away both have changes that were never saved,
 * and they are not the same, neither is known to hold the other's work, so the listed one stays on the list as
 * a diagram of its own, "<name> (other version)" (`apart`). (A copy that a tab moves out of the autosave slot
 * is another matter: it is the newer form of the same work, see `Entry.fromSlot`.)
 *
 * Each diagram is held in browser storage under a key of its own, with a small index beside it, so that it
 * outlives the tab. One that does not fit, or a session that may not touch storage, is held in this tab's memory.
 */

/** How many places the list has. Work that was never saved, and a diagram open in a tab, are kept beyond them. */
export const RECENT_LIMIT = 5

/** Where a diagram that was put away ended up: in browser storage, only in this tab's memory, or nowhere. */
export type Kept = 'stored' | 'here' | null

interface Entry {
  id: ID
  name: string
  unsaved: boolean
  keptAt: number
  /** The storage key that holds its text. Absent: the text is in this tab's memory. */
  key?: string
  /**
   * It was moved here out of the autosave slot to make way for another tab's diagram, rather than put away by
   * the person: the tab that has it open will write a newer version of it to the slot, and this one is then stale.
   */
  fromSlot?: boolean
  /**
   * Which version of the autosave slot's copy this text is (`AutosaveMeta.rev`): the diagram was put away as the
   * slot held it. A tab whose drawing was made from that very version holds all that this copy holds.
   */
  rev?: string
  /** The stored text is without the diagram's largest pictures, which are kept elsewhere (`pictures.ts`). */
  withoutPictures?: boolean
  /** The document id those pictures are kept under, when it is not this one's (it began as a version of that diagram). */
  picturesOf?: ID
}

export interface KeepOutcome {
  kept: Kept
  /**
   * Versions of this same diagram that were on the list with unsaved changes of their own, and are now diagrams
   * of their own beside it ("<name> (other version)"): the caller says where they are.
   */
  apart: RecentDiagram[]
}

let usesStorage = true
/** Entries whose text is held here rather than in storage, most recent first, and their texts. */
let held: Entry[] = []
const texts = new Map<ID, string>()

/** Says whether a diagram is open in a tab of this window. Null: none is. */
let openInATab: ((id: ID) => boolean) | null = null

/**
 * Asks to be asked which diagrams are open in a tab of this window (the diagrams' tabs). The copy the list holds
 * of such a diagram is its tab's, kept so that it outlives the page: it takes none of the list's places and never
 * makes way, so a switch between tabs moves nothing off the list. Null stops the asking.
 */
export function takesNoPlace(test: ((id: ID) => boolean) | null): void {
  openInATab = test
}

/** Of these entries, those that take a place of the list: all but the diagrams that are open in a tab. */
function inPlaces(entries: readonly Entry[]): Entry[] {
  return entries.filter((entry) => !openInATab?.(entry.id))
}

/**
 * Switches the stored list on or off and forgets what this page load holds in memory. A session that must leave
 * the browser's stored work alone (an example opened from a link, a tutorial's practice session) sees none of it
 * and adds nothing to it.
 */
export function setRecentStorage(on: boolean): void {
  usesStorage = on
  // Where the diagrams opened lately live is listed, or not, with the stored list (`opened.ts`).
  setOpenedListing(on)
  held = []
  texts.clear()
  publishRecent()
}

/** Whether the stored list is in use: false in a session that must leave the browser's stored work alone. */
export function usesRecentStorage(): boolean {
  return usesStorage
}

/* -------------------------------------------------------------------- index */

/** Whether a value of the index is a row of it: one that names a key of the app, by `declared` (`keysDeclared`). */
function isEntry(value: unknown, declared: (stored: string) => string | null): value is Entry {
  if (typeof value !== 'object' || value === null) return false
  const { id, name, key } = value as Record<string, unknown>
  return typeof id === 'string' && id !== '' && typeof name === 'string' && typeof key === 'string' && declared(key) !== null
}

/** The head of a compact document text, where `serializeDocument` writes the id and the name. */
const HEAD = new RegExp(String.raw`^\{"format":"${marksPattern('drawing')}","version":[0-9.e+-]+,"id":("(?:[^"\\]|\\.)*"),"name":("(?:[^"\\]|\\.)*")`)

/**
 * The id and name of a document from its text, without reading megabytes of it when it is in the compact form
 * the app stores. Null when the text is no document at all.
 */
export function identify(text: string): { id: ID; name: string } | null {
  try {
    const head = HEAD.exec(text.slice(0, 2000))
    const [id, name]: unknown[] = head ? [JSON.parse(head[1]), JSON.parse(head[2])] : [undefined, undefined]
    if (typeof id === 'string' && id !== '' && typeof name === 'string') return { id, name }
    const whole: unknown = JSON.parse(text)
    if (typeof whole !== 'object' || whole === null) return null
    const loose = whole as { id?: unknown; name?: unknown }
    if (typeof loose.id !== 'string' || loose.id === '') return null
    return { id: loose.id, name: typeof loose.name === 'string' ? loose.name : 'Untitled diagram' }
  } catch {
    return null
  }
}

/** The one diagram that builds before this one kept, in the slot they kept it in: listed where it lies. */
function legacyEntry(): Entry | null {
  const text = readItem(PREVIOUS_KEY)
  if (text === null) return null
  // Listed even when it cannot be told what it is: reopening it then says what is wrong with it.
  const found = identify(text) ?? { id: 'd_previous', name: 'The previous diagram' }
  // No word on whether it was saved means it is treated as if it was not: the cautious reading.
  return { ...found, unsaved: readItem(PREVIOUS_META_KEY) !== '{"unsaved":false}', keptAt: 0, key: storedKey(PREVIOUS_KEY) }
}

/** The stored entries, most recent first. Read afresh each time: other tabs change the list too. */
function readStored(): Entry[] {
  if (!usesStorage) return []
  // Asked once for all the rows: each asking may read the name of every key that the browser holds.
  const declared = keysDeclared()
  let entries: Entry[] = []
  try {
    const value: unknown = JSON.parse(readItem(RECENT_KEY) ?? '[]')
    if (Array.isArray(value)) {
      entries = value.filter((one) => isEntry(one, declared)).map((entry) => ({
        id: entry.id,
        name: entry.name,
        // Unknown standing is read as unsaved: the cautious reading.
        unsaved: entry.unsaved !== false,
        keptAt: typeof entry.keptAt === 'number' && Number.isFinite(entry.keptAt) ? entry.keptAt : 0,
        key: entry.key,
        ...(entry.fromSlot === true ? { fromSlot: true } : {}),
        ...(typeof entry.rev === 'string' ? { rev: entry.rev } : {}),
        ...(entry.withoutPictures === true ? { withoutPictures: true } : {}),
        ...(typeof entry.picturesOf === 'string' && entry.picturesOf !== '' ? { picturesOf: entry.picturesOf } : {}),
      }))
    }
  } catch {
    // An index that cannot be read lists nothing; the texts stay where they are.
  }
  if (!entries.some((entry) => entry.key !== undefined && declared(entry.key) === PREVIOUS_KEY)) {
    const legacy = legacyEntry()
    if (legacy && !entries.some((entry) => entry.id === legacy.id)) entries.push(legacy)
  }
  return entries
}

function writeStored(entries: Entry[], under: string = storedKey(RECENT_KEY)): boolean {
  if (!usesStorage) return false
  return writeStoredItem(under, JSON.stringify(entries)) === 'ok'
}

function removeText(entry: Entry): void {
  texts.delete(entry.id)
  if (!entry.key) return
  removeStoredItem(entry.key)
  if (declaredKey(entry.key) === PREVIOUS_KEY) removeItem(PREVIOUS_META_KEY)
}

function describeEntry(entry: Entry): RecentDiagram {
  return { id: entry.id, name: entry.name, unsaved: entry.unsaved, keptAt: entry.keptAt, where: entry.key ? 'stored' : 'here' }
}

/** Everything that can be reopened, most recent first: what this tab holds in memory, then what storage holds. */
function allEntries(): Entry[] {
  const stored = readStored().filter((entry) => !held.some((mine) => mine.id === entry.id))
  return [...held, ...stored].sort((a, b) => b.keptAt - a.keptAt)
}

/** The recent diagrams, most recent first. */
export function listRecent(): RecentDiagram[] {
  return allEntries().map(describeEntry)
}

/** Tells whoever shows the list (`useKeeping.recent`) what it holds now. */
export function publishRecent(): void {
  const recent = listRecent()
  const shown = useKeeping.getState().recent
  const same = recent.length === shown.length && recent.every((entry, i) => JSON.stringify(entry) === JSON.stringify(shown[i]))
  if (!same) useKeeping.setState({ recent })
}

/** The text of a recent diagram, or null when there is none by that id (any more). */
export function readRecent(id: ID): string | null {
  const mine = texts.get(id)
  if (mine !== undefined) return mine
  const entry = readStored().find((candidate) => candidate.id === id)
  return entry?.key ? readStoredItem(entry.key) : null
}

/** Whether the text `readRecent` gives for this diagram is without its largest pictures (they are kept elsewhere). */
export function recentLacksPictures(id: ID): boolean {
  return recentPicturesId(id) !== null
}

/**
 * The document id that the pictures missing from the text `readRecent` gives for this diagram are kept under
 * (see `pictures.ts`); null when that text has all its pictures.
 */
export function recentPicturesId(id: ID): ID | null {
  const mine = held.find((candidate) => candidate.id === id)
  if (mine) return mine.withoutPictures ? (mine.picturesOf ?? mine.id) : null
  // Stored without them, and whole in this tab's memory.
  if (texts.has(id)) return null
  const entry = readStored().find((candidate) => candidate.id === id && candidate.withoutPictures === true)
  return entry ? (entry.picturesOf ?? entry.id) : null
}

export function hasRecent(id?: ID): boolean {
  const entries = allEntries()
  return id === undefined ? entries.length > 0 : entries.some((entry) => entry.id === id)
}

/** Takes a diagram off the list and frees what it took up. */
export function removeRecent(id: ID): void {
  held = held.filter((entry) => entry.id !== id)
  texts.delete(id)
  const stored = readStored()
  const entry = stored.find((candidate) => candidate.id === id)
  if (entry) {
    removeText(entry)
    writeStored(stored.filter((candidate) => candidate !== entry))
  }
  publishRecent()
}

/**
 * Takes a copy of a diagram off the list when the diagram itself is about to be written to the autosave slot
 * again, and the copy is an older version of the very same work: one that was moved out of the slot, or one that
 * was put away as the slot held it (`Entry.rev`) in the version the drawing was made from.
 *
 * @param madeFrom which version of the slot's copy the tab that writes last wrote or read, when it did either
 */
export function removeStaleCopy(id: ID, madeFrom?: string): void {
  const isOlder = (entry: Entry): boolean => entry.fromSlot === true || (entry.rev !== undefined && entry.rev === madeFrom)
  if (readStored().some((entry) => entry.id === id && isOlder(entry))) removeRecent(id)
}

/**
 * A diagram took this tab's stage by being loaded (a file opened again, an example, a second file of the diagram)
 * under the id of a copy on the list: it was made from no version of the slot, whichever this tab wrote last, and
 * the copy may hold work that it does not. The copy no longer says which version of the slot it is (`Entry.rev`),
 * so no tab takes it for an older version of what it writes (`removeStaleCopy`).
 */
export function forgetSlotVersion(id: ID): void {
  const stored = readStored()
  const copy = stored.find((entry) => entry.id === id && entry.rev !== undefined)
  if (!copy) return
  delete copy.rev
  writeStored(stored)
}

/**
 * The place a diagram lives in holds it now exactly as this text: the copy that was put away of it while its last
 * change was still on its way there is no longer work that was never saved. In storage it stays as a copy that
 * can be had again; one that had no place there, and was held in this tab's memory for that change alone, goes.
 */
export function savedInItsPlace(id: ID, text: string): void {
  const entry = allEntries().find((candidate) => candidate.id === id)
  if (!entry?.unsaved || readRecent(id) !== text) return
  if (!entry.key) {
    removeRecent(id)
    return
  }
  writeStored(readStored().map((candidate) => (candidate.id === id ? { ...candidate, unsaved: false } : candidate)))
  publishRecent()
}

/* --------------------------------------------------------------------- keep */

/**
 * This moment as a time later than when any listed diagram was put away. Newest first means newest by the clock;
 * two diagrams that leave the stage in the same millisecond keep their order.
 */
export function afterEveryKept(): number {
  const newest = Math.max(0, ...allEntries().map((other) => other.keptAt))
  return Math.max(Date.now(), newest + 1)
}

/** The one of these entries that was put away first. */
function oldest(entries: readonly Entry[]): Entry | undefined {
  return [...entries].sort((a, b) => a.keptAt - b.keptAt)[0]
}

/**
 * Of these entries, the one that makes way first among those that can be had again: a copy of a diagram that a
 * place still holds, then any other with nothing unsaved in it; of each kind the oldest. Undefined when every one
 * of them is work that was never saved.
 */
function firstToMakeWay(entries: readonly Entry[]): Entry | undefined {
  const placed = placedDocuments(listOpened())
  const hadAgain = entries.filter((entry) => !entry.unsaved)
  return oldest(hadAgain.filter((entry) => placed.has(entry.id))) ?? oldest(hadAgain)
}

/**
 * The entry that goes when the list is over its places, to make a place for `incoming`: one that can be had
 * again, never a diagram with unsaved changes and never one that is open in a tab. A copy of a diagram that a
 * place still holds takes the place of another such copy, or none. Undefined: nothing makes way.
 */
function leastWorthKeeping(entries: Entry[], incoming: ID): Entry | undefined {
  const placed = placedDocuments(listOpened())
  const candidates = inPlaces(entries).filter((entry) => entry.id !== incoming && !entry.unsaved)
  if (placed.has(incoming)) return oldest(candidates.filter((entry) => placed.has(entry.id)))
  return firstToMakeWay(candidates)
}

/**
 * Whether a diagram with nothing unsaved in it is left off the list: a place still holds it, and every place of
 * the list is taken by a diagram that is in no such place or has unsaved changes. A copy of it here would push
 * out one of those.
 */
function hasNoPlace(id: ID, listed: readonly Entry[]): boolean {
  const placed = placedDocuments(listOpened())
  const places = inPlaces(listed)
  if (!placed.has(id) || places.length < RECENT_LIMIT) return false
  return !places.some((entry) => !entry.unsaved && placed.has(entry.id))
}

/**
 * Whether every place of the list is taken by work that was never saved: a diagram with nothing unsaved in it,
 * which can be had again, is then left off the list. On it, it would cost one of those its place and a person
 * the changes in it (an example that was only looked at did).
 */
function onlyUnsavedWorkListed(listed: readonly Entry[]): boolean {
  const places = inPlaces(listed)
  return places.length >= RECENT_LIMIT && places.every((entry) => entry.unsaved)
}

export interface KeepOptions {
  /** See `Entry.fromSlot`. */
  fromSlot?: boolean
  /**
   * Says which version of the autosave slot's copy a text is, when the slot holds that very text
   * (`slotVersionOf`): the diagram is put away as the slot holds it, and its copy says so (`Entry.rev`).
   */
  slotVersion?: (text: string) => string | undefined
  /**
   * Called when storage has no room for the text even with every recent diagram that can be had again gone:
   * the caller's chance to free something else (the autosaved copy of this very diagram). Returns whether it did.
   */
  makeRoom?: () => boolean
  /**
   * Called when there is still no room: the same diagram without its largest pictures (which are kept where
   * there is room for them), or null when there is no such text. Stored in place of the whole one, which this
   * tab keeps in memory for as long as it is open.
   */
  slimmer?: () => string | null
}

/** What is known about a diagram that goes on the list. */
export interface About {
  id: ID
  name: string
  /** It has changes that were never saved to a file. */
  unsaved: boolean
  /** The text is without the diagram's largest pictures, which are kept elsewhere (`pictures.ts`)… */
  withoutPictures?: boolean
  /** …under this document id, when it is not the diagram's own. */
  picturesOf?: ID
}

const OTHER_VERSION = ' (other version)'

/** The name a version of a diagram goes by when it is kept beside another version of the same diagram. */
export function otherVersionName(name: string): string {
  return `${name.slice(0, LIMITS.name - OTHER_VERSION.length)}${OTHER_VERSION}`
}

/**
 * The text of a diagram under another id and name. Text that cannot be read is left as it is: reopening it
 * then says what is wrong with it.
 */
function withIdentity(text: string, id: ID, name: string): string {
  try {
    const copy: unknown = JSON.parse(text)
    if (typeof copy === 'object' && copy !== null && !Array.isArray(copy)) {
      // Assigned in place: the id and the name stay at the head of the text, where `identify` looks for them.
      return JSON.stringify(Object.assign(copy, { id, name }))
    }
  } catch {
    // Not a diagram's text after all.
  }
  return text
}

/**
 * A version of a diagram as a diagram of its own: a new id, and a name that tells it from the version it is
 * kept beside.
 */
export function asOtherVersion(text: string, name: string): { id: ID; name: string; text: string } {
  const id = newId('d')
  const renamed = otherVersionName(name)
  return { id, name: renamed, text: withIdentity(text, id, renamed) }
}

/**
 * The text of a listed diagram that must outlive a version of the same diagram about to be listed in its place:
 * it has changes that were never saved, it is not that very text, and it is not a copy that another tab moved
 * out of the autosave slot (the incoming version is the newer form of that one). Null when it may be replaced.
 */
function irreplaceable(listed: Entry, incoming: string): string | null {
  if (!listed.unsaved || listed.fromSlot) return null
  const text = texts.get(listed.id) ?? (listed.key ? readStoredItem(listed.key) : null)
  return text === null || text === incoming ? null : text
}

/**
 * Puts a diagram, as `serializeDocument` text, on the list. A diagram already listed under the same id is
 * replaced, with two exceptions that keep work that exists nowhere else. When the listed one has unsaved
 * changes and this one has none, this one is not listed: what can be had again from a file or the examples
 * never pushes out unsaved work. When both have unsaved changes and differ, the listed one stays as a diagram
 * of its own (`apart`). And a diagram that a place still holds is not listed, with nothing unsaved in it, when
 * there is no place for it (`hasNoPlace`). Nor is one with nothing unsaved in it listed where only work that was
 * never saved could make way for it (`onlyUnsavedWorkListed`). A diagram that is open in a tab needs no place.
 */
export function keepRecentText(text: string, about: About, options: KeepOptions = {}): KeepOutcome {
  /** The ids of the versions that were listed on their own (see `moveApart`). */
  const setApart = new Set<ID>()
  const sameId = (candidate: Entry): boolean => candidate.id === about.id
  const listed = allEntries()
  const existing = listed.find(sameId)
  if (existing?.unsaved && !about.unsaved) return { kept: null, apart: [] }
  const needsPlace = !existing && !about.unsaved && !openInATab?.(about.id)
  if (needsPlace && (hasNoPlace(about.id, listed) || onlyUnsavedWorkListed(listed))) return { kept: null, apart: [] }

  const entry: Entry = { id: about.id, name: about.name, unsaved: about.unsaved, keptAt: afterEveryKept() }
  if (options.fromSlot) entry.fromSlot = true
  const rev = options.slotVersion?.(text)
  if (rev !== undefined) entry.rev = rev
  if (about.withoutPictures) {
    entry.withoutPictures = true
    if (about.picturesOf !== undefined && about.picturesOf !== about.id) entry.picturesOf = about.picturesOf
  }

  let stored = readStored()

  /** Lists a version on its own: in storage when it was there and still fits, else in this tab's memory. */
  const moveApart = (listed: Entry, own: string): void => {
    const other = asOtherVersion(own, listed.name)
    const moved: Entry = { id: other.id, name: other.name, unsaved: true, keptAt: listed.keptAt }
    // What storage held of it when that was less than this tab has: the same diagram without its largest pictures.
    const slim = listed.key && listed.withoutPictures && texts.has(listed.id) ? readStoredItem(listed.key) : null
    const lacksPictures = (): void => {
      moved.withoutPictures = true
      moved.picturesOf = listed.picturesOf ?? listed.id
    }
    // The text in hand is itself without those pictures: its own are still where the original's are kept.
    if (listed.withoutPictures && slim === null) lacksPictures()
    // Freed first: there may be no room for it twice.
    removeText(listed)
    const key = recentKey(moved.id)
    if (usesStorage && listed.key && writeItem(key, other.text) === 'ok') {
      moved.key = storedKey(key)
    } else if (usesStorage && slim !== null && writeItem(key, withIdentity(slim, moved.id, moved.name)) === 'ok') {
      moved.key = storedKey(key)
      lacksPictures()
      texts.set(moved.id, other.text)
    } else {
      removeItem(key)
      texts.set(moved.id, other.text)
    }
    if (moved.key) stored = [...stored, moved]
    else held = [...held, moved]
    setApart.add(moved.id)
  }

  // What is listed under this id makes way for this version, unless it is work that exists nowhere else.
  for (const listed of [held.find(sameId), stored.find(sameId)]) {
    if (!listed) continue
    // A copy moved out of the autosave slot is the diagram as the tab that has it open last wrote it: the
    // listed version is what that tab started from or took over, so it is replaced as a matter of course.
    const own = about.unsaved && !options.fromSlot ? irreplaceable(listed, text) : null
    held = held.filter((candidate) => candidate !== listed)
    stored = stored.filter((candidate) => candidate !== listed)
    if (own !== null) moveApart(listed, own)
    // Its text is overwritten below when it lies under the same key; a legacy slot is simply let go.
    else if (listed.key && declaredKey(listed.key) !== recentKey(about.id)) removeText(listed)
  }
  texts.delete(about.id)
  // The versions set apart are on the index before anything else is done: a text nobody can find is lost.
  if (setApart.size > 0 && !writeStored(stored)) {
    for (const moved of stored.filter((candidate) => setApart.has(candidate.id))) {
      const here: Entry = { id: moved.id, name: moved.name, unsaved: true, keptAt: moved.keptAt }
      if (!texts.has(moved.id)) {
        const kept = moved.key ? readStoredItem(moved.key) : null
        if (kept !== null) texts.set(moved.id, kept)
        if (moved.withoutPictures) {
          here.withoutPictures = true
          if (moved.picturesOf !== undefined) here.picturesOf = moved.picturesOf
        }
      }
      if (moved.key) removeStoredItem(moved.key)
      stored = stored.filter((candidate) => candidate !== moved)
      held = [...held, here]
    }
  }

  // Over its places: something that can be had again goes. Where nothing can, the list grows.
  let everything = [entry, ...held, ...stored]
  while (inPlaces(everything).length > RECENT_LIMIT) {
    const out = leastWorthKeeping(everything, entry.id)
    if (!out) break
    removeText(out)
    held = held.filter((candidate) => candidate !== out)
    stored = stored.filter((candidate) => candidate !== out)
    everything = everything.filter((candidate) => candidate !== out)
  }

  let where: Kept = 'here'
  let whole: string | null = null
  // The keys of the text and of the list are decided once, before anything makes room: making room can take the
  // last key of the word that the browser is on off, and both are still written under that word.
  const [key, list] = [storedKey(recentKey(about.id)), storedKey(RECENT_KEY)]
  if (usesStorage) {
    let result = writeStoredItem(key, text)
    // No room: diagrams that can be had again make way, oldest first. Unsaved ones stay.
    const madeWay: Array<{ entry: Entry; text: string | null }> = []
    while (result === 'full') {
      const out = firstToMakeWay(stored)
      if (!out) break
      madeWay.push({ entry: out, text: out.key ? readStoredItem(out.key) : null })
      removeText(out)
      stored = stored.filter((candidate) => candidate !== out)
      result = writeStoredItem(key, text)
    }
    if (result === 'full' && options.makeRoom?.()) result = writeStoredItem(key, text)
    if (result === 'full') {
      const slim = options.slimmer?.() ?? null
      if (slim !== null && writeStoredItem(key, slim) === 'ok') {
        result = 'ok'
        entry.withoutPictures = true
        // This tab still has all of it, for as long as it is open.
        whole = text
      }
    }
    if (result === 'ok') {
      entry.key = key
      where = 'stored'
    } else {
      // Nothing of a failed write may stay behind to be mistaken for the diagram later.
      removeStoredItem(key)
      // And what made way for nothing goes back where it was.
      for (const { entry: back, text: was } of madeWay) {
        if (back.key && was !== null && writeStoredItem(back.key, was) === 'ok') stored = [...stored, back]
      }
    }
  }

  if (entry.key) {
    if (!writeStored([entry, ...stored], list)) {
      // An entry nobody can find is no entry: the text stays in memory instead.
      removeStoredItem(entry.key)
      delete entry.key
      // In memory it is the text as it was given, whatever was left out of it for storage.
      if (!about.withoutPictures) delete entry.withoutPictures
      where = 'here'
      writeStored(stored, list)
    }
  } else {
    writeStored(stored, list)
  }
  if (!entry.key) {
    held = [entry, ...held]
    texts.set(entry.id, text)
  } else if (whole !== null) {
    texts.set(entry.id, whole)
  }
  publishRecent()
  // As they are listed now.
  const apart = allEntries().filter((candidate) => setApart.has(candidate.id)).map(describeEntry)
  return { kept: where, apart }
}

/**
 * Offers the outgoing diagram to the list. It is turned down when it is empty: an empty diagram is nothing to
 * come back to. Empty means the whole document: someone who starts a new diagram from inside the still empty
 * diagram of a shape is leaving a main diagram full of work behind.
 *
 * @param unsaved the diagram holds work that was never saved to a file: more than its look differs from what
 *   can be had again of it (`workNeverSaved` of replace.ts decides it, once)
 */
export function keepRecent(doc: ArchDocument, unsaved: boolean, options: KeepOptions = {}): KeepOutcome {
  if (hasNoShapes(doc)) {
    // An emptied diagram no longer stands for the copy of it that may be listed: that one stays as it is.
    return { kept: null, apart: [] }
  }
  const text = serializeDocument(doc, { compact: true })
  return keepRecentText(text, { id: doc.id, name: doc.name, unsaved }, options)
}
