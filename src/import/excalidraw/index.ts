import { freehandSet } from '../../freehand/on'
import { leaveOut, leftOutOf } from '../leftOut'
import { placedDocument } from '../placed/document'
import { boundedJson } from '../placed/json'
import { soFar, teller } from '../progress'
import type { Imported, Importer, ImportListener } from '../result'
import { drawingOf } from './drawing'
import { isObject, wordsOf } from './element'
import { LIBRARY_ENDINGS } from './head'
import { CUTS, EXCALIDRAW_LIMITS } from './limits'
import { LEFT_OUT, REFUSALS } from './words'

/** The types of a file that holds one drawing: a saved drawing, and what is copied from one. */
const DRAWINGS: ReadonlySet<string> = new Set(['excalidraw', 'excalidraw/clipboard'])

/** Whether a file that is no drawing is a library of shapes: by a type of the same maker, or by what its name ends in. */
const isLibrary = (type: string, fileName: string): boolean => type.startsWith('excalidraw') || LIBRARY_ENDINGS.some((ending) => fileName.toLowerCase().endsWith(ending))

/**
 * An Excalidraw file as a diagram: every shape where the file says it stands, the whole drawing moved round the
 * middle, in the app's own colours, and a drawing that is rough by more than half in the set whose lines are
 * drawn by hand. The bytes are held within their bounds before the parser is asked, and the
 * pictures of the file and its handwriting are never parsed. Nothing that the file says is run or fetched, and
 * no address of it is kept. A file of the same maker that is no drawing is refused as the library that it is.
 */
async function read(bytes: Uint8Array, fileName: string, { progress }: { progress?: ImportListener } = {}): Promise<Imported> {
  if (bytes.length > EXCALIDRAW_LIMITS.fileBytes) return { refused: { kind: 'tooLarge' } }
  const tell = progress ? teller(progress, bytes.length) : null
  if (tell) await tell(0, soFar(0, 0))

  const parsed = boundedJson(bytes, CUTS)
  if ('refused' in parsed) return parsed
  const file = parsed.value
  if (!isObject(file)) return { refused: { kind: 'notThis' } }
  const type = wordsOf(file.type)
  if (!DRAWINGS.has(type)) return { refused: isLibrary(type, fileName) ? { kind: 'own', key: 'library' } : { kind: 'notThis' } }
  if (!Array.isArray(file.elements)) return { refused: { kind: 'damaged' } }

  const drawing = drawingOf(file.elements)
  if ('refused' in drawing) return drawing
  const made = placedDocument(fileName, drawing.placed)
  if ('refused' in made) return made
  for (const { kind, count } of made.leftOut) leaveOut(drawing.tally, kind, count)
  const byHand = drawing.rough ? freehandSet() : null
  if (byHand !== null) made.doc.settings.shapeTheme = byHand
  const counts = { parts: 1, shapes: Object.keys(made.doc.nodes).length, connectors: Object.keys(made.doc.edges).length }
  if (tell) await tell(bytes.length, soFar(counts.shapes, counts.connectors), true)
  return { doc: made.doc, counts, leftOut: leftOutOf(drawing.tally), laidOut: false }
}

/** The reader of Excalidraw files. */
export const importer: Importer = { read, leftOut: LEFT_OUT, refusals: REFUSALS }
