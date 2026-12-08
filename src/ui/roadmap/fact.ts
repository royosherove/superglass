import { phaseFactSaid, workingOutSaid } from '../../api/roadmapText'
import type { RoadmapNumber } from '../../api/roadmapText'
import type { ID } from '../../model/types'
import { useRoadmapChoice } from './choice'
import { useRoadmapNumbers } from './numbers'

/**
 * The one short fact of a phase as the window says it: a sentence in EVERY state. The number chosen, with what
 * it was; "Working out…" while the numbers do not stand, over what they will be from (and alone for a phase so
 * new that no row is read for it yet); why a phase has no number. While it is worked out it also says what it
 * stood as (`stood`), so that a card that says it in two lines keeps its two lines.
 */
export function phaseFactNow(phase: ID, which: RoadmapNumber = useRoadmapChoice.getState().which): { say: string; from?: string; stood?: string } {
  const numbers = useRoadmapNumbers.getState()
  const stands = phaseFactSaid(numbers.roadmap, phase, which)
  if (numbers.working) return { ...workingOutSaid(numbers.asked), stood: stands?.say }
  return stands ?? workingOutSaid(null)
}
