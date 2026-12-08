import { browserKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'

/**
 * The folder the agent works in, as this browser remembers it for each workspace diagram (docs/agent.md, "The
 * folder the agent works in"): the text as the person wrote it, and whether they put the note about it away.
 * It is kept in the browser and nowhere else: not in the drawing, which is sent to others, and not on the
 * server, which is told the folder with each message and checks it then.
 *
 * Everything goes through the one door to the browser's memory (src/store/browserMemory.ts), under one key that
 * holds one JSON object from a diagram's id to its entry. Nothing here throws: what cannot be read is nothing.
 */

export const FOLDER_KEY = browserKey('agent.folder')

/** The longest text that is kept and sent as a folder: what the server reads as a path at all. */
export const MOST_FOLDER = 4096

export interface DiagramFolder {
  /** The text as written, on one line. */
  folder: string
  /** The note about this folder was put away. */
  noted?: true
  /** The sentence of the agent in use that stood on the note when it was put away, where that agent had one. */
  given?: string
}

/** By the workspace diagram's id. A diagram with no folder has no entry. */
export type Folders = Readonly<Record<string, DiagramFolder>>

/** A text as a folder's: one line, with nothing around it, cut at the longest a path is read at. */
export function folderText(text: string): string {
  return text
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .trim()
    .slice(0, MOST_FOLDER)
}

/** What the browser remembers. What is kept under the key that is no such object, or no such entry, is read as nothing. */
export function readFolders(): Folders {
  const saved = savedFields(FOLDER_KEY)
  if (saved === null || Array.isArray(saved)) return {}
  const folders: Record<string, DiagramFolder> = {}
  for (const [diagram, entry] of Object.entries(saved)) {
    if (typeof entry !== 'object' || entry === null) continue
    const { folder, noted, given } = entry as { folder?: unknown; noted?: unknown; given?: unknown }
    const text = typeof folder === 'string' ? folderText(folder) : ''
    if (text === '') continue
    folders[diagram] = noted !== true ? { folder: text } : typeof given === 'string' && given !== '' ? { folder: text, noted: true, given } : { folder: text, noted: true }
  }
  return folders
}

/** Remembers them; with none left, nothing is kept under the key. */
export function keepFolders(folders: Folders): void {
  if (Object.keys(folders).length === 0) removeItem(FOLDER_KEY)
  else saveJson(FOLDER_KEY, folders)
}

/**
 * The folders with a diagram's set to a text: an empty text takes the diagram's entry out, another text is a
 * folder whose note was not put away yet. The same text again gives the same object back: nothing changed.
 */
export function withFolder(folders: Folders, diagram: string, written: string): Folders {
  const text = folderText(written)
  if ((folders[diagram]?.folder ?? '') === text) return folders
  const { [diagram]: _was, ...others } = folders
  return text === '' ? others : { ...others, [diagram]: { folder: text } }
}

/**
 * True when the note about a folder is away for the agent in use: it was put away, and where that agent has a
 * sentence of its own on what it is given in a folder (`given`), with that sentence on it. So the note comes
 * again for an agent whose sentence the person has not had before them.
 */
export function noteIsAway(entry: DiagramFolder | undefined, given: string | null): boolean {
  return entry?.noted === true && (given === null || entry.given === given)
}

/**
 * The folders with the note of a diagram's folder put away, as it hung: with the sentence of the agent in use
 * on it, where that agent has one. A diagram with no folder, or whose note is away for that agent, changes nothing.
 */
export function withNoteAway(folders: Folders, diagram: string, given: string | null): Folders {
  const entry = folders[diagram]
  if (entry === undefined || noteIsAway(entry, given)) return folders
  return { ...folders, [diagram]: given === null ? { ...entry, noted: true } : { ...entry, noted: true, given } }
}

/** True when two say the same of every diagram. */
export function sameFolders(one: Folders, other: Folders): boolean {
  const diagrams = Object.keys(one)
  const alike = (a: DiagramFolder, b: DiagramFolder | undefined): boolean => b !== undefined && a.folder === b.folder && a.noted === b.noted && a.given === b.given
  return diagrams.length === Object.keys(other).length && diagrams.every((diagram) => alike(one[diagram], other[diagram]))
}

/**
 * Changes what the browser remembers and answers what it remembers then. What is kept is read at this moment,
 * never taken from what a tab read earlier: another tab of the browser may have kept something since, and a
 * change is of one entry, not of everything this tab once saw. A change that changes nothing writes nothing.
 */
export function changeFolders(change: (kept: Folders) => Folders): Folders {
  const kept = readFolders()
  const changed = change(kept)
  if (changed !== kept) keepFolders(changed)
  return changed
}

/**
 * What a tab holds of the folders. `own`: the browser did not take the tab's last change (its storage is blocked
 * for the page, or full), so what the tab holds is the tab's alone until a write goes through again.
 */
export interface HeldFolders {
  folders: Folders
  own: boolean
}

/**
 * A tab's change of the folders, and what the tab holds then. While the browser keeps what the tab holds, the
 * change is of what is kept at this moment (`changeFolders`). A change the browser did not take is made to what
 * the tab holds instead, and so is every change after it, each offered to the browser whole: what a person set
 * is never thrown away because a write did not go through.
 */
export function changeHeld(held: HeldFolders, change: (folders: Folders) => Folders): HeldFolders {
  if (!held.own) {
    const kept = changeFolders(change)
    if (sameFolders(readFolders(), kept)) return { folders: kept, own: false }
  }
  const folders = change(held.folders)
  if (folders !== held.folders) keepFolders(folders)
  return { folders, own: !sameFolders(readFolders(), folders) }
}

/** Whoever holds folders in this tab: the browser tells a tab of other tabs' changes, never of its own. */
const holders = new Set<(diagram: string) => void>()

/** Hears which diagram's folder was forgotten, each time one is (`forgetFolder`), until what it answers is called. */
export function onFolderForgotten(hear: (diagram: string) => void): () => void {
  holders.add(hear)
  return () => void holders.delete(hear)
}

/**
 * What a tab holds after another tab's write, while its own changes were not taken by the browser: what the
 * browser keeps now, but for the diagrams the tab itself changed meanwhile (`own`), which stay as the tab has
 * them: set, or emptied.
 */
export function keepingOwn(kept: Folders, held: Folders, own: ReadonlySet<string>): Folders {
  const others = Object.entries(kept).filter(([diagram]) => !own.has(diagram))
  const mine = Object.entries(held).filter(([diagram]) => own.has(diagram))
  return Object.fromEntries([...others, ...mine])
}

/**
 * Forgets the folder kept under a diagram's id, with its "Put away": in what the browser keeps, and in what
 * this tab holds. For an id that has just been given to another diagram (./workspace.ts).
 */
export function forgetFolder(diagram: string): void {
  changeFolders((kept) => withFolder(kept, diagram, ''))
  for (const hear of holders) hear(diagram)
}
