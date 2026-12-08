import type { Mesh } from 'three'
import type { ID } from '../../model/types'
import type { Box } from '../factory/plateLayout'

/*
 * Where the marks of the breakpoints stand on the stage, for the page: the marks take no pointer in the scene
 * (a press there is the shape's under it), so whoever wants to know that a pointer rests on one reckons it from
 * these (src/ui/runWatch). ./BreakMarks.tsx hands them over as it draws; nothing here asks for a drawing.
 */

/** A mark as the last drawing stood it: its shape, whether it is the mark of the stop, and its room in pixels of the stage. */
export interface BreakMark {
  shape: ID
  stopped: boolean
  box: Box
}

let marks: readonly BreakMark[] = []
const listeners = new Set<() => void>()

/** A mark that is on the stage, read off its stamp as `standAt` wrote it; null for one that has no room there. */
function markOf(stamp: Mesh, stopped: boolean): BreakMark | null {
  const box = stamp.userData.box as Box | null
  return box ? { shape: (stamp.userData.standing as { shape: ID }).shape, stopped, box } : null
}

/** True where two marks are of the same shape, the same kind and stand in the same room. */
export function sameMark(a: BreakMark, b: BreakMark): boolean {
  return a.shape === b.shape && a.stopped === b.stopped && a.box.x === b.box.x && a.box.y === b.box.y && a.box.width === b.box.width && a.box.height === b.box.height
}

/** Takes the marks of a drawing: the plain stamps that are in use, and the mark of the stop where the run stands at one. A drawing that hands the same says nothing. */
export function setBreakMarks(stamps: readonly Mesh[], stopped: Mesh | null): void {
  const next = [...stamps.map((stamp) => markOf(stamp, false)), stopped && markOf(stopped, true)].filter((mark) => mark !== null)
  if (next.length === marks.length && next.every((mark, index) => sameMark(mark, marks[index]))) return
  marks = next
  for (const listener of listeners) listener()
}

/** The marks as the last drawing stood them. */
export function breakMarks(): readonly BreakMark[] {
  return marks
}

/** Tells `listener` whenever a mark came, went, changed its room or its shape, or became the stop's; the answer ends the telling. */
export function onBreakMarks(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
