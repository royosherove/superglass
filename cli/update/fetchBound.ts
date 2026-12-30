import type { Dirent } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import path from 'node:path'

/**
 * The bound of a fetch: what npm writes into the stage is counted while it works, and it is ended where that is
 * more than any version of the app needs, so that an answer without an end does not fill the disk.
 */

/** The most that one fetch may write, in GB: some four times what the app and its packages take with npm's cache of them. */
export const FETCHED_MOST_GB = 2

/** How long after one count the next one begins, in milliseconds. */
const COUNTED_EVERY_MS = 1000

/** Whether the files under a folder are more bytes together than a bound. The count ends there. What goes while it counts is passed over. */
async function isMoreThan(most: number, folder: string): Promise<boolean> {
  let bytes = 0
  const folders = [folder]
  for (let at = folders.pop(); at !== undefined; at = folders.pop()) {
    for (const entry of await readdir(at, { withFileTypes: true }).catch((): Dirent[] => [])) {
      const inside = path.join(at, entry.name)
      if (entry.isDirectory()) folders.push(inside)
      else bytes += (await lstat(inside).catch(() => null))?.size ?? 0
      if (bytes > most) return true
    }
  }
  return false
}

/** Does a piece of work that writes into a folder, and calls it off where it writes more than the bound, or where `gone` does. */
export async function withinBound<T>(folder: string, gone: AbortSignal | undefined, work: (gone: AbortSignal) => Promise<T>): Promise<{ done: T; tooMuch: boolean }> {
  const over = new AbortController()
  let timer: NodeJS.Timeout | undefined
  let ended = false
  const count = async (): Promise<void> => {
    if (await isMoreThan(FETCHED_MOST_GB * 1024 ** 3, folder)) over.abort()
    else if (!ended) timer = setTimeout(() => void count(), COUNTED_EVERY_MS)
  }
  timer = setTimeout(() => void count(), COUNTED_EVERY_MS)
  try {
    const done = await work(gone === undefined ? over.signal : AbortSignal.any([gone, over.signal]))
    return { done, tooMuch: over.signal.aborted }
  } finally {
    ended = true
    clearTimeout(timer)
  }
}
