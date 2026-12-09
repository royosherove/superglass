import type { ID } from '../model/types'
import { browserKey, storedKey } from './storage'

/**
 * The handles to the files that diagrams were opened from or saved to, kept by document id in the browser's
 * database (IndexedDB: a handle cannot be written to local storage), so that a recent diagram's file can be read
 * again after the page was loaded anew. A browser that hands out no handles never gets here; one that has no
 * database keeps none and answers null. Nothing here throws.
 */

/** The database's name, declared as a key of the app is: it is opened under the word that the browser is on. */
const DATABASE = browserKey('handles')
const STORE = 'files'

/** The browser's question before a page may read a file it was given a handle to in an earlier visit. */
interface AsksFirst {
  queryPermission?: (options: { mode: 'read' }) => Promise<PermissionState>
  requestPermission?: (options: { mode: 'read' }) => Promise<PermissionState>
}

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('The browser’s database refused.'))
  })
}

/**
 * Does one thing with the store of handles, on a connection of its own that is closed when the work is done;
 * `fallback` where the browser has no database or refuses.
 */
async function withStore<T, F>(mode: IDBTransactionMode, work: (files: IDBObjectStore) => IDBRequest<T>, fallback: F): Promise<T | F> {
  if (typeof indexedDB === 'undefined') return fallback
  let database: IDBDatabase | null = null
  try {
    const opening = indexedDB.open(storedKey(DATABASE), 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE)
    database = await settled(opening)
    return await settled(work(database.transaction(STORE, mode).objectStore(STORE)))
  } catch {
    return fallback
  } finally {
    database?.close()
  }
}

/** Keeps the handle to a diagram's file. Answers whether it is kept. */
export async function keepHandle(id: ID, handle: FileSystemFileHandle): Promise<boolean> {
  return (await withStore('readwrite', (files) => files.put(handle, id), null)) !== null
}

/** The handle kept for a diagram's file; null when there is none. */
export async function handleOf(id: ID): Promise<FileSystemFileHandle | null> {
  const kept: unknown = await withStore('readonly', (files) => files.get(id), null)
  return typeof FileSystemFileHandle !== 'undefined' && kept instanceof FileSystemFileHandle ? kept : null
}

export async function dropHandle(id: ID): Promise<void> {
  await withStore('readwrite', (files) => files.delete(id), undefined)
}

/** The browser's own name for the error of a file that is no longer where its handle points. */
const FILE_GONE = 'NotFoundError'

/**
 * The file as it is on disk now. The browser may ask the person first whether the page may read it (its own
 * question, one press). `'gone'` when the file is no longer there; null when it could not be read this time (the
 * person said no, the browser refused), which the next press may change.
 */
export async function readAgain(handle: FileSystemFileHandle): Promise<File | 'gone' | null> {
  const asks = handle as FileSystemFileHandle & AsksFirst
  try {
    const allowed = (await asks.queryPermission?.({ mode: 'read' })) ?? 'granted'
    if (allowed !== 'granted' && (await asks.requestPermission?.({ mode: 'read' })) !== 'granted') return null
    return await handle.getFile()
  } catch (error) {
    // Told by its name: the browser's error is no `Error` of this page's own in every browser.
    return (error as { name?: unknown } | null)?.name === FILE_GONE ? 'gone' : null
  }
}
