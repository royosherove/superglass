import type { ThreeEvent } from '@react-three/fiber'
import { artworkFor } from '../../art'
import { KINDS } from '../../model/defaults'
import { footprintUnion, nodeTopY } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import { drawnInHand } from '../../model/phases'
import type { ArchDocument, ID, NodeItem, Selection, Vec2, Vec3 } from '../../model/types'
import { sizedByHandles } from '../../solid/solid'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { screenToVertical, worldToScreen } from '../bridge'
import { barStopsOf } from '../interaction/gestures/barStops'
import { acrossFrom, landAcross, stepAcross } from '../layerAcross/across'
import type { Across } from '../layerAcross/across'
import { shapesMoved } from '../shapesMoved'
import { closestOnAxis, heightsFromDrag, liftTravel, snappedTravel } from './axisMath'
import { releaseBesideMoved, sameWaypoints } from './bendRemoval'
import { copiesOnOriginals } from './copiesOnOriginals'
import { beginHandleDrag } from './drag'
import type { DragInput, DragOutcome } from './drag'
import { FRAME, useHandleState } from './handleStore'
import { apartRefusedAtHandle, moveStartsIn, movesFromPhaseOn, placeRefusedAtHandle, ridersOf, settleDragged, settleSized, sizedApart, sizesFromPhaseOn } from './laterShape'
import type { SizedPart } from './laterShape'
import { layResizedTogether } from './layResized'
import { planePoint, rayAt, snapStep } from './pointer'
import { keepsAspect, pictureAspect, resizeHandlePoint, resizeNode, resizeTogether } from './resizeMath'
import type { ResizeHandle } from './resizeMath'
import { pointerAngle, ROTATE_SNAP_DEGREES, rotationFromDrag } from './rotateMath'
import { cursorForScreenDirection } from './screenSpace'

/**
 * What dragging each handle of a shape does. Each `start…` is called from the handle's pointer-down: it notes
 * how things are at that moment and hands `beginHandleDrag` an `update` that recomputes the shape from that
 * starting point for wherever the pointer is now (never from the previous step, so nothing drifts and Escape
 * restores exactly).
 */

/** Far beyond any diagram: a pointer near the horizon must not stretch a shape to the next county. */
const MAX_REACH = 20000
/** Pixels around a shape's centre within which the rotate angle is too twitchy to follow. */
const ROTATE_DEAD_ZONE = 6

function tidy(value: number): number {
  return Math.round(value * 100) / 100 + 0
}

/**
 * The resize cursor that matches how a world axis runs on screen at a point: what a handle that moves along
 * that axis shows under a resting pointer, and what its drag is started with.
 */
export function axisCursor(at: Vec3, axis: Vec3): string {
  const a = worldToScreen(at)
  const b = worldToScreen({ x: at.x + axis.x * 40, y: at.y + axis.y * 40, z: at.z + axis.z * 40 })
  return a && b ? cursorForScreenDirection(b.x - a.x, b.y - a.y) : 'move'
}

/* ------------------------------------------------------------------ resize */

/** The release of a pull that sized those shapes: what counted from the phase in hand on leaves the file as a file is read (`settleSized`), in the step of Undo of the pull. */
function releaseSized(parts: readonly SizedPart[]): DragOutcome {
  settleSized(parts)
  return 'commit'
}

/**
 * Sizes the shape from the side or the corner in hand. With a later phase shown the pull starts from the shape
 * as the stage draws it and counts from that phase on (`sizesFromPhaseOn`): earlier phases keep the shape as it was.
 */
export function startResize(e: ThreeEvent<PointerEvent>, nodeId: ID, handle: ResizeHandle, cursor: string): void {
  if (apartRefusedAtHandle(e, `resize:${handle.id}`, 'resize', cursor)) return
  const fromPhaseOn = sizesFromPhaseOn([nodeId])
  const doc = moveStartsIn(fromPhaseOn)
  const start = doc.nodes[nodeId]
  if (!start) return
  // Handles sit on the top face, so that is the plane the pointer is followed on.
  const planeY = nodeTopY(doc, start)
  const from = resizeHandlePoint(start, handle)
  const down = planePoint(e.clientX, e.clientY, planeY)
  // Keep the spot that was grabbed under the pointer, rather than jumping the handle's centre to it.
  const grab = down ? { x: from.x - down.x, z: from.z - down.z } : { x: 0, z: 0 }
  const min = KINDS[start.kind].minSize
  // Artwork is held to the proportions of its picture, not to its own rounded size (see `pictureAspect`).
  const aspect = pictureAspect(start.size, start.kind === 'art' ? artworkFor(start) : null)

  beginHandleDrag(e, {
    handleId: `resize:${handle.id}`,
    gesture: 'resize',
    cursor,
    update: (input) => {
      const p = planePoint(input.clientX, input.clientY, planeY)
      if (!p || Math.hypot(p.x - start.position.x, p.z - start.position.z) > MAX_REACH) return
      const next = resizeNode(start, handle, { x: p.x + grab.x, z: p.z + grab.z }, {
        min,
        grid: snapStep(input.mod),
        // Shift keeps the proportions of an ordinary shape, and frees those of a picture and of artwork.
        keepAspect: keepsAspect(start.kind, input.shift),
        aspect,
        fromCentre: input.alt,
      })
      const size = sizedByHandles(start, { width: next.width, depth: next.depth }, input.shift, doc.files)
      useDoc.getState().apply(
        (d) => {
          const node = d.nodes[nodeId]
          if (!node) return
          Object.assign(node.position, next.position)
          Object.assign(node.size, size)
        },
        { fromPhaseOn },
      )
    },
    release: () => releaseSized([{ ids: [nodeId], fromPhaseOn }]),
  })
}

/* ------------------------------------------------------------------ rotate */

/** Turns the shape about its middle where the stage draws it. A turn is the shape's in every phase. */
export function startRotate(e: ThreeEvent<PointerEvent>, nodeId: ID, cursor: string): void {
  const doc = moveStartsIn(true)
  const start = doc.nodes[nodeId]
  if (!start) return
  const planeY = nodeTopY(doc, start)
  const centre = start.position
  const down = planePoint(e.clientX, e.clientY, planeY)
  const grabAngle = down ? pointerAngle(centre, down) : start.rotation
  const centreOnScreen = worldToScreen({ x: centre.x, y: planeY, z: centre.z })

  beginHandleDrag(e, {
    handleId: 'rotate',
    gesture: 'rotate',
    cursor,
    update: (input) => {
      if (
        centreOnScreen &&
        Math.hypot(input.clientX - centreOnScreen.x, input.clientY - centreOnScreen.y) < ROTATE_DEAD_ZONE
      ) {
        return
      }
      const p = planePoint(input.clientX, input.clientY, planeY)
      if (!p) return
      const rotation = rotationFromDrag(
        start.rotation,
        grabAngle,
        pointerAngle(centre, p),
        input.shift ? 0 : ROTATE_SNAP_DEGREES,
      )
      useDoc.getState().updateNode(nodeId, { rotation })
    },
  })
}

/* ---------------------------------------------------------- height and lift */

/** The shapes of a drag as that drawing has them at the press, those that still exist: every step is reckoned from them. */
function shapesAtPress(nodeIds: readonly ID[], doc: ArchDocument = useDoc.getState().doc): NodeItem[] {
  return nodeIds.map((id) => doc.nodes[id]).filter((n): n is NodeItem => !!n)
}

/**
 * Makes the shapes taller or shorter, together, from their heights at the press (axisMath.ts `heightsFromDrag`:
 * the first is the shape the handle stands at). `at` is where the handle stands: the pointer is followed along
 * the upright through it. The drag is a hand's: a bar of a Sankey among the shapes stands as tall as it is left,
 * and the record of its Sankey says so (geometry/sankeySettle.ts). With a later phase shown the heights at the
 * press are those that the stage draws, and the drag counts from that phase on but for a bar (`sizedApart`).
 */
export function startHeight(e: ThreeEvent<PointerEvent>, nodeIds: readonly ID[], at: Vec3, cursor: string): void {
  const starts = shapesAtPress(nodeIds, moveStartsIn(true))
  if (starts.length === 0) return
  const parts = sizedApart(starts.map((n) => n.id))
  const heights = starts.map((n) => n.size.height)
  const { x, z } = at
  const grabY = screenToVertical(e.clientX, e.clientY, x, z)
  if (grabY === null) return

  beginHandleDrag(e, {
    handleId: 'height',
    gesture: 'resize',
    cursor,
    update: (input) => {
      const y = screenToVertical(input.clientX, input.clientY, x, z)
      if (y === null || Math.abs(y - grabY) > MAX_REACH) return
      const next = heightsFromDrag(heights, y - grabY, snapStep(input.mod, 2))
      const to = new Map(starts.map((start, i) => [start.id, next[i]]))
      for (const { ids, fromPhaseOn } of parts) {
        useDoc.getState().apply(
          (d) => {
            for (const id of ids) {
              const [node, height] = [d.nodes[id], to.get(id)]
              if (node && height !== undefined) node.size.height = height
            }
          },
          { byHand: true, fromPhaseOn },
        )
      }
    },
    release: () => releaseSized(parts),
  })
}

/**
 * Makes the shapes larger or smaller together, by one factor, from a corner of the one frame round them
 * (resizeMath.ts `resizeTogether`). `corner` is the corner in hand: the corner across from it stays where it is,
 * and with Alt held the middle of the frame does. The pointer is followed on the sheet of their layer; no grid
 * holds it. The factor is how far along the line from the point that stays through the corner at the press the
 * pointer is now, so a pointer that leaves that line sideways does not resize.
 *
 * With a later phase shown the frame is round the shapes as the stage draws them and the pull counts from that
 * phase on (`sizesFromPhaseOn`). With a bar of a Sankey among them it is of every phase and starts from the
 * file: it then writes nothing where one of them stands elsewhere than the file has it, and says why.
 */
export function startGroupResize(e: ThreeEvent<PointerEvent>, nodeIds: readonly ID[], corner: ResizeHandle, cursor: string): void {
  if (apartRefusedAtHandle(e, `${FRAME}:${corner.id}`, 'resize', cursor)) return
  const fromPhaseOn = sizesFromPhaseOn(nodeIds)
  const doc = moveStartsIn(fromPhaseOn)
  const starts = shapesAtPress(nodeIds, doc)
  const box = footprintUnion(starts)
  if (!box || (!fromPhaseOn && placeRefusedAtHandle(e, nodeIds, 'resize', `${FRAME}:${corner.id}`, 'resize', cursor))) return
  const planeY = layerElevation(doc, starts[0].layerId)
  const from = { x: corner.x > 0 ? box.maxX : box.minX, z: corner.z > 0 ? box.maxZ : box.minZ }
  const across = { x: box.minX + box.maxX - from.x, z: box.minZ + box.maxZ - from.z }
  const middle = { x: (from.x + across.x) / 2, z: (from.z + across.z) / 2 }
  const down = planePoint(e.clientX, e.clientY, planeY)
  // Keep the spot that was grabbed under the pointer, rather than jumping the corner to it.
  const grab = down ? { x: from.x - down.x, z: from.z - down.z } : { x: 0, z: 0 }

  beginHandleDrag(e, {
    handleId: `${FRAME}:${corner.id}`,
    gesture: 'resize',
    cursor,
    update: (input) => {
      const p = planePoint(input.clientX, input.clientY, planeY)
      if (!p || Math.hypot(p.x - from.x, p.z - from.z) > MAX_REACH) return
      const stays = input.alt ? middle : across
      const reach = { x: from.x - stays.x, z: from.z - stays.z }
      const factor = ((p.x + grab.x - stays.x) * reach.x + (p.z + grab.z - stays.z) * reach.z) / (reach.x ** 2 + reach.z ** 2)
      const next = resizeTogether(starts, corner, factor, Object.values(doc.edges), input.alt)
      if (!next) return
      // Held at a larger factor than the pointer asks for: the first shape has reached its least size.
      useHandleState.setState({ atLeast: next.factor > factor })
      useDoc.getState().apply((d) => layResizedTogether(d, starts, next, doc.files), { fromPhaseOn })
    },
    release: () => releaseSized([{ ids: starts.map((n) => n.id), fromPhaseOn }]),
    done: () => useHandleState.setState({ atLeast: false }),
  })
}

/** Raises / lowers the shapes by their lift, together. `origin` is where the arrow stands. */
export function startLift(e: ThreeEvent<PointerEvent>, nodeIds: readonly ID[], origin: Vec3, cursor: string): void {
  const starts = shapesAtPress(nodeIds)
  if (starts.length === 0) return
  const lifts = starts.map((n) => n.lift)
  const grabY = screenToVertical(e.clientX, e.clientY, origin.x, origin.z)
  if (grabY === null) return

  beginHandleDrag(e, {
    handleId: 'lift',
    gesture: 'lift',
    cursor,
    update: (input) => {
      const y = screenToVertical(input.clientX, input.clientY, origin.x, origin.z)
      if (y === null || Math.abs(y - grabY) > MAX_REACH) return
      const travel = liftTravel(lifts, y - grabY, snapStep(input.mod, 2))
      useDoc.getState().apply((d) => {
        starts.forEach((start, i) => {
          const node = d.nodes[start.id]
          if (node) node.lift = tidy(lifts[i] + travel)
        })
      })
    },
  })
}

/* ------------------------------------------------- moving on the layer plane */

interface PlanMovers {
  /** Start positions of the shapes being moved. */
  base: Map<ID, Vec2>
  /** Start positions of the shapes that ride along inside zones among them. */
  passengers: Map<ID, Vec2>
  /** The shape whose position lands on the grid; the rest keep their offsets from it. */
  anchor: Vec2
  /**
   * Start of the hand-placed bends of every connector that runs between two of these shapes. Bends belong to the
   * pair: they travel with it when both ends make the same move, as they do when the shapes are dragged by hand
   * or moved with the arrow keys, and stay where they were put when only one end moves.
   */
  bends: Map<ID, Vec2[]>
  /** Whether the move counts from the phase in hand on (`movesFromPhaseOn`): asked once, as the movers are read. */
  fromPhaseOn: boolean
  /** How the move joins another layer of its floor (scene/layerAcross), by where its first shape stands; null where it never does. */
  across: Across | null
}

/** The shapes to move and where they start. With `carry` off, exactly these: nothing rides along. */
function planMovers(nodeIds: readonly ID[], carry = true): PlanMovers | null {
  const fromPhaseOn = movesFromPhaseOn(nodeIds)
  const doc = moveStartsIn(fromPhaseOn)
  const ids = nodeIds.filter((id) => doc.nodes[id])
  if (ids.length === 0) return null
  const positions = (list: readonly ID[]) => new Map(list.map((id) => [id, { ...doc.nodes[id].position }]))
  const riders = carry ? ridersOf(ids, fromPhaseOn) : []
  const moving = new Set([...ids, ...riders])
  const bends = new Map<ID, Vec2[]>()
  for (const edge of Object.values(doc.edges)) {
    if (edge.waypoints?.length && moving.has(edge.source.nodeId) && moving.has(edge.target.nodeId)) {
      bends.set(edge.id, edge.waypoints.map((w) => ({ ...w })))
    }
  }
  const file = useDoc.getState().doc
  // One bar of a Sankey keeps to its Sankey, as it does under a drag by the body.
  const across = barStopsOf(file, moving, () => {}) ? null : acrossFrom(file, [...moving], ids[0], fromPhaseOn)
  return { base: positions(ids), passengers: positions(riders), anchor: { ...doc.nodes[ids[0]].position }, bends, fromPhaseOn, across }
}

/**
 * What Option means on the gizmo, which is what it means when the shapes themselves are dragged (ARCHITECTURE.md
 * 4.4): a zone on its own moves without what is in it; anything else is duplicated and the copies are what
 * moves. Option may go down at any point of the drag: the drag then starts over as a copy, from where the
 * shapes were. Letting go of it does not take the copy back. A drag that is let go with every copy where its
 * original stands made nothing: it ends as one that was cancelled.
 */
function optionOnGizmo(nodeIds: readonly ID[]) {
  const first = useDoc.getState().doc.nodes[nodeIds[0]]
  const loneZone = nodeIds.length === 1 && first?.kind === 'zone'
  let movers = planMovers(nodeIds)
  /** Set once the drag has become a copy: the copies, and the selection to put back should it be cancelled. */
  let copy: { ids: ID[]; restore: Selection } | null = null

  return {
    ready: movers !== null,
    /** Whether the move counts from the phase in hand on: such a move is refused nowhere. */
    fromPhaseOn: movers?.fromPhaseOn ?? false,
    /** The shapes that move right now. Call at the start of every update, with whether Option is down. */
    movers(alt: boolean): PlanMovers | null {
      if (alt && !loneZone && !copy) {
        const store = useDoc.getState()
        store.cancel()
        store.begin()
        // Read again: cancelling put the shapes back where the drag found them.
        const doc = useDoc.getState().doc
        const ids = nodeIds.filter((id) => doc.nodes[id])
        const all = [...ids, ...ridersOf(ids, movesFromPhaseOn(ids))]
        const taken = new Set(all)
        const edges = drawnInHand(doc, Object.values(doc.edges).filter((e) => taken.has(e.source.nodeId) && taken.has(e.target.nodeId)), useDoc.getState().phaseForNew)
        const ui = useUI.getState()
        const made = store.insertFragment({ nodes: all.map((id) => doc.nodes[id]), edges }, { fallbackLayerId: ui.activeLayerId })
        copy = { ids: made.nodeIds, restore: { nodeIds: [...ui.selection.nodeIds], edgeIds: [...ui.selection.edgeIds] } }
        // The copies of the shapes that were selected take the selection; what rode along in a zone does not.
        ui.select({ nodeIds: made.nodeIds.slice(0, ids.length), edgeIds: [] })
        movers = planMovers(made.nodeIds, false)
      }
      return movers
    },
    /** Whether what is inside a zone goes with it: Option leaves it behind, for a zone on its own. */
    carry: (alt: boolean) => !(alt && loneZone),
    /** Whether the drag has become a copy. */
    copied: () => copy !== null,
    /** After the drag: a copy that was cancelled is gone, and the shapes it was made from are selected again. */
    done(): void {
      if (copy && !copy.ids.some((id) => useDoc.getState().doc.nodes[id])) useUI.getState().select(copy.restore)
    },
  }
}

/** Where what began at `start` stands after the step `by`: with no step at all where it began, to the last digit. */
function steppedFrom(start: Vec2, by: Vec2 | null): Vec2 {
  return by ? { x: tidy(start.x + by.x), z: tidy(start.z + by.z) } : { ...start }
}

/**
 * Puts every mover at its start plus `delta`: one step of a drag of shapes, whose routes move along where both
 * their shapes do. With `carry` off, zone contents go back to where they started. Bend points that stand where
 * the step puts them are left as they are, so that a step that moves nothing leaves the document the one it was.
 * With no `delta` nothing has moved: the pointer is back where the handle was pressed.
 *
 * The shapes are then on the layer of their floor whose sheet the first of them has come onto, as under a drag by
 * the body (scene/layerAcross). They are on the layer they began on with no `delta`, with `keepLayer` (the key
 * that turns snapping off), and where a zone moves without what stands in it.
 */
function applyPlanMove(movers: PlanMovers, delta: Vec2 | null, carry: boolean, keepLayer: boolean): void {
  // A move from the phase in hand on writes into the drawing of that phase, which is read there.
  const standing = movers.fromPhaseOn ? null : useDoc.getState().doc.edges
  /** The step of what stays behind while the rest moves. */
  const stays = delta && { x: 0, z: 0 }
  shapesMoved.step((d) => {
    const place = (starts: Map<ID, Vec2>, by: Vec2 | null) => {
      for (const [id, start] of starts) {
        const node = d.nodes[id]
        if (!node) continue
        const { x, z } = steppedFrom(start, by)
        node.position.x = x
        node.position.z = z
      }
    }
    place(movers.base, delta)
    place(movers.passengers, carry ? delta : stays)
    for (const [id, start] of movers.bends) {
      const edge = d.edges[id]
      if (!edge) continue
      // With a zone's contents left behind, only connectors between two of the shapes that do move take their bends.
      const together = carry || (movers.base.has(edge.source.nodeId) && movers.base.has(edge.target.nodeId))
      const bends = start.map((w) => steppedFrom(w, together ? delta : stays))
      if (!sameWaypoints(standing?.[id]?.waypoints ?? edge.waypoints, bends)) edge.waypoints = bends
    }
  }, movers.fromPhaseOn)
  // A write of its own, after the step: the routes are told that the step moved shapes and nothing else.
  if (movers.across) stepAcross(movers.across, !delta || keepLayer || !carry)
}

/** The pointer is back where the handle was pressed (`DragInput.back`): no snap is asked, and nothing has moved. */
function standAsBegun(option: ReturnType<typeof optionOnGizmo>, input: DragInput): void {
  const movers = option.movers(input.alt)
  if (movers) applyPlanMove(movers, null, option.carry(input.alt), input.mod)
}

/**
 * The release of a move by an arrow or by the square. A bend point beside a shape that moved alone is given back
 * where the line would loop, as after a drag of the shape: asked of the routes once the drag has ended. A move
 * from the phase in hand on then leaves the file as a file is read (`settleDragged`). Shapes that are let go on
 * another layer of their floor make that layer the one in hand, and that is said. A drag that is let go back
 * where the handle was pressed, or whose copies all stand on their originals, is cancelled instead: nothing is
 * given back, said or settled.
 */
function releasePlanMove(option: ReturnType<typeof optionOnGizmo>, input: DragInput): DragOutcome {
  shapesMoved.end()
  const movers = option.movers(false)
  if (input.back || (movers && option.copied() && copiesOnOriginals(movers.base, movers.fromPhaseOn))) return 'cancel'
  const outcome = releaseBesideMoved(movers, option.carry(input.alt))
  if (movers) settleDragged(movers.fromPhaseOn, movers.base)
  if (movers?.across) landAcross(movers.across, option.copied())
  return outcome
}

/** Moves the shapes along one axis of the layer plane only. `origin` is where the gizmo stands. */
export function startAxisMove(
  e: ThreeEvent<PointerEvent>,
  nodeIds: readonly ID[],
  origin: Vec3,
  axis: 'x' | 'z',
  cursor: string,
): void {
  if (apartRefusedAtHandle(e, `axis:${axis}`, 'move', cursor)) return
  const option = optionOnGizmo(nodeIds)
  const direction: Vec3 = axis === 'x' ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 }
  const downRay = rayAt(e.clientX, e.clientY)
  const grab = downRay ? closestOnAxis(downRay, origin, direction) : null
  if (!option.ready || (!option.fromPhaseOn && placeRefusedAtHandle(e, nodeIds, 'move', `axis:${axis}`, 'move', cursor)) || grab === null) return

  beginHandleDrag(e, {
    handleId: `axis:${axis}`,
    gesture: 'move',
    cursor,
    update: (input) => {
      if (input.back) return standAsBegun(option, input)
      const ray = rayAt(input.clientX, input.clientY)
      const along = ray ? closestOnAxis(ray, origin, direction) : null
      if (along === null) return
      const movers = option.movers(input.alt)
      if (!movers) return
      const travel = snappedTravel(movers.anchor[axis], along - grab, snapStep(input.mod))
      applyPlanMove(movers, axis === 'x' ? { x: travel, z: 0 } : { x: 0, z: travel }, option.carry(input.alt), input.mod)
    },
    ending: shapesMoved.end,
    release: (input) => releasePlanMove(option, input),
    done: option.done,
  })
}

/** Moves the shapes freely on their layer plane (the square between the X and Z arrows). */
export function startPlaneMove(e: ThreeEvent<PointerEvent>, nodeIds: readonly ID[], origin: Vec3): void {
  if (apartRefusedAtHandle(e, 'axis:plane', 'move', 'move')) return
  const option = optionOnGizmo(nodeIds)
  const down = planePoint(e.clientX, e.clientY, origin.y)
  if (!option.ready || (!option.fromPhaseOn && placeRefusedAtHandle(e, nodeIds, 'move', 'axis:plane', 'move', 'move')) || !down) return

  beginHandleDrag(e, {
    handleId: 'axis:plane',
    gesture: 'move',
    cursor: 'move',
    update: (input) => {
      if (input.back) return standAsBegun(option, input)
      const p = planePoint(input.clientX, input.clientY, origin.y)
      if (!p || Math.hypot(p.x - down.x, p.z - down.z) > MAX_REACH) return
      const movers = option.movers(input.alt)
      if (!movers) return
      const raw = { x: p.x - down.x, z: p.z - down.z }
      // Shift keeps to the axis moved along more; the other must not budge, not even onto the grid.
      const lockX = input.shift && Math.abs(raw.x) < Math.abs(raw.z)
      const lockZ = input.shift && !lockX
      const step = snapStep(input.mod)
      applyPlanMove(
        movers,
        {
          x: lockX ? 0 : snappedTravel(movers.anchor.x, raw.x, step),
          z: lockZ ? 0 : snappedTravel(movers.anchor.z, raw.z, step),
        },
        option.carry(input.alt),
        input.mod,
      )
    },
    ending: shapesMoved.end,
    release: (input) => releasePlanMove(option, input),
    done: option.done,
  })
}
