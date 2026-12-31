import { addHomeLoopBetween, sayLoopRoom } from '../../../commands/defs/homeLoop'
import { archHeights } from '../../../geometry/homeLoopArch'
import { crowdedHomeLoops, HOME_LOOP_DRAFT, homeLoopByHand, layoutHomeLoops } from '../../../geometry/homeLoopLayout'
import type { HomeLoopByHand, LaidHomeLoop } from '../../../geometry/homeLoopLayout'
import type { HomeLoopRoom } from '../../../geometry/homeLoopRoom'
import { backgroundOf } from '../../../model/backgroundOf'
import { nextHomeLoopColor } from '../../../model/homeLoop'
import { layerElevation } from '../../../model/layers'
import type { ArchDocument, Color, ID, NodeItem, Vec2 } from '../../../model/types'
import { apartOnStage, drawnApart } from '../../../store/apartOnStage'
import { getDoc, useDoc } from '../../../store/docStore'
import { shapesShownIn } from '../../../store/selectors'
import { useUI } from '../../../store/uiStore'
import { loopsStandArched } from '../../homeLoops/arched'
import { drawnHomeLoop } from '../../homeLoops/drawn'
import type { DrawnHomeLoop } from '../../homeLoops/drawn'
import { drawLoop } from '../../homeLoops/sheaves'
import { tintOn } from '../../edges/tint'
import { activeGrid, addConnectedCopy, addCopyWithLoop, copyADropAdds, sayNoSpot, spotBeside } from '../create'
import type { DotSide } from '../dots'
import { shapeForEnd } from '../endUnder'
import type { Gesture } from '../gesture'
import { dragThreshold, planePoint, rayAt, travelled } from '../pointer'
import type { PointerSample, PressInfo } from '../pointer'
import { afterRest, roomAsked, stepAside, withMoves } from '../roomGlide'
import type { Aside } from '../roomGlide'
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
 * Drawing a loop out of a shape or a zone, with Mod held at the press: a drag from one of its connection dots to
 * another shape, to a zone or to empty space, or with the Connect tool a drag from anywhere on it to another shape
 * or zone. The press decides: the drag stays a loop when the key is let go. The controller starts it in both views.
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
 * In the 2D view the shapes under the new line make room. Once the pointer has rested on a shape that can be the
 * end, the one rule is asked once which shapes the line would cover and where each goes (`roomAsked`), and they
 * step aside as a preview (`stepAside`): the ghost is then the loop as it will lie among them. The pointer is
 * asked against the drawing as it stood, so no shape that stepped aside becomes the end. Off that shape, back on
 * the first shape, on Escape, a lost window or a second finger every shape is back where it was, to the number,
 * and the document is the very one of before. With Alt held the shapes are back too: a release then makes the
 * loop and moves none. A release with the shapes aside lays the loop among them: one undo step for the loop and
 * the moves, and one sentence says how many moved. Where they cannot step aside the loop is made over them, and
 * one sentence says why. A release before the pointer has rested moves nothing: what was not shown is not done.
 * An error as the rest ends or at the release ends the preview too: every shape is back, and the error goes on.
 *
 * A press that does not travel is the click on a dot that it is without the key: it adds a shape like its own
 * beside the shape on that side.
 *
 * The Connect tool presses the shape itself, which has no side (`source.side` is null), and joins shapes that are
 * there: over empty space no shape to be is shown and the ghost runs to the pointer, and a release anywhere but on
 * a shape that can be the end, like a press that does not travel, makes nothing and says nothing.
 *
 * The rule of a shape is asked when the pointer comes onto it, not at every move over it, and the loops are
 * laid out at most once a move: on the move that comes onto a shape that has no room, the ghost stays as it was
 * drawn a move before. A move over a shape that can be the end asks nothing but which shape is under the pointer:
 * the heights of an arch are asked with the rule, as the pointer comes onto the shape.
 *
 * @param endDrag ends the drag for whoever feeds it, where a timer or a frame of the preview throws
 */
export function createHomeLoopGesture(press: PressInfo, source: { nodeId: ID; side: DotSide | null }, endDrag: () => void = () => {}): Gesture {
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
  /** The shape that the pointer rests on, while the wait for its room runs: the call ends the wait. */
  let rest: { endId: ID; end: () => void } | null = null
  /** The room for the loop to the shape that the pointer rested on, asked once; null where no shape is under its line. */
  let room: { endId: ID; answer: HomeLoopRoom | null } | null = null
  /** The shapes that stand aside as a preview, with the ghost as it lies among them. */
  let aside: (Aside & { drawn: DrawnHomeLoop | null }) | null = null
  /** Whether the key that moves no shape is held. */
  let alt = press.mods.alt
  /** The preview was taken from this drag (somebody else closed or moved its bracket) or broke: the drag makes nothing more. */
  let dead = false

  const show = (over: HomeLoopDraftShown['over'], drawn: DrawnHomeLoop | null, adds?: HomeLoopDraftShown['adds']): void => {
    const moves = over && room?.endId === over.endId && !room.answer?.refused ? (room.answer?.moves.length ?? 0) : 0
    useVisuals.setState({ homeLoopDraft: { homeId: source.nodeId, over, drawn, overEmpty: adds !== undefined, ...(adds && { adds }), ...(moves > 0 && { room: { moves, held: alt } }) } })
  }

  /** Every shape that stepped aside is back where it was, to the number. */
  const back = (): void => {
    aside?.back()
    aside = null
  }
  /** The pointer is on the shape no more: its wait ends, its room is forgotten, and the shapes are back. */
  const leaveEnd = (): void => {
    rest?.end()
    rest = null
    room = null
    back()
  }
  /** A timer or a frame of the preview threw: the shapes are back before anything else, and the drag ends. */
  const failed = (): void => {
    dead = true
    finish()
    endDrag()
  }

  const draw = ({ color, level, arched }: Read, doc: ArchDocument, home: NodeItem, laid: LaidHomeLoop | undefined, end: NodeItem | null): DrawnHomeLoop | null => {
    if (!laid || laid.unseen) return null
    const background = backgroundOf(doc)
    // An arch stands on two shapes: out to a place the ghost lies on the floor.
    if (!end) return drawnHomeLoop(laid, home, null, color, background, level)
    return drawLoop({ laid, home, end, color, background, level, arch: arched ? archHeights(doc, laid) : null })
  }

  /** The shapes of the room that was asked step aside, unless they stand there, the key holds them back, or the document is in another hand. */
  const makeRoom = (): void => {
    const moves = room?.answer?.refused === null ? room.answer.moves : []
    if (!room || !read || aside || alt || moves.length === 0 || useDoc.getState().inGesture()) return
    const { doc } = read
    const [home, end] = [doc.nodes[source.nodeId], doc.nodes[room.endId]]
    const standing = stepAside(moves, failed)
    try {
      // The ghost is the loop as it will lie among the shapes on their places.
      const among = withMoves(doc, moves)
      const after = homeLoopByHand(among, home.id, end.id, read.shown, crowdedBefore)
      aside = Object.assign(standing, { drawn: after.why === null ? draw(read, among, home, after.laid, end) : (asked?.drawn ?? null) })
    } catch (error) {
      // The preview is in no hand yet that would end it: every shape is back before the error goes on.
      standing.back()
      throw error
    }
  }

  /** The pointer has rested on the shape: the rule is asked once, and the shapes under the new line step aside. */
  const rested = (endId: ID): void => {
    try {
      rest = null
      // A drag that has ended meanwhile, or a drawing that is another by now, is asked nothing.
      if (dead || useUI.getState().gesture !== 'homeLoop' || !read || read.doc !== apartOnStage(getDoc())) return
      room = { endId, answer: roomAsked(read.doc, source.nodeId, endId, read.shown, crowdedBefore) }
      makeRoom()
      show({ endId, why: null }, aside?.drawn ?? asked?.drawn ?? null)
    } catch (error) {
      failed()
      throw error
    }
  }

  /** The pointer is on a shape that can be the end: a wait begins where it came onto it, in the 2D view alone, and not while that view draws the layers apart: no shape steps aside there. */
  const restOn = (endId: ID): void => {
    if (rest?.endId === endId || room?.endId === endId || useUI.getState().viewMode !== '2d' || drawnApart(getDoc())) return
    rest = { endId, end: afterRest(() => rested(endId)) }
  }

  const track = (p: PointerSample): void => {
    if (dead) return
    if (aside && !aside.mine()) {
      // Somebody else closed the bracket of the preview or moved it: it is theirs, and this drag writes nothing more.
      aside.letGo()
      aside = null
      dead = true
      return finish()
    }
    alt = p.mods.alt
    if (alt) back()
    // While shapes stand aside the pointer is asked against the drawing as it stood: none of them becomes the end.
    const doc = aside?.base ?? apartOnStage(getDoc())
    const home = doc.nodes[source.nodeId]
    // Not dragged yet, or the shape is gone meanwhile: nothing is drawn.
    if (!home || !getDoc().nodes[source.nodeId] || !dragging) {
      leaveEnd()
      return show(null, null)
    }
    const ray = rayAt(p.clientX, p.clientY)
    const under = ray ? shapeForEnd(doc, ray, { x: p.clientX, y: p.clientY }, takesEndFrom(doc, home.id)) : null
    onHome = under?.id === home.id
    // Off the shape that the pointer rested on, every shape is back before the next one is asked.
    const restsOn = rest?.endId ?? room?.endId
    if (restsOn !== undefined && (onHome || restsOn !== under?.id)) leaveEnd()
    if (onHome) return show(null, null)

    const was = read
    read = readOf(doc, home, read)
    // What was read stands no more (the drawing is another, or what is shown): the room is asked anew after a rest.
    if (read !== was) leaveEnd()
    const { shown, level, color } = read
    const background = backgroundOf(doc)

    let laidOutNow = false
    if (under && (asked?.read !== read || asked.endId !== under.id)) {
      const answer = homeLoopByHand(doc, home.id, under.id, shown, crowdedBefore)
      asked = { read, endId: under.id, answer, drawn: answer.why === null ? draw(read, doc, home, answer.laid, under) : null }
      // Being taken and being full are known without laying the loops out.
      laidOutNow = answer.why !== 'taken' && answer.why !== 'full'
    }
    if (under && asked?.answer.why === null) {
      restOn(under.id)
      makeRoom()
      return show({ endId: under.id, why: null }, aside?.drawn ?? asked.drawn)
    }

    const hit = planePoint(p.clientX, p.clientY, level)
    if (hit) place = { x: hit.x, z: hit.z }
    const over = under && asked ? { endId: under.id, why: asked.answer.why } : null
    if (laidOutNow) return show(over, useVisuals.getState().homeLoopDraft?.drawn ?? null)
    // Over empty space the shape that a release adds is worked out once a move, and the ghost runs to its middle.
    const adds = source.side && !under && hit && place ? { shape: copyADropAdds(home, source.side, place), color: tintOn(color, background) } : undefined
    const to = adds?.shape.position ?? place
    const toPlace = to ? layoutHomeLoops(doc, { shown, draft: { home: home.id, end: { at: to } } }).get(HOME_LOOP_DRAFT) : undefined
    show(over, draw(read, doc, home, toPlace, null), adds)
  }

  const finish = (): void => {
    // The shapes are back before anything else.
    leaveEnd()
    useVisuals.setState({ homeLoopDraft: null })
  }

  /**
   * The release on a shape that can be the end. With shapes aside they land on their places, the loop is laid
   * among them and the two are one undo step; a loop that is refused after all takes the shapes back. Where the
   * shapes under the line could not step aside, and the key did not hold them back, one sentence says why.
   * The preview ends here whatever happens: where the landing or the laying throws, the shapes are back.
   */
  const releaseOn = (homeId: ID, endId: ID, standing: Aside | null, answer: HomeLoopRoom | null): void => {
    let made = false
    try {
      standing?.land()
      made = addHomeLoopBetween(homeId, endId)
    } finally {
      standing?.kept(made)
    }
    if (!made) return
    if (standing) sayLoopRoom({ moved: standing.count })
    else if (answer?.refused && !alt) sayLoopRoom(answer.refused)
  }

  const pressedOn = getDoc().nodes[source.nodeId]
  if (pressedOn) {
    const drawn = apartOnStage(getDoc())
    read = readOf(drawn, drawn.nodes[pressedOn.id], null)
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
      // The shapes that stand aside stay through the end of the ghost: the release decides of them.
      const [standing, answer] = [aside, room?.answer ?? null]
      aside = null
      try {
        finish()
        const home = apartOnStage(getDoc()).nodes[source.nodeId]
        const onEnd = dragging && draft?.over?.why === null
        // A release that makes no loop: every shape is back before anything else.
        if (!home || dead || !onEnd) standing?.back()
        const { side } = source
        if (!home || dead) return 'done'
        if (dragging && draft?.over?.why === null) releaseOn(home.id, draft.over.endId, standing, answer)
        // Off a shape that can be the end only a drag from a dot makes or says anything.
        else if (!side) return 'done'
        else if (!dragging) addConnectedCopy(home.id, side, spotBeside(home, side, activeGrid(p.mods)))
        else if (draft?.overEmpty && place) addCopyWithLoop(home.id, side, place)
        else if (!draft?.over && !onHome) sayNoSpot(p.clientX, p.clientY, home.layerId)
        return 'done'
      } finally {
        // The release holds the preview alone: whatever of it still stands, where a step above threw, is back.
        standing?.back()
      }
    },

    // Alt changes what a release does while the pointer stands still: the shapes are back, or aside again.
    modifiers: track,

    cancel: finish,
    // Nothing has been made yet, and a loop that nobody let go of would be a surprise.
    interrupt: finish,
  }
}
