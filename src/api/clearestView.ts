import { exactRoutes } from '../geometry/routing'
import { visibleNodes } from '../model/layers'
import type { RoutedEdge } from '../geometry/routeTypes'
import type { ArchDocument, CameraPose, ID, Projection, SavedView } from '../model/types'
import { crowdedIn, wordsSeen } from './crowdedWords'
import { hiddenIn3d, namesCovered, USUAL } from './hiddenIn3d'
import type { Look, SeenIn3d } from './hiddenIn3d'

/**
 * THE CLEAREST VIEW: a picture of the 3D view can be asked for the camera from which the least is hidden, with no
 * place typed. A few fixed directions are tried by reckoning alone (./hiddenIn3d.ts), the usual one first, and
 * the first with the fewest faults is taken, and of those with as many the one with the fewest shapes that are partly
 * behind others: a drawing that is clear from the usual view is seen from there.
 */

/** The camera that a picture is asked with for it. A saved view of this name is that saved view. */
export const CLEAREST = 'clearest'
/** The name that the answer gives the view, for whoever keeps it: not the word above, which would then be the kept view for good. */
const KEPT_AS = 'Clear view'

/** What is tried after the usual view, the one that is most like a picture of it first. */
const TRIED: readonly Look[] = [
  // Round at the usual height, and then from higher up: there the layers come closer, and the labels between them.
  { round: 20, up: 35, projection: 'perspective' },
  { round: 20, up: 35, projection: 'orthographic' },
  { round: -20, up: 35, projection: 'perspective' },
  { round: 20, up: 50, projection: 'orthographic' },
  { round: 35, up: 50, projection: 'perspective' },
  { round: 50, up: 50, projection: 'orthographic' },
  { round: -35, up: 50, projection: 'orthographic' },
  { round: 35, up: 60, projection: 'perspective' },
  { round: 35, up: 70, projection: 'perspective' },
]
/** So many shapes and connectors are looked at in all: a large drawing is tried from fewer sides, and from the usual one always. */
const LOOKED_AT = 20_000

/** How much of the drawing a reader cannot read from there: each shape, name and text of a connector that is hidden or crossed counts one, and so do two texts that read as one and a name that a text lies over. */
function faultsIn3d(view: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, { behind, wordsBehind, hidden, crossed, met, onHeads, eye }: SeenIn3d): number {
  const found = behind.length + wordsBehind.length + hidden.length + crossed.length + met.length + onHeads.length
  if (!eye) return found
  const sight = { view, routes, eye }
  const texts = wordsSeen(sight).map(({ box: { minX, maxX, minZ, maxZ } }) => [[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]].map(([x, y]) => ({ x, y })))
  return found + crowdedIn(sight).size + namesCovered(view, eye, texts).length
}

export interface ClearestView {
  look: Look
  pose: CameraPose
  /** What is hidden or crossed from there, and from the usual view. */
  faults: number
  usual: number
  /** How many shapes more are partly behind others from there, and from the usual view. */
  partly: number
  partlyUsual: number
}

/** The clearest view of the open diagram in a picture of this size; null where nothing is shown. `projection`: that of the picture, where it was asked. */
export function clearestView(view: ArchDocument, frame: { width: number; height: number }, projection?: Projection): ClearestView | null {
  if (visibleNodes(view).length === 0) return null
  const routes = exactRoutes(view)
  const from = (look: Look): { look: Look; pose: CameraPose | null; faults: number; partly: number } => {
    const seen = hiddenIn3d(view, routes, frame, projection ? { ...look, projection } : look)
    return { look, pose: seen.pose, faults: faultsIn3d(view, routes, seen), partly: seen.partly }
  }
  const usual = from(USUAL)
  let best = usual
  const tries = Math.floor(LOOKED_AT / Math.max(1, Object.keys(view.nodes).length + Object.keys(view.edges).length)) - 1
  for (const look of TRIED.slice(0, Math.max(0, tries))) {
    if (best.faults + best.partly === 0) break
    const next = from(look)
    if (next.faults < best.faults || (next.faults === best.faults && next.partly < best.partly)) best = next
  }
  return best.pose && { look: best.look, pose: best.pose, faults: best.faults, usual: usual.faults, partly: best.partly, partlyUsual: usual.partly }
}

/** How much is hidden or crossed in a picture of this size: by a saved view, or by the usual one where none is given. */
export function faultsFrom(saved: SavedView | undefined, view: ArchDocument, frame: { width: number; height: number }, projection?: Projection): number {
  const seen: ArchDocument = saved ? { ...view, views: [{ ...saved, start: true, pose: { ...saved.pose, projection: projection ?? saved.pose.projection } }] } : view
  const routes = exactRoutes(view)
  return faultsIn3d(view, routes, hiddenIn3d(seen, routes, frame, saved ? undefined : { ...USUAL, projection: projection ?? USUAL.projection }))
}

/** Whether a picture is asked with the clearest view: by its word, where no saved view of the diagram has that name or id. */
export const asksClearest = (camera: unknown, views: readonly SavedView[]): boolean =>
  typeof camera === 'string' && camera.trim().toLowerCase() === CLEAREST && !views.some((view) => view.id === camera || view.name.trim().toLowerCase() === CLEAREST)

/** What `faultsIn3d` counts, in words. */
export const COUNTED = 'Shapes, names and labels hidden or crossed'

const whole = (place: CameraPose['position']): number[] => place.map(Math.round)

/** Which view a picture was taken from, with the operation that keeps it. `diagram`: the diagram inside a shape that the picture is of. */
export function clearestSaid({ look, pose, faults, usual, partly, partlyUsual }: ClearestView, diagram?: ID): string {
  const inside = diagram === undefined ? {} : { diagram }
  const without = pose.projection === 'orthographic'
  const kept = (camera: object): string => `To keep it: ${JSON.stringify({ op: 'saveView', name: KEPT_AS, ...camera, ...inside })}`
  if (look === USUAL) {
    const there = faults + partly === 0 ? ': no shape, name or label is hidden or crossed there' : `. ${COUNTED}: ${faults} there${partly > 0 ? `, and ${partly} shapes partly behind others` : ''}. None of the other views tried has fewer`
    return `Taken from the usual view${there}. ${kept({ look: 'iso', ...(without ? { projection: pose.projection } : {}) })}`
  }
  const { position, target, projection, zoom } = pose
  const from = `${Math.abs(look.round)} degrees round${look.round < 0 ? ' to the left' : ''}, ${look.up} up${without ? ', without perspective' : ''}`
  return `Taken from ${from}. ${COUNTED}: ${faults} there, ${usual} from the usual view${partly + partlyUsual > 0 ? `; shapes partly behind others: ${partly} there, ${partlyUsual} from the usual view` : ''}. ${kept({ position: whole(position), target: whole(target), projection, ...(without ? { zoom: Number(zoom.toPrecision(3)) } : {}) })}`
}
