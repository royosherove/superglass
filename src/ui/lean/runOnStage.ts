import { factoryGraph, useRun } from '../../factory'
import { useDoc } from '../../store/docStore'
import { runOnStage } from '../factory/readout'

/**
 * Whether a run is on the stage, as the run bar counts it (a record of a drawing in which nothing takes part
 * is none), for a component: asked again when the run or the drawing changes. The simple UI's lines ask it for
 * what the bar would say or do where the bar is not on the drawing (./ToolLine.tsx, ./FootLine.tsx).
 */
export function useRunOnStage(): boolean {
  const run = useRun((s) => s.run)
  return useDoc(() => runOnStage(run, factoryGraph()))
}
