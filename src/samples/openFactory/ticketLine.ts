import { newId } from '../../model/ids'
import type { ArchDocument } from '../../model/types'
import kept from './ticketLine.json'

/**
 * A help desk's ticket line: a factory folder in the Open Factory Spec, drawn. The folder is the made-up
 * src/openFactory/fixtures/ticket-line, and the drawing is what `new --from-open-factory` makes of it, kept as
 * a diagram file beside this one. That file is written by a command and never by hand: ticketLine.test.ts
 * names the command and holds the file to what the reader of a factory folder makes today. So the page that
 * shows the example loads the drawing and nothing of the reader.
 */

/** The name of the example: on its card and on its drawing. */
export const TICKET_LINE_NAME = "A help desk's ticket line"

/** The kept drawing as a document of its own: a fresh copy with a new id at every load, as every example. */
export function ticketLine(): ArchDocument {
  return { ...structuredClone(kept as ArchDocument), id: newId('d') }
}
