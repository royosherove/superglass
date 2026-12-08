import { contentBounds } from '../model/geometry'
import { START_VIEW_NAME } from '../model/startView'
import type { ArchDocument, SavedView } from '../model/types'

/**
 * The view a made drawing opens with. A row of eleven stops framed whole stands at a quarter of its size in a
 * window of 1280 x 720, where no word on a connector can be read. So the drawing says itself how it opens: flat,
 * on its first columns, at a zoom where those words are read. The view carries the model's mark of a start view
 * (model/startView.ts), which the app honours for every drawing that comes onto its stage, whichever door made
 * it; the whole drawing is one key away.
 */

/** The zoom it opens at: the least at which a connector's words, 13 units tall, stand 11 px tall. */
const ZOOM = 0.85
/** How many of its first columns it opens on: what the stage holds at that zoom in a window of 1280 x 720. */
const COLUMNS = 4
/** The room it leaves south of those shapes, in units: their names stand there, and the bar at the stage's foot. */
const SOUTH = 100
/** How high over the drawing the camera of a flat view stands: from any height it looks straight down. */
const ABOVE = 1000

/** The same view at every making of the same answers, so that two makings differ by the document's id alone. */
export function openingView(doc: ArchDocument): SavedView {
  const shapes = Object.values(doc.nodes)
  const columns = [...new Set(shapes.map((shape) => shape.position.x))].sort((a, b) => a - b)
  const last = columns[Math.min(COLUMNS, columns.length) - 1]
  const first = contentBounds(doc, shapes.filter((shape) => shape.position.x <= last).map((shape) => shape.id))
  const [x, z] = [Math.round((first.min.x + first.max.x) / 2), Math.round((first.min.z + first.max.z + SOUTH) / 2)]
  return { id: 'v_start', name: START_VIEW_NAME, pose: { position: [x, ABOVE, z], target: [x, 0, z], projection: 'orthographic', zoom: ZOOM }, start: true }
}
