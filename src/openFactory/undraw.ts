import { bytesOfKept, readFactoryFolder } from '../model/factoryFolder'
import type { Factory, FileRefused, OpenedFile } from './model'
import { readFactory } from './read'

/**
 * From a drawing back to the factory folder that it was made from: the files that the drawing keeps. Nothing
 * of the drawing's shapes and lines is read here.
 */

/**
 * The files that a drawing keeps, as a door opens the files of a folder. The key is held again as the key of
 * a file is, so no path is handed out that is none of a factory folder.
 */
export function keptOpened(doc: { factoryFolder?: unknown }): OpenedFile[] {
  const folder = readFactoryFolder(doc.factoryFolder, () => {})
  return (folder?.files ?? []).map((file) => ({ path: file.path, bytes: bytesOfKept(file), ...(file.program === true ? { program: file.program } : {}) }))
}

/** The factory of a drawing: what its kept files say, read as the files of a folder are. Null where the drawing keeps no folder. */
export function factoryOfDrawing(doc: { factoryFolder?: unknown }): Factory | FileRefused | null {
  const files = keptOpened(doc)
  return files.length === 0 ? null : readFactory(files)
}
