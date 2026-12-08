import { leadCase } from '../factory/story/path'
import type { FactoryRun } from '../model/types'

/** The part of a scenario a run is of: the model's own two, which the run store calls `RunPart`. */
type RunPart = FactoryRun['part']

/**
 * The piece of work in hand: the one a run is read by wherever it is debugged. The ring of the shape that
 * works on it reads it here, and whatever debugs a run after it reads this one answer, so that no two of them
 * ever speak of two pieces at once.
 *
 * It is the piece a person follows. With none followed, a run of one piece of work (the part `'lead'`: Build
 * and Story show the scenario's own piece and nothing else) has that piece in hand, because there is no other
 * to mean. A run of the load with none followed has none: every piece is as much in hand as the next.
 */
export function pieceInHand(followCase: number | null, part: RunPart, run: FactoryRun | null): number | null {
  if (followCase !== null) return followCase
  if (part !== 'lead' || !run) return null
  const own = leadCase(run)
  return own < 0 ? null : own
}
