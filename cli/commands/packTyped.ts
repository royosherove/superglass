import { lstatSync } from 'node:fs'
import path from 'node:path'
import { describe } from '../../src/extend/format'
import { CliError, EXIT } from '../errors'

/** A path that is typed after a verb of `superglass pack`: how a refusal says it, and the folder that it names. */

/**
 * A path that was typed, as a refusal says it: whole where it is short, else by the name of the folder that is
 * meant, which is its last part. The beginning of that name is said, as of every text that a command is handed.
 */
export const shown = (typed: string): string => describe(typed.length > SHOWN ? `…/${path.basename(typed)}` : typed)
/** As many characters as `describe` shows of a text before it cuts it. */
const SHOWN = 40

/** The folder that was typed, as a folder of its own; refuses a path that is not there, a file and a link, each in a sentence. */
export function folderTyped(typed: string, cwd: string): string {
  const folder = path.resolve(cwd, typed)
  let there
  try {
    there = lstatSync(folder)
  } catch {
    throw new CliError(`There is no folder ${shown(typed)}.`, EXIT.notFound)
  }
  if (there.isSymbolicLink()) throw new CliError(`${shown(typed)} is a link. Give the path of the real folder.`)
  if (!there.isDirectory()) throw new CliError(`${shown(typed)} is a file, and a pack is a folder.`)
  return folder
}
