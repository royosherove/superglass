import { leaveOut, leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { placedDocument } from '../placed/document'
import { boundedJson } from '../placed/json'
import type { JsonCut } from '../placed/json'
import { soFar, teller } from '../progress'
import type { Importer } from '../result'
import { own } from './fields'
import { GLIFFY_LIMITS } from './limits'
import { MARK } from './mark'
import { drawnOf } from './stage'

/** What is cut out of a file before it is parsed: the pictures and drawings that it carries, under one key of its top. They are never read. */
const CUTS: readonly JsonCut[] = [{ key: 'embeddedResources', depth: 1 }]

/**
 * The reader of a Gliffy file: one JSON text of a stage with objects that say their places. It answers the
 * diagram, at the places of the file and in the app's own colours, or why the file is not opened. It asks no
 * address, opens no other file and keeps no address that the file names.
 *
 * Refused: a file over its bound of bytes, before a byte is read; what the bounded reading of JSON refuses; a
 * JSON that does not say the mark of a Gliffy file at its top (`notThis`); the mark with no list of objects
 * (`damaged`); more shapes or more lines than are opened, with the count of both; a stage with nothing to draw.
 */
export const importer: Importer = {
  async read(bytes, fileName, options) {
    if (bytes.length > GLIFFY_LIMITS.fileBytes) return { refused: { kind: 'tooLarge' } }
    const tell = options?.progress ? teller(options.progress, bytes.length) : null
    if (tell) await tell(0, soFar(0, 0))
    const json = boundedJson(bytes, CUTS)
    if ('refused' in json) return json
    if (own(json.value, 'contentType') !== MARK) return { refused: { kind: 'notThis' } }
    const stage = own(json.value, 'stage')
    if (!Array.isArray(own(stage, 'objects'))) return { refused: { kind: 'damaged' } }

    const drawn = drawnOf(stage)
    const most = IMPORT_LIMITS.ofEach
    if (drawn.shapes > most || drawn.connectors > most) return { refused: { kind: 'tooMany', shapes: drawn.shapes, connectors: drawn.connectors, most } }
    if (tell) await tell(bytes.length, soFar(drawn.shapes, drawn.connectors))
    const made = placedDocument(fileName, drawn.placed)
    if ('refused' in made) return made

    for (const { kind, count } of made.leftOut) leaveOut(drawn.tally, kind, count)
    const counts = { parts: 1, shapes: Object.keys(made.doc.nodes).length, connectors: Object.keys(made.doc.edges).length }
    if (tell) await tell(bytes.length, soFar(counts.shapes, counts.connectors), true)
    return { doc: made.doc, counts, leftOut: leftOutOf(drawn.tally), laidOut: false }
  },
}
