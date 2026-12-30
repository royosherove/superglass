/**
 * The browser storage Superglass keeps work in between visits, and the keys it uses there.
 *
 * The door to that storage is the app's one (src/store/browserMemory.ts: it never throws; reads come back empty
 * and writes say how they went). It is passed on from here, so that persistence reads its keys and its door from
 * one file.
 */

import { browserKey } from '../store/browserMemory'

export {
  browserKey,
  canStoreAnything,
  declaredKey,
  keysDeclared,
  readItem,
  readStoredItem,
  readTabItem,
  removeItem,
  removeStoredItem,
  storedKey,
  wordInUse,
  wordOf,
  wordsNotInUse,
  writeItem,
  writeStoredItem,
  writeTabItem,
} from '../store/browserMemory'
export type { WordNotInUse, WriteResult } from '../store/browserMemory'

/** The diagram being worked on, as `serializeDocument` text. */
export const AUTOSAVE_KEY = browserKey('autosave.v1')
/** A few facts about the autosaved copy that are not part of the diagram (see `AutosaveMeta`). */
export const AUTOSAVE_META_KEY = browserKey('autosave.meta.v1')
/** An autosaved copy that could not be read, or needed repairs, kept exactly as it was found. */
export const BACKUP_KEY = browserKey('autosave.backup.v1')
/** Present while the copy under `BACKUP_KEY` is one that could not be opened at all (rather than one that was repaired). */
export const BACKUP_UNREAD_KEY = browserKey('autosave.backup.unread.v1')
/** The index of the recent diagrams: a list of facts about each, most recent first (see `recent.ts`). */
export const RECENT_KEY = browserKey('recent.v1')
/**
 * The one "previous diagram" that builds before the recent list kept, and whether it had unsaved changes.
 * Never written any more; what an older build left there is listed among the recent diagrams where it lies.
 */
export const PREVIOUS_KEY = browserKey('previous.v1')
export const PREVIOUS_META_KEY = browserKey('previous.meta.v1')
/** In session storage: the id of the diagram this tab has open, so that a reload brings back this tab's diagram. */
export const TAB_KEY = browserKey('tab.v1')
/** Where the view was when the diagram was last written: view mode, camera, active layer, open inner diagram. */
export const VIEW_KEY = browserKey('view.v1')
/**
 * In session storage: the file this tab's diagram was last saved to or opened from, with the id of that diagram
 * (`{ id, name }`), so that a reload, which brings the diagram back, can still say which file it is in.
 */
export const FILE_KEY = browserKey('file.v1')
/**
 * Where the diagrams this browser opened lately live (`opened.ts`): the files of the browser's own session and,
 * under a key of their own, the workspace diagrams of a tab that is linked to the local server. References only.
 */
export const OPENED_KEY = browserKey('opened.v1')
export const OPENED_WORKSPACE_KEY = browserKey('opened.workspace.v1')

/** The key that a recent diagram's text is declared with. */
export function recentKey(documentId: string): string {
  return `${RECENT_KEY}.${documentId}`
}

