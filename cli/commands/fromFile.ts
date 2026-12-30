import path from 'node:path'
import { isRecord } from '../../src/api/fields'
import { serializeDocument } from '../../src/model/validate'
import { TECH } from '../../src/name.mjs'
import { CliError, EXIT } from '../errors'
import { PIPE_WITHIN, readDiagramFile } from '../files'
import type { Io } from '../io'
import { expandHome, shown } from '../where'

/**
 * `"fromFile"` of the operation insertDiagram: the path of a diagram file, for one that is in no workspace. The
 * command reads the file and sends the drawing as `"document"`: a server is never handed a path.
 */

/** The most characters that the drawings of one batch hold together: a request holds little more. */
const MOST_CHARACTERS = 60_000_000

const refuse = (index: number, said: string): never => {
  throw new CliError(`ops[${index}] (insertDiagram): ${said}`, EXIT.refused, { opIndex: index })
}

/** The folder that the paths in a file of operations begin at: its own, and the current one for operations on standard input. */
export const folderBeside = ({ cwd, home }: Pick<Io, 'cwd' | 'home'>, source: string): string => (source === '-' ? cwd : path.dirname(path.resolve(cwd, expandHome(source, home))))

/** The operations with each file read that one of them names; each is said on standard error, since whoever sends the operations may not have written them. `folder`: where a path that is not whole begins, which is the folder of the file of operations. */
export async function withFilesRead(ops: readonly unknown[], folder: string, { home, cwd, err, pipeWithin = PIPE_WITHIN }: Pick<Io, 'home' | 'cwd' | 'err' | 'pipeWithin'>): Promise<unknown[]> {
  const read = new Map<string, string>()
  const out: unknown[] = []
  let characters = 0
  for (const [index, op] of ops.entries()) {
    if (!isRecord(op) || op.op !== 'insertDiagram' || op.fromFile === undefined) {
      out.push(op)
      continue
    }
    const { fromFile, ...rest } = op
    if (rest.from !== undefined || rest.document !== undefined) refuse(index, 'give one of "from", "fromFile" and "document".')
    if (typeof fromFile !== 'string' || fromFile.trim() === '') refuse(index, `"fromFile" is the path of a diagram file, such as "../shared/bakery${TECH.drawing.written}".`)
    const file = path.resolve(folder, expandHome(fromFile as string, home))
    let text = read.get(file)
    if (text === undefined) {
      text = serializeDocument((await readDiagramFile(file, pipeWithin)).document, { compact: true })
      read.set(file, text)
      err(`Note: the diagram to copy was read from ${shown(file, cwd)}.`)
    }
    characters += text.length
    if (characters > MOST_CHARACTERS) refuse(index, 'the files of this batch hold too much for one request. Make each a diagram of the workspace, and name it with "from".')
    out.push({ ...rest, document: JSON.parse(text) as unknown })
  }
  return out
}
