import { factoryGraph, openScenario, useRun } from '../../../../factory'
import { triedRows } from '../../../../factory/bottleneck'
import type { Tried } from '../../../../factory/bottleneck'
import type { FactoryGraph } from '../../../../factory/engine'
import type { Scenario } from '../../../../model/types'
import { keptFor, useBottleneck } from '../store'

/** What the rows were last made from, and the rows. */
let last: { scenario: Scenario; trail: unknown; kept: unknown; graph: FactoryGraph; rows: Tried[] } | null = null

/**
 * The rows of the dock "Tried" with the drawing handed in (ai-factory-toc.md, T3.5):
 * `triedRows` of the scenario in hand, the runtime's trail, what the view's store kept and the drawing. With the
 * drawing a round before is named by its changes in words ("Before, on top of Reviewers: works all hours:"), and
 * two rounds that kept one thing with two numbers are two lines, each over its own rows. Read by the dock and by
 * "Copy the bottleneck as text", so that the copy lists the rounds as the exported file does: the dock hands the
 * drawing by the names that the stage draws, the copy by those of the file. Asked once for the same four.
 *
 * What a thing to try is held against stays the session's (`triedNow`): it reads the rows of the round in hand,
 * which are the same either way.
 */
export function triedWithDrawing(graph: FactoryGraph = factoryGraph()): readonly Tried[] {
  const scenario = openScenario()
  const trail = useRun.getState().tried
  const kept = keptFor(useBottleneck.getState(), scenario.id)
  if (!last || last.scenario !== scenario || last.trail !== trail || last.kept !== kept || last.graph !== graph) {
    last = { scenario, trail, kept, graph, rows: triedRows(scenario, trail, kept, graph) }
  }
  return last.rows
}
