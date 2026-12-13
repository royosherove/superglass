import { newId } from '../../model/ids'
import type { ArchDocument } from '../../model/types'
import pageLine from './pageLine.json'
import ticketLine from './ticketLine.json'

/**
 * The examples that are a factory folder in the Open Factory Spec, drawn. Each folder is a made-up one under
 * src/openFactory/fixtures, and its drawing is what `new --from-open-factory` makes of it, kept as a diagram
 * file beside this one. Those files are written by a command and never by hand: ticketLine.test.ts names the
 * command and holds each file to what the reader of a factory folder makes today. So the page that shows the
 * examples loads the drawings and nothing of the reader.
 */
export interface FactoryFolderExample {
  /** The folder of the example, under src/openFactory/fixtures. */
  folder: string
  /** The kept drawing: the name of its file beside this one. */
  file: string
  /** The name of the example: on its card and on its drawing. */
  name: string
  /** The kept drawing as a document of its own: a fresh copy with a new id at every load, as every example. */
  build: () => ArchDocument
}

const drawnFrom = (folder: string, file: string, name: string, kept: unknown): FactoryFolderExample => ({
  folder,
  file,
  name,
  build: () => ({ ...structuredClone(kept as ArchDocument), id: newId('d') }),
})

/** The one list of these examples. Another folder is one line here, with its import, and the kept file that the command writes. */
export const FACTORY_FOLDER_EXAMPLES = {
  ticketLine: drawnFrom('ticket-line', 'ticketLine.json', "A help desk's ticket line", ticketLine),
  pageLine: drawnFrom('page-line', 'pageLine.json', "A handbook team's page line", pageLine),
} as const
