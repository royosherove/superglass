import type { ThreeEvent } from '@react-three/fiber'
import { isCompassSide } from '../../geometry/outline'
import { getRoutes, ROUTE_METRICS } from '../../geometry/routing'
import { edgeAttachY, snap } from '../../model/geometry'
import type { ArchDocument, EdgeEnd, ID, NodeItem, Vec2, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isLayerInert, isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { routeWith } from '../../ui/connectors/handling/loops'
import { bridge, worldToScreen } from '../bridge'
import { endCarry, landCarried } from '../interaction/carry'
import { rayToPolyline } from '../interaction/pick'
import { nameRoom } from '../nodes/labelLayout'
import { hiddenOnStage } from '../stage/sheets/floorView'
import { attachmentPoint, endFor, sameEnd } from './attach'
import { nearestOnRay } from './axisMath'
import type { Ray3 } from './axisMath'
import { giveBackBesideEnd, movedEndSays, sameWaypoints, writeBends } from './bendRemoval'
import { beginHandleDrag } from './drag'
import type { DragInput } from './drag'
import { findSlide, pickDropHit } from './dropTarget'
import type { Landing } from './dropTarget'
import { useHandleState } from './handleStore'
import type { BendInHand } from './handleStore'
import { PLANE_BLIND_SINE } from './metrics'
import { pixelScale, planePoint, rayAt, snapStep } from './pointer'
import { sightLine } from './screenSpace'
import { layerResponds } from './targets'
import {
  allOnLine,
  insertIndexAt,
  isRise,
  legAxis,
  MAX_BEND_POINTS,
  nearestOnPath,
  pieceAt,
  placeOnPlan,
  planOf,
  pullOf,
  sameCorners,
  slideLeg,
  stationOf,
  waypointWorld,
  withWaypointInserted,
  withWaypointMoved,
  withWaypointRemoved,
} from './waypointMath'

export { removeBend, removeBendInHand } from './bendRemoval'

/**
 * What dragging each handle of a connector does: its two ends (move the end to another point of its shape, or
 * to another shape), its bend points (shape the route by hand) and the line itself (pulled where it is grabbed:
 * a bend point there, or on a right-angled connector the leg under the pointer slides).
 */


/** What is said where a person tries what cannot be done, once a press. */
export const HANDLING_SAYS = {
  noShape: 'An end needs a shape: it went back to where it was.',
  otherEnd: "The connector's other end is on that shape: this end went back to where it was. Press Reverse on its bar to turn it round.",
  rise: "This part rises between two layers. A connector bends on a layer's sheet.",
  edgeOn: 'This layer is seen edge-on. Tilt the view to bend its connectors.',
  full: `A connector holds ${MAX_BEND_POINTS} bend points at most.`,
  givenBack: 'Let go to remove it',
} as const

/* -------------------------------------------------------------------- ends */

/** Back within this many pixels of where its handle was picked up, an end is where it was. */
const HOME_PX = 2
/** An end put back this close to its old place on its shape (world units) is drawn where it was: no change. */
const SAME_SPOT = 0.5
/** A press further than this from the handle it takes hold of is not on it: the end then follows the pointer. */
const MAX_GRAB_PX = 24

/** Where one end of a connector's line is right now, as it is routed in the document as it stands. */
function lineEnd(edgeId: ID, end: 'source' | 'target'): Vec3 | null {
  const points = getRoutes(useDoc.getState().doc).get(edgeId)?.points
  if (!points || points.length < 2) return null
  return end === 'source' ? points[0] : points[points.length - 1]
}

/** True when a landing puts the end within a pixel or so of `point` (`scale`: world units per pixel there). */
function nearSpot(landing: Landing, point: Vec2, scale: number): boolean {
  if (landing.attachment.side === 'auto') return false
  const p = attachmentPoint(landing.node, landing.attachment.side, landing.attachment.offset)
  return Math.hypot(p.x - point.x, p.z - point.z) <= 1.5 * scale
}

/**
 * Drags one end of a connector (ARCHITECTURE.md 4.14). Over a shape it could attach to, the connector really
 * moves there, so the user sees the route they would get: over the shape's middle the end attaches
 * automatically, anywhere else on it the end goes to the outline beside the pointer and stays there, and a dot
 * of the shape takes it (Mod turns off the snap to the middle of a side, and the dots' hold). The shape shows
 * its four dots meanwhile, the one that has hold of the end larger (`landCarried`).
 * That shape may be another one or the one the end is already on, never the one at the connector's other end.
 * Elsewhere the document keeps the connector as it was, and the stage draws it to the pointer instead: one
 * line, the connector itself in its own routing, and nothing of the line it was (`drawnRoutes`, carried.ts).
 * Releasing over a shape keeps the move (one undo step); releasing anywhere else, or Escape, leaves the
 * connector exactly as it was, and a toast says why it went back: it was let go on no shape, or on the shape
 * that has its other end. Where the move leaves a right-angled line looping back on itself round the bend
 * points that stayed behind, or running out to one of them and back however far apart the two tracks are (a
 * moved end takes the short way), those go with it, in the same undo step (rule D), and a toast
 * says how many.
 * They are away while the end is held there, so that what is held is what lands, and back when it moves on.
 *
 * It is the handle that is put somewhere, wherever on it the pointer took hold. A small move along the side the
 * end is on moves it that far along that side, in both views and also on the sides at the back of a shape in
 * the 3D view; put down where it was picked up, the end has not moved and there is nothing to undo.
 *
 * A shape with its name written underneath has its south side's connectors start below the name, and that is
 * where the handle of such an end is. So the name counts as the south side of its shape: the end is moved
 * along below the name, with its handle on the end of the line (`landingUnderName` in dropTarget.ts).
 *
 * Returns true when it took the press. The interaction module also calls this, for a press on the end of a
 * connector that is not selected yet: the drag does not need the connector's handles to be on screen.
 */
export function startEndDrag(e: ThreeEvent<PointerEvent>, edgeId: ID, end: 'source' | 'target'): boolean {
  const doc = useDoc.getState().doc
  const edge = doc.edges[edgeId]
  const route = getRoutes(doc).get(edgeId)
  if (!edge || !route || route.points.length < 2) return false
  // The end it started from, whole: an end is changed field by field (its shape, its side, its place along the
  // side) and whatever else an end holds stays, so one that passes over another shape and comes back to its own
  // has all it had.
  const original: EdgeEnd = { ...edge[end], offset: edge[end].offset }
  /** The bend points it started with: those a place of the end gives back are back when the end moves on. */
  const bends = copyOf(edge.waypoints ?? [])
  /** The line as it was before the drag: where it turned back on itself then, it may now (rule D). */
  const was = { points: route.points, bends }
  const otherId = edge[end === 'source' ? 'target' : 'source'].nodeId
  const pickedUpAt = end === 'source' ? route.points[0] : route.points[route.points.length - 1]
  const own = doc.nodes[original.nodeId]

  // Zones are backdrops: a drop inside one is a drop on empty space (they are connected with the Connect tool),
  // which is also how dragging a new connector from a connection dot treats them. Shapes on a layer that does
  // not react (hidden, locked, out of focus, ghosted by the dive) and shapes that "show only" has taken off the
  // stage are not there at all: the end goes through them to whatever is behind, so it can be dropped on the
  // layer the camera has dived to.
  const accepts = (d: ArchDocument, n: NodeItem) =>
    n.kind !== 'zone' && layerResponds(d, isLayerInert, n.layerId) && isNodeShown(n.id)

  // The handle is taken hold of anywhere within its reach, and it is the handle that is put somewhere: the
  // pointer keeps its place on it, so the end does not jump to the pointer when the drag starts.
  const handle = worldToScreen(pickedUpAt)
  const off = handle && !handle.behind ? { x: handle.x - e.clientX, y: handle.y - e.clientY } : { x: 0, y: 0 }
  const grab = Math.hypot(off.x, off.y) <= MAX_GRAB_PX ? off : { x: 0, y: 0 }
  const home = { x: e.clientX + grab.x, y: e.clientY + grab.y }

  // The place the end has on its shape, on the layer plane: put back there it has not moved.
  const spot: Vec2 =
    own && isCompassSide(original.side) && typeof original.offset === 'number'
      ? attachmentPoint(own, original.side, original.offset)
      : pickedUpAt
  const sameSpot = (found: Landing): boolean => {
    if (found.node.id !== original.nodeId) return false
    // An automatic end put on the place the route already gives it (a slip of a few pixels into its own shape)
    // stays automatic: nothing would move on screen, and it would be pinned to that side from then on.
    if (original.side === 'auto' && found.attachment.side !== 'auto') {
      const p = attachmentPoint(found.node, found.attachment.side, found.attachment.offset)
      return Math.hypot(p.x - pickedUpAt.x, p.z - pickedUpAt.z) <= HOME_PX * pixelScale(pickedUpAt)
    }
    if (found.attachment.side !== original.side) return false
    if (found.attachment.side === 'auto') return true
    const p = attachmentPoint(found.node, found.attachment.side, found.attachment.offset)
    return Math.hypot(p.x - spot.x, p.z - spot.z) <= SAME_SPOT
  }

  // An end on a wall at the back of its shape is seen through the shape (the 3D view), where the pointer is on
  // another part of the shape altogether. Along the line it runs on, such an end goes back and forth on its own
  // wall (`findSlide`); `wall` is the side that wall belongs to, null for an end in plain view.
  const homeRay = rayAt(home.x, home.y)
  const behind =
    own && homeRay && original.nodeId !== otherId && accepts(doc, own)
      ? findSlide(doc, homeRay, own, pickedUpAt.y, { snap: false, scaleAt: pixelScale })
      : null
  const wall =
    behind && behind.attachment.side !== 'auto' && nearSpot(behind, pickedUpAt, pixelScale(pickedUpAt))
      ? behind.attachment.side
      : null

  /** Where the end would attach if it were let go now; null where that changes nothing. */
  let landing: EdgeEnd | null = null
  /**
   * Why the end would go back if it were let go now: over no shape it can attach to, or on the shape that has
   * the connector's other end. Null where it would land, and back where it was picked up.
   */
  let goesBack: 'noShape' | 'otherEnd' | null = null
  /** How many bend points the place the end is held at has given back (rule D). */
  let given = 0

  return beginHandleDrag(e, {
    handleId: `end:${end}`,
    gesture: 'move',
    cursor: 'grabbing',
    update: (input) => {
      const x = input.clientX + grab.x
      const y = input.clientY + grab.y
      const ray = rayAt(x, y)
      if (!ray) return
      const now = useDoc.getState().doc
      const accept = (n: NodeItem) => accepts(now, n)
      let found: Landing | null = null
      // Back where it was picked up, the end is where it was: nobody puts a handle down on the very same pixel.
      const back = Math.hypot(x - home.x, y - home.y) <= HOME_PX
      if (back) {
        endCarry()
      } else {
        const how = { snap: !input.mod, scaleAt: pixelScale }
        const mine = wall ? now.nodes[original.nodeId] : undefined
        // Its own wall at the back, unless another shape stands in front of it where the pointer is: that one
        // is what is pointed at.
        let slid: Landing | null = null
        if (mine && wall && (pickDropHit(now, ray, accept)?.node.id ?? mine.id) === mine.id) {
          const along = findSlide(now, ray, mine, pickedUpAt.y, { ...how, current: { nodeId: mine.id, side: wall } })
          if (along?.attachment.side === wall) slid = along
        }
        found = landCarried(now, ray, { x, y }, { accept, otherId, current: landing ?? original, ...how }, slid)
      }
      landing = found && !sameSpot(found) ? endFor(found.node, found.attachment) : null
      goesBack = back || found ? null : pickDropHit(now, ray, accept)?.node.id === otherId ? 'otherEnd' : 'noShape'
      const attach = landing ?? original
      // The connector as it will be if the end is let go now: its end there, without the bend points beside it
      // that would make the line loop back on itself (rule D).
      writeBends(edgeId, bends)
      useDoc.getState().updateEdge(edgeId, end === 'source' ? { source: attach } : { target: attach })
      given = landing && !sameEnd(landing, original) ? giveBackBesideEnd(edgeId, end, was) : 0

      // On an edge the end's handle shows exactly where it will attach, whatever lane the route takes meanwhile.
      const onEdge =
        found && found.attachment.side !== 'auto'
          ? attachmentPoint(found.node, found.attachment.side, found.attachment.offset)
          : null
      // Except under a name: on the south side of a shape with its name underneath the line ends below the
      // name, so that is where its handle goes. The connector has just been routed to where it would attach
      // (or, put back where it was, as it was), so the end of its route is that place.
      const below =
        found && onEdge && found.attachment.side === 's' && nameRoom(found.node, ROUTE_METRICS.captionClear)
          ? lineEnd(edgeId, end)
          : null
      // The handle is under the pointer wherever the pointer goes: on the sheet the end was picked up from, and
      // where that sheet is seen edge-on, beside the place it was picked up at.
      const onSheet = planePoint(x, y, pickedUpAt.y)
      useHandleState.setState({
        endPreview: {
          edgeId,
          end,
          point: back ? null : (onSheet ?? nearestOnRay(ray, pickedUpAt)),
          onSheet: onSheet !== null,
          nodeId: found ? found.node.id : null,
          side: found ? found.attachment.side : null,
          anchor: below ?? (found && onEdge ? { x: onEdge.x, y: edgeAttachY(now, found.node), z: onEdge.z } : null),
        },
      })
    },
    // Back where it started is no change: nothing to undo. Let go where it cannot land, the end goes back, and says why.
    release: () => {
      if (landing && !sameEnd(landing, original)) {
        // The bend points beside the end stayed behind when it moved: those that would make the line loop back
        // on itself were given back as the end came here, in this drag's own undo step; one toast says how many.
        if (given > 0) useUI.getState().toast(movedEndSays(given))
        return 'commit'
      }
      if (goesBack) useUI.getState().toast(HANDLING_SAYS[goesBack])
      return 'cancel'
    },
    done: () => {
      useHandleState.setState({ endPreview: null })
      endCarry()
    },
  })
}

/* ------------------------------------------------------------------- bends */

/** Within this many pixels of the line the connector would take without them, what a drag is placing is given back. */
const GIVE_BACK_PX = 6

function copyOf(waypoints: readonly Vec2[]): Vec2[] {
  return waypoints.map((w) => ({ x: w.x, z: w.z }))
}


/** What a drag places for where the pointer is: the connector's bend points, and which of them are the drag's. */
interface Placed {
  waypoints: Vec2[]
  /** Where in `waypoints` the points this drag wrote or moved are, in the order the route runs. */
  mine: number[]
}

/**
 * The place of what a drag placed that the pointer has hold of: a bend point itself; of a slid leg the place on
 * it nearest the pointer, and not its first corner (the run that holds the rise between two layers lies on two
 * sheets, one each side of the rise's foot, and its first corner may stand on the other one than the pointer).
 */
function placeInHand(placed: Placed, pointer: Vec2): Vec2 | undefined {
  const a = placed.waypoints[placed.mine[0]]
  const b = placed.waypoints[placed.mine[1]]
  if (!a || !b) return a
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  const t = length2 > 0 ? Math.max(0, Math.min(1, ((pointer.x - a.x) * dx + (pointer.z - a.z) * dz) / length2)) : 0
  return { x: a.x + dx * t, z: a.z + dz * t }
}

interface BendDrag {
  handleId: string
  /** The bend points the connector has "without them": every one but those the drag places. */
  rest: Vec2[]
  /** Null where the pointer's place gives nothing to write. */
  place: (point: Vec2) => Placed | null
  /** A press that never travels: a click on the handle. */
  tap?: () => void
}

/**
 * Drags what `drag.place` places (a bend point, or the two corners of a slid leg), following the pointer on the
 * sheet the handle was on, on the grid (Mod changes the step).
 *
 * What would lie on the line anyway is given back (rule B). While the pointer's own place, before the grid
 * step, puts every point the drag is placing within 6 px of the route the connector would take without them,
 * they are not written and the grid is not applied: the connector is drawn as it will be, a hollow handle
 * stands under the pointer and says "Let go to remove it". Mod held: no magnet. "Without them" is asked of the
 * document's own router. And when the drag ends, each bend point it wrote or moved whose removal leaves every
 * corner of the route where it is, is not kept. One it did not touch is never removed here. Where the grid step
 * itself puts all the drag is placing on the line (beyond the magnet's reach, within half a step), the same
 * hollow handle and text say so before the drag ends: letting go never takes away what looked kept.
 *
 * The bend point the drag leaves is in hand afterwards (the first of a slid leg's two corners). Ended where it
 * began, the document is as it was and there is nothing to undo.
 */
function dragBend(e: ThreeEvent<PointerEvent>, edgeId: ID, handleAt: Vec3, drag: BendDrag): boolean {
  const original = useDoc.getState().doc.edges[edgeId]?.waypoints
  const squared = useDoc.getState().doc.edges[edgeId]?.routing === 'orthogonal'
  const down = planePoint(e.clientX, e.clientY, handleAt.y)
  const grab = down ? { x: handleAt.x - down.x, z: handleAt.z - down.z } : { x: 0, z: 0 }
  /**
   * The sheet the dragged thing is on, where the pointer has hold of it: read again at each move, since the
   * rise moves as the route grows.
   */
  let level = handleAt.y
  /** The line the connector would take without what the drag places: asked once, at the first move. */
  let bare: readonly Vec3[] | null = null
  /** The corners of that line, as the router gives them. */
  let bareCorners: readonly Vec3[] = []
  let mine: number[] = []
  let after: BendInHand | null = null

  /**
   * Puts what the drag places where the pointer is on the sheet at height `on`. Answers the sheet the thing in
   * hand then lies on, at the pointer's own place on it; null where nothing was placed there (given back to
   * the line, or no place to put it).
   */
  const put = (input: DragInput, on: number): number | null => {
    const p = planePoint(input.clientX, input.clientY, on)
    if (!p) return null
    const raw = { x: p.x + grab.x, z: p.z + grab.z }
    if (!bare) {
      const route = routeWith(useDoc.getState().doc, edgeId, drag.rest)
      bare = route ? (route.samples.length >= 2 ? route.samples : route.points) : []
      bareCorners = route ? route.points : []
    }
    const line = bare
    // A right-angled line is asked at its corners as the router gives them, not as it is drawn: the drawn line
    // rounds each corner (`ROUTE_METRICS.cornerRadius`), so a corner of the plan lies 5 units off it, and a slid
    // leg places two corners. Asked of the drawn line, a leg at its very own place was on the line only where
    // 6 px is more than that: never at the zoom a small drawing opens with.
    const asked = squared && bareCorners.length >= 2 ? bareCorners : line
    /** Not written: the connector is drawn as it will be, and the hollow handle says what letting go does. */
    const giveBack = (): null => {
      mine = []
      writeBends(edgeId, drag.rest)
      useHandleState.setState({ givenBack: nearestOnPath(line, { x: raw.x, y: on, z: raw.z }) })
      return null
    }
    const free = input.mod ? null : drag.place(raw)
    const reach = GIVE_BACK_PX * pixelScale({ x: raw.x, y: on, z: raw.z })
    // What the drag is placing: its points, and of a slid leg the middle of the leg too. Its two corners run
    // along its neighbours, which the line keeps anyway where it is a U: the leg itself must lie on the line.
    const placing = free ? free.mine.map((i) => free.waypoints[i]) : []
    if (placing.length === 2) placing.push({ x: (placing[0].x + placing[1].x) / 2, z: (placing[0].z + placing[1].z) / 2 })
    if (free && allOnLine(asked, placing, reach)) return giveBack()
    const step = snapStep(input.mod)
    const placed = drag.place({ x: snap(raw.x, step), z: snap(raw.z, step) })
    if (!placed) return null
    mine = placed.mine
    writeBends(edgeId, placed.waypoints)
    const route = getRoutes(useDoc.getState().doc).get(edgeId)
    // Beyond the magnet's reach the grid step may still put it on the line: what leaves every corner of the
    // route where it is would go at letting go (the tidy end), so it is given back now, and says so.
    if (route && bareCorners.length >= 2 && sameCorners(route.points, bareCorners)) return giveBack()
    if (useHandleState.getState().givenBack) useHandleState.setState({ givenBack: null })
    const held = placeInHand(placed, raw)
    return route && held ? waypointWorld(route.points, held, on).y : null
  }

  return beginHandleDrag(e, {
    handleId: drag.handleId,
    gesture: 'move',
    cursor: 'move',
    tap: drag.tap,
    update: (input) => {
      const next = put(input, level)
      if (next === null || next === level) return
      // The place in hand has passed to the other sheet (the rise moved past it as the route grew). The drag
      // follows it there, unless on that sheet the pointer would only send it back: seen at a slant the same
      // pointer is over another place of each sheet. Then the drag stays on the sheet it is on.
      if (put(input, next) === next) level = next
      else put(input, level)
    },
    release: () => {
      const doc = useDoc.getState().doc
      let now = copyOf(doc.edges[edgeId]?.waypoints ?? [])
      const route = getRoutes(doc).get(edgeId)
      if (route && mine.length > 0) {
        // What the drag wrote and the line does not need: all of it at once, then one at a time.
        const keeps = (fewer: Vec2[]): boolean => {
          const then = routeWith(doc, edgeId, fewer)
          return !!then && sameCorners(route.points, then.points)
        }
        const none = now.filter((_, i) => !mine.includes(i))
        if (keeps(none)) {
          now = none
          mine = []
        } else {
          for (const index of [...mine].sort((a, b) => b - a)) {
            const fewer = now.filter((_, i) => i !== index)
            if (!keeps(fewer)) continue
            now = fewer
            mine = mine.filter((i) => i !== index).map((i) => (i > index ? i - 1 : i))
          }
        }
        writeBends(edgeId, now)
      }
      after = mine.length > 0 ? { edgeId, index: mine[0] } : null
      return sameWaypoints(original, now) ? 'cancel' : 'commit'
    },
    done: () => {
      const edge = useDoc.getState().doc.edges[edgeId]
      const there = after && edge?.waypoints && after.index < edge.waypoints.length ? after : null
      useHandleState.setState({ givenBack: null, inHand: there })
    },
  })
}

/** A press that does nothing but say, once it travels, why nothing can be done there. It writes nothing. */
function sayOnDrag(e: ThreeEvent<PointerEvent>, sentence: string): boolean {
  let said = false
  return beginHandleDrag(e, {
    handleId: 'line',
    gesture: 'move',
    cursor: 'not-allowed',
    update: () => {
      if (said) return
      said = true
      useUI.getState().toast(sentence)
    },
    release: () => 'cancel',
  })
}

/** What a pull on a connector's line would do where the pointer is. */
export interface PullAt {
  /**
   * 'slide': the leg under the pointer slides square to itself (a right-angled connector). 'bend': one bend
   * point where it is grabbed. 'none': nothing can be pulled there, and `why` says what stands in the way.
   */
  kind: 'slide' | 'bend' | 'none'
  why?: 'rise' | 'edgeOn' | 'short' | 'full'
  /** For a slide: the axis the leg runs along on the plan ('x': a level leg, 'z': an upright one). */
  axis?: 'x' | 'z'
  /** The place on the line under the pointer, in space: its height is the sheet the drag runs on. */
  at: Vec3
  /** For a slide: the leg of the plan. */
  leg: number
  /** How far along the route, on the plan, that place lies. */
  station: number
}

/**
 * What a pull would do to a connector where a pointer ray meets its line (item 2 of the handling brief). The
 * leg under the pointer is found with the ray, on the route in space; the height of the line there is then the
 * sheet the drag runs on. Null when the connector has no route, or lies under a solid sheet there.
 */
export function pullAt(doc: ArchDocument, edgeId: ID, ray: Ray3): PullAt | null {
  const edge = doc.edges[edgeId]
  const route = getRoutes(doc).get(edgeId)
  if (!edge || !route || route.points.length < 2) return null
  const squared = edge.routing === 'orthogonal'
  const line = !squared && route.samples.length >= 2 ? route.samples : route.points
  const approach = rayToPolyline(ray, line)
  if (!approach) return null
  const at = approach.point
  // What a solid sheet hides takes no press.
  if (hiddenOnStage(at, doc)) return null
  const count = edge.waypoints?.length ?? 0
  const here = { x: at.x, z: at.z }
  const camera = bridge.root?.camera
  const edgeOn = !!camera && Math.abs(sightLine(camera, at).y) <= PLANE_BLIND_SINE

  if (!squared) {
    const station = stationOf(route.points, here)
    if (edgeOn) return { kind: 'none', why: 'edgeOn', at, leg: 0, station }
    return count >= MAX_BEND_POINTS ? { kind: 'none', why: 'full', at, leg: 0, station } : { kind: 'bend', at, leg: 0, station }
  }

  const plan = planOf(route.points)
  const place = placeOnPlan(plan, here)
  if (!place) return null
  const { leg, station } = place
  if (isRise(route.points, pieceAt(route.points, at))) return { kind: 'none', why: 'rise', at, leg, station }
  const what = pullOf(plan, leg)
  if (what === 'none') return { kind: 'none', why: 'short', at, leg, station }
  if (edgeOn) return { kind: 'none', why: 'edgeOn', at, leg, station }
  if (what === 'bend') {
    return count >= MAX_BEND_POINTS ? { kind: 'none', why: 'full', at, leg, station } : { kind: 'bend', at, leg, station }
  }
  const slid = slideLeg(route.points, edge.waypoints, leg, here)
  if (!slid || slid.waypoints.length > MAX_BEND_POINTS) return { kind: 'none', why: 'full', at, leg, station }
  return { kind: 'slide', axis: legAxis(plan.corners[leg], plan.corners[leg + 1]) ?? undefined, at, leg, station }
}

/** The cursor that says beforehand what a pull would do: null where the connector keeps the cursor it has. */
export function pullCursor(pull: PullAt | null, flat: boolean): string | null {
  if (!pull || pull.kind === 'none') return null
  if (pull.kind === 'bend' || !flat) return 'move'
  return pull.axis === 'x' ? 'ns-resize' : 'ew-resize'
}

/**
 * A press on a connector's line, beyond its ends and off its label: once it travels it pulls the line (item 2).
 * A straight or a curved connector takes one bend point where it was grabbed, which follows the pointer on its
 * sheet; on a right-angled connector the leg under the pointer slides square to itself and is stored as its
 * two corners (rule A). A press that does not travel changes nothing: it is a click.
 *
 * Where nothing can be pulled and a sentence says why (the part that rises between two layers, a sheet seen
 * edge-on, a connector that holds 200 bend points), the press is taken all the same and says so once it
 * travels. Returns true when it took the press; false where the press is the caller's to hold (a first or last
 * leg too short to slide, a connector with no route).
 */
export function startLinePull(e: ThreeEvent<PointerEvent>, edgeId: ID): boolean {
  // Option + drag is the camera's in the 3D view, wherever it starts: also on the faint dot of a leg.
  if (e.altKey && useUI.getState().viewMode === '3d') return false
  const ray = rayAt(e.clientX, e.clientY)
  const doc = useDoc.getState().doc
  const pull = ray ? pullAt(doc, edgeId, ray) : null
  if (!pull) return false
  if (pull.kind === 'none') {
    return pull.why && pull.why !== 'short' ? sayOnDrag(e, HANDLING_SAYS[pull.why]) : false
  }
  const edge = doc.edges[edgeId]
  const route = getRoutes(doc).get(edgeId)
  if (!edge || !route) return false
  const before = edge.waypoints
  const points = route.points

  if (pull.kind === 'slide') {
    const { leg } = pull
    const start = slideLeg(points, before, leg, { x: pull.at.x, z: pull.at.z })
    if (!start) return false
    return dragBend(e, edgeId, pull.at, {
      handleId: `waypoint:${start.first}`,
      rest: start.rest,
      place: (point) => {
        const slid = slideLeg(points, before, leg, point)
        return slid ? { waypoints: slid.waypoints, mine: [slid.first, slid.first + 1] } : null
      },
    })
  }

  const index = insertIndexAt(points, before, pull.station)
  return dragBend(e, edgeId, pull.at, {
    handleId: `waypoint:${index}`,
    rest: copyOf(before ?? []),
    place: (point) => ({ waypoints: withWaypointInserted(before, index, point), mine: [index] }),
  })
}

/** Dragging an existing bend point moves it; a click on it takes it in hand. */
export function startBendMove(e: ThreeEvent<PointerEvent>, edgeId: ID, index: number, handleAt: Vec3): void {
  const edge = useDoc.getState().doc.edges[edgeId]
  if (!edge?.waypoints || index >= edge.waypoints.length) return
  const before = edge.waypoints
  dragBend(e, edgeId, handleAt, {
    handleId: `waypoint:${index}`,
    rest: withWaypointRemoved(before, index),
    place: (point) => ({ waypoints: withWaypointMoved(before, index, point), mine: [index] }),
    tap: () => {
      const now = useDoc.getState().doc.edges[edgeId]?.waypoints
      if (now && index < now.length) useHandleState.setState({ inHand: { edgeId, index } })
    },
  })
}
