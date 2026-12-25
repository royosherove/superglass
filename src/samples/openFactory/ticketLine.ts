import { newId } from '../../model/ids'
import type { ArchDocument, SavedView } from '../../model/types'
import pageLine from './pageLine.json'
import ticketLine from './ticketLine.json'

/**
 * The examples that are a factory folder in the Open Factory Spec, drawn. Each folder is a made-up one under
 * src/openFactory/fixtures, and its drawing is what `new --from-open-factory` makes of it, kept as a diagram
 * file beside this one. Those files are written by a command and never by hand: ticketLine.test.ts names the
 * command and holds each file to what the reader of a factory folder makes today. So the page that shows the
 * examples loads the drawings and nothing of the reader. The reader saves no view; the view that an example
 * opens on is said here and laid over its kept drawing at every load, and the kept file stays as the command wrote it.
 */
export interface FactoryFolderExample {
  /** The folder of the example, under src/openFactory/fixtures. */
  folder: string
  /** The kept drawing: the name of its file beside this one. */
  file: string
  /** The name of the example: on its card and on its drawing. */
  name: string
  /** The kept drawing as a document of its own, with the saved views of the example after its own: a fresh copy with a new id at every load, as every example. */
  build: () => ArchDocument
}

const drawnFrom = (folder: string, file: string, name: string, kept: unknown, views: readonly SavedView[] = []): FactoryFolderExample => ({
  folder,
  file,
  name,
  build: () => {
    const drawing = structuredClone(kept as ArchDocument)
    return { ...drawing, id: newId('d'), views: [...drawing.views, ...structuredClone(views)] }
  },
})

/**
 * The view that the page line opens on: the whole drawing from 35 degrees round and 40 up, 4,100 units from the
 * point that it looks at. That is a little higher and nearer than the stage's own framing, which shows the
 * pictures on the shapes larger and the names further apart, so that every name and sign can be read in a
 * window 720 px high, and it keeps the drawing above the message that names the opened example.
 * pageLineOverview.test.ts holds what it shows.
 */
const PAGE_LINE_OVERVIEW: SavedView = {
  id: 'v_overview',
  name: 'Overview',
  pose: { position: [1875, 2695, 2695], target: [74, 60, 122], projection: 'perspective', zoom: 1 },
}

/** The one list of these examples. Another folder is one line here, with its import, and the kept file that the command writes. */
export const FACTORY_FOLDER_EXAMPLES = {
  ticketLine: drawnFrom('ticket-line', 'ticketLine.json', "A help desk's ticket line", ticketLine),
  pageLine: drawnFrom('page-line', 'pageLine.json', "A handbook team's page line", pageLine, [PAGE_LINE_OVERVIEW]),
} as const
