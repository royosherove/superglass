import type { ThreeEvent } from '@react-three/fiber'
import { archHeights, archHops, archSpan, landsTop, leavesTop, passedHeights } from '../../geometry/homeLoopArch'
import type { LoopTrip } from '../../geometry/homeLoopArch'
import { crowdedHomeLoops, HOME_LOOP_DRAFT, homeLoopEndByHand, layoutHomeLoops, ringPoint, wayOutOutside } from '../../geometry/homeLoopLayout'
import type { HomeLoopEnd, HomeLoopEndByHand, LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { selectionColor } from '../../model/colors'
import { dropHomeLoops, homeLoopsOf } from '../../model/homeLoop'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, HomeLoop, ID, NodeItem, Vec2, Vec3 } from '../../model/types'
import { getDoc, useDoc } from '../../store/docStore'
import { shapesShownIn } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { loopEndRefusalSays, loopPassesNoLongerSays, LOOP_END_WENT_BACK } from '../../ui/chrome/hints'
import { worldToScreen } from '../bridge'
import { archedTrip, loopsStandArched } from '../homeLoops/arched'
import { drawnHomeLoop, HOME_LOOP_LOOK } from '../homeLoops/drawn'
import type { DrawnHomeLoop } from '../homeLoops/drawn'
import { drawLoop } from '../homeLoops/sheaves'
import { pickNode } from '../interaction/pick'
import { takesEndFrom } from '../interaction/takesEnd'
import { useVisuals } from '../interaction/visuals'
import type { HomeLoopDraftShown } from '../interaction/visuals'
import { beginHandleDrag } from './drag'
import { HANDLING_SAYS } from './edgeDrags'
import { planePoint, rayAt } from './pointer'

/**
 * The handles of a picked loop and what dragging them does: one on each of its two ends, which moves that end of
 * the loop to another shape or zone, as the handle on the end of a connector moves the connector's end.
 */

/** The two ends of a loop, the one it starts at first. */
export const HOME_LOOP_ENDS: readonly HomeLoopEnd[] = ['home', 'end']

/** The id of the handle on an end of a picked loop (handleStore.ts). */
export const loopEndHandle = (end: HomeLoopEnd): string => `loopEnd:${end}`

/** Back within this many pixels of where its handle was picked up, an end is where it was: as for the end of a connector. */
const HOME_PX = 2
/** A press further than this from the handle it takes hold of is not on it: the end then follows the pointer. */
const MAX_GRAB_PX = 24

/**
 * Where the two handles of a loop stand. On the floor they are on its line, where the trip out leaves the outline
 * of the shape that it starts at and where it lands on the outline of the shape that it ends at. Where one trip
 * stands up as an arch (`stands`, the 3D view) they are at the two feet of that trip, each at the top of its
 * shape: the one of the start on the shape that the loop starts at, whichever trip stands. A ring that winds
 * round its two shapes has no arch and keeps them on the floor. Null where nothing of the loop is drawn.
 */
export function loopEndPlaces(doc: ArchDocument, laid: LaidHomeLoop, stands: LoopTrip | null): Record<HomeLoopEnd, Vec3> | null {
  const [home, end] = [doc.nodes[laid.home], doc.nodes[laid.end]]
  if (!home || !end || laid.unseen) return null
  const at = (angle: number, y: number): Vec3 => {
    const { x, z } = ringPoint(laid, angle)
    return { x, y, z }
  }
  if (stands) {
    const heights = archHeights(doc, laid)
    const hops = archHops(laid, home, end, heights, passedHeights(doc, laid), stands)
    // A trip that passes shapes stands as hops: its feet on the two ends are the first foot of the first and the last of the last.
    const arch = hops.length > 0 ? { ...hops[0].outside, to: hops[hops.length - 1].outside.to } : archSpan(laid, home, end, stands)
    if (arch && !arch.winds) {
      const [leaves, lands] = [at(arch.from, leavesTop(arch, heights)), at(arch.to, landsTop(arch, heights))]
      return arch.wayOut ? { home: leaves, end: lands } : { home: lands, end: leaves }
    }
  }
  const out = wayOutOutside(laid, home, end)
  if (!out) return null
  const floor = layerElevation(doc, home.layerId) + HOME_LOOP_LOOK.lift
  return { home: at(out.from, floor), end: at(out.to, floor) }
}

/** The shapes that a loop passes between its two ends, on both trips. */
const passedBy = (loop: HomeLoop | undefined): ID[] => [...(loop?.out ?? []), ...(loop?.back ?? [])]

/**
 * What a drag reads of the diagram at every move, kept while the document and what is shown stand: the shapes
 * that are shown, the diagram without the carried loop (a ghost to the pointer is laid among the other loops, not
 * beside the loop as it stood), and whether the view stands a loop up as an arch.
 */
interface Read {
  doc: ArchDocument
  shownNodeIds: readonly ID[] | null
  shown: ReadonlySet<ID>
  without: ArchDocument
  arched: boolean
}

function readOf(doc: ArchDocument, loopId: ID, kept: Read | null): Read {
  const { shownNodeIds, viewMode } = useUI.getState()
  const arched = loopsStandArched(viewMode)
  if (kept?.doc === doc && kept.shownNodeIds === shownNodeIds && kept.arched === arched) return kept
  const without = { ...doc }
  dropHomeLoops(without, [loopId])
  return { doc, shownNodeIds, shown: shapesShownIn(doc, shownNodeIds), without, arched }
}

/**
 * Drags one end of a picked loop by its handle. Nothing is written before the release: while the end is carried
 * the stage draws a ghost in place of the loop (`useVisuals.homeLoopDraft` with `carried`, drawn by
 * interaction/view/HomeLoopDraft.tsx as the ghost of a loop that is drawn out of a dot) and the loops beside it
 * stay as they lie.
 *
 * What is under the pointer is found as for a loop that is drawn out of a dot: a shape that takes a press, else a
 * zone, and the zones round the shape at the end that stays are looked through (`pickNode` with `takesEndFrom`).
 * Over a shape that can take the end (`homeLoopEndByHand`, asked as the pointer comes onto the shape and not at
 * every move) the ghost is the loop as it will lie, in the 3D view with its arch, and the shape wears the ring;
 * elsewhere the ghost runs flat from the end that stays to the pointer. Back where the handle was picked up, and
 * over the shape that the end is on, the loop is drawn as it was.
 *
 * A release over a shape that takes the end moves it there: one change of the loop in the store, one undo step,
 * the loop still picked. A shape that the loop passed and passes no longer is said once. Anywhere else, and on
 * Escape, the loop is as it was; a release on empty space or on a shape that cannot take the end says why.
 * A press that does not travel changes nothing.
 *
 * `pickedUpAt` is where the handle stands: the pointer keeps its place on it. Returns true when it took the press.
 */
export function startLoopEndDrag(e: ThreeEvent<PointerEvent>, loopId: ID, end: HomeLoopEnd, pickedUpAt: Vec3): boolean {
  const loop = homeLoopsOf(getDoc()).find((one) => one.id === loopId)
  if (!loop) return false
  const ownId = loop[end]
  const staysId = end === 'home' ? loop.end : loop.home

  const handle = worldToScreen(pickedUpAt)
  const off = handle && !handle.behind ? { x: handle.x - e.clientX, y: handle.y - e.clientY } : { x: 0, y: 0 }
  const grab = Math.hypot(off.x, off.y) <= MAX_GRAB_PX ? off : { x: 0, y: 0 }
  const home = { x: e.clientX + grab.x, y: e.clientY + grab.y }

  let read = readOf(getDoc(), loopId, null)
  /** The loops that had no room when the handle was pressed: they bar no move that takes no room from another. */
  const crowdedBefore = crowdedHomeLoops(layoutHomeLoops(read.doc, { shown: read.shown }))
  /** The shape under the pointer with its answer and, where it takes the end, the ghost: kept while the pointer stays on it and what was read stands. */
  let asked: { read: Read; underId: ID; answer: HomeLoopEndByHand; drawn: DrawnHomeLoop | null } | null = null
  /** The pointer on the plane of the layer of the end that stays, where it last met it. */
  let place: Vec3 | null = null
  /** The shape that the end moves to if it is let go now. */
  let landsOn: ID | null = null
  /** What is said if it is let go now and does not land. Null where it lands, and back where it was. */
  let goesBack: string | null = null

  const show = (over: HomeLoopDraftShown['over'], drawn: DrawnHomeLoop | null, at: Vec3 | null): void => {
    useVisuals.setState({ homeLoopDraft: { homeId: staysId, over, drawn, carried: { loopId, end, at } } })
  }

  return beginHandleDrag(e, {
    handleId: loopEndHandle(end),
    gesture: 'move',
    cursor: 'grabbing',
    update: (input) => {
      const x = input.clientX + grab.x
      const y = input.clientY + grab.y
      const doc = getDoc()
      const stays: NodeItem | undefined = doc.nodes[staysId]
      landsOn = null
      goesBack = null
      const ray = stays && homeLoopsOf(doc).some((one) => one.id === loopId) ? rayAt(x, y) : null
      const back = Math.hypot(x - home.x, y - home.y) <= HOME_PX
      const under = ray && !back ? pickNode(doc, ray, takesEndFrom(doc, staysId)) : null
      // The loop or its shape is gone meanwhile, the handle is back where it was picked up, or it is over the shape that its end is on.
      if (!stays || !ray || back || under?.id === ownId) return show(null, null, null)

      read = readOf(doc, loopId, read)
      const { shown, arched, without } = read
      const { background } = doc.settings
      const color = selectionColor(background)
      const level = layerElevation(doc, stays.layerId)
      const hit = planePoint(x, y, level)
      if (hit) place = hit

      let laidOutNow = false
      if (under && (asked?.read !== read || asked.underId !== under.id)) {
        const answer = homeLoopEndByHand(doc, loopId, end, under.id, shown, crowdedBefore)
        let drawn: DrawnHomeLoop | null = null
        if (answer.why === null) {
          const { laid } = answer
          const [from, to] = [doc.nodes[laid.home], doc.nodes[laid.end]]
          const lies = drawLoop({ laid, home: from, end: to, color, background, level: layerElevation(doc, from.layerId), arch: arched ? archHeights(doc, laid) : null, passed: arched ? passedHeights(doc, laid) : undefined }, archedTrip())
          // The ghost wears the colour that the picked loop wears.
          drawn = { ...lies, color }
        }
        asked = { read, underId: under.id, answer, drawn }
        // The other end and a taken pair are known without laying the loops out.
        laidOutNow = answer.why !== 'otherEnd' && answer.why !== 'taken'
      }
      // Where the plane of that layer cannot be followed (seen edge-on), the handle stays where it was picked up.
      const at = place ?? pickedUpAt
      if (under && asked?.answer.why === null) {
        landsOn = under.id
        return show({ endId: under.id, why: null }, asked.drawn, at)
      }

      const why = under && asked ? asked.answer.why : null
      goesBack = under && why ? `${loopEndRefusalSays(why, end, stays.label, under.label)} ${LOOP_END_WENT_BACK}` : HANDLING_SAYS.noShape
      const over = under && why ? { endId: under.id, why } : null
      // The loops are laid out once a move at the most: on the move that comes onto a shape that cannot take the end the ghost stays as it was drawn a move before.
      if (laidOutNow) return show(over, useVisuals.getState().homeLoopDraft?.drawn ?? null, at)
      const toPlace = place ? layoutHomeLoops(without, { shown, draft: { home: staysId, end: { at: { x: place.x, z: place.z } satisfies Vec2 } } }).get(HOME_LOOP_DRAFT) : undefined
      show(over, toPlace && !toPlace.unseen ? { ...drawnHomeLoop(toPlace, stays, null, color, background, level), color } : null, at)
    },
    release: () => {
      const store = useDoc.getState()
      const passed = passedBy(homeLoopsOf(store.doc).find((one) => one.id === loopId))
      if (landsOn === null || !store.updateHomeLoop(loopId, end === 'home' ? { home: landsOn } : { end: landsOn })) {
        if (goesBack) useUI.getState().toast(goesBack)
        return 'cancel'
      }
      const doc = getDoc()
      const still = new Set(passedBy(homeLoopsOf(doc).find((one) => one.id === loopId)))
      const left = passed.filter((id) => !still.has(id))
      if (left.length > 0) useUI.getState().toast(loopPassesNoLongerSays(left.map((id) => doc.nodes[id]?.label ?? '')))
      return 'commit'
    },
    done: () => useVisuals.setState({ homeLoopDraft: null }),
  })
}
