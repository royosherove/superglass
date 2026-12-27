import { Vector3 } from 'three'
import type { Camera } from 'three'
import { getRoutes } from '../../geometry/routing'
import { HOP_PX, TIP_FARTHEST } from '../../hereMarker/place'
import { footprintBounds, nodeBaseY, nodeStandingTopY, nodeTopY } from '../../model/geometry'
import { isNodeEditable } from '../../model/layers'
import type { ArchDocument, NodeItem, Selection, Vec3 } from '../../model/types'
import { shapeIsDrawn } from '../../scene/breakpoints/BreakMarks'
import { bridge } from '../../scene/bridge'
import { textBoxesOf } from '../../scene/factory/stageText'
import { gizmoStand } from '../../scene/handles/crowding'
import { heightCorner, heightDraws, heightOfSeveralAt, plateSideAt, underOneHandle } from '../../scene/handles/heightStand'
import { ARROW_HEAD, AXIS_TO, HEIGHT_REACH } from '../../scene/handles/metrics'
import { centreOfSeveral } from '../../scene/handles/moveSet'
import { shapeCorners } from '../../scene/hereMarker/corners'
import { nodeRise } from '../../scene/layerMotion/motion'
import { room } from '../../scene/stageRoom/room'
import type { RoomScene } from '../../scene/stageRoom/room'
import { sameData } from '../../scene/stageRoom/sameData'
import type { Placed, RoomBox, RoomDrawing, RoomPoint, RoomSize } from '../../stageRoom'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { endShapeBoxes, raisedOnScreen, screenBounds, selectionWorldPoints } from '../inspector/anchor'
import type { Projector, ScreenRect } from '../inspector/anchor'
import { BAR_STEPS, showSteps } from '../inspector/barSteps'
import { TOOLBAR_GAP } from '../inspector/placement'
import type { Side } from '../inspector/placement'
import type { Form, StageThing } from './useStagePlace'

/**
 * THE BAR OVER A SELECTION IN THE STAGE'S ROOM: what it says of itself, and what the drawing says of the
 * selection it stands at. The room's one function gives it its place (src/stageRoom); nothing here chooses one.
 * EVERYTHING IS WORKED OUT IN PIXELS OF THE STAGE from this frame's camera and the scene's own books: it runs
 * inside the room's pass, where nothing of the page may be read.
 * EVERY SHAPE IS READ AS THE STAGE DRAWS IT (store/shapeOnStage.ts): under a phase from which on a shape stands
 * elsewhere or has another size, the bar stands at the shape that is drawn and the room is told the shapes in
 * sight where they are drawn.
 */

/**
 * In the 3D view one selected shape carries an upright arrow (lift, and the gizmo's Y axis). It stands outside
 * the south-west corner of the room the shape takes up, level with its top, and rises this many pixels
 * (scene/handles: `gizmoStand` in crowding.ts, AXIS_TO + ARROW_HEAD in metrics.ts). The bar keeps clear of
 * its tip, which only matters when the shape is small on screen or seen from behind.
 */
const UPRIGHT_REACH = AXIS_TO + ARROW_HEAD
const UPRIGHT_CLEARANCE = 8

/**
 * The mark of a breakpoint hovers over a corner of its shape (scene/breakpoints, which says where its marks
 * stand, as the stage's texts say theirs). The bar keeps this far above the mark of a shape in hand: clear of
 * the rim the mark wears and of its beat while a run stands there, and far enough that the bar's own shadow
 * is faint on it. The page paints that shadow over the stage, 10 px down and blurred over 32 px (`--shadow-pop`
 * of styles/tokens.css): 12 px under the bar it still took a quarter of the mark's red in the dark theme; here
 * it takes about a tenth of the mark's upper edge and a thirtieth of the mark as a whole.
 */
const MARK_CLEARANCE = 28

/**
 * The marker on what is selected stands over the selection, and the bar over the marker (scene/hereMarker): the
 * bar is of the page and hides what the stage draws under it. It keeps this far from the marker's standing
 * box: the marker's hop never touches it, and the bar's shadow (see `MARK_CLEARANCE`) is faint on the marker's
 * head.
 */
const CLEAR_OF_SHADOW = 16
const HERE_CLEARANCE = HOP_PX + CLEAR_OF_SHADOW

/**
 * What the bar says of itself: it follows the selection, over it or under it, a gap away; it may take the other
 * side, a place just off what is in its way and a shorter form; where none is clear it FOLDS TO ONE BUTTON
 * (`data-folded`: ui/stageRoom/FoldedTools.tsx), and where even that has no place it is hidden and says so. Its
 * forms are its steps (inspector/barSteps.ts), the whole bar first. A NEW OBJECT AT EVERY CALL: every render of
 * the bar may have changed what is in it, and so every width (ui/stageRoom/useStagePlace.ts).
 */
export function barThing(): StageThing {
  return {
    id: 'selection-bar',
    kind: 'selection',
    keeps: 'asIs',
    pinRoom: 0,
    anchor: { at: 'selection' },
    sides: ['above', 'below'],
    gap: TOOLBAR_GAP,
    gives: ['flip', 'slide', 'shrink', 'hide'],
    pressable: true,
    fit: 'over',
    names: 'keepOff',
    forms: [unfolded(0), ...BAR_STEPS.map((_, taken) => unfolded(taken + 1))],
    folded: (bar) => {
      bar.dataset.folded = 'true'
    },
  }
}

/** The bar with its tools on it, the first `taken` of its steps taken. */
function unfolded(taken: number): Form {
  return (bar) => {
    delete bar.dataset.folded
    showSteps(bar, taken)
  }
}

/** The selection as the room knows it: its shapes, then its connectors. */
const idsOf = (selection: Selection): string[] => [...selection.nodeIds, ...selection.edgeIds]

/**
 * Whether the room's last pass placed for this very selection. A bar for ANOTHER selection is placed by the pass
 * of the frame, never before it: there the selection's marker has said where it stands (the pin leads and the
 * bar follows), and a first place chosen without the marker would be kept.
 */
export function barStandsFor(selection: Selection): boolean {
  const ids = room.last()?.input.selection?.ids
  return ids !== undefined && sameData(ids, idsOf(selection))
}

/**
 * The side of its selection the bar is on, BY WHERE IT STANDS: its popovers open away from the selection. The
 * room's own word is the side the bar wished for, which a bar sent to a far place (the foot of the stage) is no
 * longer on; it is kept only for a bar that stands on its selection (a shape larger than the stage).
 */
export function barSide(place: Placed, selection: RoomBox | null): Side {
  if (selection && place.box.y >= selection.y + selection.height) return 'below'
  if (selection && place.box.y + place.box.height <= selection.y) return 'above'
  return place.side === 'below' ? 'below' : 'above'
}

const NO_BOXES: readonly RoomBox[] = []
const NO_IDS: readonly string[] = []
/** Before the stage has a camera nothing is drawn, so nothing is said. */
/** What a selection of shapes alone reads of the connectors' routes. */
const NO_ROUTES: ReturnType<typeof getRoutes> = new Map()
const NOTHING_DRAWN: RoomScene = { selection: null, drawing: { names: NO_BOXES, shapes: NO_BOXES, middles: [] } }
const drawnAt = new Vector3()

/** Where a point of the diagram is drawn by this camera, in pixels of the stage: main's `worldToScreen` less the stage's corner on the page. */
function onStage(camera: Camera, stage: RoomSize): Projector {
  return (point) => {
    drawnAt.set(point.x, point.y, point.z).project(camera)
    return { x: ((drawnAt.x + 1) / 2) * stage.width, y: ((1 - drawnAt.y) / 2) * stage.height, behind: drawnAt.z > 1 }
  }
}

const boxOf = (rect: ScreenRect): RoomBox => ({ x: rect.left, y: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top })

const within = (rect: ScreenRect, x: number, y: number): boolean => x >= rect.left - 1 && x <= rect.right + 1 && y >= rect.top - 1 && y <= rect.bottom + 1

/** The room round every box of a list; null for none. */
function around(boxes: readonly RoomBox[]): RoomBox | null {
  if (boxes.length === 0) return null
  const left = Math.min(...boxes.map((box) => box.x))
  const top = Math.min(...boxes.map((box) => box.y))
  return { x: left, y: top, width: Math.max(...boxes.map((box) => box.x + box.width)) - left, height: Math.max(...boxes.map((box) => box.y + box.height)) - top }
}

/** Where a shape is drawn on the stage; null for a zone (ground, as the canvas is), for a shape that is not drawn and for one out of sight. */
function drawnInSight(doc: ArchDocument, node: NodeItem, project: Projector, stage: RoomSize): ScreenRect | null {
  if (node.kind === 'zone' || !shapeIsDrawn(doc, node)) return null
  const rect = screenBounds(shapeCorners(doc, node), project)
  return rect && rect.right > 0 && rect.left < stage.width && rect.bottom > 0 && rect.top < stage.height ? rect : null
}

/** The named shapes as they are drawn in sight, in the order they are named. */
function picturesOf(doc: ArchDocument, ids: readonly string[], project: Projector, stage: RoomSize): RoomBox[] {
  return ids.flatMap((id) => {
    const rect = doc.nodes[id] ? drawnInSight(doc, doc.nodes[id], project, stage) : null
    return rect ? [boxOf(rect)] : []
  })
}

/**
 * The shapes in sight but those in hand, and their middles: what a thing that is sent from its place lies on
 * only where no place is free of them (the one function's rule 3), and what a thing that keeps off pictures
 * never lies on while a place is clear of them. A zone is ground, as the canvas is. THE OTHER SHAPES'
 * NAMES ARE NOT SAID: they step aside for the bar themselves (scene/names), so a room that read them back would
 * be a ring.
 */
function othersInSight(doc: ArchDocument, inHand: readonly string[], project: Projector, stage: RoomSize): RoomDrawing {
  const shapes: RoomBox[] = []
  const middles: RoomPoint[] = []
  for (const node of Object.values(doc.nodes)) {
    const rect = inHand.includes(node.id) ? null : drawnInSight(doc, node, project, stage)
    if (!rect) continue
    shapes.push(boxOf(rect))
    middles.push({ x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 })
  }
  return { names: NO_BOXES, shapes, middles }
}

const sizeOf = (root: NonNullable<typeof bridge.root>): RoomSize => ({ width: root.size.width, height: root.size.height })

/** Nothing in hand, and every shape in sight: a thing that stands with no selection (a sign) keeps off their pictures, and is sent onto them last, by the same rule as with one. */
function nothingInHand(doc: ArchDocument, project: Projector, stage: RoomSize): RoomScene {
  return { selection: null, drawing: othersInSight(doc, NO_IDS, project, stage) }
}

/**
 * What the drawing says while no bar over a selection is on the page (`Room.sightSays`): nothing is selected, or
 * the stage is worked on directly (a drag, a name being typed: ui/SelectionToolbar.tsx), and the bar's own voice
 * (`selectionSays`) is away with it: without this voice the room would know no shape then, and a sign would
 * stand on whatever lies at its corner. The shapes are those of the drawing as the stage draws it.
 */
export function sightSays(): RoomScene {
  const root = bridge.root
  if (!root) return NOTHING_DRAWN
  const stage = sizeOf(root)
  return nothingInHand(withShapesOnStage(useDoc.getState().doc), onStage(root.camera, stage), stage)
}

/**
 * What the drawing says of the selection for the room's pass (`Room.sceneSays`): the box the bar stands at, the
 * selected shape itself, what stands on it and is its own, and the other shapes in sight. One for each bar on
 * the page: it keeps the selection's points of the diagram until the selection changes or the drawing as the
 * stage draws it is another object (the document changes, or a press on a phase or a step of a story changes a shape).
 *
 * THE BOX THE BAR STANDS AT is the selection as it is drawn, raised over what the selection carries, so that the
 * bar's first wish stands clear of it: the tip of the upright arrow and the handle for a height (3D, one shape),
 * the mark of a breakpoint and a start or an end flag whose foot stands on it, and its marker, a hop and the
 * reach of the bar's shadow away. The one handle of SEVERAL shapes raises it only where the handle or its words
 * reach past the bar's lower edge, and the bar is never laid on them (`own`).
 * OF SEVERAL SELECTED SHAPES it says each as it is drawn (`several`): the bar lies on none of them while the room
 * has a place off them all for one of its unfolded forms, so that a press on a selected shape meets the shape and
 * not its own tools.
 * Nothing in hand (`selection: null`) while a selected shape is on its way to another layer: the bar would stand on its way.
 * With nothing in hand it says what `sightSays` says: every shape in sight.
 */
export function selectionSays(): () => RoomScene {
  let seenDoc: ArchDocument | null = null
  let seenSelection: Selection | null = null
  let points: Vec3[] = []
  /** The shapes a selected connector runs between and the names under them (connectors only). */
  let endShapes: Vec3[][] = []

  return () => {
    const root = bridge.root
    if (!root) return NOTHING_DRAWN
    const doc = withShapesOnStage(useDoc.getState().doc)
    const { selection, viewMode, gizmo } = useUI.getState()
    const onItsWay = selection.nodeIds.some((id) => nodeRise(id) !== 0)
    if (!onItsWay && (doc !== seenDoc || selection !== seenSelection)) {
      // The routes are read for a selected connector: a selection of shapes alone asks the router for none.
      points = selectionWorldPoints(doc, selection.nodeIds, selection.edgeIds, selection.edgeIds.length > 0 ? getRoutes(doc) : NO_ROUTES)
      endShapes = endShapeBoxes(doc, selection.nodeIds, selection.edgeIds)
      seenDoc = doc
      seenSelection = selection
    }
    const stage = sizeOf(root)
    const project = onStage(root.camera, stage)
    const bounds = onItsWay ? null : screenBounds(points, project)
    if (!bounds) return nothingInHand(doc, project, stage)

    const oneShape = selection.nodeIds.length === 1 && selection.edgeIds.length === 0
    const shape = oneShape ? boxOf(bounds) : null
    const own: RoomBox[] = []
    const spatial = viewMode === '3d'
    if (spatial && selection.nodeIds.length === 1) {
      const node = doc.nodes[selection.nodeIds[0]]
      const turn = root.camera.matrixWorld.elements
      const right = { x: turn[0], y: turn[1], z: turn[2] }
      const stand = node && !node.locked ? gizmoStand(footprintBounds(node)) : null
      const tip = node && stand ? raisedOnScreen({ x: stand.corner.x, y: nodeStandingTopY(doc, node), z: stand.corner.z }, UPRIGHT_REACH, right, project, stand.outset) : null
      // The bar sits TOOLBAR_GAP above the box; raising the box by the difference puts it just clear of the tip.
      if (tip) bounds.top = Math.min(bounds.top, tip.y - UPRIGHT_CLEARANCE + TOOLBAR_GAP)
    }
    // The handle for a height stands outside the far corner of the shape that carries it, level with its top
    // face, and its capsule and its plate reach up the screen from there. One selected shape carries it, and
    // of several the one selected last, while their move arrows show, on the side of it that keeps the handle
    // clear of those arrows (scene/handles/heightStand.ts; targets.ts says which shapes have handles: those
    // that may be edited).
    if (spatial && (selection.nodeIds.length === 1 || gizmo)) {
      const editable = selection.nodeIds.flatMap((id) => (doc.nodes[id] && isNodeEditable(doc, doc.nodes[id]) ? [doc.nodes[id]] : []))
      const [bearer] = underOneHandle(editable)
      if (bearer && selection.nodeIds.length === 1) {
        // Over ONE shape the bar keeps the room of a plate on the capsule's right over that corner, from
        // wherever the 3D view looks, as it has since the handle came: seen from above too, where no handle
        // is offered, so that it stands still while the view turns there.
        const corner = project(heightCorner(bearer, nodeTopY(doc, bearer)))
        if (corner && !corner.behind) bounds.top = Math.min(bounds.top, corner.y - HEIGHT_REACH - UPRIGHT_CLEARANCE + TOOLBAR_GAP)
      } else if (bearer) {
        // Over SEVERAL the bar stands where it stood before they had a handle, unless the handle or its words,
        // on whichever side of its bearer they stand, reach up past the bar's lower edge there: then as little
        // higher as clears them.
        const middle = centreOfSeveral(doc, editable)
        const view = { camera: root.camera, viewportHeight: stage.height }
        const handle = middle && heightOfSeveralAt(bearer, nodeBaseY(doc, bearer), nodeTopY(doc, bearer), middle, view)
        const foot = handle && project(handle.foot)
        const draws = handle && foot && !foot.behind ? heightDraws(foot, plateSideAt(handle, foot.x, stage.width)).map(boxOf) : NO_BOXES
        own.push(...draws)
        const reach = Math.floor(Math.min(...draws.map((box) => box.y)))
        if (reach < bounds.top - TOOLBAR_GAP) bounds.top = reach + TOOLBAR_GAP
      }
    }
    // A breakpoint's mark stands on the middle of its lower edge; a start or an end flag on the foot of its pole, its lower left corner.
    const standing = [
      ...textBoxesOf('breaks').map((mark) => ({ mark, footX: mark.x + mark.width / 2 })),
      ...textBoxesOf('starts').map((mark) => ({ mark, footX: mark.x })),
    ]
    for (const { mark, footX } of standing) {
      if (!within(bounds, footX, mark.y + mark.height)) continue
      bounds.top = Math.min(bounds.top, mark.y - MARK_CLEARANCE + TOOLBAR_GAP)
      own.push(mark)
    }
    // The marker of the selection stands over its middle, or under it at the stage's top, a little way off: the
    // bar stands clear of the far side of it. A marker on a shape pointed out or gone to elsewhere moves no bar.
    let pin: RoomBox | null = null
    for (const here of textBoxesOf('here')) {
      const middle = here.x + here.width / 2
      const bottom = here.y + here.height
      const ofSelection = middle >= bounds.left - 1 && middle <= bounds.right + 1 && bounds.top - bottom <= TIP_FARTHEST && here.y - bounds.bottom <= TIP_FARTHEST
      if (!ofSelection) continue
      pin = here
      bounds.top = Math.min(bounds.top, here.y - HERE_CLEARANCE + TOOLBAR_GAP)
      bounds.bottom = Math.max(bounds.bottom, bottom + HERE_CLEARANCE - TOOLBAR_GAP)
    }
    const ends = endShapes.flatMap((corners) => {
      const rect = screenBounds(corners, project)
      return rect ? [boxOf(rect)] : []
    })
    const several = selection.nodeIds.length > 1 ? { several: picturesOf(doc, selection.nodeIds, project, stage) } : null
    return {
      selection: { ids: idsOf(selection), box: boxOf(bounds), shape, name: around(textBoxesOf('handAsDrawn')), marker: null, pin, own, ends, ...several },
      drawing: othersInSight(doc, selection.nodeIds, project, stage),
    }
  }
}
