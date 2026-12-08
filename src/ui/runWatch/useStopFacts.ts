import { useRun } from '../../factory'
import { runStandsAtStop } from '../../factory/breakStop'
import { useRunDebug } from '../../store/runDebug'
import { stopFacts } from './facts'
import type { WatchFacts } from './rows'

/** True while the run stands at its stop, asked again whenever the run's stop or its playhead changes. */
export function useStandsAtStop(): boolean {
  useRunDebug((s) => s.stopped)
  useRun((s) => s.time)
  useRun((s) => s.playing)
  return runStandsAtStop()
}

/** What the watch is made from (./facts.ts): null from the moment the run no longer stands at its stop. */
export function useStopFacts(): WatchFacts | null {
  return useStandsAtStop() ? stopFacts() : null
}
