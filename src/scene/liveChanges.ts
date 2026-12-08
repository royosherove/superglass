import { invalidate } from '@react-three/fiber'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { noteOnStage, wasOnStage } from './nodes/onStage'

/**
 * Things arriving and leaving (docs/ARCHITECTURE.md §4.15).
 *
 * When shapes or connectors are added to the diagram on the stage, or removed from it, by anything other than a
 * drag in progress (an agent drawing through the API, a change made in another tab, paste, undo and redo, a
 * shape dropped with a click), they arrive and leave with a short animation instead of popping in and out, so that the
 * diagram is seen to change as things are added to it or removed from it.
 *
 * The same goes for what a story's steps bring onto the stage and take off it (docs/design/ai-factory-spec.md,
 * 6.6): while a story holds the shown set (`useUI.shownBy` is 'story', §4.17), a shape that comes into the set
 * arrives and one that goes out of it leaves, exactly as if it had been added to the diagram or removed from it.
 * A set a person holds applies at once, as it always did, and so does giving the set back.
 *
 * This file is the single source of truth for WHAT is arriving or leaving and HOW FAR along it is. It draws
 * nothing: the shapes and the connectors read it in their frame callbacks (`nodeArrival`, `edgeArrival`) and
 * draw the things that have just gone for a moment longer (`leavingNodes`, `leavingEdges`). While anything is
 * on its way this file keeps the canvas rendering, so readers need not.
 */

/** How long a shape or connector takes to arrive, in milliseconds. */
export const ARRIVE_MS = 420
/** How long something that was removed stays on the stage while it fades. */
export const LEAVE_MS = 240
/** In a batch, each further thing starts this much later than the one before, so a drawing builds up… */
export const STAGGER_MS = 45
/** …but a large batch never takes longer than this to get going. */
export const STAGGER_MAX_MS = 900
/** A connector starts once the later of its two shapes is this far along. */
const EDGE_AFTER_SHAPE = 0.55

export interface LeavingNode {
  node: NodeItem
  /** The document the shape was last part of: its layer, elevation and neighbours are read from here. */
  doc: ArchDocument
  /** 0 when it has just been removed … 1 when it is gone. */
  progress: number
  /**
   * Set when the shape is still in the diagram: a story's step took it off the stage (the shown set, §4.17).
   * `node` is then a picture of the shape as it stood, not the object the document holds.
   */
  unshown?: true
}

export interface LeavingEdge {
  edge: EdgeItem
  /** The document the connector was last part of: its route is the one it had there. */
  doc: ArchDocument
  progress: number
  /** Set when the connector is still in the diagram: a story's step took one of its shapes off the stage. */
  unshown?: true
}

const arrivingNodes = new Map<ID, number>()
const arrivingEdges = new Map<ID, number>()
const goneNodes = new Map<ID, { node: NodeItem; doc: ArchDocument; since: number; unshown?: true }>()
const goneEdges = new Map<ID, { edge: EdgeItem; doc: ArchDocument; since: number; unshown?: true }>()
/**
 * The arrivals that a change of the shown set started, each with the moment it was given: they are let go of
 * when the set stops being a story's, and an arrival the document started for the same thing since is not.
 */
const steppedInNodes = new Map<ID, number>()
const steppedInEdges = new Map<ID, number>()

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/** Decelerating: fast at first, settling gently. For fades and for connectors drawing themselves. */
export function easeOut(t: number): number {
  const u = 1 - clamp01(t)
  return 1 - u * u * u
}

/** Decelerating with a small overshoot, for a shape popping up to its size. */
export function easeOutBack(t: number): number {
  const u = clamp01(t) - 1
  const s = 1.4
  return 1 + (s + 1) * u * u * u + s * u * u
}

/**
 * Records what a change of the document added and removed. Pure bookkeeping: `now` is passed in.
 * Call it for every change of the diagram that is on the stage; with `animate` false (another document, another
 * diagram of it, a drag in progress, an export, reduced motion) everything simply is where it is.
 */
export function noteDocumentChange(prev: ArchDocument, next: ArchDocument, opts: { now: number; animate: boolean }): void {
  if (!opts.animate) {
    resetLiveChanges()
    return
  }
  const { now } = opts
  const addedNodes = Object.keys(next.nodes).filter((id) => !prev.nodes[id])
  const addedEdges = Object.keys(next.edges).filter((id) => !prev.edges[id])
  const step = addedNodes.length > 1 ? Math.min(STAGGER_MS, STAGGER_MAX_MS / (addedNodes.length - 1)) : 0
  addedNodes.forEach((id, i) => {
    goneNodes.delete(id)
    arrivingNodes.set(id, now + i * step)
  })
  addedEdges.forEach((id, i) => {
    const edge = next.edges[id]
    // A connector draws itself once the shapes it joins are (nearly) there.
    const ends = Math.max(arrivingNodes.get(edge.source.nodeId) ?? -Infinity, arrivingNodes.get(edge.target.nodeId) ?? -Infinity)
    const after = Number.isFinite(ends) ? ends + ARRIVE_MS * EDGE_AFTER_SHAPE : now
    goneEdges.delete(id)
    arrivingEdges.set(id, after + Math.min(i * (STAGGER_MS / 2), STAGGER_MAX_MS / 2))
  })
  for (const id of Object.keys(prev.nodes)) {
    if (next.nodes[id]) continue
    arrivingNodes.delete(id)
    goneNodes.set(id, { node: prev.nodes[id], doc: prev, since: now })
  }
  for (const id of Object.keys(prev.edges)) {
    if (next.edges[id]) continue
    arrivingEdges.delete(id)
    goneEdges.set(id, { edge: prev.edges[id], doc: prev, since: now })
  }
}

/** True while the thing is on its way in: it has been given a start and has not arrived yet. */
function onItsWayIn(map: Map<ID, number>, id: ID, now: number): boolean {
  const start = map.get(id)
  return start !== undefined && now - start < ARRIVE_MS
}

/** Everything a change of the shown set had put on its way is where it is: there, or gone. */
function settleShown(): void {
  for (const [id, start] of steppedInNodes) if (arrivingNodes.get(id) === start) arrivingNodes.delete(id)
  for (const [id, start] of steppedInEdges) if (arrivingEdges.get(id) === start) arrivingEdges.delete(id)
  steppedInNodes.clear()
  steppedInEdges.clear()
  for (const [id, gone] of goneNodes) if (gone.unshown) goneNodes.delete(id)
  for (const [id, gone] of goneEdges) if (gone.unshown) goneEdges.delete(id)
}

/**
 * Records what a change of the shown set (`useUI.shownNodeIds`: null is everything, §4.17) brought onto the stage
 * and took off it, in `doc`, the diagram on the stage. Pure bookkeeping, like `noteDocumentChange`: `now` is
 * passed in.
 *
 * With `animate` true (a story holds the set after the change: the specification's 6.6) a shape that comes into
 * the set arrives, a batch staggered, and a connector once both its ends are on the stage and nearly there; a
 * shape that goes out of the set leaves, and so does every connector that loses an end. They are still in the
 * diagram, so what leaves is answered by `leavingNodes` and `leavingEdges` with `unshown` set: for a shape a
 * picture of it as it stood, and only when it was drawn (not one on a hidden layer, nor one that had not been
 * drawn yet, nor one whose turn to arrive had not come). One that was still on its way in leaves from as far as
 * it had come: its `progress` begins part of the way through.
 *
 * With `animate` false (a person holds the set, or it was given back; an export, an explode or collapse,
 * reduced motion) the set applies at once, and whatever an earlier change of the set had put on its way is
 * where it is. What the document itself put on its way is left alone.
 */
export function noteShownChange(
  prev: readonly ID[] | null,
  next: readonly ID[] | null,
  doc: ArchDocument,
  opts: { now: number; animate: boolean },
): void {
  if (!opts.animate) {
    settleShown()
    return
  }
  const { now } = opts
  const before = prev ? new Set(prev) : null
  const after = next ? new Set(next) : null
  const was = (id: ID): boolean => before === null || before.has(id)
  const is = (id: ID): boolean => after === null || after.has(id)
  /** True for a shape that was drawn until this change. A connector was drawn when both its shapes were. */
  const drawn = (id: ID): boolean => !!doc.nodes[id] && wasOnStage(doc.nodes[id], doc)

  const ids = Object.keys(doc.nodes)
  const entering = ids.filter((id) => !was(id) && is(id))
  const leaving = ids.filter((id) => was(id) && !is(id))
  const edgesIn: EdgeItem[] = []
  const edgesOut: EdgeItem[] = []
  for (const edge of Object.values(doc.edges)) {
    const from = edge.source.nodeId
    const to = edge.target.nodeId
    const shownBefore = was(from) && was(to)
    const shownAfter = is(from) && is(to)
    if (!shownBefore && shownAfter) edgesIn.push(edge)
    else if (shownBefore && !shownAfter && drawn(from) && drawn(to)) edgesOut.push(edge)
  }

  const step = entering.length > 1 ? Math.min(STAGGER_MS, STAGGER_MAX_MS / (entering.length - 1)) : 0
  entering.forEach((id, i) => {
    goneNodes.delete(id)
    // One that the document is bringing in at this very moment (a shape drawn while a story holds the set) is on
    // its way already.
    if (onItsWayIn(arrivingNodes, id, now)) return
    arrivingNodes.set(id, now + i * step)
    steppedInNodes.set(id, now + i * step)
  })
  edgesIn.forEach((edge, i) => {
    goneEdges.delete(edge.id)
    if (onItsWayIn(arrivingEdges, edge.id, now)) return
    // A connector draws itself once the shapes it joins are (nearly) there; one whose shapes both stand, at once.
    const start = (id: ID): number => (onItsWayIn(arrivingNodes, id, now) ? arrivingNodes.get(id)! : -Infinity)
    const ends = Math.max(start(edge.source.nodeId), start(edge.target.nodeId))
    const ready = Number.isFinite(ends) ? Math.max(now, ends + ARRIVE_MS * EDGE_AFTER_SHAPE) : now
    const at = ready + Math.min(i * (STAGGER_MS / 2), STAGGER_MAX_MS / 2)
    arrivingEdges.set(edge.id, at)
    steppedInEdges.set(edge.id, at)
  })
  for (const id of leaving) {
    const arrived = arrivedSoFar(arrivingNodes, id, now)
    arrivingNodes.delete(id)
    steppedInNodes.delete(id)
    const node = doc.nodes[id]
    // Nothing leaves that was not seen: a step back taken while a part is still arriving finds shapes whose turn
    // in the batch had not come.
    if (arrived <= 0 || !wasOnStage(node, doc)) continue
    // The shape is still in the diagram, and its own view stops drawing it with this change. What leaves is a
    // picture of it as it stood: a shape object of its own, said to have been on the stage, which it was.
    const picture: NodeItem = { ...node }
    noteOnStage(picture, true)
    goneNodes.set(id, { node: picture, doc, since: now - leaveFrom(arrived) * LEAVE_MS, unshown: true })
  }
  for (const edge of edgesOut) {
    const arrived = arrivedSoFar(arrivingEdges, edge.id, now)
    arrivingEdges.delete(edge.id)
    steppedInEdges.delete(edge.id)
    if (arrived <= 0) continue
    goneEdges.set(edge.id, { edge, doc, since: now - leaveFrom(arrived) * LEAVE_MS, unshown: true })
  }
}

/** How far along its arrival a thing is at `now`: 0 when its turn has not come … 1 when it stands whole, or was never on its way. */
function arrivedSoFar(map: Map<ID, number>, id: ID, now: number): number {
  const start = map.get(id)
  return start === undefined ? 1 : clamp01((now - start) / ARRIVE_MS)
}

/**
 * Where in its leave a thing begins that was only `arrived` of its way in: 0 for one that stood whole, 1 (gone
 * already) for one that had not begun, and in between the moment of a leave at which a shape is as solid as it
 * had become by then (it fades in by `easeOut`, and out by the same curve). So a step back taken in the middle
 * of an arrival fades what was seen from as solid as it was, and nothing is shown whole first. Only how solid
 * it is carries over: the size of a leaving shape is its view's to draw, from full size down.
 */
function leaveFrom(arrived: number): number {
  const missing = 1 - clamp01(arrived)
  return 1 - Math.cbrt(1 - missing * missing * missing)
}

function progressOf(map: Map<ID, number>, id: ID, now: number): number {
  const start = map.get(id)
  if (start === undefined) return 1
  const t = (now - start) / ARRIVE_MS
  if (t >= 1) {
    map.delete(id)
    return 1
  }
  return clamp01(t)
}

/**
 * How far a shape is along its arrival: 0 (not there yet) … 1 (settled; also for every shape that is not
 * arriving at all). Linear: apply `easeOutBack` for size and `easeOut` for opacity. Cheap: call it every frame.
 */
export function nodeArrival(id: ID, now: number = performance.now()): number {
  return progressOf(arrivingNodes, id, now)
}

/** How far a connector is along drawing itself from its source to its target: 0 … 1 (see `nodeArrival`). */
export function edgeArrival(id: ID, now: number = performance.now()): number {
  return progressOf(arrivingEdges, id, now)
}

/** Shapes that have just been removed and are still to be drawn while they fade out. */
export function leavingNodes(now: number = performance.now()): LeavingNode[] {
  const out: LeavingNode[] = []
  for (const [id, gone] of goneNodes) {
    const progress = (now - gone.since) / LEAVE_MS
    if (progress >= 1) goneNodes.delete(id)
    else out.push({ node: gone.node, doc: gone.doc, progress: clamp01(progress), ...(gone.unshown && { unshown: true }) })
  }
  return out
}

/** Connectors that have just been removed and are still to be drawn while they fade out. */
export function leavingEdges(now: number = performance.now()): LeavingEdge[] {
  const out: LeavingEdge[] = []
  for (const [id, gone] of goneEdges) {
    const progress = (now - gone.since) / LEAVE_MS
    if (progress >= 1) goneEdges.delete(id)
    else out.push({ edge: gone.edge, doc: gone.doc, progress: clamp01(progress), ...(gone.unshown && { unshown: true }) })
  }
  return out
}

/** True while anything is arriving or leaving. */
export function liveChangesActive(now: number = performance.now()): boolean {
  for (const [id, start] of arrivingNodes) {
    if (now - start >= ARRIVE_MS) arrivingNodes.delete(id)
  }
  for (const [id, start] of arrivingEdges) {
    if (now - start >= ARRIVE_MS) arrivingEdges.delete(id)
  }
  for (const [id, gone] of goneNodes) {
    if (now - gone.since >= LEAVE_MS) goneNodes.delete(id)
  }
  for (const [id, gone] of goneEdges) {
    if (now - gone.since >= LEAVE_MS) goneEdges.delete(id)
  }
  return arrivingNodes.size + arrivingEdges.size + goneNodes.size + goneEdges.size > 0
}

/** Everything is where it is: nothing arriving, nothing lingering. */
export function resetLiveChanges(): void {
  arrivingNodes.clear()
  arrivingEdges.clear()
  goneNodes.clear()
  goneEdges.clear()
  steppedInNodes.clear()
  steppedInEdges.clear()
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Follows the document store and the shown set, and keeps the canvas rendering while things arrive and leave.
 * Call once at startup; returns a function that stops it.
 */
export function startLiveChanges(): () => void {
  let pumping = false
  const pump = (): void => {
    if (!liveChangesActive()) {
      pumping = false
      // One more frame, so everything is drawn settled.
      invalidate()
      return
    }
    invalidate()
    requestAnimationFrame(pump)
  }
  const keepDrawing = (): void => {
    if (!pumping && typeof requestAnimationFrame === 'function' && liveChangesActive()) {
      pumping = true
      requestAnimationFrame(pump)
    }
  }
  /** What holds for any arrival: not in a capture, not while a shape explodes or collapses, not with reduced motion. */
  const mayMove = (): boolean => !useUI.getState().exporting && useUI.getState().diagramTransition === null && !reducedMotion()
  const stopDoc = useDoc.subscribe((state, prev) => {
    if (state.doc === prev.doc) return
    const sameDiagram = state.doc.id === prev.doc.id && (state.doc.openDiagramId ?? null) === (prev.doc.openDiagramId ?? null)
    const animate = sameDiagram && !state.inGesture() && mayMove()
    noteDocumentChange(prev.doc, state.doc, { now: performance.now(), animate })
    keepDrawing()
  })
  const stopShown = useUI.subscribe((state, prev) => {
    if (state.shownNodeIds === prev.shownNodeIds) return
    // Parts arrive and leave with a story's steps (the specification's 6.6). A set a person holds applies at
    // once, and when the set is given back (null: the stage has stopped telling) everything is there at once.
    const animate = (state.shownBy === 'story' || state.shownBy === 'phase') && state.shownNodeIds !== null && mayMove()
    noteShownChange(prev.shownNodeIds, state.shownNodeIds, useDoc.getState().doc, { now: performance.now(), animate })
    keepDrawing()
  })
  return () => {
    stopDoc()
    stopShown()
    resetLiveChanges()
  }
}
