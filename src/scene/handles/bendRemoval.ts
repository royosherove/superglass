import { pointInFootprint } from '../../model/geometry'
import type { BentLine } from '../../geometry/loops'
import type { ArchDocument, EdgeItem, ID, Vec2 } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { loopsOf, withoutLoops, withoutLoopsBeside, withoutLoopsBesideEnd } from '../../ui/connectors/handling/loops'
import { NONE_LEFT, useHandleState } from './handleStore'
import { withWaypointRemoved } from './waypointMath'

/**
 * Taking bend points off a connector, one at a time: by a double click on its dot, and by Delete or Backspace
 * while it is in hand (rules C and D of the connectors' handling). Kept apart from the drags (edgeDrags.ts) so
 * that a command can remove the bend point in hand without the scene: this file knows the document, the handle
 * store and the pure half, and nothing of the stage.
 */

/** The same bend points, in the same places. A connector with none and one with an empty list are the same. */
export function sameWaypoints(a: readonly Vec2[] | undefined, b: readonly Vec2[] | undefined): boolean {
  const p = a ?? []
  const q = b ?? []
  return p.length === q.length && p.every((w, i) => w.x === q[i].x && w.z === q[i].z)
}

/** The drawing that a hand bends connectors in: the file, with its layers where the flat view lays them apart. A connector between two parts of that page has the bend points in it that were made for the page. */
export const bentDrawing = (): ArchDocument => apartOnStage(useDoc.getState().doc)

/** Writes a connector's bend points (none: the field goes), as they are in `bentDrawing`. Inside a drag this is part of its one undo step. */
export function writeBends(edgeId: ID, waypoints: readonly Vec2[]): void {
  if (sameWaypoints(bentDrawing().edges[edgeId]?.waypoints, waypoints)) return
  useDoc.getState().apply((d) => {
    const edge = d.edges[edgeId]
    if (!edge) return
    if (waypoints.length > 0) edge.waypoints = waypoints.map((w) => ({ x: w.x, z: w.z }))
    else delete edge.waypoints
  }, { placesOfStage: true })
}

/**
 * Removes one bend point (a double click on its dot, or Delete while it is in hand): one undo step. On a
 * right-angled connector the bend points that would then make the line loop back on itself go with it (rule D:
 * the second corner of a slid leg goes with the first where it would leave a hairpin); a route that looped
 * before keeps what it had. Answers the bend points that are left, or null when there was nothing to remove.
 */
export function removeBend(edgeId: ID, index: number): Vec2[] | null {
  const doc = bentDrawing()
  const edge = doc.edges[edgeId]
  if (!edge?.waypoints || index < 0 || index >= edge.waypoints.length) return null
  const allowed = loopsOf(doc, edgeId)
  const rest = withWaypointRemoved(edge.waypoints, index)
  const without = { ...doc, edges: { ...doc.edges, [edgeId]: { ...edge, waypoints: rest } } }
  const left = withoutLoops(without, edgeId, allowed)
  writeBends(edgeId, left)
  // More went than was asked for: it is said, so that nobody looks for the other corner.
  if (left.length < rest.length) useUI.getState().toast(wentWithItSays(rest.length - left.length))
  return left
}

/** What the toast says when the removal of one bend point took others with it (rule D, 1). */
export function wentWithItSays(count: number): string {
  return count === 1
    ? '1 more bend point went with it: the line would have looped.'
    : `${count} more bend points went with it: the line would have looped.`
}

/**
 * Removes the bend point in hand, and never the connector (rule C). The bend point that is left nearest, on the
 * plan, to the one that went is in hand afterwards; with none left, none is, and only then does Delete take
 * the selection. False when no bend point is in hand.
 *
 * Where the press took the connector's last bend points TOGETHER (rule D gave the second corner of a slid leg
 * back with the first), the key pressed again takes nothing, once (`NONE_LEFT`): "Delete, Delete" takes both
 * corners of a slid leg and never the connector, whichever of the two was in hand.
 */
export function removeBendInHand(): boolean {
  const inHand = useHandleState.getState().inHand
  if (!inHand) return false
  const had = bentDrawing().edges[inHand.edgeId]?.waypoints
  const gone = had?.[inHand.index]
  const left = gone ? removeBend(inHand.edgeId, inHand.index) : null
  if (!gone || !left || left.length === 0) {
    const together = !!gone && !!left && (had?.length ?? 0) > 1
    useHandleState.setState({ inHand: together ? { edgeId: inHand.edgeId, index: NONE_LEFT } : null })
    return !!gone
  }
  let nearest = 0
  for (let i = 1; i < left.length; i++) {
    if (Math.hypot(left[i].x - gone.x, left[i].z - gone.z) < Math.hypot(left[nearest].x - gone.x, left[nearest].z - gone.z)) nearest = i
  }
  useHandleState.setState({ inHand: { edgeId: inHand.edgeId, index: nearest } })
  return true
}

/** What the toast says when bend points went because an END of their connector was moved (rule D). */
export function movedEndSays(count: number): string {
  return count === 1
    ? '1 bend point by the moved end was given back: the line would have looped.'
    : `${count} bend points by the moved end were given back: the line would have looped.`
}

/**
 * Rule D where an end's drag holds it and lets it go: the end stands on another shape,
 * or at another place of its own, and the bend points beside it stayed behind. Those that make the line turn
 * back on itself where it did not before the drag (`was`: the line as it was, with its bend points), also by
 * running out to a bend point and back in a turn of any width, are given back, the one beside the moved end
 * first, in the document as it stands: inside the drag's own undo step. Answers how many went.
 */
export function giveBackBesideEnd(edgeId: ID, end: 'source' | 'target', was: BentLine): number {
  const doc = bentDrawing()
  const had = doc.edges[edgeId]?.waypoints ?? []
  if (had.length === 0) return 0
  const left = withoutLoopsBesideEnd(doc, edgeId, was, end)
  if (left.length >= had.length) return 0
  writeBends(edgeId, left)
  return had.length - left.length
}

/** What the toast says when bend points beside a moved shape went (rule D). */
export function movedShapeSays(count: number): string {
  return count === 1
    ? '1 bend point by the moved shape was given back: the line would have looped.'
    : `${count} bend points by the moved shape were given back: the line would have looped.`
}

/**
 * At the end of a shape's drag with the pointer (rule D, 2): a corner beside a shape stays behind when that
 * shape is moved alone, and the line may then loop back on itself. For each right-angled connector with ONE end
 * on a moved shape (with both ends moved the bend points move along) two things are given back:
 *
 *  - a bend point the moved shape now stands on, and did not before: the line would run into its own shape and
 *    back out of it (the router then leads it round by a detour that no count of turns calls a loop);
 *  - the bend points that make the route turn back on itself more often than it did before the shapes moved
 *    (`withoutLoops`).
 *
 * `starts` is where each moved shape stood. Asked of the drawing as the stage draws it: a connector whose bend
 * points the phase shown sets aside is routed afresh there and keeps them in the file. Written in the document
 * as it stands, so inside the drag's own undo step; the arrow keys hand over the `write` of their burst.
 * Answers how many bend points went.
 */
export function giveBackBesideMoved(
  starts: ReadonlyMap<ID, Vec2>,
  write: (recipe: (draft: ArchDocument) => void) => void = (recipe) => useDoc.getState().apply(recipe, { placesOfStage: true }),
): number {
  const { left, gone } = bendsBesideMoved(withShapesOnStage(useDoc.getState().doc), starts)
  if (gone === 0) return 0
  write((d) => keepBends(d, left))
  return gone
}

/**
 * Rule D (2) at the release of a drag that moved shapes by a handle (the 3D gizmo's arrows and square):
 * the bend points beside a shape that moved alone are given back where the line would loop, in the
 * drag's own undo step, and one toast says how many went, as after a drag of the shape itself. `movers` holds
 * where the moved shapes and what rode along inside their zones stood; with `carry` off the riders stayed.
 */
export function releaseBesideMoved(
  movers: { base: ReadonlyMap<ID, Vec2>; passengers: ReadonlyMap<ID, Vec2> } | null,
  carry: boolean,
): 'commit' {
  if (!movers) return 'commit'
  const gone = giveBackBesideMoved(new Map([...movers.base, ...(carry ? movers.passengers : [])]))
  if (gone > 0) useUI.getState().toast(movedShapeSays(gone))
  return 'commit'
}

/** Writes the bend points each of these connectors keeps (none: the field goes), in a draft of the document. */
export function keepBends(draft: ArchDocument, left: ReadonlyMap<ID, Vec2[]>): void {
  for (const [id, kept] of left) {
    const edge = draft.edges[id]
    if (!edge) continue
    if (kept.length > 0) edge.waypoints = kept.map((w) => ({ x: w.x, z: w.z }))
    else delete edge.waypoints
  }
}

/** True for a connector rule D (2) asks about: right-angled, with bend points, and ONE end on a moved shape. */
export function isBesideMoved(edge: EdgeItem, moved: { has(id: ID): boolean }): boolean {
  return edge.routing === 'orthogonal' && (edge.waypoints?.length ?? 0) > 0 && moved.has(edge.source.nodeId) !== moved.has(edge.target.nodeId)
}

/**
 * The pure half of `giveBackBesideMoved`: in `doc`, whose shapes of `starts` have moved from where `starts`
 * says they stood, the bend points each connector that loses any keeps, and how many go. Nothing is written,
 * so a command that moves shapes can ask it of the document its move will leave and write both in its one step.
 */
export function bendsBesideMoved(doc: ArchDocument, starts: ReadonlyMap<ID, Vec2>): { left: Map<ID, Vec2[]>; gone: number } {
  const left = new Map<ID, Vec2[]>()
  const asks = Object.values(doc.edges).filter((edge) => isBesideMoved(edge, starts))
  if (asks.length === 0) return { left, gone: 0 }
  // The document with the moved shapes where they stood: how often each of those lines looped before.
  const nodes = { ...doc.nodes }
  for (const [id, at] of starts) {
    const node = nodes[id]
    if (node) nodes[id] = { ...node, position: { ...node.position, x: at.x, z: at.z } }
  }
  const before: ArchDocument = { ...doc, nodes }
  let gone = 0
  for (const edge of asks) {
    const had = edge.waypoints ?? []
    const movedId = starts.has(edge.source.nodeId) ? edge.source.nodeId : edge.target.nodeId
    const shape = doc.nodes[movedId]
    const stood = before.nodes[movedId]
    const clear = shape && stood ? had.filter((w) => !pointInFootprint(shape, w) || pointInFootprint(stood, w)) : had
    const asked = clear.length === had.length ? doc : { ...doc, edges: { ...doc.edges, [edge.id]: { ...edge, waypoints: clear } } }
    // The bend points beside the moved shape go first: the corner that stayed behind is there.
    const kept = withoutLoopsBeside(asked, edge.id, loopsOf(before, edge.id), movedId === edge.source.nodeId ? 'source' : 'target')
    if (kept.length >= had.length) continue
    left.set(edge.id, kept)
    gone += had.length - kept.length
  }
  return { left, gone }
}
