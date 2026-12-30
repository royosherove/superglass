import { footprintBounds, footprintUnion, nodeBaseY } from '../../../model/geometry'
import type { Rect2 } from '../../../model/geometry'
import { pressPicks } from '../../../model/group'
import { isNodeEditable, layerElevation, nodesOnLayer } from '../../../model/layers'
import { drawnInHand } from '../../../model/phases'
import type { ArchDocument, ID, Selection, Vec2, Vec3 } from '../../../model/types'
import { getDoc, useDoc } from '../../../store/docStore'
import { isNodeShown } from '../../../store/selectors'
import { useUI } from '../../../store/uiStore'
import { closestOnAxis } from '../../handles/axisMath'
import { giveBackBesideMoved, movedShapeSays } from '../../handles/bendRemoval'
import { copiesOnOriginals } from '../../handles/copiesOnOriginals'
import { comesInLater, moveStartsIn, movesFromPhaseOn, placeRefused, ridesUnseen, settleDragged, staysBehind } from '../../handles/laterShape'
import { activeGrid, sayEdgeOnMove } from '../create'
import { standingHeight } from '../footprint'
import type { Gesture } from '../gesture'
import { backAtPress, dragThreshold, planePoint, rayAt, sightSine, unitsPerPixelAt } from '../pointer'
import type { PointerSample, PressInfo } from '../pointer'
import { nodeReacts } from '../reach'
import { shapesMoved } from '../../shapesMoved'
import { heldOverAShape } from '../../dropInto/heldOver'
import { acrossFrom, landAcross, stepAcross } from '../../layerAcross/across'
import type { Across } from '../../layerAcross/across'
import { resolveDrag } from '../snapping'
import type { Axis } from '../snapping'
import { clearGuides, showGuides } from '../visuals'
import { overZoneElsewhere, ZONE_ELSEWHERE_SAYS } from '../zoneElsewhere'
import { bendsWithin, edgesWithin, movableIds, moveSet } from '../zones'
import { barStopsOf } from './barStops'
import type { BarStops } from './barStops'
import { createMarqueeGesture } from './marquee'

/** How close, in screen pixels, an edge or centre must come to another shape's to snap onto it. */
const ALIGN_PIXELS = 6
/** Upper bound for that tolerance in world units, so a far-out or edge-on view cannot make everything snap. */
const MAX_ALIGN_UNITS = 48

/**
 * Sine of the angle between the sight line and a layer below which the layer is seen too edge-on to follow the
 * pointer on it (about 15 degrees): there a pixel up or down the screen is many units of depth (four times and
 * more), and an unsteady click would throw a shape far into the distance.
 */
const EDGE_ON_SINE = 0.26

const AXIS_DIRECTION: Record<Axis, Vec3> = { x: { x: 1, y: 0, z: 0 }, z: { x: 0, y: 0, z: 1 } }

/** Lining up with another shape is worked out in floating point: keep 74.99999999999999 out of the document. */
function tidy(value: number): number {
  return Math.round(value * 1000) / 1000
}

/**
 * How the pointer is followed. Normally on the horizontal plane the shape was grabbed at. On a layer seen
 * edge-on that is not possible, and the drag keeps to the one axis of the layer that runs across the screen,
 * the way the gizmo's arrows do: the shape slides sideways under the pointer and never moves in depth.
 */
type Follow =
  | { on: 'plane'; planeY: number; origin: Vec2 }
  | { on: 'rail'; axis: Axis; origin: Vec3; start: number }

/** Where along the rail's line the pointer is, or null when it cannot tell. */
function alongRail(rail: Extract<Follow, { on: 'rail' }>, p: PointerSample): number | null {
  const ray = rayAt(p.clientX, p.clientY)
  return ray ? closestOnAxis(ray, rail.origin, AXIS_DIRECTION[rail.axis]) : null
}

/** How to follow the pointer from this press, or null when it cannot be followed at all. */
function followFrom(press: PointerSample, centre: Vec2, planeY: number): Follow | null {
  const sine = sightSine(press.clientX, press.clientY)
  if (sine === null) return null
  if (sine >= EDGE_ON_SINE) {
    const origin = planePoint(press.clientX, press.clientY, planeY)
    return origin ? { on: 'plane', planeY, origin: { x: origin.x, z: origin.z } } : null
  }
  const at: Vec3 = { x: centre.x, y: planeY, z: centre.z }
  const scale = unitsPerPixelAt(at)
  if (!scale) return null
  // The axis that covers more of the screen per unit is the one lying across it.
  const axis: Axis = scale.x <= scale.z ? 'x' : 'z'
  if (!Number.isFinite(scale[axis])) return null
  const rail: Follow = { on: 'rail', axis, origin: at, start: 0 }
  const start = alongRail(rail, press)
  if (start === null) return null
  rail.start = start
  return rail
}

/**
 * What the moving shapes line up with: the shapes of that layer that stand still. Whoever asks is on that layer,
 * which reacts (the shape on it was just grabbed, or took the shape in hand), so nothing on a layer that is out
 * of focus or a ghost is ever a snapping reference; nor is anything that "show only" has taken off the stage.
 */
function standingOn(doc: ArchDocument, layerId: ID, moving: ReadonlyMap<ID, unknown>): Rect2[] {
  return nodesOnLayer(doc, layerId)
    .filter((n) => !moving.has(n.id) && isNodeShown(n.id))
    .map(footprintBounds)
}

/** Everything fixed at the moment the pointer passes the click threshold and the shapes start to follow it. */
interface Drag {
  /** Whether the drag counts from the phase in hand on (`movesFromPhaseOn`): asked once, as it begins. */
  fromPhaseOn: boolean
  /** Start position of every shape that moves. */
  starts: Map<ID, Vec2>
  /** Start of the hand-placed bends of every connector that runs between two of the moving shapes. */
  bends: Map<ID, Vec2[]>
  grabStart: Vec2
  follow: Follow
  /** Whether Option was held when the drag took this form (a copy, or a zone without what is in it). */
  alt: boolean
  movingStart: Rect2[]
  /** What the moving shapes line up with: the shapes of the layer that the shape in hand is on. */
  targets: Rect2[]
  toleranceX: number
  toleranceZ: number
  guidesY: number
  applied: Vec2
  /** Whether the pointer was last heard back where it pressed: everything then stands where it began. */
  back: boolean
  /** The selection to put back when a duplicating drag is cancelled. */
  restore: Selection | null
  /** How far the one bar of a Sankey among the moving shapes goes; null where there is none, or several. */
  stops: BarStops | null
  /** How the drag joins another layer of its floor (scene/layerAcross); null where it never does. */
  across: Across | null
}

/**
 * Press on a shape with the Select tool: selects it, and moves the selection once the pointer travels.
 *
 * Selection follows the Miro / Figma convention: pressing an unselected shape selects it at once (Shift adds
 * it); pressing a shape that is already selected changes nothing until release, so several selected shapes can be dragged by any
 * one of them, and only a plain click collapses the selection to that shape (Shift-click removes it).
 *
 * A shape of a group stands for its group: the press selects the whole group, so the drag moves all of it, and
 * Shift adds all of it. A click on one shape of a group that is selected and nothing else selects that one shape;
 * while more than the group is selected, the click collapses the selection to the group (`pressPicks`).
 *
 * Connectors between the shapes that move keep their shape: their hand-placed bends travel with them, as they
 * do when the same shapes are moved with the arrow keys.
 *
 * Option may also be pressed once the drag is under way: the drag starts over from where the shapes were, as
 * a copy (or, for a zone on its own, without what is in it). In the 3D view that is the only way to duplicate
 * by dragging: a press with Option already held orbits the view there (see controller.ts). Letting go of
 * Option does not take the copy back, so it does not matter which is released first, the key or the button.
 * A drag that copies and ends with every copy where its original stands makes nothing: it ends as a drag that
 * was called off.
 *
 * A pointer that is back where it pressed, within the slop of a press, has moved nothing (`backAtPress`): no snap
 * is asked there, every shape stands where it began, and a drag that ends there ends as a drag that was called off.
 *
 * A finger leaves the camera listening until it starts to drag (`ownsCamera`): it may be the first finger of
 * a pinch, and the camera can only make a pinch of fingers it has seen land.
 *
 * `clickSelects: false` is for a press that is not on the shape itself (the inside of a selected zone, which is
 * empty space as far as clicking goes): the drag moves the shape all the same, but a click changes nothing here.
 */
export function createMoveGesture(
  press: PressInfo,
  nodeId: ID,
  grabY: number | null,
  options: { clickSelects?: boolean } = {},
): Gesture {
  const ui = useUI.getState()
  const pressed = getDoc().nodes[nodeId]
  const wasSelected = ui.selection.nodeIds.includes(nodeId)
  /** What was selected before the press: put back when the press is called off before it has dragged anything. */
  const selectedBefore: Selection = { nodeIds: [...ui.selection.nodeIds], edgeIds: [...ui.selection.edgeIds] }
  /** What a press on this shape selects, given the selected shapes: itself, or its group as far as the pointer could press it. */
  const picks = (picked: readonly ID[]): ID[] => {
    const doc = getDoc()
    return pressPicks(doc, picked, nodeId, (id) => nodeReacts(doc, doc.nodes[id]))
  }
  if (!wasSelected) ui.select({ nodeIds: picks(ui.selection.nodeIds) }, { additive: press.mods.shift })
  if (pressed && (!wasSelected || !press.mods.shift)) ui.setActiveLayer(pressed.layerId)

  let drag: Drag | null = null
  /** Takes over when the pressed shape cannot move: dragging from a locked shape selects with a marquee instead. */
  let marquee: Gesture | null = null
  let dragging = false
  let dead = false
  let last: PointerSample = press
  /** Whether the pointer is within the slop of the press: no drag yet before one began, and nothing moved once one did. */
  const inSlop = (p: PointerSample): boolean => backAtPress(press, p, dragThreshold(press.pointerType))

  const begin = (p: PointerSample): void => {
    dragging = true
    const before = getDoc()
    const grabbed = before.nodes[nodeId]
    if (!grabbed) {
      dead = true
      return
    }
    if (!isNodeEditable(before, grabbed)) {
      marquee = createMarqueeGesture(press)
      return
    }

    const selection = useUI.getState().selection
    // Alt means two things in the pointer map (ARCHITECTURE.md 4.4), told apart the way the status bar tells
    // them: dragging a zone that is the whole selection, it moves the zone without its contents; dragging
    // anything else, it duplicates what is dragged. Mod always leaves the contents of zones behind.
    const loneZone = grabbed.kind === 'zone' && selection.nodeIds.length === 1 && selection.edgeIds.length === 0
    const carry = !p.mods.mod && !(p.mods.alt && loneZone)
    const duplicate = p.mods.alt && !loneZone
    // Asked once for the whole drag, a copy included: its copies are of the same sorts. The selected shapes
    // answer for what rides along, which is read from the drawing that the move starts from.
    const named = movableIds(before, selection.nodeIds)
    const fromPhaseOn = movesFromPhaseOn(named)
    const stood = moveStartsIn(fromPhaseOn)
    // What "show only" has taken off the stage cannot be touched, selected or not, in a zone or not. What comes
    // in after the phase in hand rides in its zone unseen, and so does, with the first phase shown, what comes in
    // with a later phase: the keys and the handle take it too. A copy is of what the stage draws.
    const later = duplicate ? new Set<ID>() : comesInLater()
    const unseen = new Set([...ridesUnseen(), ...later])
    let ids = moveSet(stood, selection.nodeIds, carry, staysBehind()).filter((id) => isNodeShown(id) || (unseen.has(id) && !named.includes(id)))
    let grabId = nodeId

    const seen = stood.nodes[nodeId]
    const base = nodeBaseY(stood, seen)
    const top = base + Math.max(standingHeight(seen), 0)
    // Tracking the pointer at the height it grabbed the shape keeps the grabbed spot under the cursor in 3D.
    const planeY = grabY === null ? base : Math.max(base, Math.min(top, grabY))
    const follow = ids.includes(nodeId) ? followFrom(press, seen.position, planeY) : null
    if (!follow) {
      dead = true
      return
    }
    // With no later phase in hand a drag that takes a zone along is of every phase and is refused where it would
    // write a shape that stands elsewhere. A copy has the place of the phase in hand as its own, so a drag that makes copies is never refused.
    if (!duplicate && !fromPhaseOn && placeRefused(ids, 'move')) {
      dead = true
      return
    }
    // Said once per drag, not every time Option restarts it.
    if (follow.on === 'rail' && !drag) sayEdgeOnMove()

    const store = useDoc.getState()
    store.begin()
    let restore: Selection | null = null
    if (duplicate) {
      const edges = drawnInHand(before, edgesWithin(before, ids), store.phaseForNew)
      const copies = store.insertFragment(
        { nodes: ids.map((id) => before.nodes[id]), edges },
        { fallbackLayerId: useUI.getState().activeLayerId, placesOf: 'file' },
      )
      const nodeCopy = new Map(ids.map((id, i) => [id, copies.nodeIds[i]]))
      const edgeCopy = new Map(edges.map((e, i) => [e.id, copies.edgeIds[i]]))
      restore = { nodeIds: [...selection.nodeIds], edgeIds: [...selection.edgeIds] }
      useUI.getState().select({
        nodeIds: selection.nodeIds.map((id) => nodeCopy.get(id)).filter((id): id is ID => !!id),
        edgeIds: selection.edgeIds.map((id) => edgeCopy.get(id)).filter((id): id is ID => !!id),
      })
      ids = copies.nodeIds
      grabId = nodeCopy.get(nodeId) ?? nodeId
    }

    const doc = moveStartsIn(fromPhaseOn)
    const grab = doc.nodes[grabId]
    const starts = new Map(ids.map((id) => [id, { ...doc.nodes[id].position }]))
    const bends = new Map(bendsWithin(doc, ids).map((edge) => [edge.id, edge.waypoints.map((w) => ({ ...w }))]))
    // Alignment is judged for the grabbed shape and for the moving shapes on its layer as one block: of those
    // that the first phase shown does not draw, none.
    const movingStart = [footprintBounds(grab)]
    const sameLayer = ids.filter((id) => !later.has(id)).map((id) => doc.nodes[id]).filter((n) => n.layerId === grab.layerId)
    const block = sameLayer.length > 1 ? footprintUnion(sameLayer) : null
    if (block) movingStart.push(block)
    const scale = unitsPerPixelAt({ x: grab.position.x, y: layerElevation(doc, grab.layerId), z: grab.position.z })
    const stops = barStopsOf(doc, ids, (sentence) => useUI.getState().toast(sentence))

    drag = {
      fromPhaseOn,
      starts,
      bends,
      grabStart: { ...grab.position },
      follow,
      alt: p.mods.alt,
      movingStart,
      targets: standingOn(doc, grab.layerId, starts),
      toleranceX: Math.min(MAX_ALIGN_UNITS, ALIGN_PIXELS * (scale?.x ?? 1)),
      toleranceZ: Math.min(MAX_ALIGN_UNITS, ALIGN_PIXELS * (scale?.z ?? 1)),
      guidesY: layerElevation(doc, grab.layerId),
      applied: { x: 0, z: 0 },
      back: false,
      restore,
      stops,
      // A bar keeps to the room of its Sankey.
      across: stops ? null : acrossFrom(doc, ids, grabId, fromPhaseOn),
    }
    useUI.getState().setGesture('move')
  }

  /** Option went down mid-drag: put everything back and start the drag over as a copy. */
  const restart = (p: PointerSample): void => {
    if (!drag) return
    useDoc.getState().cancel()
    if (drag.restore) useUI.getState().select(drag.restore)
    clearGuides()
    begin(p)
    if (dead) drag = null
  }

  /**
   * Whether the store still holds the step that this drag opened. Undo, or a drawing put on the stage, closes it
   * during the drag and takes the shapes away from us: the drag is then let go of, and its end writes nothing.
   */
  const stepIsOpen = (): boolean => {
    if (useDoc.getState().inGesture()) return true
    shapesMoved.end()
    drag = null
    dead = true
    clearGuides()
    return false
  }

  /** Ends a drag as called off: what it wrote is gone, its copies with it, and what was selected before it is selected again. */
  const callOff = (held: Drag): void => {
    shapesMoved.end()
    useDoc.getState().cancel()
    if (held.restore) useUI.getState().select(held.restore)
    clearGuides()
  }

  /**
   * Whether the drag moved nothing at its end: the pointer is back where it pressed, or the drag made copies
   * that all stand on their originals. It is then called off, and true is answered.
   */
  const madeNothing = (held: Drag): boolean => {
    if (!held.back && !(held.restore && copiesOnOriginals(held.starts, held.fromPhaseOn))) return false
    callOff(held)
    return true
  }

  /**
   * One step of the drag: every moving shape, and every bend point between two of them, is written at `at` of
   * where it began. The routes between shapes that moved together move with them until the drag ends.
   */
  const put = (held: Drag, at: (start: Vec2) => Vec2): void => {
    const { starts, bends } = held
    shapesMoved.step((d) => {
      for (const [id, start] of starts) {
        const node = d.nodes[id]
        if (!node) continue
        const { x, z } = at(start)
        node.position.x = x
        node.position.z = z
      }
      for (const [id, start] of bends) {
        const waypoints = d.edges[id]?.waypoints
        if (!waypoints || waypoints.length !== start.length) continue
        waypoints.forEach((w, i) => {
          const { x, z } = at(start[i])
          w.x = x
          w.z = z
        })
      }
    }, held.fromPhaseOn)
  }

  /**
   * The moving block is on the layer of its floor whose sheet the shape in hand has come onto, or with `keep` on
   * the layer it began on, and lines up with the shapes of that layer from then on. Asked after every step, and
   * where the pointer is still: the key that keeps the layer counts the moment it is pressed or let go.
   */
  const cross = (held: Drag, keep: boolean): void => {
    const joined = held.across && stepAcross(held.across, keep)
    if (joined) held.targets = standingOn(getDoc(), joined, held.starts)
  }

  /** The pointer is back where it pressed: no snap is asked, and everything stands where it began, to the last digit, on the layer it began on. */
  const standAsBegun = (held: Drag): void => {
    clearGuides()
    if (held.back) return
    held.back = true
    held.applied = { x: 0, z: 0 }
    held.stops?.step(held.applied)
    put(held, (start) => start)
    cross(held, true)
  }

  /** The drag ends with what it moved: one step of Undo, and where it left the shapes on another layer of their floor, that is said. */
  const land = (held: Drag): void => {
    settleDragged(held.fromPhaseOn, held.starts)
    useDoc.getState().commit()
    if (held.across) landAcross(held.across, held.restore !== null)
    clearGuides()
  }

  const update = (p: PointerSample): void => {
    if (!drag || !stepIsOpen()) return
    if (p.mods.alt && !drag.alt) {
      restart(p)
      if (!drag) return
    }
    if (inSlop(p)) return standAsBegun(drag)
    drag.back = false
    const follow = drag.follow
    let raw: Vec2
    if (follow.on === 'plane') {
      const hit = planePoint(p.clientX, p.clientY, follow.planeY)
      if (!hit) return
      raw = { x: hit.x - follow.origin.x, z: hit.z - follow.origin.z }
    } else {
      const along = alongRail(follow, p)
      if (along === null) return
      raw = follow.axis === 'x' ? { x: along - follow.start, z: 0 } : { x: 0, z: along - follow.start }
    }
    const { delta: asked, guides } = resolveDrag({
      raw,
      lock: follow.on === 'rail' ? (follow.axis === 'x' ? 'z' : 'x') : undefined,
      grabStart: drag.grabStart,
      movingStart: drag.movingStart,
      targets: drag.targets,
      grid: activeGrid(p.mods),
      align: !p.mods.mod,
      toleranceX: drag.toleranceX,
      toleranceZ: drag.toleranceZ,
      constrain: p.mods.shift,
    })
    // One bar of a Sankey goes no further than its room: where it stops short, no line says that it lines up.
    const delta = drag.stops?.step(asked) ?? asked
    if (delta === asked) showGuides(guides, drag.guidesY)
    else clearGuides()
    if (delta.x !== drag.applied.x || delta.z !== drag.applied.z) {
      drag.applied = delta
      put(drag, (start) => ({ x: tidy(start.x + delta.x), z: tidy(start.z + delta.z) }))
    }
    cross(drag, p.mods.mod)
  }

  /** The drag as a rest over another shape needs it (scene/dropInto): none before it begins, under a marquee or once dead. */
  const facts = () => (drag && !marquee && !dead ? { ids: [...drag.starts.keys()], copy: drag.restore !== null, onRail: drag.follow.on === 'rail' } : null)

  return heldOverAShape(press, nodeId, {
    pointerId: press.pointerId,
    get ownsCamera() {
      return press.pointerType !== 'touch' || dragging
    },
    pending: false,
    get dragging() {
      return dragging
    },

    move(p) {
      last = p
      if (dead) return
      if (!dragging) {
        if (inSlop(p)) return
        begin(p)
      }
      if (marquee) marquee.move(p)
      else update(p)
    },

    modifiers(p) {
      // Shift and Mod take effect the moment they are pressed, not at the next pointer move.
      if (drag) update({ clientX: last.clientX, clientY: last.clientY, mods: p.mods })
    },

    release(p) {
      if (marquee) return marquee.release(p)
      if (drag) update(p)
      if (drag) {
        if (madeNothing(drag)) return 'done'
        shapesMoved.end()
        // A bend point beside a shape that moved alone is given back where the line would loop back on itself,
        // in this drag's own undo step, and one toast says how many went.
        const gone = giveBackBesideMoved(drag.starts)
        if (gone > 0) useUI.getState().toast(movedShapeSays(gone))
        drag.stops?.dropped()
        // Asked before the layers make room for what was dropped.
        const elsewhere = overZoneElsewhere(getDoc(), drag.starts.keys())
        land(drag)
        if (elsewhere) useUI.getState().toast(ZONE_ELSEWHERE_SAYS)
        return 'done'
      }
      if (dragging || dead || !wasSelected || options.clickSelects === false) return 'done'
      const now = useUI.getState()
      if (press.mods.shift) {
        now.select({ nodeIds: [nodeId] }, { toggle: true })
      } else if (now.selection.nodeIds.length + now.selection.edgeIds.length > 1) {
        now.select({ nodeIds: picks(now.selection.nodeIds) })
      }
      return 'done'
    },

    cancel() {
      if (marquee) {
        marquee.cancel()
      } else if (drag) {
        callOff(drag)
      } else if (!dragging && !wasSelected) {
        // Called off while it was still only a press (a second finger made it a pinch, something else claimed
        // it): the press never happened, so it has not selected anything either.
        useUI.getState().select(selectedBefore)
      }
      drag = null
      dead = true
    },

    interrupt() {
      if (marquee) {
        marquee.interrupt()
      } else if (drag && stepIsOpen() && !madeNothing(drag)) {
        // The shapes stay where they were last seen, as one undo step.
        shapesMoved.end()
        land(drag)
      }
      drag = null
      dead = true
    },
  }, facts)
}
