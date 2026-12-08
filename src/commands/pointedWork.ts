import type { ID } from '../model/types'

/**
 * The piece of work the pointer is over on the stage, for `run.follow` ("Follow the piece of work under the
 * pointer, or the first": docs/design/ai-factory-core.md, 7.1). The stage, which knows what its items are, says
 * so as the pointer enters and leaves them; a key press has no pointer event of its own to ask.
 *
 * A piece of work is named by its case (`RunItem.case`), which is what `useRun.follow` takes.
 */

let pointed: number | null = null
/** The shape the piece under the pointer rests at; null while the pointer is over none, or over one that travels a connector. */
let restsAt: ID | null = null

/**
 * Says which piece of work the pointer is over now, null when it is over none; and the shape it rests at, where
 * it rests at one (the tile of the work inside a shape rests at that shape, and is no piece to follow).
 */
export function setPointedWork(caseId: number | null, shape: ID | null = null): void {
  pointed = caseId !== null && Number.isFinite(caseId) ? caseId : null
  restsAt = shape
}

/**
 * The shape the piece of work under the pointer rests at, or null: a right click on such a piece is a right
 * click on that shape (src/scene/overlay/menuTarget.ts). The tile takes the pointer, so the scene hovers no shape there.
 */
export function pointedShape(): ID | null {
  return restsAt
}

/** The piece of work the pointer is over, or null. */
export function pointedWork(): number | null {
  return pointed
}
