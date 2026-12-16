import { openScenario, runBeats, runNamesGraph, runReader, useRun } from '../../../factory'
import type { Beat } from '../../../factory/engine/types'
import { stopsAsShown } from '../../../factory/movie/times'
import { useDoc } from '../../../store/docStore'

/**
 * The stops of the run on the stage, each with the words the stage shows at it: what the time line of a film is
 * made of on this page, for Play on the Movie view's card and for the recorder alike.
 */
export function stopsOnStage(): readonly Beat[] {
  const beats = runBeats()
  const { run } = useRun.getState()
  const reader = runReader()
  if (!run || !reader) return beats
  return stopsAsShown({ doc: useDoc.getState().doc, graph: runNamesGraph(), run, reader, scenario: openScenario() }, beats)
}
