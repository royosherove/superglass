import { addHomeLoopBetween } from '../../../commands/defs/homeLoop'
import { archHeights } from '../../../geometry/homeLoopArch'
import { crowdedHomeLoops, HOME_LOOP_DRAFT, homeLoopByHand, layoutHomeLoops } from '../../../geometry/homeLoopLayout'
import type { HomeLoopByHand, LaidHomeLoop } from '../../../geometry/homeLoopLayout'
import { nextHomeLoopColor } from '../../../model/homeLoop'
import { layerElevation } from '../../../model/layers'
import type { ArchDocument, Color, ID, NodeItem, Vec2 } from '../../../model/types'
import { getDoc } from '../../../store/docStore'
import { shapesShownIn } from '../../../store/selectors'
import { useUI } from '../../../store/uiStore'
import { loopsStandArched } from '../../homeLoops/arched'
import { drawnHomeLoop } from '../../homeLoops/drawn'
import type { DrawnHomeLoop } from '../../homeLoops/drawn'
import { drawLoop } from '../../homeLoops/sheaves'
import { tintOn } from '../../edges/tint'
import { activeGrid, addConnectedCopy, addCopyWithLoop, copyADropAdds, sayNoSpot, spotBeside } from '../create'
import type { DotSide } from '../dots'
import type { Gesture } from '../gesture'
import { pickNode } from '../pick'
import { dragThreshold, planePoint, rayAt, travelled } from '../pointer'
import type { PointerSample, PressInfo } from '../pointer'
import { takesEndFrom } from '../takesEnd'
import { useVisuals } from '../visuals'
import type { HomeLoopDraftShown } from '../visuals'

/**
 * What a drag reads of the diagram at every move: the shapes that are shown, among which a loop is laid as the
 * view lays the loops that are there, the height of the home's layer and the colour the loop will have. Each
 * walks every shape or every loop, so it is kept while the document and what is shown stand. With them, whether
 * the view stands a loop up as an arch.
 */
interface Read {
  doc: ArchDocument
  shownNodeIds: readonly ID[] | null
  shown: ReadonlySet<ID>
  level: number
  color: Color
  arched: boolean
}

function readOf(doc: ArchDocument, home: NodeItem, kept: Read | null): Read {
  const { shownNodeIds, viewMode } = useUI.getState()
  const arched = loopsStandArched(viewMode)
  if (kept?.doc === doc && kept.shownNodeIds === shownNodeIds && kept.arched === arched) return kept
  return { doc, shownNodeIds, shown: shapesShownIn(doc, shownNodeIds), level: layerElevation(doc, home.layerId), color: nextHomeLoopColor(doc, home.id), arched }
}

/**
 * Drawing a loop out of a shape or a zone: a drag from one of its connection dots with Mod held at the press, to
 * another shape, to a zone or to empty space. The press decides: the drag stays a loop when the key is let go. The
 * controller starts it in both views.
 *
 * While it is dragged a ghost of the loop runs from the shape to the pointer (`useVisuals.homeLoopDraft`, drawn
 * by view/HomeLoopDraft.tsx). Over a shape that can be its end (`homeLoopByHand`) the ghost is the loop as the
 * view will draw it (`drawLoop`: flat, or in the 3D view with one trip as an arch) and the shape wears the
 * ring; over empty space it lies on the floor in both views and runs to the middle of the shape that a release adds
 * there, whose outline is shown in the colour of the ghost (`copyADropAdds`). A release on the shape makes the loop and picks it, as "Add a loop" does
 * (`addHomeLoopBetween`): one undo step. The end is what takes the end of a connector pulled out of the same dot
 * (`takesEndFrom`): a shape that takes a press, else the zone whose frame, title or empty ground the pointer is
 * on, of zones that lie in each other the innermost. A zone that the first shape stands in is looked through.
 * Anything else under the pointer is empty space, and a release there adds a shape like the first at that place
 * with the loop to it (`addCopyWithLoop`): one undo step too. A release makes nothing back on the shape it left,
 * and on a shape that has this loop already, that lies on the first, that stands in the zone the loop is drawn
 * out of, or where the loop would overlap another. Over no shape, where
 * the pointer meets no floor of the home's layer (in the 3D view the layer is seen edge-on, or the pointer is above
 * its horizon), a release makes nothing and says why, as a connector let go there does (`sayNoSpot`).
 * Nothing is written before the release, and the loops that are drawn stay as they lie until then.
 *
 * A press that does not travel is the click on a dot that it is without the key: it adds a shape like its own
 * beside the shape on that side.
 *
 * The rule of a shape is asked when the pointer comes onto it, not at every move over it, and the loops are
 * laid out at most once a move: on the move that comes onto a shape that has no room, the ghost stays as it was
 * drawn a move before. A move over a shape that can be the end asks nothing but which shape is under the pointer:
 * the heights of an arch are asked with the rule, as the pointer comes onto the shape.
 */
export function createHomeLoopGesture(press: PressInfo, source: { nodeId: ID; side: DotSide }): Gesture {
  let dragging = false
  let read: Read | null = null
  /** The loops that had no room when the dot was pressed: they bar no loop that takes no room from another. */
  let crowdedBefore: ReadonlySet<ID> = new Set()
  /** The shape under the pointer with its answer and, where it can be the end, the ghost: kept while the pointer stays on it and what was read stands. */
  let asked: { read: Read; endId: ID; answer: HomeLoopByHand; drawn: DrawnHomeLoop | null } | null = null
  /** The pointer on the plane of the home's layer, where it last met it. */
  let place: Vec2 | null = null
  /** Whether the pointer is back on the shape that the drag left: the ghost says nothing of it. */
  let onHome = false

  const show = (over: HomeLoopDraftShown['over'], drawn: DrawnHomeLoop | null, adds?: HomeLoopDraftShown['adds']): void => {
    useVisuals.setState({ homeLoopDraft: { homeId: source.nodeId, over, drawn, overEmpty: adds !== undefined, ...(adds && { adds }) } })
  }

  const track = (p: PointerSample): void => {
    const doc = getDoc()
    const home = doc.nodes[source.nodeId]
    // Not dragged yet, or the shape is gone meanwhile: nothing is drawn.
    if (!home || !dragging) return show(null, null)
    const ray = rayAt(p.clientX, p.clientY)
    const under = ray ? pickNode(doc, ray, takesEndFrom(doc, home.id)) : null
    onHome = under?.id === home.id
    if (onHome) return show(null, null)

    read = readOf(doc, home, read)
    const { shown, level, color, arched } = read
    const { background } = doc.settings
    const draw = (laid: LaidHomeLoop | undefined, end: NodeItem | null): DrawnHomeLoop | null => {
      if (!laid || laid.unseen) return null
      // An arch stands on two shapes: out to a place the ghost lies on the floor.
      if (!end) return drawnHomeLoop(laid, home, null, color, background, level)
      return drawLoop({ laid, home, end, color, background, level, arch: arched ? archHeights(doc, laid) : null })
    }

    let laidOutNow = false
    if (under && (asked?.read !== read || asked.endId !== under.id)) {
      const answer = homeLoopByHand(doc, home.id, under.id, shown, crowdedBefore)
      asked = { read, endId: under.id, answer, drawn: answer.why === null ? draw(answer.laid, under) : null }
      // Being taken and being full are known without laying the loops out.
      laidOutNow = answer.why !== 'taken' && answer.why !== 'full'
    }
    if (under && asked?.answer.why === null) return show({ endId: under.id, why: null }, asked.drawn)

    const hit = planePoint(p.clientX, p.clientY, level)
    if (hit) place = { x: hit.x, z: hit.z }
    const over = under && asked ? { endId: under.id, why: asked.answer.why } : null
    if (laidOutNow) return show(over, useVisuals.getState().homeLoopDraft?.drawn ?? null)
    // Over empty space the shape that a release adds is worked out once a move, and the ghost runs to its middle.
    const adds = !under && hit && place ? { shape: copyADropAdds(home, source.side, place), color: tintOn(color, background) } : undefined
    const to = adds?.shape.position ?? place
    const toPlace = to ? layoutHomeLoops(doc, { shown, draft: { home: home.id, end: { at: to } } }).get(HOME_LOOP_DRAFT) : undefined
    show(over, draw(toPlace, null), adds)
  }

  const finish = (): void => {
    useVisuals.setState({ homeLoopDraft: null })
  }

  const pressedOn = getDoc().nodes[source.nodeId]
  if (pressedOn) {
    read = readOf(getDoc(), pressedOn, null)
    crowdedBefore = crowdedHomeLoops(layoutHomeLoops(read.doc, { shown: read.shown }))
  }
  useUI.getState().setGesture('homeLoop')
  track(press)

  return {
    pointerId: press.pointerId,
    get ownsCamera() {
      // A finger leaves the camera listening until it starts to drag: it may be the first finger of a pinch.
      return press.pointerType !== 'touch' || dragging
    },
    get dragging() {
      return dragging
    },
    pending: false,

    move(p) {
      if (!dragging && travelled(press, p) >= dragThreshold(press.pointerType)) dragging = true
      track(p)
    },

    release(p) {
      track(p)
      const draft = useVisuals.getState().homeLoopDraft
      finish()
      const home = getDoc().nodes[source.nodeId]
      if (!home) return 'done'
      if (!dragging) addConnectedCopy(home.id, source.side, spotBeside(home, source.side, activeGrid(p.mods)))
      else if (draft?.over?.why === null) addHomeLoopBetween(home.id, draft.over.endId)
      else if (draft?.overEmpty && place) addCopyWithLoop(home.id, source.side, place)
      else if (!draft?.over && !onHome) sayNoSpot(p.clientX, p.clientY, home.layerId)
      return 'done'
    },

    cancel: finish,
    // Nothing has been made yet, and a loop that nobody let go of would be a surprise.
    interrupt: finish,
  }
}
