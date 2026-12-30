import { runNamesGraph, stageScope, useRun } from '../../factory'
import type { FactoryGraph } from '../../factory/engine'
import type { StationId } from '../../model/types'
import { useDoc } from '../../store/docStore'

/**
 * The graph the run on the stage names its shapes in, and the diagram on the stage as that run names it ('' the
 * main one). A run of the open inner diagram alone (the core's I7) names its shapes as if that diagram were the
 * main one: its graph is the graph of that diagram, and its scope is ''.
 */
export function stageOfRun(): { graph: FactoryGraph; scope: StationId } {
  const alone = useRun.getState().alone && (useDoc.getState().doc.openDiagramId ?? null) !== null
  return { graph: runNamesGraph(), scope: alone ? '' : stageScope() }
}
