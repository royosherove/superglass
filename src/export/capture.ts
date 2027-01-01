import { flushSync } from '@react-three/fiber'
import { produce } from 'immer'
import * as THREE from 'three'
import { cornersOfBarWords, cornersOfBoard, nameBoards } from '../api/pictureNames'
import { hideRun, restorePlayback, snapshotPlayback, useRun } from '../factory'
import { FIT_MARGIN, WIDEST_LENS_ZOOM } from '../geometry/fitMargin'
import { exactRoutes } from '../geometry/routing'
import { backgroundOf, hasOtherBackgrounds, onePage } from '../model/backgroundOf'
import { isDark, isHexColor, parseHex, toHex } from '../model/colors'
import { contentBounds, nodeBaseY, shapeBoxes } from '../model/geometry'
import { layerElevation, visibleEdges, visibleNodes } from '../model/layers'
import { documentAsDrawn, nameAsDrawn } from '../model/linkedDiagram'
import { storeyPlaces } from '../model/storey'
import type { ArchDocument, ID } from '../model/types'
import { bridge } from '../scene/bridge'
import { signSide } from '../scene/cornerMarks/zoneSignRules'
import { useDiagramTransition } from '../scene/diagramTransition'
import { drawsStageAt } from '../scene/edges/pictureLine'
import { namesStandAside } from '../scene/edges/routeToShape'
import { unrevealedLayerIds } from '../scene/layerDive'
import { resetLiveChanges } from '../scene/liveChanges'
import { layNamesAsForEverything, nameOnPlate, namesBegin } from '../scene/names'
import { picturesLeftBare } from '../scene/noteDoc/picturesLeftBare'
import { nameOnStage } from '../scene/nodes/labelLayout'
import { isLowView, lowView, viewOf } from '../scene/nodes/labelView'
import { wordsComingSince } from '../scene/nodes/wordsComing'
import { boxCorners, loopsBox, namesOfRows } from '../scene/stage/bounds'
import { groundPictureOnItsWay, hideGroundPicture } from '../scene/stage/sheets/groundPictureShown'
import { nameTabsOnStage, stackOnStage } from '../scene/stage/sheets/nameTabs'
import { ROW_NAMES, rowNameGrowth, rowNamesBox } from '../scene/stage/sheets/rowNames'
import { layerSheet, nameRim } from '../scene/stage/sheets/sheetBox'
import { MORE_NAMES, nameColumns, namePlate, plateCorners, platesOf } from '../scene/stage/sheets/namePlate'
import { roughTabWidth, tabLabel } from '../scene/stage/sheets/tabSlide'
import { apartOnStage } from '../store/apartOnStage'
import { asKept, beforeGesture, lendStage, stillOnStage, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useWorkspaceNames } from '../ui/linkedDiagram/workspaceNames'
import { layerNamesSeen } from './layerNamesSeen'
import type { LayerNameHigh } from './layerNamesSeen'
import { layNamesAside } from './namesAside'
import { ALONE_MARGIN, aloneSize, drawnAlone } from './shapesAlone'

/**
 * Rendering the stage for an exporter, on the stage's own WebGL canvas.
 *
 * A capture session borrows the live renderer: it hides the editor-only visuals, takes over the frame loop,
 * resizes the drawing buffer (never the layout) and gives everything back when it ends. Because the picture
 * comes from the same renderer, scene, lights and tone mapping as the stage, what you see is what you get.
 *
 * In the AI factory interface that includes the run: the work, what the shapes show, the callouts and the
 * caption are drawn in the scene (docs/design/ai-factory-core.md, 5.3), so a capture has them as they stand,
 * with nothing to do. A capture that is asked to leave the run out (`run: false`) shows the diagram alone.
 *
 * The canvas does not preserve its drawing buffer, so whoever reads it (toBlob, a video frame, drawImage)
 * must do so in the same task as the `render()` call that drew it.
 */

/** `'document'` (the diagram's own background), `'transparent'`, or a `#rrggbb` colour. */
export type CaptureBackground = string

export interface PixelSize {
  width: number
  height: number
}

/**
 * `'view'`: the frame shows what the stage shows (the default). `'fit'`: the same camera angle, zoomed and
 * centred so that the diagram fills the frame, whatever the stage happens to be zoomed to. `'whole'`: the frame
 * that `'fit'` finds for the whole diagram, also while "show only" has shapes out of sight: what is shown stands
 * where it stands in the picture of everything.
 */
export const FRAMINGS = ['view', 'fit', 'whole'] as const
export type CaptureFraming = (typeof FRAMINGS)[number]

/** The frame that was asked for: the view, where the word is none of the three. */
export function framingAsked(written: unknown): CaptureFraming {
  return FRAMINGS.find((frame) => frame === written) ?? 'view'
}

export interface CaptureRequest extends PixelSize {
  background?: CaptureBackground
  framing?: CaptureFraming
  /**
   * How much of its size the picture keeps, about its centre: below 1 the frame shows more around what the stage
   * shows. For a clip whose camera turns, so that what is in the first frame is in every frame (`frameTurn`).
   * Default 1; a fitted frame works out its own.
   */
  zoom?: number
  /**
   * AI factory: `false` leaves the run out of the picture: the work, what the shapes show, the callouts and the
   * caption are not drawn, and nothing is stepped back, pulsing or glowing for it (`hideRun` in the stage
   * contract). The playback is paused for as long as the session lasts and stands as it was found afterwards.
   * Default true. Not read in Basic.
   */
  run?: boolean
  /**
   * The picture is of these shapes alone, with the connectors and the loops between them: nothing else of the
   * drawing is in it, and it is framed to them wherever the view stands (./shapesAlone.ts). `framing` is not read.
   */
  only?: readonly ID[]
  /**
   * One picture, whose names stand by its own frame: those of the layers keep off the shapes and the lines of a fitted
   * one (./namesAside.ts), and those of the shapes are laid out in it. In the frames of a film a name would jump.
   */
  namesAside?: boolean
  /** Hears how high each frame that is fitted to the whole diagram has the names of the layers (./layerNamesSeen.ts). */
  hearsLayerNames?: (names: LayerNameHigh[]) => void
  /** The stage may go into a shape and out of one while the capture lasts, as in a film (`borrowDocument`). */
  travels?: boolean
}

export interface CaptureSession extends PixelSize {
  /** The stage's WebGL canvas, `width` × `height` pixels for as long as the session lasts. */
  readonly canvas: HTMLCanvasElement
  /**
   * Steps the scene by `delta` seconds (every `useFrame` callback receives exactly that delta; 0 leaves all
   * animation where it is) and draws one frame. Read the canvas before yielding to the event loop.
   */
  render: (delta?: number) => void
  /** Gives the renderer, camera, background, frame loop and editor visuals back. Safe to call more than once. */
  end: () => void
}

/** What is told of each frame that is drawn while something is made, as its maker hears it: the most of all of them. */
export function mostOfFrames() {
  const hearers = new Set<(count: number) => void>()
  return {
    /** Said once a drawn frame. */
    tell(count: number): void {
      for (const hear of hearers) hear(count)
    },
    /** Runs `makes` and answers what it made, with the most that a frame told meanwhile: 0 where none was drawn. */
    async hearing<Made>(makes: () => Promise<Made>): Promise<{ made: Made; most: number }> {
      let most = 0
      const hear = (count: number): void => {
        most = Math.max(most, count)
      }
      hearers.add(hear)
      try {
        return { made: await makes(), most }
      } finally {
        hearers.delete(hear)
      }
    },
  }
}

/** The pictures that each frame of a session leaves bare, where the stage holds more than it draws at once. */
const bareFrames = mostOfFrames()

/**
 * What makes a file of pictures of the stage, with the most pictures that a frame of it left bare (`bare`): an
 * image shape or a picture of a sticky note that waits for its share of what the stage draws at once is a bare
 * slab or plate in the frame. A picture of chosen shapes counts those of its shapes alone.
 */
export async function hearingPicturesLeftBare<Made>(makes: () => Promise<Made>): Promise<{ made: Made; bare: number }> {
  const { made, most } = await bareFrames.hearing(makes)
  return { made, bare: most }
}

/** Longest side the exporter will render, whatever the graphics card says it could do. */
export const MAX_CAPTURE_SIDE = 8192
/**
 * Pixel budget: 7680 × 4320. A multisampled drawing buffer this size is already several hundred megabytes of
 * GPU memory, and it is the largest area Chromium gives a canvas: asked for more, it hands back a smaller buffer.
 */
export const MAX_CAPTURE_PIXELS = 33_177_600

const NOT_READY = 'The stage is not ready yet. Try again in a moment.'
/** The browser has taken the graphics context away (the stage says so itself, and redraws when it is back). */
const GRAPHICS_GONE = 'The graphics were interrupted. Try again in a moment.'

/** Rounds a requested size to whole pixels and shrinks it, keeping its shape, to what can be rendered. */
export function clampCaptureSize(width: number, height: number, maxTextureSize = MAX_CAPTURE_SIDE): PixelSize {
  const w = Number.isFinite(width) ? Math.max(1, Math.round(width)) : 1
  const h = Number.isFinite(height) ? Math.max(1, Math.round(height)) : 1
  const side = Math.max(1, Math.min(maxTextureSize, MAX_CAPTURE_SIDE))
  const k = Math.min(1, side / w, side / h, Math.sqrt(MAX_CAPTURE_PIXELS / (w * h)))
  if (k >= 1) return { width: w, height: h }
  return { width: Math.max(1, Math.floor(w * k)), height: Math.max(1, Math.floor(h * k)) }
}

/**
 * The colour a picture's automatic ink has to read on when that is not the diagram's own background, or null
 * when the diagram's own ink is right as it is.
 *
 * Connectors, names and labels left on "automatic" are light on a dark diagram and dark on a light one. A
 * picture on another background keeps none of that contrast unless they are worked out for it: white lines on
 * a white page. A see-through picture goes on a page nobody has named, and pages are light far more often than
 * not, so the ink of a dark diagram is worked out for white, as the flat exporters do (export/flat/build.ts).
 */
export function inkBackground(background: CaptureBackground | undefined, own: string): string | null {
  const mine = isHexColor(own) ? toHex(parseHex(own)) : null
  if (background === 'transparent') return mine && !isDark(mine) ? null : '#ffffff'
  if (!isHexColor(background)) return null
  const asked = toHex(parseHex(background))
  return asked === mine ? null : asked
}

/** The document while a capture has it (`borrowDocument`). */
export interface DocumentLoan {
  /** Changes the document for as long as the capture lasts. The scene has the change before this returns. */
  change: (recipe: (draft: ArchDocument) => void) => void
  /** Ends the loan: the document is as it was found. Safe to call more than once. */
  giveBack: () => void
}

interface Lent {
  /** Nobody else was holding the document open: the capture opened a gesture of its own, or needs none. */
  own: boolean
  /** The capture holds no gesture: the stage may change diagram, and that would end one. */
  travels: boolean
  /** The document as it was found. */
  found: ArchDocument
  /** The document as the capture last left it in the store: any other one there was put by somebody else. */
  last: ArchDocument
  /** Nobody else has changed the document since the capture took it. */
  alone: boolean
  /** What undoes, by value, the changes of each part of the capture that still holds it. */
  putBacks: ((draft: ArchDocument) => void)[]
}

/** The loan that is out (captures run one at a time, and the parts of one capture share it); null when none is. */
let lent: Lent | null = null

/**
 * One change to the document on a capture's behalf, which never leaves the "unsaved changes" mark set.
 *
 * The store marks every change as unsaved work. This one is not the person's and does not outlast the capture,
 * so a mark it sets is taken off again at once, before anything is drawn. It goes together with a copy of the
 * document, same content in another object, because of what the listeners that watch the mark make of it: a
 * mark that goes while the document stays is a save to a file (ui/chrome/useKeeping.ts: the title bar would say
 * "Saved to a file"), and different content with no mark and no undo history is another diagram that was opened
 * (persistence/replace.ts would put this one away among the recent diagrams and let go of its file).
 */
function alter(recipe: (draft: ArchDocument) => void, loan: Lent | null): void {
  const before = useDoc.getState()
  if (loan && !stillOnStage(loan.last)) loan.alone = false
  before.apply(recipe, { history: false })
  const after = useDoc.getState()
  if (!before.dirty && after.dirty) useDoc.setState((s) => ({ doc: { ...after.doc }, dirty: false, revision: s.revision + 1 }))
  if (loan) loan.last = useDoc.getState().doc
}

/**
 * How what the capture laid comes off a document (`asKept`): the very document that was found while the stage
 * holds that and the capture's changes alone, else the changes undone by value. Whoever asks twice of one document
 * has one object.
 */
function takeOff(loan: Lent): (doc: ArchDocument) => ArchDocument {
  const answers = new WeakMap<ArchDocument, ArchDocument>()
  return (doc) => {
    if (doc.id !== loan.found.id) return doc
    const asLeft = doc === loan.last || (doc === useDoc.getState().doc && stillOnStage(loan.last))
    if (loan.alone && asLeft) return loan.found
    const kept = answers.get(doc) ?? produce(doc, (draft) => loan.putBacks.forEach((putBack) => putBack(draft)))
    answers.set(doc, kept)
    return kept
  }
}

/**
 * Ends what a capture opened, with the document it found back in the store. `kept` is the document on the stage
 * without what the capture laid on it.
 */
function handBack(loan: Lent, kept: ArchDocument): void {
  const store = useDoc.getState()
  // Somebody else's gesture, or ours ended by somebody else: what was changed goes back by value instead.
  if (!loan.own || store.inGesture() === loan.travels) return
  if ((loan.travels || (loan.alone && stillOnStage(loan.last))) && store.doc !== kept && !store.dirty) {
    // The very object goes back, in two changes neither of which reads as something it is not
    // (see `alter`): the content first, marked as any change is, then the mark off with the object itself.
    // Left to the store's `cancel()`, the mark would have to be set first and would then be cleared on its own.
    useDoc.setState((s) => ({ doc: { ...kept }, dirty: true, revision: s.revision + 1 }))
    useDoc.setState((s) => ({ doc: kept, dirty: false, revision: s.revision + 1 }))
  }
  // Closes the gesture. Whatever is still to be taken back (the document had unsaved changes to begin with, so
  // the mark stayed set throughout, or somebody else changed it meanwhile and their change goes with ours) the
  // store takes back, as it always did.
  if (!loan.travels) return useDoc.getState().cancel()
  if (store.dirty && store.doc !== kept) useDoc.setState((s) => ({ doc: kept, revision: s.revision + 1 }))
}

/**
 * Lends the document to a capture: for a picture on another background, a clip that unfolds the stack.
 *
 * What the capture changes is in the document only until `giveBack()`: the changes are made inside a gesture
 * that is closed with nothing to show for it, so the document, its undo history and its "unsaved changes" mark
 * come out exactly as they went in, and the mark is not set in between either (the title bar says the same
 * before, during and after). Autosave and syncing wait for an export, and for a gesture, to end.
 *
 * The parts of one capture share a loan, and the document goes back when the last of them is done. `putBack`
 * undoes this part's changes by value, for when that is all that can be done: the gesture was somebody else's
 * or was ended by somebody else, or the capture goes on with another part still holding the document.
 *
 * A capture that `travels` may go into a shape and out of one. Going in cancels an open gesture, which would take
 * the change off half-way, and going out makes an undo step of it: such a loan opens none. Its changes are no undo
 * steps either way, and go back by value where the stage changed diagram.
 *
 * For as long as the loan is out the store knows how the changes come off (`lendStage`): what is saved, put away or
 * kept as a step of Undo meanwhile is the drawing without them, and a change that somebody else makes then is a
 * step of its own on that drawing.
 */
export function borrowDocument(putBack: (draft: ArchDocument) => void, travels = false): DocumentLoan {
  const store = useDoc.getState()
  const loan = (lent ??= { own: !store.inGesture(), travels, found: store.doc, last: store.doc, alone: true, putBacks: [] })
  if (loan.putBacks.length === 0 && loan.own && !travels) store.begin()
  loan.putBacks = [...loan.putBacks, putBack]
  lendStage(takeOff(loan))
  let returned = false
  return {
    change: (recipe) => {
      // Once the document has gone back there is nobody left to take a change out of it again; and another diagram
      // that came onto the stage meanwhile is not the one that was lent.
      if (returned || useDoc.getState().doc.id !== loan.found.id) return
      flushSync(() => alter(recipe, lent === loan ? loan : null))
    },
    giveBack: () => {
      if (returned) return
      returned = true
      flushSync(() => {
        const { doc, rebaseGesture } = useDoc.getState()
        const kept = asKept(doc)
        const base = beforeGesture()
        const others = loan.putBacks.filter((other) => other !== putBack)
        if (others.length === 0 && lent === loan) {
          // A gesture of somebody else that goes on after the capture began on the drawing without its changes.
          if (base) rebaseGesture(asKept(base))
          lent = null
          lendStage(null)
          handBack(loan, kept)
        } else if (lent === loan) {
          loan.putBacks = others
          lendStage(takeOff(loan))
        }
        // Another diagram came onto the stage meanwhile: nothing of this one's is put on it.
        if (useDoc.getState().doc.id !== loan.found.id) return
        // Nothing to do when the document is back as found: the recipe then changes nothing.
        alter(putBack, lent === loan ? loan : null)
      })
    },
  }
}

/**
 * Lends the document the page of a picture on another background, so that automatic ink is drawn for that page.
 * Nothing is lent where the background that the stage shows is right as it is, unless another diagram of the
 * drawing has another one: a film may go there (`travels`), and stays on the page that it began on. `layBack` is
 * handed the giving back before the page is lent, so a lending that throws is taken back too.
 */
export function lendPage(mode: CaptureBackground, layBack: (giveBack: () => void) => void, travels = false): void {
  const found = useDoc.getState().doc
  const seen = backgroundOf(found)
  const onAPage = mode === 'transparent' || isHexColor(mode)
  const page = inkBackground(mode, seen) ?? (onAPage && hasOtherBackgrounds(found) ? seen : null)
  if (!page) return
  const { lay, giveBack } = onePage(found, page)
  // A drawing with no diagram inside has nowhere to go: its film holds a gesture, as a picture does.
  const loan = borrowDocument(giveBack, travels && Object.keys(found.diagrams ?? {}).length > 0)
  layBack(loan.giveBack)
  loan.change(lay)
}

/**
 * How much to scale the stage's picture, in normalised device coordinates, so that everything the stage shows
 * stays inside a frame with a different aspect ratio: a wider frame shows more at the sides, a narrower one
 * more above and below, and nothing is ever cropped.
 */
export function containScale(stageAspect: number, frameAspect: number): { x: number; y: number } {
  if (!(stageAspect > 0) || !(frameAspect > 0)) return { x: 1, y: 1 }
  return frameAspect >= stageAspect ? { x: stageAspect / frameAspect, y: 1 } : { x: 1, y: frameAspect / stageAspect }
}

/** Part of the frame left free around a diagram that is fitted to it, on each side: the one number of src/geometry/fitMargin.ts. */
export { FIT_MARGIN }

export interface FrameBox {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/**
 * The zoom and shift, in normalised device coordinates (the frame runs from −1 to 1 both ways), that centre a
 * box in the frame and make it as large as the margin allows. Null for a box with no size.
 *
 * `band`: the part of the frame's height, from its bottom edge up, that is kept clear (0 to 0.5): the box is
 * centred in what is left above it. For the caption of a run, which is fixed to the bottom of the frame.
 */
export function fitFrame(box: FrameBox, margin = FIT_MARGIN, band = 0): { zoom: number; x: number; y: number } | null {
  const width = box.maxX - box.minX
  const height = box.maxY - box.minY
  if (!(width > 1e-6) || !(height > 1e-6) || !Number.isFinite(width + height)) return null
  const clear = Number.isFinite(band) ? Math.max(0, Math.min(0.5, band)) : 0
  const room = 2 * (1 - margin)
  const zoom = Math.max(0.02, Math.min(50, room / width, (room * (1 - clear)) / height))
  // What is left above the band runs from −1 + 2 × clear to 1: its middle is at `clear`.
  return { zoom, x: (-zoom * (box.minX + box.maxX)) / 2, y: clear - (zoom * (box.minY + box.maxY)) / 2 }
}

/** Pixels of the stage, from the bottom of the frame up, that always clear the caption of a run; for a large caption. */
const CAPTION_BAND = 160
const CAPTION_BAND_LARGE = 224

/**
 * The part of a frame's height the caption of a run needs at the bottom (see `fitFrame`): 0 when there is no
 * caption to draw. The caption keeps its size on the stage, so the band is that many pixels of the stage at
 * the frame's scale. Pure.
 */
export function captionBand(caption: { text: string; size?: 'normal' | 'large' } | null, stage: PixelSize, frame: PixelSize): number {
  if (!caption || caption.text.trim() === '') return 0
  if (!(stage.width > 0) || !(stage.height > 0) || !(frame.width > 0) || !(frame.height > 0)) return 0
  const scale = Math.min(frame.width / stage.width, frame.height / stage.height)
  const pixels = (caption.size === 'large' ? CAPTION_BAND_LARGE : CAPTION_BAND) * scale
  return Math.max(0, Math.min(0.5, pixels / frame.height))
}

/** The same diagram with the absent layers switched off: whoever reads it then goes by what is visible. */
function withLayersOff(doc: ArchDocument, absent: ReadonlySet<ID>): ArchDocument {
  if (absent.size === 0 || !doc.layers.some((layer) => layer.visible && !absent.has(layer.id))) return doc
  return { ...doc, layers: doc.layers.map((layer) => (absent.has(layer.id) ? { ...layer, visible: false } : layer)) }
}

/**
 * The points a fitted frame must contain: the corners of every shape on visible layers, each shape by its own
 * (one box around them all has corners where no shape stands, and seen at a slant a picture would keep room for
 * them and stand off its middle), the names that lie under their shapes (outside the footprint, so the shapes'
 * own bounds do not hold them), the words beside the bars of a Sankey, the bends of every visible connector (a route can swing wide of the shapes it
 * joins), the corners of the box of the drawn loops (a loop can reach past its shapes: the one box that the fit
 * of the view counts) and, where sheets are drawn, their corners.
 *
 * `absent` lists layers that are visible in the document but not in the picture: the ones the stage has not
 * revealed yet (docs/ARCHITECTURE.md §4.9). Nothing on them is drawn, so the frame is fitted to the rest.
 * `shown` is the set "show only" has left on the stage (§4.17; null: everything): shapes outside it, and the
 * connectors and the loops that lead to them, are not in the picture either.
 */
export function framedPoints(
  doc: ArchDocument,
  withSheets: boolean,
  absent: ReadonlySet<ID> = new Set(),
  shown: ReadonlySet<ID> | null = null,
): THREE.Vector3[] {
  const drawn = withLayersOff(doc, absent)
  const points: THREE.Vector3[] = []
  // The bounds reach to the top of whatever stands tallest: for artwork that is its relief (`nodeStandingHeight`),
  // well above the base its `size.height` describes.
  const inSight = visibleNodes(drawn)
  const chosen = shown ? inSight.filter((node) => shown.has(node.id)) : []
  // A set that names nothing in the picture is not believed: the stage never shows nothing at all.
  const only = chosen.length > 0 ? shown : null
  const shapes = only ? chosen : inSight
  // A drawing with no shape in sight is framed by its ground (`contentBounds`).
  const boxes = shapes.length > 0 ? shapeBoxes(drawn, shapes) : [contentBounds(drawn)]
  for (const { min, max } of boxes) {
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) points.push(new THREE.Vector3(x, y, z))
      }
    }
  }
  // A name under its shape (an icon tile's, a picture's) lies on the sheet south of the footprint and may be
  // wider than it: the four corners of the room it takes, as the stage draws it, with the line that a shape
  // which links to a diagram says under its name (`nameAsDrawn`).
  const { names } = useWorkspaceNames.getState()
  for (const node of shapes) {
    const y = nodeBaseY(drawn, node)
    const label = nameAsDrawn(node, names)
    for (const corner of nameOnStage(label === node.label ? node : { ...node, label })?.corners ?? []) points.push(new THREE.Vector3(corner.x, y, corner.z))
  }
  for (const { x, y, z } of cornersOfBarWords(drawn, only)) points.push(new THREE.Vector3(x, y, z))
  try {
    // Routes are worked out for the document itself (and remembered for it); only which ones count changes.
    const routes = exactRoutes(doc)
    for (const edge of visibleEdges(drawn)) {
      if (only && !(only.has(edge.source.nodeId) && only.has(edge.target.nodeId))) continue
      for (const p of routes.get(edge.id)?.points ?? []) points.push(new THREE.Vector3(p.x, p.y, p.z))
    }
  } catch {
    // Connectors that cannot be routed are not drawn either: the shapes alone decide the frame.
  }
  const loops = loopsBox(drawn, only)
  if (loops) points.push(...boxCorners(loops))
  if (withSheets) {
    for (const layer of drawn.layers) {
      if (!layer.visible) continue
      const y = layerElevation(doc, layer.id)
      const rect = layerSheet(doc, layer.id)
      for (const x of [rect.minX, rect.maxX]) {
        for (const z of [rect.minZ, rect.maxZ]) points.push(new THREE.Vector3(x, y, z))
      }
    }
  }
  return points
}

/**
 * The points of what the stage is showing right now (`framedPoints`): the open diagram without the layers the
 * stage has not revealed yet and without the shapes "show only" has put out of sight.
 *
 * `tabsSeenBy` is given for a clip: the stage's camera and size and, when the camera goes round the diagram,
 * `turning`: what `containScale` says for the clip's frame. `whole` counts the shapes that "show only" has put
 * out of sight as well: the points of the picture of everything (`CaptureFraming`).
 */
export function stagePoints(
  tabsSeenBy?: {
    camera: THREE.Camera
    stage: PixelSize
    turning?: { x: number; y: number }
  },
  whole = false,
): THREE.Vector3[] {
  const doc = apartOnStage(useDoc.getState().doc)
  const shownIds = whole ? null : useUI.getState().shownNodeIds
  // With the sheets, or with the layers' names where they once stood (scene/stage/sheets/nameTabs.ts).
  const stackDrawn = stackOnStage(doc) && useUI.getState().viewMode === '3d'
  const absent = new Set(unrevealedLayerIds())
  // The stack of sheets is the picture in the 3D view, as it is for the stage's own "fit". Not while "show
  // only" is on: then the picture is of the few shapes that are shown, however large the sheets they lie on
  // (the stage frames them the same way).
  let withSheets = stackDrawn && shownIds === null
  // A camera that goes round keeps what is in its first frame in every frame. The sheets are drawn with "show
  // only" on as well, so when the view has the whole stack in it they are part of that. (Zoomed in on the shapes
  // that are shown, the sheets are cut by the frame already and stay what they are there: the ground.)
  if (stackDrawn && shownIds !== null && tabsSeenBy?.turning) {
    const { camera, turning } = tabsSeenBy
    const corner = new THREE.Vector3()
    withSheets = doc.layers.every((layer) => {
      if (!layer.visible || absent.has(layer.id)) return true
      const y = layerElevation(doc, layer.id)
      const rect = layerSheet(doc, layer.id)
      return [rect.minX, rect.maxX].every((x) =>
        [rect.minZ, rect.maxZ].every((z) => {
          const far = reachInFrame(corner.set(x, y, z), camera, turning)
          return far !== null && far <= IN_FRAME
        }),
      )
    })
  }
  const points = framedPoints(doc, withSheets, absent, shownIds ? new Set(shownIds) : null)
  if (tabsSeenBy && shownIds === null) points.push(...rowNamePoints(rowsNamed(), pixelsAt(tabsSeenBy.camera, tabsSeenBy.stage, 0, 0, 0)))
  if (!withSheets || !tabsSeenBy || !nameTabsOnStage()) return points
  points.push(...namePoints(doc, absent, tabsSeenBy))
  return points
}

/**
 * The corners of the plate of every layer's name that is in the picture, for a camera. A sheet's name hangs from
 * the rim of its sheet, outside it, and faces the camera, grown until it can be read
 * (scene/stage/sheets/namePlate.ts): its plate is counted where this camera sees it, and for a camera that goes
 * round (`turning`) at every stand of its turn. Under a column that leaves names out, the plate that counts them
 * is counted as a name is (`platesOf`).
 */
function namePoints(doc: ArchDocument, absent: ReadonlySet<ID>, seenBy: { camera: THREE.Camera; stage: PixelSize; turning?: { x: number; y: number } }): THREE.Vector3[] {
  const points: THREE.Vector3[] = []
  const { camera, stage, turning } = seenBy
  const seen = { right: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up: new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion) }
  const stands = turning ? TURN_STANDS.map((turn) => ({ right: seen.right.clone().applyAxisAngle(UPRIGHT, turn), up: seen.up.clone().applyAxisAngle(UPRIGHT, turn) })) : [seen]
  // The names of sheets on one plane stand as a column at one corner, those of one storey by the sheets that lie beside each other (`nameColumns`).
  const storeys = storeyPlaces(doc.layers)
  const named = doc.layers.flatMap((layer, at) =>
    layer.visible && !absent.has(layer.id) ? [{ rect: layerSheet(doc, layer.id), y: layerElevation(doc, layer.id), width: roughTabWidth(tabLabel(layer.name)), rim: nameRim(doc, layer.id), floor: storeys[at].storey }] : [],
  )
  nameColumns(named, doc.settings.layerFontSize).forEach((column, index) => {
    if (column.leftOut) return
    const { rect, widest, rim, size } = column
    const { y } = named[index]
    // Where the camera will stand on its turn is the clip's to say: there a name is as large as at the middle of its sheet.
    const middle = pixelsAt(camera, stage, (rect.minX + rect.maxX) / 2, y, (rect.minZ + rect.maxZ) / 2)
    for (const { width, down } of platesOf(column, named[index].width)) {
      for (const axes of stands) {
        const plate = namePlate(axes, rect, width, ({ head }) => (turning ? middle : pixelsAt(camera, stage, head.x, y, head.z)), widest, rim, size)
        for (const corner of plateCorners(plate, y, width, down)) points.push(new THREE.Vector3(corner.x, corner.y, corner.z))
      }
    }
  })
  return points
}

/** The points of chosen shapes, of their names and of what runs between them, as `framedPoints` counts them: no sheet. */
function pointsAlone(only: readonly ID[]): THREE.Vector3[] {
  return framedPoints(apartOnStage(useDoc.getState().doc), false, new Set(unrevealedLayerIds()), new Set(only))
}

/**
 * The size of a picture of chosen shapes alone (`CaptureRequest.only`): the room they take on the stage as the
 * view's camera sees them, `scale` times as large, with its margin (`aloneSize`). Null before the scene has
 * mounted, and where the camera stands among the shapes: one level with it or behind it has no place in its picture.
 */
export function sizeAlone(only: readonly ID[], scale: number, maxSide?: number): PixelSize | null {
  const root = bridge.root
  if (!root) return null
  root.camera.updateMatrixWorld()
  const box = projectedBox(pointsAlone(only), root.camera)
  if (!box || !(box.maxX > box.minX) || !(box.maxY > box.minY)) return null
  const onStage = { width: ((box.maxX - box.minX) / 2) * root.size.width, height: ((box.maxY - box.minY) / 2) * root.size.height }
  const size = aloneSize(onStage, scale)
  return clampCaptureSize(size.width, size.height, maxSide)
}

/**
 * The zoom and shift that fit a still to what the stage shows (`fitFrame`), for the camera that takes it. The
 * name of a layer hangs where its camera sees it, so the names are counted for that camera, as large as a stage
 * of that size draws them, beside `shown`: what the stage showed when the capture began (`stagePoints()`). Null
 * when a part of that is level with or behind the camera, or when there is nothing to fit. `whole`: `shown` is
 * the whole diagram while "show only" is on, and the names are counted as for it. A name of a shape that stands up
 * faces this camera too, and is counted the same way.
 *
 * A still backs off for the names as far as they need, so that every name is whole in it. It does not ask the
 * bound of the stage's fit (`NAMES_BACK_OFF` of scene/stage/sheets/namePlate.ts): a stage can be panned to a
 * name, a picture cannot.
 *
 * The names beside the rows of a flat view lie on the page as its shapes do, and are as large as a picture `width`
 * pixels wide needs to have them read: how large that is, and how far the picture backs off for them, go by each other.
 */
export function stillFit(camera: THREE.Camera, stage: PixelSize, band = 0, shown: readonly THREE.Vector3[] = stagePoints(), whole = false, width = stage.width): { zoom: number; x: number; y: number } | null {
  const points = [...shown, ...standingNames(camera, whole), ...namesOfStill(camera, stage, whole)]
  const rows = whole || useUI.getState().shownNodeIds === null ? rowsNamed() : null
  let fit: ReturnType<typeof fitFrame> = null
  for (let round = 0; round < (rows ? NAME_ROUNDS : 1); round++) {
    const box = projectedBox([...points, ...rowNamePoints(rows, pixelsAcross(camera, width) * (fit?.zoom ?? 1))], camera)
    fit = box && fitFrame(box, FIT_MARGIN, band)
    if (!fit) return null
  }
  return fit
}

/** How often a still of the flat view is fitted again with the names of the layers as large as the fit before has them. */
const NAME_ROUNDS = 5

/** How many pixels of a picture so wide a world unit covers, across the page that a camera without a lens looks straight down at. */
const pixelsAcross = (camera: THREE.Camera, width: number): number => (camera.projectionMatrix.elements[0] * width) / 2

/** Draws the names beside the rows that many times their usual size, for the picture that is being made: the stage lays them as it needs them in its next frame. */
function growRowNames(scene: THREE.Object3D, growth: (onStage: number) => number): void {
  const names = scene.getObjectByName(ROW_NAMES)
  if (!names) return
  for (const name of names.children) name.scale.setScalar(growth(name.scale.x))
  names.updateMatrixWorld()
}

/**
 * Does `step` with nothing taken out by "show only" where the frame is that of the whole diagram (`whole`), and
 * lays the set back as it was, however the step ends.
 */
export function withNothingTakenOut(whole: boolean, step: () => void): void {
  const shownNodeIds = useUI.getState().shownNodeIds
  if (whole) useUI.setState({ shownNodeIds: null })
  try {
    step()
  } finally {
    if (whole) useUI.setState({ shownNodeIds })
  }
}

/** The names beside the rows of a flat view that lays the layers apart; null in another view. */
const rowsNamed = (): ReturnType<typeof namesOfRows> => (useUI.getState().viewMode === '2d' ? namesOfRows(apartOnStage(useDoc.getState().doc)) : null)

/** The corners of those names where a world unit covers so many pixels. */
function rowNamePoints(rows: ReturnType<typeof namesOfRows>, pixels: number): THREE.Vector3[] {
  if (!rows) return []
  const box = rowNamesBox(rows.names, rows.left, rowNameGrowth(rows.names, pixels))!
  return [box.minX, box.maxX].flatMap((x) => [box.minZ, box.maxZ].map((z) => new THREE.Vector3(x, 0, z)))
}

/** The plates of the layers' names in a still of the stage: where the stack is the picture (as `stagePoints` has it), for the camera of the still. */
function namesOfStill(camera: THREE.Camera, stage: PixelSize, whole: boolean): THREE.Vector3[] {
  const doc = useDoc.getState().doc
  const { viewMode, shownNodeIds } = useUI.getState()
  if (!nameTabsOnStage() || viewMode !== '3d' || (shownNodeIds !== null && !whole)) return []
  return namePoints(doc, new Set(unrevealedLayerIds()), { camera, stage })
}

/** The corners of the names of shapes that stand up and face the camera of the still: every name where it looks from low, else those that the drawing turns to it. */
function standingNames(camera: THREE.Camera, whole: boolean): THREE.Vector3[] {
  const { viewMode, shownNodeIds } = useUI.getState()
  if (viewMode !== '3d') return []
  const drawn = documentAsDrawn(withLayersOff(useDoc.getState().doc, new Set(unrevealedLayerIds())), useWorkspaceNames.getState().names)
  const low = isLowView(viewOf(camera)?.elevation ?? 90, lowView())
  const boards = nameBoards(drawn, low, signSide)
  const only = whole || shownNodeIds === null ? null : new Set(shownNodeIds)
  const axes = { right: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up: new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion) }
  return boards.filter(({ id }) => !only || only.has(id)).flatMap((board) => cornersOfBoard(board, axes).map(({ x, y, z }) => new THREE.Vector3(x, y, z)))
}

const UPRIGHT = new THREE.Vector3(0, 1, 0)
/** The stands of a camera that goes round at which a name is counted: every three degrees of a whole turn. */
const TURN_STANDS = Array.from({ length: 120 }, (_, step) => (step * Math.PI) / 60)
const placeSeen = new THREE.Vector3()
const lookingAlong = new THREE.Vector3()

/** How many pixels of the stage a world unit covers at a point: the zoom of a parallel camera, or what the lens makes of its depth. */
function pixelsAt(camera: THREE.Camera, stage: PixelSize, x: number, y: number, z: number): number {
  const lens = camera as THREE.PerspectiveCamera
  if (!lens.isPerspectiveCamera) return (camera as THREE.OrthographicCamera).zoom || 1
  const depth = placeSeen.set(x, y, z).sub(camera.position).dot(camera.getWorldDirection(lookingAlong))
  return stage.height / (2 * Math.max(depth, 1e-3) * Math.tan(THREE.MathUtils.degToRad(lens.fov) / 2))
}

/** Size of the stage in CSS pixels, or null before the scene has mounted. */
export function stageSize(): PixelSize | null {
  const root = bridge.root
  if (!root || root.size.width <= 0 || root.size.height <= 0) return null
  return { width: root.size.width, height: root.size.height }
}

/** Largest texture (and so drawing buffer) side the graphics card supports, or null before the scene has mounted. */
export function maxTextureSize(): number | null {
  return bridge.root?.gl.capabilities.maxTextureSize ?? null
}

let queue: Promise<unknown> = Promise.resolve()

/**
 * Runs capture jobs one after another: there is one renderer, so a preview picture requested while a video is
 * recording has to wait its turn rather than resize the canvas under it.
 */
export function withCaptureLock<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job)
  queue = run.catch(() => undefined)
  return run
}

/** Longest a capture waits for a diagram to finish opening or closing: several times what the animation takes. */
const TRANSITION_PATIENCE = 6000

/**
 * True while a shape is exploding into its diagram or a diagram is collapsing back: under the veil
 * (`useUI.diagramTransition`), and for the moment after it lifts in which the new diagram is still growing
 * to its size or the camera is still on its way back (`useDiagramTransition`'s `steady`).
 */
export function diagramIsMoving(): boolean {
  return !!useUI.getState().diagramTransition || !useDiagramTransition.getState().steady
}

/**
 * Resolves once no shape is exploding into its diagram and no diagram is collapsing back, the part after the
 * veil has lifted included. Half-way through, the stage is veiled, scaled and about to show another diagram,
 * or showing it at part of its size: not a picture anyone asked for.
 * Call it before `beginCapture`, while the frame loop is still the stage's own (the animation needs it to finish:
 * the camera's way back out of a shape is moved by frames, and a capture draws none but its own). A clip whose
 * story changes diagram while it is being recorded gives the stage those frames itself (`video.ts`).
 * Rejects with an `AbortError` when `signal` aborts, and with a plain error when the stage never settles.
 */
export function whenDiagramIsSteady(signal?: AbortSignal, patience = TRANSITION_PATIENCE): Promise<void> {
  if (signal?.aborted) return Promise.reject(new DOMException('The export was cancelled.', 'AbortError'))
  if (!diagramIsMoving()) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const finish = (error?: unknown) => {
      clearTimeout(timer)
      stop()
      stopMove()
      signal?.removeEventListener('abort', onAbort)
      if (error === undefined) resolve()
      else reject(error)
    }
    const onAbort = () => finish(new DOMException('The export was cancelled.', 'AbortError'))
    const timer = setTimeout(
      () => finish(new Error('The diagram is still opening or closing. Try again in a moment.')),
      Math.max(0, patience),
    )
    const settled = () => {
      if (!diagramIsMoving()) finish()
    }
    const stop = useUI.subscribe(settled)
    const stopMove = useDiagramTransition.subscribe(settled)
    signal?.addEventListener('abort', onAbort)
  })
}

/** Resolves on the next animation frame, or shortly after when the tab is hidden and frames are not running. (Exported for the story's capture.) */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      resolve()
    }
    requestAnimationFrame(finish)
    setTimeout(finish, 80)
  })
}

/** What the scene's text renderer (troika) says of itself while a text is being laid out, off the main thread. */
interface TextInTheMaking {
  /** Something about the text has changed and it has not been sent off yet. */
  _needsSync?: boolean
  /** It has been sent off and is not back yet. */
  _isSyncing?: boolean
}

/** True while this text is being laid out, off the main thread: it is not drawn until it is back. */
export function inTheMaking(object: THREE.Object3D): boolean {
  const text = object as TextInTheMaking
  return text._isSyncing === true || text._needsSync === true
}

/** Longest a capture waits for text that is still being laid out: several times what a name takes. */
const TEXT_PATIENCE = 600

/**
 * True for a place where words wait for their font's file, for as long as a capture is patient with text: a
 * file that never comes holds pictures back that long once, and never again.
 */
function awaitsItsFont(object: THREE.Object3D): boolean {
  const since = wordsComingSince(object)
  return since !== null && performance.now() - since < TEXT_PATIENCE
}

/**
 * True while any text that would be drawn is still being laid out, or still waits for its font's file (a
 * monospace title, the first on the page). A text is not drawn until it has been laid out, so a picture taken
 * now would lack it: the name of a shape that was added a moment ago, say.
 */
export function textBeingLaidOut(scene: THREE.Object3D): boolean {
  let pending = false
  scene.traverseVisible((object) => {
    if (inTheMaking(object) || awaitsItsFont(object)) pending = true
  })
  return pending
}

/** True where a picture of the stage leaves the canvas picture out: its background is not the drawing's own, but see-through or a colour that was asked. */
export const leavesCanvasPictureOut = (background: string): boolean => background !== 'document'

/**
 * Resolves once the picture that the drawing names for its canvas is drawn, or after `patience` milliseconds, as
 * the names are waited for. Costs nothing where no canvas picture is on its way, which is nearly always.
 */
async function whenGroundPictureIsDrawn(root: { scene: THREE.Object3D; invalidate: () => void }, patience = TEXT_PATIENCE): Promise<void> {
  const deadline = performance.now() + patience
  while (groundPictureOnItsWay(root.scene) && performance.now() < deadline) {
    root.invalidate()
    await nextFrame()
  }
}

/**
 * Resolves once every text on the stage has been laid out and drawn, or after `patience` milliseconds. Costs
 * nothing when no text is in the making, which is nearly always: only a capture taken in the same moment as
 * a change to the diagram (a script that adds shapes and asks for a picture at once) finds any.
 */
async function whenTextIsLaidOut(root: { scene: THREE.Object3D; invalidate: () => void }, patience = TEXT_PATIENCE): Promise<void> {
  if (!textBeingLaidOut(root.scene)) return
  const deadline = performance.now() + patience
  // A text that comes back may be given another size to fit its shape, and go off again: two frames in a row
  // with nothing in the making is the stage at rest.
  let quiet = 0
  while (quiet < 2 && performance.now() < deadline) {
    root.invalidate()
    await nextFrame()
    quiet = textBeingLaidOut(root.scene) ? 0 : quiet + 1
  }
}

/** Multiplies the x and y rows of a projection matrix: a scale about the centre of the picture in clip space. */
function scaleClipSpace(projection: THREE.Matrix4, x: number, y: number): void {
  const e = projection.elements
  for (let column = 0; column < 4; column++) {
    e[column * 4] *= x
    e[column * 4 + 1] *= y
  }
}

/** Adds a multiple of the w row to the x and y rows: a shift of the picture, in normalised device coordinates. */
function shiftClipSpace(projection: THREE.Matrix4, x: number, y: number): void {
  const e = projection.elements
  for (let column = 0; column < 4; column++) {
    e[column * 4] += x * e[column * 4 + 3]
    e[column * 4 + 1] += y * e[column * 4 + 3]
  }
}

const projected = new THREE.Vector3()

/**
 * Where the points land in the camera's picture, as a box in normalised device coordinates.
 * Null when any of them is level with or behind the camera, where "the picture" has no meaning.
 */
function projectedBox(points: readonly THREE.Vector3[], camera: THREE.Camera): FrameBox | null {
  if (points.length === 0) return null
  const lens = (camera as THREE.PerspectiveCamera).isPerspectiveCamera === true
  const box: FrameBox = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
  for (const point of points) {
    projected.copy(point).applyMatrix4(camera.matrixWorldInverse)
    if (lens && projected.z > -1e-3) return null
    projected.applyMatrix4(camera.projectionMatrix)
    box.minX = Math.min(box.minX, projected.x)
    box.maxX = Math.max(box.maxX, projected.x)
    box.minY = Math.min(box.minY, projected.y)
    box.maxY = Math.max(box.maxY, projected.y)
  }
  return box
}

/**
 * True where the shape stands in the camera's picture, whole or in part: the box of its corners there reaches
 * into the frame. A shape level with the camera or behind it has no such box and may be seen in part: it counts.
 */
export function shapeInPicture(doc: ArchDocument, shape: ID, camera: THREE.Camera): boolean {
  const node = doc.nodes[shape]
  if (!node) return false
  const box = projectedBox(shapeBoxes(doc, [node]).flatMap(boxCorners), camera)
  return !box || (box.maxX >= -1 && box.minX <= 1 && box.maxY >= -1 && box.minY <= 1)
}

/**
 * Takes out of a drawing the name of every layer that the frame of the camera would cut, and answers the names it
 * took out. A name that is read in part reads wrong, and a picture cannot be panned to the rest of it. A fitted
 * still of everything counts the names (`stillFit`), so none is cut there. With "show only" on the still is of
 * the few shapes that are shown, however wide the sheets they lie on, and a name on the rim of a sheet may lie
 * across the edge of the picture: there it is left out.
 *
 * Read from the drawing itself, for the camera as this drawing has it: a name is the group `sheet-tab`, which
 * says how wide and how high its plate is before it grows (scene/stage/sheets/NameTab.tsx). The plate that
 * counts the names that a column leaves out says the same of itself (`MORE_NAMES`), and is taken out as a name is.
 */
export function hideCutNames(scene: THREE.Object3D, camera: THREE.Camera): THREE.Object3D[] {
  const cut: THREE.Object3D[] = []
  scene.traverseVisible((object) => {
    if (object.name !== 'sheet-tab' && object.name !== MORE_NAMES) return
    const width = Number(object.userData.width)
    const height = Number(object.userData.height)
    const corners = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(width, 0, 0), new THREE.Vector3(width, height, 0), new THREE.Vector3(0, height, 0)]
    const box = projectedBox(corners.map((corner) => corner.applyMatrix4(object.matrixWorld)), camera)
    if (!box || box.minX < -1 || box.maxX > 1 || box.minY < -1 || box.maxY > 1) cut.push(object)
  })
  for (const name of cut) name.visible = false
  return cut
}

/** Part of the frame a clip that turns keeps free around the diagram at its widest, unless its first frame keeps less. */
export const TURN_MARGIN = 0.06

export interface TurnFraming {
  /** The point of the ground plan the camera goes round: the middle of what is in the first frame. Null when nothing is. */
  pivot: { x: number; z: number } | null
  /** How much of its size the picture keeps so that what is in the first frame is in every frame: 1 or less. */
  zoom: number
}

/** How far past the edge of the frame (1) a point may land and still count as in the picture. */
const IN_FRAME = 1.15

/**
 * How far towards the edge of the frame a point lands in the camera's picture (1 is the edge), or null when it
 * is level with or behind the camera. `squeeze` is what `containScale` says for the frame's shape.
 */
function reachInFrame(point: THREE.Vector3, camera: THREE.Camera, squeeze: { x: number; y: number }): number | null {
  projected.copy(point).applyMatrix4(camera.matrixWorldInverse)
  if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera === true && projected.z > -1e-3) return null
  projected.applyMatrix4(camera.projectionMatrix)
  const far = Math.max(Math.abs(projected.x * squeeze.x), Math.abs(projected.y * squeeze.y))
  return Number.isFinite(far) ? far : null
}

const turned = new THREE.Vector3()

/**
 * Frames a clip whose camera goes round the diagram: where the vertical axis of the turn stands, and how far
 * the picture has to be zoomed out for the whole of it.
 *
 * The camera goes round what is in the picture. The axis stands in the middle of the ground plan of the points
 * that are in the frame now, not at the point the camera rig happens to orbit: that one lies somewhere along
 * the line of sight and moves with every pan and zoom, and a diagram turned about it swings out of the frame.
 * With the whole diagram in view the axis is the middle of the diagram; zoomed in on a part, the middle of it.
 *
 * A long diagram seen end-on comes closer and lower than seen from the side. So every heading in `degrees` is
 * tried, and the zoom is the one that keeps what is in the first frame inside the frame at the worst of them,
 * `margin` clear of the edge (or as near to it as the first frame already is). Never above 1: a turn only ever
 * shows more than the stage does.
 *
 * `camera` is the stage's, as it stands; `squeeze` what `containScale` says for the frame's shape. Turning the
 * camera one way about the axis is turning the points the other way under a camera that stays put, which is
 * how the headings are tried without moving anything.
 */
export function frameTurn(
  points: readonly THREE.Vector3[],
  camera: THREE.Camera,
  squeeze: { x: number; y: number },
  degrees: readonly number[],
  margin = TURN_MARGIN,
): TurnFraming {
  const reach = (point: THREE.Vector3): number | null => reachInFrame(point, camera, squeeze)

  const inFrame: THREE.Vector3[] = []
  let first = 0
  for (const point of points) {
    const far = reach(point)
    // A point just over the edge is part of the picture too (a sheet's corner the view has clipped a little):
    // it comes no further out than it is.
    if (far === null || far > IN_FRAME) continue
    inFrame.push(point)
    first = Math.max(first, far)
  }
  if (inFrame.length === 0) return { pivot: null, zoom: 1 }

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const point of inFrame) {
    minX = Math.min(minX, point.x)
    maxX = Math.max(maxX, point.x)
    minZ = Math.min(minZ, point.z)
    maxZ = Math.max(maxZ, point.z)
  }
  const pivot = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }

  let worst = first
  for (const angle of degrees) {
    if (!Number.isFinite(angle) || angle === 0) continue
    // The camera turned by `angle` (the sense of `orbitPoseAbout` in video.ts) sees what a camera that stayed
    // would see of points turned by the same angle the other way.
    const cos = Math.cos(angle * THREE.MathUtils.DEG2RAD)
    const sin = Math.sin(angle * THREE.MathUtils.DEG2RAD)
    for (const point of inFrame) {
      const dx = point.x - pivot.x
      const dz = point.z - pivot.z
      const far = reach(turned.set(pivot.x + dx * cos + dz * sin, point.y, pivot.z - dx * sin + dz * cos))
      if (far !== null) worst = Math.max(worst, far)
    }
  }
  const limit = Math.max(first, 1 - Math.max(0, Math.min(0.5, margin)))
  return { pivot, zoom: worst > limit ? Math.max(0.05, limit / worst) : 1 }
}

type SceneHookArgs = Parameters<THREE.Scene['onBeforeRender']>

/** Seconds of watching given to the stage to settle once the run is left out, and the steps they are taken in. */
const BARE_SETTLE_SECONDS = 1
const BARE_SETTLE_STEP = 0.1

/**
 * AI factory, a picture without the run: takes the run off the stage for as long as a capture lasts. The stage
 * contract answers as if there were no run (`hideRun`: no work, nothing on the shapes, no callouts, no caption,
 * nothing stepped back, pulsing or glowing), while the store, the playhead and every view keep theirs; the
 * playback is paused, so nothing of it moves unseen. What had been glowing or stepped back settles as the
 * capture lets a moment of watching go by (`BARE_SETTLE_SECONDS`). Returns what puts the run back on the stage
 * and the playback exactly as it was. (Exported for its tests.)
 */
export function standRunDown(): () => void {
  const found = snapshotPlayback()
  if (useRun.getState().playing) useRun.getState().pause()
  hideRun(true)
  return () => {
    hideRun(false)
    restorePlayback(found)
  }
}

interface ScreenSpaceLineMaterial extends THREE.Material {
  isLineMaterial?: boolean
  worldUnits?: boolean
  linewidth?: number
  resolution?: THREE.Vector2
}

/**
 * Starts a capture session. Resolves once the editor-only visuals are gone and the renderer is `width` × `height`
 * (clamped to what the graphics card can do; read the real size from the session).
 * Always pair with `session.end()` in a `finally` block, and hold the capture lock for the whole session.
 */
export async function beginCapture(request: CaptureRequest): Promise<CaptureSession> {
  const initial = bridge.root
  if (!initial) throw new Error(NOT_READY)
  const { gl, scene } = initial
  // Asked first: without a context every later step fails for a reason that is not the real one (a drawing
  // buffer of no size reads as "the graphics card cannot draw a picture this large").
  if (gl.getContext().isContextLost()) throw new Error(GRAPHICS_GONE)
  const canvas = gl.domElement
  const size = clampCaptureSize(request.width, request.height, gl.capabilities.maxTextureSize)

  const undo: Array<() => void> = []
  let ended = false
  const end = () => {
    if (ended) return
    ended = true
    for (const step of undo.reverse()) {
      try {
        step()
      } catch (error) {
        console.error('Could not put the stage back after an export', error)
      }
    }
    bridge.root?.invalidate()
  }

  try {
    // 1. Editor-only visuals hide themselves while `exporting` is set. Commit that to the scene now, then let it
    //    draw a frame, so anything that needs a tick to disappear is gone before the first captured frame.
    const wasExporting = useUI.getState().exporting
    undo.push(() => flushSync(() => useUI.getState().setExporting(wasExporting)))
    flushSync(() => useUI.getState().setExporting(true))
    // Nothing is caught half-way in a capture (§4.15): a shape that was still arriving is simply there, one
    // that was still leaving is gone. Their animations run on the wall clock, which a capture does not wait for.
    resetLiveChanges()

    // 1a. The run, in the AI factory interface: in the picture as it stands, unless it was asked to be left out.
    const bare = request.run === false && useUI.getState().appMode === 'factory'
    if (bare) undo.push(standRunDown())

    // 1c. The frame of the whole diagram: the readable names are laid out as for everything from the first drawing
    //     below, so that a name stands where the picture of everything has it.
    const whole = request.framing === 'whole'
    if (whole) undo.push(layNamesAsForEverything())

    // 1b. Ink. Whatever is left on "automatic" (connectors, names, labels) is drawn for the diagram's own
    //     background. On another one it is drawn for that one instead, for as long as the capture lasts: the
    //     document is borrowed for it, and comes out exactly as it went in, its undo history and its "unsaved
    //     changes" mark included (`borrowDocument`). Done before the frames below, so every colour has arrived
    //     when the first one is read.
    const mode = request.background ?? 'document'
    // The canvas picture is of the drawing's own background: over another one it is left out for as long as the capture lasts.
    if (leavesCanvasPictureOut(mode)) undo.push(hideGroundPicture())
    lendPage(mode, (giveBack) => undo.push(giveBack), request.travels)

    initial.invalidate()
    await nextFrame()
    await nextFrame()
    // A shape that has only just been added is there by now, but its name may still be on its way.
    await whenTextIsLaidOut(initial)
    // So may the picture of its canvas, in a drawing that was only just opened.
    await whenGroundPictureIsDrawn(initial)

    const root = bridge.root
    if (!root || root.gl !== gl) throw new Error(NOT_READY)

    // 2. From here on frames are drawn only when the session asks for one. A frame that was already scheduled
    //    would otherwise run with the browser's millisecond timestamp as its clock and wreck every delta.
    const previousLoop = root.frameloop
    undo.push(() => bridge.root?.setFrameloop(previousLoop))
    root.setFrameloop('never')
    root.internal.frames = 0

    // 3. Resize the drawing buffer only. The canvas keeps its place and size in the layout; `object-fit` stops a
    //    frame with another aspect ratio from looking stretched while a long recording is running.
    const applySize = () => {
      if (gl.getPixelRatio() !== 1) gl.setPixelRatio(1)
      gl.setSize(size.width, size.height, false)
    }
    const previousFit = canvas.style.objectFit
    undo.push(() => {
      const now = bridge.root ?? initial
      // Shrink first, then restore the pixel ratio: never allocate export size × device pixel ratio.
      gl.setSize(now.size.width, now.size.height, false)
      gl.setPixelRatio(now.viewport.dpr || 1)
      canvas.style.objectFit = previousFit
    })
    canvas.style.objectFit = 'contain'
    applySize()
    const context = gl.getContext()
    // It may also have gone during the two frames above.
    if (context.isContextLost()) throw new Error(GRAPHICS_GONE)
    if (context.drawingBufferWidth !== size.width || context.drawingBufferHeight !== size.height) {
      // A browser that will not make a buffer this large hands back a smaller one of the same shape. That is
      // the picture, then: the session says what size it really is. Anything else cannot be drawn on.
      const given = { width: context.drawingBufferWidth, height: context.drawingBufferHeight }
      const asked = `${size.width} × ${size.height}`
      const sameShape =
        given.width >= 16 &&
        given.height >= 16 &&
        given.width <= size.width &&
        given.height <= size.height &&
        Math.abs(given.width / given.height - size.width / size.height) < 0.02 * (size.width / size.height)
      if (sameShape) {
        size.width = given.width
        size.height = given.height
        applySize()
      }
      if (!sameShape || context.drawingBufferWidth !== size.width || context.drawingBufferHeight !== size.height) {
        throw new Error(`The graphics card cannot draw a picture of ${asked} pixels. Choose a smaller size.`)
      }
    }

    // 4. Background. `undefined` leaves the scene's own background alone.
    const opaque = mode !== 'transparent'
    let background: THREE.Color | null | undefined
    if (mode === 'transparent') background = null
    else if (isHexColor(mode)) background = new THREE.Color(mode.trim())
    else if (!scene.background) background = new THREE.Color(backgroundOf(useDoc.getState().doc))
    if (background !== undefined) {
      const override = background
      const previousBackground = scene.background
      const previousClearColor = gl.getClearColor(new THREE.Color())
      const previousClearAlpha = gl.getClearAlpha()
      undo.push(() => {
        if (scene.background === override) scene.background = previousBackground
        gl.setClearColor(previousClearColor, previousClearAlpha)
      })
      scene.background = override
      if (override) gl.setClearColor(override, 1)
      else gl.setClearColor(0x000000, 0)
    }

    // 5. Aspect ratio and framing. Whatever projection the camera rig produced for the stage is squeezed (and,
    //    for a fitted frame, zoomed and shifted) in clip space for the duration of each render and put back
    //    straight after, so the rig never sees a camera it did not set up, and it works the same for
    //    perspective, orthographic and hand-built projections. A zoom in clip space is a longer lens from the
    //    same spot: the angle and the perspective of the view do not change.
    //    A fitted frame is fitted to what the picture shows: layers the stage has not revealed yet are not in it.
    //    A picture of chosen shapes is fitted to them alone, with the margin its size was reckoned with.
    const only = request.only
    const fitted = only ? pointsAlone(only) : whole || request.framing === 'fit' ? stagePoints(undefined, whole) : null
    const margin = only ? 2 * ALONE_MARGIN : FIT_MARGIN
    // The caption of a run is fixed to the bottom of the frame: a fitted diagram is fitted above it.
    const told = fitted && !bare && useUI.getState().appMode === 'factory' && useRun.getState().run ? useRun.getState().caption : null
    const band = captionBand(told, root.size, size)
    // A frame that was asked to show more around the stage's picture (a clip that turns). A fitted one finds its own zoom.
    const asked = typeof request.zoom === 'number' && request.zoom > 0 && request.zoom < 1 ? Math.max(0.05, request.zoom) : 1
    const wider = fitted ? 1 : asked
    /** Squeezes the camera's projection for the frame's shape and, for a fitted frame, zooms and centres it. */
    const frame = (camera: THREE.Camera, stage: PixelSize): { changed: boolean; zoom: number | null } => {
      const squeeze = containScale(stage.width / stage.height, size.width / size.height)
      if (!fitted && squeeze.x === 1 && squeeze.y === 1 && wider === 1) return { changed: false, zoom: null }
      scaleClipSpace(camera.projectionMatrix, squeeze.x * wider, squeeze.y * wider)
      // The names of the layers are counted where the camera of this render sees them; a picture of chosen shapes has none.
      const box = fitted && only ? projectedBox(fitted, camera) : null
      const fit = !fitted ? null : only ? (box ? fitFrame(box, margin, band) : null) : stillFit(camera, stage, band, fitted, whole, size.width)
      if (fit) {
        scaleClipSpace(camera.projectionMatrix, fit.zoom, fit.zoom)
        shiftClipSpace(camera.projectionMatrix, fit.x, fit.y)
      }
      return { changed: true, zoom: fit ? fit.zoom : null }
    }
    /** The zoom a fitted frame finds for this camera, tried on a copy of its projection: null where it finds none. */
    const fitZoom = (camera: THREE.Camera, stage: PixelSize): number | null => {
      const before = camera.projectionMatrix.clone()
      camera.updateMatrixWorld()
      const { zoom } = frame(camera, stage)
      camera.projectionMatrix.copy(before)
      return zoom
    }
    const rig = bridge.camera
    if (fitted && rig && (root.camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      // When the lens would have to open up too far, the camera is too close for a good picture of the whole
      // diagram. Such a view was set by hand, so moving the camera back for the capture (and returning it
      // afterwards) takes nothing away from the rig's automatic framing.
      const trial = fitZoom(root.camera, root.size)
      if (trial === null || trial < WIDEST_LENS_ZOOM) {
        const pose = rig.getPose()
        undo.push(() => void rig.setPose(pose, { animate: false }).catch(() => undefined))
        // The rig frames what "show only" has left. For the frame of the whole diagram the camera goes back as far as
        // for everything: the set is lifted for this one call and laid back as it was, before anything is drawn.
        withNothingTakenOut(whole, () => rig.fit('all', { animate: false }))
      }
    }
    const previousBefore = scene.onBeforeRender
    const previousAfter = scene.onAfterRender
    const savedProjection = new THREE.Matrix4()
    const savedInverse = new THREE.Matrix4()
    let squeezed: THREE.Camera | null = null
    let cutNames: THREE.Object3D[] = []
    let namesBack = (): void => {}
    const release = () => {
      if (!squeezed) return
      for (const name of cutNames) name.visible = true
      cutNames = []
      namesBack()
      namesBack = () => {}
      squeezed.projectionMatrix.copy(savedProjection)
      squeezed.projectionMatrixInverse.copy(savedInverse)
      squeezed = null
    }
    undo.push(() => {
      release()
      scene.onBeforeRender = previousBefore
      scene.onAfterRender = previousAfter
    })
    scene.onBeforeRender = (...args: SceneHookArgs) => {
      previousBefore.apply(scene, args)
      // A React commit during a recording may re-attach the scene's own background.
      if (background !== undefined && scene.background !== background) scene.background = background
      const camera = args[2]
      const now = bridge.root
      if (squeezed || !now || camera !== now.camera) return
      savedProjection.copy(camera.projectionMatrix)
      savedInverse.copy(camera.projectionMatrixInverse)
      if (!frame(camera, now.size).changed) return
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      squeezed = camera
      // The names beside the rows are read in the picture, not on the stage. One that is not fitted keeps the room that they have there.
      const rows = rowsNamed()
      if (rows) {
        const inPicture = rowNameGrowth(rows.names, pixelsAcross(camera, size.width))
        growRowNames(scene, (onStage) => (fitted ? inPicture : Math.min(onStage, inPicture)))
      }
      if (request.namesAside && fitted && !only && !rows && nameTabsOnStage()) namesBack = layNamesAside(scene, camera, now.size, savedProjection, apartOnStage(useDoc.getState().doc), new Set(unrevealedLayerIds()))
      // A fitted picture draws no name of a layer in part; they come back when the drawing is made.
      if (fitted && !only) cutNames = hideCutNames(scene, camera)
      if (fitted && !only && !rows) {
        const absent = unrevealedLayerIds()
        request.hearsLayerNames?.(layerNamesSeen(scene, camera, size, useDoc.getState().doc.layers.flatMap(({ id, visible }) => (visible && !absent.includes(id) ? [id] : []))))
      }
    }
    scene.onAfterRender = (...args: SceneHookArgs) => {
      if (squeezed === args[2]) release()
      previousAfter.apply(scene, args)
    }

    // 6. Lines whose width is in screen pixels size themselves from the stage's resolution. Tell them about the
    //    frame instead, at the stage's scale, so they stay as heavy as they look on the stage in both directions,
    //    and at the least one pixel of the frame wide. Those whose width is in units of the diagram are told how
    //    large the frame draws the stage, and keep that least width by themselves (scene/edges/pictureLine.ts).
    const lineResolutions = new Map<ScreenSpaceLineMaterial, THREE.Vector2>()
    undo.push(() => {
      for (const [material, resolution] of lineResolutions) material.resolution?.copy(resolution)
      drawsStageAt(null)
    })
    // `zoom`: how much larger than the stage's scale a picture of chosen shapes draws them: its lines grow with its shapes.
    const fitLines = (stage: PixelSize, zoom: number) => {
      const k = Math.min(size.width / stage.width, size.height / stage.height) * zoom
      if (!(k > 0)) return
      scene.traverseVisible((object) => {
        const held = (object as THREE.Mesh).material as ScreenSpaceLineMaterial | ScreenSpaceLineMaterial[] | undefined
        if (!held) return
        for (const material of Array.isArray(held) ? held : [held]) {
          if (!material.isLineMaterial || !material.resolution) continue
          if (!lineResolutions.has(material)) lineResolutions.set(material, material.resolution.clone())
          const heavy = material.worldUnits || !material.linewidth ? k : Math.max(k, 1 / material.linewidth)
          material.resolution.set(size.width / heavy, size.height / heavy)
        }
      })
    }

    let time = 0
    const render = (delta = 0) => {
      if (ended) throw new Error('This capture has already ended.')
      const now = bridge.root
      if (!now || now.gl !== gl) throw new Error(NOT_READY)
      if (gl.getContext().isContextLost()) {
        throw new Error('The graphics card ran out of memory. Choose a smaller size and try again.')
      }
      // A window resize in the middle of a recording makes the canvas follow the layout again; take it back.
      if (canvas.width !== size.width || canvas.height !== size.height) applySize()
      if (now.frameloop !== 'never') {
        now.setFrameloop('never')
        now.internal.frames = 0
      }
      const zoom = fitted ? (fitZoom(now.camera, now.size) ?? 1) : wider
      fitLines(now.size, only ? zoom : 1)
      drawsStageAt({ scale: Math.min(size.width / now.size.width, size.height / now.size.height) * zoom, stageHeight: now.size.height })
      // The frame's delta is the timestamp minus the clock's last time, so pin the clock rather than trust it.
      now.clock.elapsedTime = time
      time += Math.max(0, delta)
      const draw = () => now.advance(time)
      if (only) drawnAlone(only, scene, draw)
      else draw()
      // The pictures that this frame leaves bare: of the chosen shapes, of the whole diagram where the frame is fitted to it, else of the shapes in the view.
      bareFrames.tell(picturesLeftBare(scene, only ? (shape) => only.includes(shape) : fitted ? undefined : (shape) => shapeInPicture(apartOnStage(useDoc.getState().doc), shape, now.camera)))
      // A picture with a background has no see-through pixel in it. The stage's does: connectors are smoothed by
      // coverage, which leaves the right colour and a wrong alpha along their edges, and a PNG laid on a white
      // page would show them pale and broken. The colours are final as drawn; only the alpha is set straight.
      if (opaque) {
        const context = gl.getContext()
        context.bindFramebuffer(context.FRAMEBUFFER, null)
        context.disable(context.SCISSOR_TEST)
        context.colorMask(false, false, false, true)
        context.clearColor(0, 0, 0, 1)
        context.clear(context.COLOR_BUFFER_BIT)
        // The renderer remembers the state it set; make it set its own again for the next frame.
        gl.resetState()
      }
    }

    // 7. Without the run, the shapes it had stepped back come forward again and a connector that was glowing
    //    goes out at the pace it does on the stage: a moment of watching, before any frame is read. Nothing of
    //    the run moves in it: the playback is paused.
    if (bare) {
      for (let gone = 0; gone < BARE_SETTLE_SECONDS - 1e-9; gone += BARE_SETTLE_STEP) render(BARE_SETTLE_STEP)
    }

    // 8. The names of a still are laid out in its own frame, not as the stage happened to have them: in a fitted one by
    //    the order alone, as on a view that opens. A name has its plate from the drawing after the one that gives it a
    //    place, so they are laid once before the frame that is read.
    const squeeze = containScale(root.size.width / root.size.height, size.width / size.height)
    if (request.namesAside && (fitted || squeeze.x !== 1 || squeeze.y !== 1)) {
      if (fitted) namesBegin()
      render()
    }

    // 9. A connector ends below the name of its shape. Where a flat still stands that name elsewhere, so that it can be
    //    read, the line goes on to the shape in this picture: the names stand by now, and the lines are laid once more.
    if (request.namesAside && useUI.getState().viewMode === '2d') {
      const aside = Object.keys(useDoc.getState().doc.nodes).filter((id) => {
        const plate = nameOnPlate(id)
        return plate !== null && plate.place !== 'under'
      })
      undo.push(() => flushSync(() => namesStandAside(new Set())))
      flushSync(() => namesStandAside(new Set(aside)))
    }

    return { width: size.width, height: size.height, canvas, render, end }
  } catch (error) {
    end()
    throw error
  }
}
