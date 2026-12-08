import { STEP_CHANGED } from '../../flags/words'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { flagsIn, useFlags } from '../../store/flags'
import { Pennant } from './Pennant'
import './flags.css'

/** The attribute a flagged row's flag names its flags by, for the press that takes them (./listen.ts). */
export const STEP_FLAGS = 'data-step-flags'

/**
 * The small red flag on the row of a story's step that somebody else added, reworded or moved, until the row
 * is pressed or the flags are cleared. A pennant and no dot: a round red dot on a row is a step that failed.
 * `steps`: the steps the row tells. Nothing where none of them is flagged.
 */
export function StepFlag({ steps }: { steps: readonly ID[] }) {
  const drawing = useDoc((state) => state.doc.id)
  const runs = useFlags((state) => state.runs[drawing])
  const keys = flagsIn(runs)
    .filter((flag) => flag.changed.kind === 'step' && steps.includes(flag.changed.id))
    .map((flag) => flag.key)
  if (keys.length === 0) return null
  return (
    <span className="step-flag" title={STEP_CHANGED} {...{ [STEP_FLAGS]: keys.join(' ') }}>
      <Pennant />
      <span className="story-hidden">, {STEP_CHANGED.toLowerCase()}</span>
    </span>
  )
}
