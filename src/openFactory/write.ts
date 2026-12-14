import { isKeptPath, mayBeProgram } from './keptPath'
import type { Factory, OpenedFile } from './model'

/**
 * The files of a factory as its folder holds them: each file that was read comes back with the bytes that were
 * read, in the order in which it was read. Only under a path that a factory folder may have, and with the mark
 * of a program only where one may stand: whatever made the factory.
 */
export function writeFactory(factory: Factory): OpenedFile[] {
  return factory.files.filter((file) => isKeptPath(file.path)).map(({ path, bytes, program }) => (program === true && mayBeProgram(path) ? { path, bytes, program } : { path, bytes }))
}
