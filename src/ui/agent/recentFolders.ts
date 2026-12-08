import { browserKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'
import { folderText } from './folderMemory'

/**
 * The folders that were chosen for the agent to work in, as this browser remembers them for the list under the
 * folder's field (docs/agent.md, "The folder the agent works in"): the texts as they were written, the newest
 * first, each once. It is one list for every diagram, kept in the browser and nowhere else, as a diagram's own
 * folder is (./folderMemory.ts): the server is told a folder with a message and checks it then.
 *
 * Everything goes through the one door to the browser's memory (src/store/browserMemory.ts), under one key that
 * holds one JSON list. Nothing here throws: what cannot be read is nothing.
 */

export const RECENT_FOLDERS_KEY = browserKey('agent.recentFolders')

/** How many folders are remembered, and so how many rows the list has at the most. */
export const MOST_RECENT_FOLDERS = 8

/** The folders chosen before, the newest first. */
export type RecentFolders = readonly string[]

/** Texts as the list holds them: each a folder as it is written, each once, the first of them kept and no more than are remembered. */
function asList(texts: readonly unknown[]): RecentFolders {
  const folders = texts.map((text) => (typeof text === 'string' ? folderText(text) : '')).filter((folder) => folder !== '')
  return [...new Set(folders)].slice(0, MOST_RECENT_FOLDERS)
}

/** What the browser remembers. What is kept under the key that is no list is read as none, and an entry that is no folder as not there. */
export function recentFolders(): RecentFolders {
  const saved: unknown = savedFields(RECENT_FOLDERS_KEY)
  return Array.isArray(saved) ? asList(saved) : []
}

/** The list with a folder at its head. A text that is no folder, and the folder that is at the head already, give the same list back: nothing changed. */
export function withRecent(recent: RecentFolders, written: string): RecentFolders {
  const folder = folderText(written)
  return folder === '' || recent[0] === folder ? recent : asList([folder, ...recent])
}

/** The list without a folder. One that is not on it gives the same list back: nothing changed. */
export function withoutRecent(recent: RecentFolders, written: string): RecentFolders {
  const folder = folderText(written)
  return recent.includes(folder) ? recent.filter((one) => one !== folder) : recent
}

/**
 * Changes what the browser remembers. What is kept is read at this moment: another tab of the browser may have
 * kept a folder since. A change that changes nothing writes nothing, and with none left nothing is kept under the key.
 */
function changeRecent(change: (recent: RecentFolders) => RecentFolders): void {
  const kept = recentFolders()
  const changed = change(kept)
  if (changed === kept) return
  if (changed.length === 0) removeItem(RECENT_FOLDERS_KEY)
  else saveJson(RECENT_FOLDERS_KEY, changed)
}

/** Remembers a folder that was chosen, as the newest. */
export function rememberFolder(written: string): void {
  changeRecent((recent) => withRecent(recent, written))
}

/** Takes a folder off the list: the server would not take it. */
export function forgetRecentFolder(written: string): void {
  changeRecent((recent) => withoutRecent(recent, written))
}

/** The id of a row of the list in the page, by the list's own: the field says it as the row its arrow keys stand on. */
export const recentRowId = (list: string, at: number): string => `${list}-${at}`

/**
 * The rows the list offers under the field: the remembered folders but the one that is set for the diagram,
 * which is chosen already. Once something else is written into the field they are those that hold what is
 * written, whatever its capitals, without the one that is written there whole.
 */
export function offeredFolders(recent: RecentFolders, set: string | null, written: string): RecentFolders {
  const others = recent.filter((folder) => folder !== set)
  const typed = folderText(written)
  if (typed === '' || typed === set) return others
  const sought = typed.toLowerCase()
  return others.filter((folder) => folder !== typed && folder.toLowerCase().includes(sought))
}
