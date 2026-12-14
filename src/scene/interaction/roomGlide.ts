import { homeLoopRoom } from '../../geometry/homeLoopRoom'
import type { HomeLoopMove, HomeLoopRoom } from '../../geometry/homeLoopRoom'
import { matesOf } from '../../model/group'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { easeInOut } from '../../remote/glide'
import { beforeGesture, getDoc, previewHeld, useDoc } from '../../store/docStore'
import { isLayerInert } from '../../store/selectors'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { nameOnStage } from '../nodes/labelLayout'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { bendsWithin } from './zones'

/**
 * Room for a loop while it is still dragged: the shapes that the new line would cover step aside as a preview,
 * before the release decides whether they stay.
 *
 * The preview is the bracket of the document store, opened here and marked as a preview (`previewHeld`), so
 * that nothing of it is kept in the browser, sent to a file or put into the history. Places alone are written
 * into it. Whoever holds it ends it: `back` puts every shape where it was, to the number, and `kept` closes it
 * as one step of Undo with whatever the release laid inside it.
 */

/** How long the pointer rests on a shape before the shapes under the new line step aside: a pointer that only crosses a shape moves nothing. */
export const REST_MS = 150
/** How long the shapes take to their places. */
export const GLIDE_MS = 160
/** Two frames of the glide that come further apart than this are too slow to read as a movement: the shapes land at once. */
export const SLOW_FRAME_MS = 50

/** Calls `then` once the pointer has rested, unless the answer is called first: it ends the wait. */
export function afterRest(then: () => void): () => void {
  const timer = setTimeout(then, REST_MS)
  return () => clearTimeout(timer)
}

/**
 * The room that a loop from `home` to `end` needs on a drawing, as the one rule says it (`homeLoopRoom`), asked
 * of the shapes as the stage draws them. Null where the line covers no shape, and where a shape that would step
 * aside is of a group: it would leave its group behind, so no room is made for that loop.
 */
export function roomAsked(doc: ArchDocument, home: ID, end: ID, shown: ReadonlySet<ID>, crowdedBefore: ReadonlySet<ID>): HomeLoopRoom | null {
  const room = homeLoopRoom(withShapesOnStage(doc), home, end, { shown, crowdedBefore, inert: isLayerInert, nameOnStage: (shape) => nameOnStage(shape) })
  if (room.covered.length === 0 || room.moves.some(({ id }) => matesOf(doc, id).length > 0)) return null
  return room
}

/** A drawing with every shape of these moves on its place: what a release would leave. */
export function withMoves(doc: ArchDocument, moves: readonly HomeLoopMove[]): ArchDocument {
  return { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(moves.map(({ id, to }) => [id, { ...doc.nodes[id], position: to }])) } }
}

/** Shapes that stand aside, or are on their way there, inside a bracket that holds a preview. */
export interface Aside {
  /** The document as it stood before the first shape moved: what the pointer is asked against while the preview stands. */
  readonly base: ArchDocument
  /** How many shapes step aside. */
  readonly count: number
  /** Whether the bracket is still the one that was opened here: nobody has closed it or moved it to another base. */
  mine(): boolean
  /** Every shape is back where it was, to the number, at once: the bracket is cancelled. */
  back(): void
  /** The shapes stand on their places, and the bracket closes as one step of Undo with what was laid inside it; where `made` is false it is cancelled. */
  kept(made: boolean): void
  /** Puts every shape on its place at once, where some are still on their way. */
  land(): void
  /** No frame is asked for any more and the bracket is nobody's preview: for a bracket that somebody else took. */
  letGo(): void
}

/**
 * Opens the bracket as a preview and sends these shapes to their places: over `GLIDE_MS`, or at once where the
 * system asks for less motion or a frame comes too late. A connector with bend points between two shapes that
 * make the same move takes its bends along, as when a hand moves the two; no bend point is removed. The moves
 * are read before the bracket opens, and a throw from its opening to the first frame ends it here.
 * @param failed told where a frame of the glide throws, before the error goes on
 */
export function stepAside(moves: readonly HomeLoopMove[], failed: () => void): Aside {
  const base = getDoc()
  const ways = moves.map(({ id, to }) => ({ id, from: { ...base.nodes[id].position }, to }))
  const by = new Map(ways.map(({ id, from, to }) => [id, { x: to.x - from.x, z: to.z - from.z }]))
  const bends = bendsWithin(base, [...by.keys()]).flatMap((edge) => {
    const [source, target] = [by.get(edge.source.nodeId), by.get(edge.target.nodeId)]
    return source && target && source.x === target.x && source.z === target.z ? [{ id: edge.id, from: edge.waypoints.map((bend) => ({ ...bend })), by: source }] : []
  })
  let frame: number | null = null
  let landed = false

  const mine = (): boolean => beforeGesture() === base
  const stop = (): void => {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
  }
  /** Writes the places `share` of the way (0 … 1); at 1 each is its place itself, on the offset to the grid that the shape had. */
  const place = (share: number): void => {
    const between = (from: Vec2, to: Vec2): Vec2 => (share >= 1 ? { ...to } : { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share })
    useDoc.getState().apply((draft) => {
      for (const { id, from, to } of ways) Object.assign(draft.nodes[id].position, between(from, to))
      for (const { id, from, by: delta } of bends) draft.edges[id].waypoints?.forEach((bend, at) => Object.assign(bend, between(from[at], { x: from[at].x + delta.x, z: from[at].z + delta.z })))
    })
  }
  const land = (): void => {
    stop()
    if (landed || !mine()) return
    landed = true
    place(1)
  }
  const letGo = (): void => {
    stop()
    previewHeld(false)
  }

  const back = (): void => {
    const held = mine()
    letGo()
    if (held) useDoc.getState().cancel()
  }
  /** One frame of the glide: the shapes that far on their way, or on their places where the time is up or the frame came late. */
  let began: number | null = null
  let last = 0
  const step = (now: number): void => {
    frame = null
    try {
      if (!mine()) return
      if (began !== null && now - last > SLOW_FRAME_MS) return land()
      began ??= now
      last = now
      const share = (now - began) / GLIDE_MS
      if (share >= 1) return land()
      place(easeInOut(share))
      frame = requestAnimationFrame(step)
    } catch (error) {
      back()
      failed()
      throw error
    }
  }

  try {
    useDoc.getState().begin()
    previewHeld(true)
    if (prefersReducedMotion()) land()
    else frame = requestAnimationFrame(step)
  } catch (error) {
    // Nothing is handed back to end the bracket by: it ends here.
    back()
    throw error
  }

  return {
    base,
    count: moves.length,
    mine,
    land,
    letGo,
    back,
    kept(made) {
      land()
      const held = mine()
      letGo()
      if (!held) return
      if (made) useDoc.getState().commit()
      else useDoc.getState().cancel()
    },
  }
}
