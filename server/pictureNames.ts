import { PROJECTIONS } from '../src/model/choices'
import type { ArchDocument, Projection, SavedView } from '../src/model/types'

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

/** The document as the picture draws it: its labels as they were asked. */
export function withLabelsAsked(doc: ArchDocument, asked: LabelsAsked): ArchDocument {
  return asked === 'document' ? doc : { ...doc, settings: { ...doc.settings, labelMode: asked } }
}

/**
 * Whether the caller wrote that the labels of this picture lie: a 3D picture asked with "flat", or with
 * "document" where the document says flat. With no word on labels nothing was written, whatever the document says.
 */
export function namesLie(asked: LabelsAsked | undefined, mode: unknown, doc: ArchDocument): boolean {
  if (asked === undefined || mode === '2d') return false
  return withLabelsAsked(doc, asked).settings.labelMode !== 'billboard'
}

/** What the job handed to the page says of the names: that they are the document's, or nothing, and the page's own switch stands. */
export function namesForPage(asked: LabelsAsked | undefined, mode: unknown, doc: ArchDocument): { names?: 'document' } {
  return namesLie(asked, mode, doc) ? { names: 'document' } : {}
}

/** What the job handed to the page says of the names of the layers: that they are left out of a 3D picture, or nothing, and they stay. The flat view has none. */
export function layerNamesForPage(asked: boolean | undefined, mode: unknown): { layerNames?: false } {
  return asked === false && mode !== '2d' ? { layerNames: false } : {}
}

/** Whether a caller asked for one of the two projections of a 3D picture. */
export function isProjection(value: unknown): value is Projection {
  return PROJECTIONS.some((one) => one === value)
}

/** What the job handed to the page says of the projection: the one that was asked of a 3D picture, or nothing, and the camera keeps its own. The flat view has none to choose. */
export function projectionForPage(asked: Projection | undefined, mode: unknown): { projection?: Projection } {
  return asked !== undefined && mode !== '2d' ? { projection: asked } : {}
}

/** The cameras every picture has that look along the sheets. */
const LEVEL_CAMERAS = ['front', 'side']
/** A camera that looks down on the sheets by less than this many degrees stands every name up: `LOW_VIEW_ENTER` of src/scene/nodes/labelView.ts, which the server may not import. */
const LOW_CAMERA_DEGREES = 20

/** Whether this camera of a 3D picture stands every name up, whatever is asked of labels: "front", "side", or a saved view of the diagram that looks down by less than 20 degrees. */
export function cameraStandsNamesUp(camera: string | undefined, views: readonly SavedView[]): boolean {
  if (camera === undefined) return false
  const wanted = camera.trim().toLowerCase()
  if (LEVEL_CAMERAS.includes(wanted)) return true
  const saved = views.find((view) => view.id === camera || view.name.trim().toLowerCase() === wanted)
  if (!saved) return false
  const [across, up, towards] = saved.pose.position.map((at, axis) => at - saved.pose.target[axis])
  return (Math.atan2(up, Math.hypot(across, towards)) * 180) / Math.PI < LOW_CAMERA_DEGREES
}

/** Whether the names of this picture are SEEN lying: the caller wrote that they lie, and the camera is high enough to leave them lying. */
export function namesShownLying(asked: LabelsAsked | undefined, picture: { mode: unknown; camera?: string; views: readonly SavedView[] }, doc: ArchDocument): boolean {
  return namesLie(asked, picture.mode, doc) && !cameraStandsNamesUp(picture.camera, picture.views)
}

/** Said with a picture of a wide diagram whose names are shown lying: nothing draws them a second time. */
export const LYING_NAMES_ARE_SMALL = 'Names lie as the document has them, and some are too small to read in a picture this wide: "labels": "billboard" turns them to the camera.'

/** What each value of "labels" does to shape names and zone titles in a 3D picture. */
export const LABELS_WAYS =
  '"billboard" (default) turns them to face the camera so they can be read, but the name under a picture shape (a person, a standing figure, artwork, an image, every concept the shape theme draws as a picture) still lies on its layer, and one too small to read there is drawn again facing the screen: such a picture shows names both ways. ' +
  '"flat" lays every shape name and zone title on the drawing as the diagram has it, with no readable copy facing the screen, so a small name stays small. ' +
  '"document" is as the diagram is set: flat, or facing the camera.'

/** What "layerNames" does to a picture: said by both doors. */
export const LAYER_NAMES_WAY = '3D pictures of a diagram whose layer sheets are hidden: false leaves the names of the layers out, and the picture closes in on the shapes. Default true: the names stay.'

/** What "projection" does to a picture: said by both doors. */
export const PROJECTION_WAY = '3D pictures: "orthographic" draws the view without perspective, "perspective" with it, whatever the camera or the saved view says. Default: a preset camera has perspective, a saved view its own.'

/** What no value of "labels" changes. */
export const LABELS_NEVER_REACH = 'A connector\'s label always faces the camera in 3D, a layer\'s name always faces the camera, and a camera lower than 20 degrees ("front", "side") stands every name up, whatever is asked.'

/** Said by both doors wherever a picture of a scenario is described: a step is small in a picture of the whole drawing, and this closes in on it. It stands with the names' words because this is the file of a picture's words that both doors read. */
export const CLOSE_IN_ON_STEP = 'With "scenario", add "shapes" to close in on a step: the picture shows those shapes with the step lit.'
