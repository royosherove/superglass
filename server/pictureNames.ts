import { PROJECTIONS } from '../src/model/choices'
import { labelFloats } from '../src/model/labelFloats'
import { visibleNodes } from '../src/model/layers'
import { liesApart } from '../src/model/layersApart'
import type { ArchDocument, ID, NodeItem, Projection, SavedView } from '../src/model/types'

/**
 * How the names of a picture are drawn, in one place: what a caller may ask of a picture's labels, when the
 * page that draws the picture is told to switch its readable names off, and the words the doors say of it.
 *
 * The readable names are a switch of the page, on in every new browser: a shape's name that would be under
 * 11 px on screen is drawn again, facing the screen. That is right for a picture nobody said anything about,
 * and wrong where the caller WROTE that the labels lie: there every shape name and zone title is drawn once,
 * as the document has it.
 */

/** What a caller may ask of a picture's labels: one of the document's two ways, or as the document has them. */
export const LABELS_ASKED = ['flat', 'billboard', 'document'] as const
export type LabelsAsked = (typeof LABELS_ASKED)[number]

export function isLabelsAsked(value: unknown): value is LabelsAsked {
  return LABELS_ASKED.some((one) => one === value)
}

/** The shape without a label mode of its own; the shape itself where it says none. */
function withoutPin(node: NodeItem): NodeItem {
  if (!('labelMode' in node.style)) return node
  const { labelMode: _own, ...style } = node.style
  return { ...node, style }
}

/** The shapes of one diagram, none with a label mode of its own. Each is taken out of its record once. */
function withoutPins(nodes: Record<ID, NodeItem>): Record<ID, NodeItem> {
  return Object.fromEntries(Object.entries(nodes).map(([id, node]) => [id, withoutPin(node)]))
}

/**
 * The document as the picture draws it: its labels as they were asked. "billboard" turns the setting of the
 * drawing and leaves what a shape says for itself; "flat" lays every name, so in its copy no shape says a label
 * mode of its own, in the main diagram and in each one inside; "document" is the drawing as it is. The drawing
 * handed in is never written. `drawn`: false for the file that is the drawing itself, which keeps what each
 * shape says.
 */
export function withLabelsAsked(doc: ArchDocument, asked: LabelsAsked, drawn = true): ArchDocument {
  if (asked === 'document') return doc
  const turned = { ...doc, settings: { ...doc.settings, labelMode: asked } }
  if (asked === 'billboard' || !drawn) return turned
  const inside = doc.diagrams && Object.fromEntries(Object.entries(doc.diagrams).map(([id, diagram]) => [id, { ...diagram, nodes: withoutPins(diagram.nodes) }]))
  return { ...turned, nodes: withoutPins(doc.nodes), ...(inside ? { diagrams: inside } : {}) }
}

/** The view and the camera that a picture was asked with, and the saved views of the diagram it is of. */
type Pictured = { mode: unknown; camera?: unknown; views: readonly SavedView[] }

/** Whether a shape that the picture of this diagram shows has a name that floats: a shape with a name, on a layer that is not hidden. */
function showsFloatingName(doc: ArchDocument): boolean {
  return visibleNodes(doc).some((node) => node.label.trim() !== '' && labelFloats(doc, node))
}

/**
 * Whether the caller wrote that the labels of this picture lie, and every name it shows does: a picture of the 3D
 * view asked with "flat", which lays every name, or with "document" where the document says flat and no shown
 * shape says for itself that its name floats. With no word on labels nothing was written, whatever the document
 * says. `doc`: the diagram that the picture is of, with the settings of the drawing.
 */
export function namesLie(asked: LabelsAsked | undefined, picture: Pictured, doc: ArchDocument): boolean {
  if (asked === undefined || asked === 'billboard' || isFlatView(picture)) return false
  return asked === 'flat' || (doc.settings.labelMode !== 'billboard' && !showsFloatingName(doc))
}

/** What the job handed to the page says of the names: that they are the document's, or nothing, and the page's own switch stands. */
export function namesForPage(asked: LabelsAsked | undefined, picture: Pictured, doc: ArchDocument): { names?: 'document' } {
  return namesLie(asked, picture, doc) ? { names: 'document' } : {}
}

/** What the job handed to the page says of the names of the layers: that they are left out, or nothing, and they stay. A flat view has none, unless it lays the layers of that drawing apart. */
export function layerNamesForPage(asked: boolean | undefined, picture: Pictured, doc: ArchDocument): { layerNames?: false } {
  return asked === false && (!isFlatView(picture) || liesApart(doc)) ? { layerNames: false } : {}
}

/** Whether a picture has the names of its layers: in 3D, and flat where several of them lie apart, unless they were asked out of it. */
export const layerNamesDrawn = (asked: boolean | undefined, picture: Pictured, doc: ArchDocument): boolean =>
  asked !== false && (!isFlatView(picture) || (liesApart(doc) && doc.layers.filter(({ visible }) => visible).length > 1))

/** Whether a caller asked for one of the two projections of a 3D picture. */
export function isProjection(value: unknown): value is Projection {
  return PROJECTIONS.some((one) => one === value)
}

/** The saved view of the diagram that a camera names, by its id or its name. */
export function savedViewAsked(camera: unknown, views: readonly SavedView[]): SavedView | undefined {
  const wanted = typeof camera === 'string' ? camera.trim().toLowerCase() : null
  return views.find((view) => view.id === camera || view.name.trim().toLowerCase() === wanted)
}

/** Whether a saved view looks straight down without perspective: its position is right above its target. A page in the 2D view stays flat for such a view alone: `setPose` of src/scene/stage/Rig.ts, which the server may not import. */
function looksStraightDown({ pose }: SavedView): boolean {
  const [across, up, towards] = pose.position.map((at, axis) => at - pose.target[axis])
  return pose.projection === 'orthographic' && up > 0 && Math.hypot(across, towards) < Math.hypot(across, up, towards) * 1e-6
}

/** Whether this picture is the flat view: the 2D view with no camera asked, or with a saved view that looks straight down without perspective. Any other camera takes the page into the 3D view. */
export function isFlatView({ mode, camera, views }: Pictured): boolean {
  if (mode !== '2d') return false
  if (camera === undefined) return true
  const saved = savedViewAsked(camera, views)
  return saved !== undefined && looksStraightDown(saved)
}

/** What the job handed to the page says of the projection: the one that was asked of a picture of the 3D view, or nothing, and the camera keeps its own. The flat view has none to choose. */
export function projectionForPage(asked: Projection | undefined, picture: Pictured): { projection?: Projection } {
  return asked !== undefined && !isFlatView(picture) ? { projection: asked } : {}
}

/** Whether a picture of the 3D view has no perspective: "orthographic" was asked, or nothing was asked and the camera is a saved view of the diagram that has none. */
export function drawnWithoutPerspective(asked: Projection | undefined, picture: Pictured): boolean {
  return !isFlatView(picture) && (asked ?? savedViewAsked(picture.camera, picture.views)?.pose.projection) === 'orthographic'
}

/** The files that no camera of the page draws: the texts and drawings made without a page, and the 3D model. */
const NO_CAMERA_DRAWS = ['svg', 'json', 'md', 'glb']

/**
 * Whether a camera of the page draws this file or a page of it: a picture or a clip of the diagram itself, a PDF
 * and a deck. Whether a PDF or a deck opens with a picture of the view is the page's to decide: only one that says
 * it leaves that picture out is known to have none.
 */
export function cameraDrawsFile(what: unknown, format: string, includeView: unknown): boolean {
  if (what !== 'diagram' || NO_CAMERA_DRAWS.includes(format)) return false
  return !((format === 'pdf' || format === 'pptx') && includeView === false)
}

/**
 * Whether a picture of the view is in this file: every picture and clip of the diagram is one, and a PDF or a deck
 * opens with one where it is asked to. Where nothing is said a PDF of the 3D view does, and a deck does not.
 */
export function showsTheView(what: unknown, format: string, includeView: unknown, picture: Pictured): boolean {
  if (!cameraDrawsFile(what, format, includeView)) return false
  if (format !== 'pdf' && format !== 'pptx') return true
  return includeView === true || (format === 'pdf' && !isFlatView(picture))
}

/** The cameras every picture has that look along the sheets. */
const LEVEL_CAMERAS = ['front', 'side']
export const isLevelCamera = (camera: unknown): boolean => typeof camera === 'string' && LEVEL_CAMERAS.includes(camera.trim().toLowerCase())
/** A camera that looks down on the sheets by less than this many degrees stands every name up: `LOW_VIEW_ENTER` of src/scene/nodes/labelView.ts, which the server may not import. */
const LOW_CAMERA_DEGREES = 20

/** Whether this camera of a 3D picture stands every name up, whatever is asked of labels: "front", "side", or a saved view of the diagram that looks down by less than 20 degrees. */
export function cameraStandsNamesUp(camera: string | undefined, views: readonly SavedView[]): boolean {
  if (camera === undefined) return false
  if (isLevelCamera(camera)) return true
  const saved = savedViewAsked(camera, views)
  if (!saved) return false
  const [across, up, towards] = saved.pose.position.map((at, axis) => at - saved.pose.target[axis])
  return (Math.atan2(up, Math.hypot(across, towards)) * 180) / Math.PI < LOW_CAMERA_DEGREES
}

/** Whether the names of this picture are SEEN lying: the caller wrote that they lie, and the camera is high enough to leave them lying. */
export function namesShownLying(asked: LabelsAsked | undefined, picture: { mode: unknown; camera?: string; views: readonly SavedView[] }, doc: ArchDocument): boolean {
  return namesLie(asked, picture, doc) && !cameraStandsNamesUp(picture.camera, picture.views)
}

/** Said with a picture of a wide diagram whose names are shown lying: nothing draws them a second time. */
export const LYING_NAMES_ARE_SMALL = 'Names lie as the document has them, and some are too small to read in a picture this wide: "labels": "billboard" turns them to the camera.'

/** What each value of "labels" does to shape names and zone titles in a 3D picture. */
export const LABELS_WAYS =
  '"billboard" (default) turns them to face the camera so they can be read, but a shape whose style sets its own label mode keeps it, the name under a picture shape (a person, a standing figure, artwork, an image, every concept the shape theme draws as a picture) still lies on its layer, and one too small to read there is drawn again facing the screen: such a picture shows names both ways. ' +
  'In a still picture a name whose tag would cover a text, a sticky note or the label of an earlier shape is plain words on or beside its shape instead. ' +
  '"flat" lays every shape name and zone title on the drawing as the diagram has it, also the name of a shape that sets its own label mode, with no readable copy facing the screen, so a small name stays small. ' +
  '"document" is as the diagram is set: flat, or facing the camera, and a shape that sets its own label mode keeps it.'

/** What "layerNames" does to a picture: said by both doors. */
export const LAYER_NAMES_WAY = '3D pictures and models, and flat pictures, svg, pdf and pptx with the layers laid apart: false leaves the names of the layers out, and the picture closes in on what is left; the layer sheets stay. Default true: the names stay. How large they are in 3D is a setting of the drawing: setSettings with "layerFontSize": 28 (14 is usual).'

/** What "runNumbers" does to a picture or a file of a story: said by every door. */
export const RUN_NUMBERS_WAY =
  'A story: false leaves out what the app worked out or chose by itself, which is the times, the waits, the costs, how it went and the usual name of the work, and keeps what the drawing says: captions, shapes, the path and names that were given. Default true: they are said.'

/** What "layersApart" does to a picture or a file: said by both doors. */
export const LAYERS_APART_WAY =
  'The flat view, svg, pdf and pptx: true draws each layer below the one above it, so shapes that stand one above another in 3D do not hide each other; false draws each where its shapes stand. ' +
  'It is of this one file: nothing of the diagram changes. Default: as the diagram is set (setSettings "layersApart"). One layer alone is drawn where it stands.'

/** Said where a file that is not flat is asked with its layers apart or not: it would look the same either way. */
export const LAYERS_APART_IS_FLAT =
  'Only a flat file of the diagram itself has its layers laid apart: a picture or a clip with "options.mode" "2d", or svg, pdf or pptx. Ask for one of those, or leave this option out.'

/** The files of the diagram that are flat, or have flat pages, whatever view is asked. */
const FLAT_FILES = ['svg', 'pdf', 'pptx']

/** Whether this file of a drawing shows the layers from above: a flat picture or clip of the diagram itself, or a file that is flat. */
export function drawnFlat(what: unknown, format: string, picture: Pictured): boolean {
  return FLAT_FILES.includes(format) ? what === 'diagram' : cameraDrawsFile(what, format, undefined) && isFlatView(picture)
}

/** The drawing as one file of it is asked: its layers apart in what is flat, or not, whatever it says itself. The drawing handed in is never written. */
export function withLayersApart(doc: ArchDocument, asked: boolean): ArchDocument {
  const { layersApart: _own, ...settings } = doc.settings
  return { ...doc, settings: asked ? { ...settings, layersApart: true } : settings }
}

/** What "only" does to a picture: said by both doors. */
export const ONLY_WAY =
  'Show these shapes alone (ids or labels), with the connectors between them, each where it stands in the picture of the whole diagram. ' +
  'Pictures taken this way with the same size and camera line up shape for shape, so a diagram can be built up step by step. Nothing of the diagram changes.'

/** What "phase" does to a picture or an export: said by both doors. */
export const PHASE_WAY =
  'The drawing as of one of its phases, by the name or the id of the phase: the file shows what is there in that phase. ' +
  'Without it a drawing with phases is drawn with all phases at once. Not with json, a run or a movie.'

/** What "projection" does to a picture: said by both doors. */
export const PROJECTION_WAY = '3D pictures: "orthographic" draws the view without perspective, "perspective" with it, whatever the camera or the saved view says. Default: a preset camera has perspective, a saved view its own.'

/** Said where a projection is asked of a file that no camera draws. It names no field and says nothing back. */
export const PROJECTION_NEEDS_A_CAMERA = 'Leave the projection out: only a picture or a clip of the diagram itself has one, or a PDF or a deck with its picture of the view.'

/** What no value of "labels" changes. */
export const LABELS_NEVER_REACH = 'A connector\'s label always faces the camera in 3D, a layer\'s name always faces the camera, and a camera lower than 20 degrees ("front", "side") stands every name up, whatever is asked.'

/** Said by both doors wherever a picture of a scenario is described: a step is small in a picture of the whole drawing, and this closes in on it. It stands with the names' words because this is the file of a picture's words that both doors read. */
export const CLOSE_IN_ON_STEP = 'With "scenario", add "shapes" to close in on a step: the picture shows those shapes with the step lit.'
