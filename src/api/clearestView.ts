import { exactRoutes } from '../geometry/routing'
import { visibleNodes } from '../model/layers'
import type { RoutedEdge } from '../geometry/routeTypes'
import type { ArchDocument, CameraPose, EdgeItem, ID, NodeItem, Projection, SavedView } from '../model/types'
import { checkSteps, withinSteps } from './checkBound'
import type { CheckSteps } from './checkBound'
import { crowdedIn, wordsSeen } from './crowdedWords'
import { show } from './fields'
import { hiddenIn3d, hidesFrom, namesCovered, USUAL } from './hiddenIn3d'
import type { Look, SeenIn3d } from './hiddenIn3d'
import { tooSmall } from './pictureNames'
import type { SmallName } from './pictureNames'

/**
 * THE CLEAREST VIEW: a picture of the 3D view can be asked for the camera from which the least is hidden, with no
 * place typed. A few fixed directions are tried by reckoning alone (./hiddenIn3d.ts), the usual one first, and
 * the first with the fewest faults is taken, and of those with as many the one with the fewest shapes that are partly
 * behind others, and then the one with the fewest names too small to read: a drawing that is clear from the usual
 * view is seen from there.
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
/** With nothing hidden, a drawing of no more shapes and connectors is looked at from the other sides for its small names alone. */
const LOOKED_AT_FOR_SMALL = 200
/** The most steps (./checkBound.ts) of all the views that are looked from for a picture with this camera. */
export const CLEAREST_STEPS_AT_MOST = 500_000_000
/** The same for a picture that did not ask for it. */
export const UNASKED_STEPS_AT_MOST = 100_000_000

/** So much of a label is said. */
const LABEL_SAID = 40
/** The label of a shape or a connector as a sentence has it: its beginning, or the id where it has none. */
export const said = (label: string, id: ID): string => {
  const line = label.replace(/\s+/g, ' ').trim()
  return show(line === '' ? id : line.length > LABEL_SAID ? `${line.slice(0, LABEL_SAID)}…` : line)
}
const shape = ({ label, id }: NodeItem): string => `the shape ${said(label, id)}`
const name = ({ label, id }: NodeItem): string => `the name ${said(label, id)}`
const words = ({ label, id }: EdgeItem): string => `the words ${said(label, id)}`

/** What of the drawing a reader cannot read from there, each as it is said: each shape, name and text of a connector that is hidden or crossed is one, and so are two texts that read as one and a name that a text lies over, where no plate shows that name. */
function faultsIn3d(view: ArchDocument, routes: ReadonlyMap<ID, RoutedEdge>, { behind, wordsBehind, hidden, crossed, met, onHeads, tiny, eye, lying }: SeenIn3d, steps: CheckSteps): string[] {
  const found = [
    ...behind.map((one) => shape(one.shape)),
    ...hidden.map((one) => name(one.name)),
    ...crossed.map((one) => name(one.name)),
    ...met.map(({ one, other }) => `${name(one)} with ${name(other)}`),
    ...wordsBehind.map((one) => words(one.words)),
    ...onHeads.map((one) => words(one.words)),
  ]
  if (!eye) return found
  const sight = { view, routes, eye }
  const texts = wordsSeen(sight).map(({ box: { minX, maxX, minZ, maxZ } }) => [[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]].map(([x, y]) => ({ x, y })))
  return [...found, ...[...crowdedIn(sight, steps).values()].map(([one, other]) => `${words(one)} with ${words(other)}`), ...namesCovered(view, eye, texts, steps).filter(({ id }) => lying().has(id) && !tiny.has(id)).map(name)]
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
  /** The names that are too small to read as they lie there. */
  small: SmallName[]
  /** The shapes whose names a shape hides there, with their shapes or alone. */
  unseen: ReadonlySet<ID>
  /** False where the steps were spent before every view was looked from: another may hide less. */
  complete: boolean
}

/**
 * The clearest view of the open diagram on a stage of this size (the page that draws a picture, not the file).
 * `projection`: that of the picture, where it was asked. A view that passes the bound of `steps` is not taken, and
 * none after it. Null where nothing is shown, and where the usual view passes it: that view then stands.
 * `plates`: whether the picture draws on plates the names that would be small or hidden.
 */
export function clearestView(view: ArchDocument, frame: { width: number; height: number }, projection?: Projection, steps: CheckSteps = checkSteps(CLEAREST_STEPS_AT_MOST), plates = true): ClearestView | null {
  if (visibleNodes(view).length === 0) return null
  const size = Object.keys(view.nodes).length + Object.keys(view.edges).length
  const routes = exactRoutes(view)
  const from = (look: Look): { look: Look; pose: CameraPose | null; faults: number; partly: number; small: SeenIn3d['small']; unseen: () => Set<ID>; unread: number } | null =>
    withinSteps(() => {
      const seen = hiddenIn3d(view, routes, frame, projection ? { ...look, projection } : look, steps, plates)
      return { look, pose: seen.pose, faults: faultsIn3d(view, routes, seen, steps).length, partly: seen.partly, small: seen.small, unseen: () => new Set([...seen.hidden.map(({ name: node }) => node.id), ...seen.behind.map(({ shape: node }) => node.id)]), unread: size > LOOKED_AT_FOR_SMALL ? 0 : tooSmall(seen.small()).length }
    })
  const usual = from(USUAL)
  if (!usual) return null
  let best = usual
  const tries = Math.floor(LOOKED_AT / Math.max(1, size)) - 1
  for (const look of TRIED.slice(0, Math.max(0, tries))) {
    if (best.faults + best.partly + best.unread === 0) break
    const next = from(look)
    if (!next) break
    if ((next.faults - best.faults || next.partly - best.partly || next.unread - best.unread) < 0) best = next
  }
  return best.pose && { look: best.look, pose: best.pose, faults: best.faults, usual: usual.faults, partly: best.partly, partlyUsual: usual.partly, small: best.small(), unseen: best.unseen(), complete: !steps.spent }
}

/** What a picture from a saved view, or from the usual one where none is given, does not show on a stage of this size. */
export interface ReadFrom {
  /** What is hidden or crossed, each as it is said. */
  faults: string[]
  /** Whether a name is among them that a shape hides. */
  hidesNames: boolean
  /** The names that are too small to read as they lie. */
  small: SmallName[]
  pose: CameraPose | null
}

/** Null where that passes the bound of `steps`. */
export function readFrom(saved: SavedView | undefined, view: ArchDocument, frame: { width: number; height: number }, projection?: Projection, steps: CheckSteps = checkSteps(UNASKED_STEPS_AT_MOST), plates = true): ReadFrom | null {
  const seen: ArchDocument = saved ? { ...view, views: [{ ...saved, start: true, pose: { ...saved.pose, projection: projection ?? saved.pose.projection } }] } : view
  const routes = exactRoutes(view)
  return withinSteps(() => {
    const read = hiddenIn3d(seen, routes, frame, saved ? undefined : { ...USUAL, projection: projection ?? USUAL.projection }, steps, plates)
    return { faults: faultsIn3d(view, routes, read, steps), hidesNames: read.hidden.length > 0, small: read.small(), pose: read.pose }
  })
}

/** Whether shapes hide others or the words of connectors from a camera however low. True as well where that passes the bound of `steps`. */
export const hidesThere = (view: ArchDocument, pose: CameraPose, frame: { width: number; height: number }, steps: CheckSteps = checkSteps(UNASKED_STEPS_AT_MOST)): boolean =>
  withinSteps(() => hidesFrom(view, exactRoutes(view), pose, frame, steps)) ?? true

/** What is hidden or crossed there, each as it is said; nothing where that passes the bound of `steps`. */
export const faultsFrom = (...asked: Parameters<typeof readFrom>): string[] => readFrom(...asked)?.faults ?? []

/** Under a picture from so low a view that says itself what to take in its place. */
export const NOT_JUDGED = 'Names are not judged from so low a view.'

/** Under any other picture from so low a view, and in a check of a diagram that opens with one. */
export const LOW_VIEW = `${NOT_JUDGED} A picture with the camera "${CLEAREST}" looks from where the least is hidden.`

/** Whether a picture is asked with the clearest view: by its word, where no saved view of the diagram has that name or id. */
export const asksClearest = (camera: unknown, views: readonly SavedView[]): boolean =>
  typeof camera === 'string' && camera.trim().toLowerCase() === CLEAREST && !views.some((view) => view.id === camera || view.name.trim().toLowerCase() === CLEAREST)

/** What `faultsIn3d` counts, in words. */
const COUNTED = 'Shapes, names and labels hidden or crossed'
/** The same where it counts none. That is no more than its limits say (./hiddenIn3d.ts): a word that is touched, or cut a little, is not counted. */
const NONE = 'no shape, name or label was found badly hidden'
/** How many of them are said by name. */
const SAID = 3

/** Under a picture whose names all lie: what shows those of them that a shape hides. */
const ON_PLATES = '"labels": "billboard" draws the hidden names again where they have room, facing the camera.'

/** Under a picture that hides `here`: what it hides, and how much a picture with the clearest view would, where that is less. `namesLie`: a name is among them, and the picture draws no plates. */
export function hiddenSaid(here: readonly string[], better: Pick<ClearestView, 'faults' | 'complete'> | null, namesLie = false): string {
  const more = here.length > SAID ? ` and ${here.length - SAID} more` : ''
  const from = better ? ` With the camera "${CLEAREST}" ${better.faults === 0 ? NONE : `it is ${better.faults}${better.complete ? '' : ' or fewer'}`}.` : ''
  return `${COUNTED} in this picture: ${here.length} (${here.slice(0, SAID).join(', ')}${more}).${from}${namesLie ? ` ${ON_PLATES}` : ''}`
}

/** Under a picture with the camera "clearest" of a drawing that is too large to look for that view; nothing where nothing is shown. */
export const usualStandsSaid = (view: ArchDocument): string | undefined =>
  visibleNodes(view).length === 0 ? undefined : 'Taken from the usual view: the drawing is too large to look for a clearer one. A saved view can be asked for by its name.'

const whole = (place: CameraPose['position']): number[] => place.map(Math.round)

/** From where that is, in a few words: round from the front, and up. */
export const lookedFrom = ({ look, pose }: Pick<ClearestView, 'look' | 'pose'>): string =>
  look === USUAL ? 'the usual view' : `${Math.abs(look.round)} degrees round${look.round < 0 ? ' to the left' : ''}, ${look.up} up${pose.projection === 'orthographic' ? ', without perspective' : ''}`

/** Which view a picture was taken from, with the operation that keeps it. `diagram`: the diagram inside a shape that the picture is of. */
export function clearestSaid({ look, pose, faults, usual, partly, partlyUsual }: ClearestView, diagram?: ID): string {
  const inside = diagram === undefined ? {} : { diagram }
  const from = lookedFrom({ look, pose })
  const without = pose.projection === 'orthographic'
  const kept = (camera: object): string => `To keep it: ${JSON.stringify({ op: 'saveView', name: KEPT_AS, ...camera, ...inside })}`
  if (look === USUAL) {
    const there = faults === 0 ? `: ${NONE} there` : `. ${COUNTED}: ${faults} there`
    const fewest = faults + partly === 0 ? '' : `${partly > 0 ? `, and ${partly} ${partly === 1 ? 'shape is' : 'shapes are'} partly behind others` : ''}. None of the other views tried has fewer`
    return `Taken from ${from}${there}${fewest}. ${kept({ look: 'iso', ...(without ? { projection: pose.projection } : {}) })}`
  }
  const { position, target, projection, zoom } = pose
  const there = faults > 0 ? `. ${COUNTED}: ${faults} there, ${usual} from the usual view` : `: ${NONE} there${usual > 0 ? `; from the usual view ${usual} ${usual === 1 ? 'is' : 'are'}` : ''}`
  return `Taken from ${from}${there}${partly + partlyUsual > 0 ? `; shapes partly behind others: ${partly} there, ${partlyUsual} from the usual view` : ''}. ${kept({ position: whole(position), target: whole(target), projection, ...(without ? { zoom: Number(zoom.toPrecision(3)) } : {}) })}`
}
