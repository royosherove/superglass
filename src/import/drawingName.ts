import { cleanText, cutTo } from '../model/line'
import { IMPORT_LIMITS } from './limits'

/** The name of a diagram of a file: the file's own name without its folders and its ending, on one line, cleaned as a name of the model is, as long as a name may be. Nothing: the app's name for a new diagram. */
export function drawingNameOf(fileName: string): string | undefined {
  // No name of a real file is this long: what is walked is bounded whatever is handed in.
  const path = fileName.slice(-4 * IMPORT_LIMITS.name)
  const file = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  const ending = file.lastIndexOf('.')
  let line = ''
  for (const sign of ending < 0 ? file : file.slice(0, ending)) {
    const code = sign.codePointAt(0) as number
    line += code < 32 || code === 127 ? ' ' : sign
  }
  return cutTo(cleanText(line, 'name').replace(/\s+/g, ' ').trim(), IMPORT_LIMITS.name).trim() || undefined
}
