import { canEnter, contentOf, subDiagramsOf, trailOf } from '../model/diagrams'
import { sameDrawing } from '../model/stageGaps'
import type { ArchDocument, DiagramFrame, ID, NodeItem } from '../model/types'

/**
 * Shapes that move because of someone else's change glide (docs/ARCHITECTURE.md §4.15): the change is put on
 * the stage through a short tween of the document itself, so connectors stay attached all the way.
 *
 * This file is the arithmetic, with no store and no clock in it: which shapes moved, and the document a given
 * part of the way along. `sync.ts` runs it.
 */

/** How long a glide takes, in milliseconds. */
export const GLIDE_MS = 380
/** A change that moves more shapes than this simply lands: a tween of that many would stutter, not glide. */
export const GLIDE_MAX_SHAPES = 400

/**
 * A document with the same inner diagrams open as the one on the stage has: `way` is the shape that was
 * exploded at each level, the root first. Stops where the way no longer exists (the shape or its diagram is
 * gone). The same steps the store's `enterDiagram` takes, without touching the store, so that a new version of
 * a document can go onto the stage in one piece.
 */
export function openAlong(doc: ArchDocument, way: readonly ID[]): ArchDocument {
  let next = doc
  for (const nodeId of way) {
    if (!canEnter(next, nodeId)) break
    const target = next.nodes[nodeId].explodesTo as ID
    const sub = subDiagramsOf(next)[target]
    const frame: DiagramFrame = { ...contentOf(next), diagramId: next.openDiagramId ?? null, viaNodeId: nodeId }
    next = { ...next, ...contentOf(sub), openDiagramId: target, trail: [...trailOf(next), frame] }
  }
  return next
}

function differs(a: number, b: number): boolean {
  return Math.abs(a - b) > 0.001
}

function moved(a: NodeItem, b: NodeItem): boolean {
  return (
    differs(a.position.x, b.position.x) ||
    differs(a.position.z, b.position.z) ||
    differs(a.lift, b.lift) ||
    differs(a.size.width, b.size.width) ||
    differs(a.size.depth, b.size.depth) ||
    differs(a.size.height, b.size.height)
  )
}

/**
 * The shapes on the stage in both versions that are somewhere else, or another size, in the second. Empty
 * when the two are not the same diagram of the same document (then nothing glides: it is a different picture).
 */
export function movedShapes(from: ArchDocument, to: ArchDocument): ID[] {
  if (from.id !== to.id || (from.openDiagramId ?? null) !== (to.openDiagramId ?? null)) return []
  return Object.keys(to.nodes).filter((id) => from.nodes[id] !== undefined && from.nodes[id].layerId === to.nodes[id].layerId && moved(from.nodes[id], to.nodes[id]))
}

/** Starts and ends gently. */
export function easeInOut(t: number): number {
  const u = t < 0 ? 0 : t > 1 ? 1 : t
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
}

function mix(a: number, b: number, k: number): number {
  return a + (b - a) * k
}

/**
 * The document `t` of the way (0 … 1) from one version to the next: everything is as the new version has it,
 * except that the shapes named are still on their way (position, lift and size in between). At 1 it is the
 * new version itself, the same object.
 */
export function glideFrame(from: ArchDocument, to: ArchDocument, ids: readonly ID[], t: number): ArchDocument {
  if (t >= 1) return to
  const k = easeInOut(t)
  const nodes: Record<ID, NodeItem> = { ...to.nodes }
  for (const id of ids) {
    const a = from.nodes[id]
    const b = to.nodes[id]
    if (!a || !b) continue
    nodes[id] = {
      ...b,
      position: { x: mix(a.position.x, b.position.x, k), z: mix(a.position.z, b.position.z, k) },
      lift: mix(a.lift, b.lift, k),
      size: { width: mix(a.size.width, b.size.width, k), depth: mix(a.size.depth, b.size.depth, k), height: mix(a.size.height, b.size.height, k) },
    }
  }
  return { ...to, nodes }
}

/**
 * One shape with what the glide still owns of it put where it was going. `at` is the shape as the frame has
 * it and `goal` as the version has it. Each of its numbers (where it is, its lift, its size) that is still
 * exactly the frame's goes on to the version's; a number that was changed since stays as it is.
 */
function arrive(now: NodeItem, at: NodeItem, goal: NodeItem): NodeItem {
  // Untouched: the version's own object.
  if (now === at) return goal
  const pick = (mine: number, glide: number, end: number): number => (mine === glide ? end : mine)
  const position = { x: pick(now.position.x, at.position.x, goal.position.x), z: pick(now.position.z, at.position.z, goal.position.z) }
  const lift = pick(now.lift, at.lift, goal.lift)
  const size = {
    width: pick(now.size.width, at.size.width, goal.size.width),
    depth: pick(now.size.depth, at.size.depth, goal.size.depth),
    height: pick(now.size.height, at.size.height, goal.size.height),
  }
  const same =
    position.x === now.position.x &&
    position.z === now.position.z &&
    lift === now.lift &&
    size.width === now.size.width &&
    size.depth === now.size.depth &&
    size.height === now.size.height
  return same ? now : { ...now, position, lift, size }
}

/** The gliding shapes of one diagram's record put where they were going; the same record when nothing is left to land. */
function landShapes(nodes: Record<ID, NodeItem>, frame: ArchDocument, to: ArchDocument, ids: readonly ID[]): Record<ID, NodeItem> {
  let next: Record<ID, NodeItem> | null = null
  for (const id of ids) {
    const now = nodes[id]
    const at = frame.nodes[id]
    const goal = to.nodes[id]
    if (!now || !at || !goal) continue
    const landed = arrive(now, at, goal)
    if (landed === now) continue
    next ??= { ...nodes }
    next[id] = landed
  }
  return next ?? nodes
}

/**
 * A document that was made from a glide's in-between frame, with the gliding shapes put where they were going:
 * for when something changes while shapes are still on their way. `frame` is the in-between version the change
 * was made on and `to` the version it was heading for. What the person changed stays: a shape they renamed or
 * recoloured arrives with its new name or colour, and one they moved stays where they put it (a number of
 * theirs is never replaced, only the ones the frame put there). Nothing is left half way.
 *
 * When the stage has moved on to another diagram of the document since (one was opened from the gliding
 * diagram, or the gliding diagram was closed: an agent's view action does that without a press), the shapes
 * land where their diagram is kept meanwhile, underneath the open one or among the sub-diagrams.
 *
 * The same object when there is nothing to land, and when `live` is another document: shapes with these ids
 * there are not the ones on their way.
 */
export function landOn(live: ArchDocument, frame: ArchDocument, to: ArchDocument, ids: readonly ID[]): ArchDocument {
  if (live.id !== frame.id) return live
  const diagram = frame.openDiagramId ?? null
  if ((live.openDiagramId ?? null) === diagram) {
    const nodes = landShapes(live.nodes, frame, to, ids)
    return nodes === live.nodes ? live : { ...live, nodes }
  }
  // A diagram opened from the gliding one: that one is the level of the trail it was left at.
  const depth = trailOf(frame).length
  const level = trailOf(live)[depth]
  if (level && level.diagramId === diagram) {
    const nodes = landShapes(level.nodes, frame, to, ids)
    if (nodes === level.nodes) return live
    const trail = [...trailOf(live)]
    trail[depth] = { ...level, nodes }
    return { ...live, trail }
  }
  // The gliding diagram closed: its content was stored back among the sub-diagrams.
  const kept = diagram === null ? undefined : subDiagramsOf(live)[diagram]
  if (diagram === null || !kept) return live
  const nodes = landShapes(kept.nodes, frame, to, ids)
  return nodes === kept.nodes ? live : { ...live, diagrams: { ...subDiagramsOf(live), [diagram]: { ...kept, nodes } } }
}

/** The stage and the undo history, as far as a glide is concerned. */
export interface Standing {
  doc: ArchDocument
  past: readonly ArchDocument[]
  future: readonly ArchDocument[]
}

/**
 * What the stage and the undo history should hold once a glide has ended, whatever the person did while it
 * ran. `frame` is the in-between version that was on the stage last, `to` the version it was heading for,
 * `ids` the shapes that were on their way and `older` the undo steps there were when the glide began. An
 * in-between position is never part of a version of the diagram: wherever one is left, on the stage or in a
 * step of the history, the shape is put where it was heading.
 *
 * - The frame itself, on the stage (nothing happened yet) or as an undo or redo step (something was changed
 *   from it, or Undo stepped away from it): `to` takes its place, the same object.
 * - Something of the person's on top of the frame, on the stage or as a step (a name typed on the stage is
 *   first put back and then written, which leaves such a step): it stays, and the shapes land, also the one
 *   that was changed. Only a shape the person moved while it was on its way stays where they put it.
 * - The steps there were before the glide are versions of the diagram: they are left as they are, also when
 *   Undo has put one of them on the stage. (They cannot be told by their numbers: the first frame of a glide
 *   has every shape where the version before had it.)
 *
 * A document that differs from the frame, or from a step there was before the glide, by the room under its
 * layers alone counts as that frame or step: room is no part of a version.
 *
 * Null when there is nothing to put right.
 */
export function settled(
  state: Standing,
  frame: ArchDocument,
  to: ArchDocument,
  ids: readonly ID[],
  older: ReadonlySet<ArchDocument>,
): { doc: ArchDocument; past: ArchDocument[]; future: ArchDocument[] } | null {
  const before = (entry: ArchDocument): boolean => older.has(entry) || [...older].some((step) => sameDrawing(step, entry))
  const land = (entry: ArchDocument): ArchDocument => (sameDrawing(entry, frame) ? to : before(entry) ? entry : landOn(entry, frame, to, ids))
  const doc = land(state.doc)
  const past = state.past.map(land)
  const future = state.future.map(land)
  const same = doc === state.doc && past.every((entry, i) => entry === state.past[i]) && future.every((entry, i) => entry === state.future[i])
  return same ? null : { doc, past, future }
}
