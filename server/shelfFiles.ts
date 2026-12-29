import { readdirSync, readFileSync, statSync } from 'node:fs'
import type { Stats } from 'node:fs'
import path from 'node:path'
import { isRecord } from '../src/api/fields'
import { textAsJson, tooLongToRead } from '../src/extend/format'
import { isExtensionId } from '../src/extend/id'
import type { Pile } from '../src/extend/shelf'
import { fileNamesRead } from '../src/model/fileEnds'
import { HISTORY_FOLDER } from './history'

/**
 * Where the shelf of extensions of a workspace keeps its files, and what a file there says it is. The keeper of
 * the shelf reads and writes them (./folderKeeper.ts); the reader of packs only asks whether an id is taken there
 * (./packs.ts), without opening the shelf: so both stand on this file, and neither on the other for it.
 */

/** The folder of a workspace that holds its extensions, one a file; the earlier states of each lie under `.history/<id>/` inside it. */
export const EXTENSIONS_FOLDER = 'extensions'

/** The names in a folder; none where it is not there. */
export function namesIn(folder: string | null): string[] {
  if (folder === null) return []
  try {
    return readdirSync(folder)
  } catch {
    return []
  }
}

/** How the file of a state ends, by its pile: both piles of an id lie in `.history/<id>/`. */
export const PILE_SUFFIX: Record<Pile, string> = { behind: '.json', ahead: '.ahead.json' }

/** The pile a file of `.history/<id>/` is of, by its name; null for anything else that lies there. */
export function pileOf(name: string): Pile | null {
  if (name.endsWith(PILE_SUFFIX.ahead)) return 'ahead'
  return name.endsWith(PILE_SUFFIX.behind) ? 'behind' : null
}

/** A mark of the file that lies under a name, of which file it is and of its time and size: another file, or the same one written since, has another. */
export const fileMark = ({ dev, ino, mtimeMs, size }: Pick<Stats, 'dev' | 'ino' | 'mtimeMs' | 'size'>): string => `${dev}:${ino}:${mtimeMs}:${size}`

/** What files held when they were last read, by their path: a file is read again only when another lies there, or its time or size changed. */
export class FilesRead<T> {
  private readonly seen = new Map<string, { mark: string; held: T }>()

  /** What the file holds now, read with `read` only where it is new or changed; undefined where no file is there. */
  look(file: string, read: (size: number) => T): T | undefined {
    let info: Stats
    try {
      info = statSync(file)
    } catch {
      this.seen.delete(file)
      return undefined
    }
    if (!info.isFile()) return undefined
    try {
      return this.lookAt(file, info, read)
    } catch {
      // Gone between the look and the read.
      return undefined
    }
  }

  /** The same of a file that was looked at already, whoever holds it open: `info` is what that look said. Throws where the read does. */
  lookAt(file: string, info: Stats, read: (size: number) => T): T {
    const mark = fileMark(info)
    const known = this.seen.get(file)
    if (known?.mark === mark) return known.held
    const held = read(info.size)
    this.seen.set(file, { mark, held })
    return held
  }

  /** What was just written is what a fresh read of the file would give: memory and disk never disagree. `lies` is the way to the file where its folder is held open. */
  wrote(file: string, held: T, lies: string): void {
    try {
      this.seen.set(file, { mark: fileMark(statSync(lies)), held })
    } catch {
      this.seen.delete(file)
    }
  }

  forget(file: string): void {
    this.seen.delete(file)
  }
}

/**
 * The text of a file of the shelf, by its path or held open, the file of an id or a state on a pile, at the size that a look just gave
 * it; or, in `unread`, the sentence for a file of more bytes than the app reads. The keeper of the shelf and the
 * look at it both open a file here and read its text as the door does (`textAsJson`): one file is one thing to
 * both.
 */
export function shelfFileText(file: string | number, size: number): { text: string } | { unread: string } {
  const unread = tooLongToRead(size, 'bytes')
  return unread === null ? { text: readFileSync(file, 'utf8') } : { unread }
}

/** The kind that each file of a shelf said it is when it was last asked; null of a file that says none. */
const kindsSaid = new FilesRead<string | null>()

/**
 * The kind that a file of a shelf says it is, where it is kept under this id; null for a file that is not there,
 * is longer than the app reads, is no JSON, or is kept under another id (the shelf passes such a file over).
 */
function kindSaid(file: string, id: string): string | null {
  const said = kindsSaid.look(file, (size) => {
    const read = shelfFileText(file, size)
    const held = 'text' in read ? textAsJson(read.text) : read
    return 'value' in held && isRecord(held.value) && held.value.id === id && typeof held.value.kind === 'string' ? held.value.kind : null
  })
  return said ?? null
}

/**
 * Whether the shelf of a workspace holds this id as an extension of this kind, in any state: its file (added,
 * switched off or offered), or a state that is kept to put back (taken out, or changed since).
 *
 * What a file SAYS its kind is counts, whether or not the door takes the rest of it: a file that the door
 * refuses holds the place of its id all the same, and this is asked where no kind's work is at hand (the command
 * line lists packs without opening the shelf). An id that is none names no file.
 */
export function shelfHoldsAs(workspaceDir: string, id: string, kind: string): boolean {
  if (!isExtensionId(id)) return false
  const folder = path.join(workspaceDir, EXTENSIONS_FOLDER)
  const piles = path.join(folder, HISTORY_FOLDER, id)
  const present = fileNamesRead('extension', id).map((name) => path.join(folder, name))
  const states = namesIn(piles).flatMap((name) => (pileOf(name) === null ? [] : [path.join(piles, name)]))
  return [...present, ...states].some((file) => kindSaid(file, id) === kind)
}
