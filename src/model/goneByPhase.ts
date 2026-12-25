import { phasesOf, ranksOf, thereAsOf } from './phases'
import type { Phased } from './phases'
import type { ArchDocument, ID } from './types'

const NONE: ReadonlySet<ID> = new Set()

type Drawing = Pick<ArchDocument, 'nodes' | 'phases'>

/** The shapes of the open diagram of which `asked` says yes as of a later phase, by its rank. None for a null, for the first phase and for a word that is no phase. */
function shapesAsOf(doc: Drawing, phaseId: ID | null, asked: (shape: Phased, at: number, ranks: ReadonlyMap<ID, number>) => boolean): ReadonlySet<ID> {
  const ranks = ranksOf(phasesOf(doc))
  const at = phaseId === null ? undefined : ranks.get(phaseId)
  if (at === undefined || at === 0) return NONE
  return new Set(Object.values(doc.nodes).flatMap((shape) => (asked(shape, at, ranks) ? [shape.id] : [])))
}

/** True for what has come in by the phase of that rank, whether it is gone by then or not (`thereAsOf` of its coming alone). */
const cameInBy = (shape: Phased, at: number, ranks: ReadonlyMap<ID, number>): boolean => thereAsOf({ phase: shape.phase }, at, ranks)

/**
 * The shapes of the open diagram that are gone by a later phase: each has come in by then and is there no more
 * (`thereAsOf`). A move made with that phase in hand leaves them where they are: the phase draws them nowhere.
 */
export function goneBy(doc: Drawing, phaseId: ID | null): ReadonlySet<ID> {
  return shapesAsOf(doc, phaseId, (shape, at, ranks) => cameInBy(shape, at, ranks) && !thereAsOf(shape, at, ranks))
}

/**
 * The shapes of the open diagram that come in after a later phase. The stage does not draw them while that
 * phase is shown, and no phase up to it does: a zone that moves with that phase in hand carries them in their
 * own place.
 */
export function comesAfter(doc: Drawing, phaseId: ID | null): ReadonlySet<ID> {
  return shapesAsOf(doc, phaseId, (shape, at, ranks) => !cameInBy(shape, at, ranks))
}

/**
 * The shapes of the open diagram that come in with a later phase, asked of the first phase. The stage does not
 * draw them while the first phase is shown; a zone that is moved on its layer or goes to another layer then
 * takes those that stand in it along, and their own phase then draws them inside the zone. A null, a later phase and a word that is no
 * phase answer none.
 */
export function comesAfterFirst(doc: Drawing, phaseId: ID | null): ReadonlySet<ID> {
  const ranks = ranksOf(phasesOf(doc))
  if (phaseId === null || ranks.get(phaseId) !== 0) return NONE
  return new Set(Object.values(doc.nodes).flatMap((shape) => (cameInBy(shape, 0, ranks) ? [] : [shape.id])))
}
