import { lstat } from 'node:fs/promises'
import path from 'node:path'
import { serializeDocument } from '../src/model/validate'
import { CliError, EXIT, toCliError } from './errors'
import { readDiagramFile, throughALink, writeOutput } from './files'
import { pathInMarks } from './pathSaid'

/**
 * The file of a drawing in a run that writes several. The name is made of the drawing and of the diagram inside
 * it, so it may be one that a person never thought of: a file that stands there is never written over.
 */

/** Whether a file holds the drawing that these bytes are, however its text is laid out. */
async function holdsTheDrawing(file: string, bytes: Uint8Array): Promise<boolean> {
  const there = await readDiagramFile(file).catch(() => undefined)
  return there !== undefined && serializeDocument(there.document) === new TextDecoder().decode(bytes)
}

/**
 * Writes the file of a drawing where none stands. One that holds this drawing already is left (`left`).
 * @throws CliError (exit 4) where something else stands there, or a link: it is left as it is
 */
export async function writeDrawingAnew(file: string, bytes: Uint8Array): Promise<{ target: string; left: boolean }> {
  try {
    return { target: await writeOutput(file, bytes, { replace: false }), left: false }
  } catch (error) {
    const found = toCliError(error).exit === EXIT.refused ? await lstat(file).catch(() => undefined) : undefined
    if (found?.isSymbolicLink()) throw throughALink(file)
    if (found?.isFile() !== true) throw error
    if (await holdsTheDrawing(file, bytes)) return { target: file, left: true }
    throw new CliError(`${pathInMarks(path.basename(file))} is there already and holds something else than this drawing, so it was left as it is. Give another folder with --out, or make this one by itself, with --out <file>.`, EXIT.refused)
  }
}
