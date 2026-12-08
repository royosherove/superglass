import { flowEngine, useSim } from '../../sim/simStore'
import { flowStandsAtStop } from '../../store/runDebug'

/**
 * True while Basic's data flow stands at the stop a breakpoint made: the store's one reading of it
 * (`flowStandsAtStop`), with the flow's own values handed in. The sentence of the stop and its larger mark ask
 * this. The flow's clock itself asks src/factory/breakStop.ts after each step it played, and pauses.
 */
export function flowAtStop(): boolean {
  return flowStandsAtStop(useSim.getState().playing, () => flowEngine.stats.time)
}
