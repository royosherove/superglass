import type { ID } from '../model/types'
import { hasRecent, identify, listRecent, readRecent, recentPicturesId, usesRecentStorage } from './recent'
import { parseAutosaveMeta } from './slot'
import type { RecentDiagram } from './status'
import {
  AUTOSAVE_KEY,
  AUTOSAVE_META_KEY,
  OPENED_KEY,
  PREVIOUS_KEY,
  PREVIOUS_META_KEY,
  readStoredItem,
  RECENT_KEY,
  removeStoredItem,
  wordOf,
  wordsNotInUse,
} from './storage'
import type { WordNotInUse } from './storage'

/**
 * The drawings that lie under the keys of a word that is not in use, for a browser that holds keys of two words
 * of the name's declaration: another copy of the app, which was on the other word, kept something in the
 * browser's local storage. Every read and write of the app goes to the word in use (src/store/browserMemory.ts),
 * so the list of recent diagrams holds nothing of the other word. What lies there is a person's work all the
 * same: File, Recent diagrams lists it, and a person opens it from there. Where such a drawing lives in a file,
 * that word's list of opened files still names the file: Save asks here for the name (`fileNotedByOtherWords`),
 * so that it proposes the file's ending again.
 *
 * Nothing here writes, and nothing is carried from one word's keys to another's. A drawing that a person opens
 * is kept from then on as every open drawing is, under the word in use, and the key that it was read from holds
 * what it held. One function removes a key (`removeListed`), for "Clear this list", and never the key of work
 * that was never saved.
 */

/** A drawing under a key of a word that is not in use. */
interface Lying {
  id: ID
  name: string
  /** It has changes that were never saved to a file, as far as that word's facts say: unknown is read as unsaved. */
  unsaved: boolean
  /** When that word put it away; 0 where it has no time to say. */
  keptAt: number
  /** The key that holds its text. */
  key: string
  /** The document id that its largest pictures are kept under, where its text is without them (`pictures.ts`). */
  picturesUnder: ID | null
}

/** That word's kept drawing, the one that was in hand there, with the facts beside it. */
function keptDrawing(word: WordNotInUse): Lying[] {
  const key = word.under(AUTOSAVE_KEY)
  const text = readStoredItem(key)
  const found = text === null ? null : identify(text)
  if (!found) return []
  const facts = parseAutosaveMeta(readStoredItem(word.under(AUTOSAVE_META_KEY)))
  // Facts that name another drawing say nothing of this one.
  const unsaved = facts.dirty || (facts.id !== undefined && facts.id !== found.id)
  return [{ ...found, unsaved, keptAt: 0, key, picturesUnder: facts.withoutPictures ? found.id : null }]
}

/** The rows of that word's recent diagrams whose text it still holds, read as the list reads its own. No text is read for them. */
function indexRows(word: WordNotInUse): Lying[] {
  const index = word.under(RECENT_KEY)
  let rows: unknown
  try {
    rows = JSON.parse(readStoredItem(index) ?? '[]')
  } catch {
    // An index that cannot be read lists nothing; the texts stay where they are.
    return []
  }
  if (!Array.isArray(rows)) return []
  return rows.flatMap((row: unknown): Lying[] => {
    if (typeof row !== 'object' || row === null) return []
    const { id, name, key, unsaved, keptAt, withoutPictures, picturesOf } = row as Record<string, unknown>
    if (typeof id !== 'string' || id === '' || typeof name !== 'string' || typeof key !== 'string') return []
    if (!key.startsWith(`${index}.`) || !word.holds(key)) return []
    const picturesUnder = withoutPictures !== true ? null : typeof picturesOf === 'string' && picturesOf !== '' ? picturesOf : id
    return [{ id, name, unsaved: unsaved !== false, keptAt: typeof keptAt === 'number' && Number.isFinite(keptAt) ? keptAt : 0, key, picturesUnder }]
  })
}

/** The one diagram that a build before the list kept under that word, read as the list reads its own. */
function previousDrawing(word: WordNotInUse): Lying[] {
  const key = word.under(PREVIOUS_KEY)
  const text = readStoredItem(key)
  if (text === null) return []
  const found = identify(text) ?? { id: 'd_previous', name: 'The previous diagram' }
  return [{ ...found, unsaved: readStoredItem(word.under(PREVIOUS_META_KEY)) !== '{"unsaved":false}', keptAt: 0, key, picturesUnder: null }]
}

/**
 * The drawings under the keys of the words that are not in use, the most recent first, one for an id: of two
 * the one with work that was never saved, and of two alike the first (a newer word before an older one, and in
 * a word its kept drawing, then the rows of its recent diagrams, then its previous drawing). A drawing that the
 * list of the word in use holds is left out. None in a session that leaves the browser's stored work alone,
 * and none, before any value is read, in a browser that holds keys of one word.
 */
function lyingUnderOtherWords(): Lying[] {
  if (!usesRecentStorage()) return []
  const byId = new Map<ID, Lying>()
  for (const word of wordsNotInUse()) {
    for (const row of [...keptDrawing(word), ...indexRows(word), ...previousDrawing(word)]) {
      const first = byId.get(row.id)
      if (!first || (row.unsaved && !first.unsaved)) byId.set(row.id, row)
    }
  }
  if (byId.size === 0) return []
  const own = new Set(listRecent().map((kept) => kept.id))
  return [...byId.values()].filter((row) => !own.has(row.id)).sort((a, b) => b.keptAt - a.keptAt)
}

const lyingBy = (id: ID): Lying | undefined => lyingUnderOtherWords().find((row) => row.id === id)

/** What the keys of the words that are not in use hold of drawings, as rows of File, Recent diagrams. */
export function listOfOtherWords(): RecentDiagram[] {
  return lyingUnderOtherWords().map(({ id, name, unsaved, keptAt }) => ({ id, name, unsaved, keptAt, where: 'stored' }))
}

/** The text of a listed drawing: a recent diagram's, else the one under a key of a word that is not in use; null where neither holds it. */
export function readListed(id: ID): string | null {
  if (hasRecent(id)) return readRecent(id)
  const row = lyingBy(id)
  return row ? readStoredItem(row.key) : null
}

/** The document id that the pictures missing from the text `readListed` gives are kept under; null when that text has all its pictures. */
export function listedPicturesId(id: ID): ID | null {
  return hasRecent(id) ? recentPicturesId(id) : (lyingBy(id)?.picturesUnder ?? null)
}

/**
 * The technical word whose database keeps those pictures, for a drawing under a key of a word that is not in
 * use; null for a recent diagram, whose pictures lie in the database of the word in use.
 */
export function listedPicturesIn(id: ID): string | null {
  if (hasRecent(id)) return null
  const row = lyingBy(id)
  return row ? wordOf(row.key) : null
}

/**
 * Removes the key that holds a drawing of a word that is not in use, and that key alone: for "Clear this list",
 * which lets go of what can be had again. Work that was never saved is never removed, whoever asks, and nothing
 * is removed of a drawing that the list of the word in use holds.
 */
export function removeListed(id: ID): void {
  const row = lyingBy(id)
  if (row && !row.unsaved) removeStoredItem(row.key)
}

/** The file that a word's list of opened files names for a drawing, by the drawing's id; null where it names none or cannot be read. */
function fileNotedUnder(word: WordNotInUse, id: ID): string | null {
  let rows: unknown
  try {
    rows = JSON.parse(readStoredItem(word.under(OPENED_KEY)) ?? '[]')
  } catch {
    // A list that cannot be read names nothing.
    return null
  }
  if (!Array.isArray(rows)) return null
  const namesItsFile = (row: unknown): row is { place: string } => {
    if (typeof row !== 'object' || row === null) return false
    const { id: of, lives, place } = row as Record<string, unknown>
    return lives === 'file' && of === id && typeof place === 'string' && place !== ''
  }
  return rows.find(namesItsFile)?.place ?? null
}

/**
 * The name of the file that a drawing was opened from or saved to last, as the list of opened files under the
 * keys of a word that is not in use holds it by the drawing's id, a newer word before an older one; null where
 * none holds one, and in a session that leaves the browser's stored work alone. Save asks it where the word in
 * use names no file for the drawing, so that the name that it proposes has that file's ending.
 */
export function fileNotedByOtherWords(id: ID): string | null {
  if (!usesRecentStorage()) return null
  for (const word of wordsNotInUse()) {
    const place = fileNotedUnder(word, id)
    if (place !== null) return place
  }
  return null
}
