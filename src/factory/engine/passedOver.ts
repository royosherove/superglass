import type { ID, Scenario } from '../../model/types'
import { checkScenario } from './graph'
import type { FactoryGraph } from './types'

/**
 * The steps of a story that the engine passes over when it tells it: they cannot happen, or they name no connector
 * that work travels. Written once: the engine's ways on (`ways.ts`), recording's ways (`../story/path.ts`) and a
 * click while a story is recorded (`../story/clicks.ts`) ask it before they offer or add a step, so that none of
 * them offers one the engine would refuse.
 *
 * Not in `toldSteps.ts`: this one asks the engine (`checkScenario` tells the story), and `told.ts`, which the run
 * is made with, reads `toldSteps.ts`. In one file the two would make a circle of imports.
 */
export function passedOver(graph: FactoryGraph, scenario: Scenario): Set<ID> {
  const out = new Set<ID>()
  for (const problem of checkScenario(graph, scenario)) {
    if (problem.code !== 'stepCannotHappen' && problem.code !== 'stepWithoutConnector') continue
    if ('scenario' in problem.at && problem.at.step !== undefined) out.add(problem.at.step)
  }
  return out
}
