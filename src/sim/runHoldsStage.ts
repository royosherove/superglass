import { useRun } from '../factory/runStore'
import type { RunState } from '../factory/runStore'

/**
 * True where the run of the store has the stage: it counts a step, or it holds a piece of work. Play is its own
 * there, and no dot of the data flow is sent beside it. An empty run, with no step and no piece of work, has it
 * not: presenting, a link that plays and a step key make one on a drawing where nothing takes part in a run, and
 * the flows and the loops of the drawing play alone beside it, as if no run stood. Both counts are of one state
 * of the store, which publishes a run and its steps in one write.
 */
export const runHoldsStage = ({ run, beats }: Pick<RunState, 'run' | 'beats'> = useRun.getState()): boolean =>
  run !== null && (beats > 0 || run.items.length > 0)
