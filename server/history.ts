import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * Undo for diagrams on disk: before a diagram file is rewritten, what it held is kept in a hidden folder next
 * to it, `.history/<id>/`, newest last. `recall` hands back the newest copy and forgets it, so calling it again
 * goes one step further back. Only the last `KEEP` states are kept.
 *
 * The folder starts with a dot, so the workspace does not list it and the file watcher ignores it.
 */

export const HISTORY_FOLDER = '.history'
const KEEP = 50

function folderOf(dir: string, id: string): string {
  return path.join(dir, HISTORY_FOLDER, id)
}

async function entries(folder: string): Promise<string[]> {
  try {
    return (await readdir(folder)).filter((name) => name.endsWith('.json')).sort()
  } catch {
    return []
  }
}

/** Keeps `text` (the diagram as it was) so that a later `recall` can bring it back. Never throws: undo is a convenience. */
export async function remember(dir: string, id: string, text: string): Promise<void> {
  const folder = folderOf(dir, id)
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

/** The diagram as it was before the last remembered change, or null when there is nothing to go back to. */
export async function recall(dir: string, id: string): Promise<string | null> {
  const folder = folderOf(dir, id)
  const known = await entries(folder)
  const newest = known.at(-1)
  if (newest === undefined) return null
  const file = path.join(folder, newest)
  const text = await readFile(file, 'utf8')
  await rm(file, { force: true })
  return text
}

/** How many steps back are kept. */
export async function depth(dir: string, id: string): Promise<number> {
  return (await entries(folderOf(dir, id))).length
}

/** Forgets everything kept for a diagram (when the diagram itself is deleted). */
export async function forget(dir: string, id: string): Promise<void> {
  await rm(folderOf(dir, id), { recursive: true, force: true }).catch(() => undefined)
}
