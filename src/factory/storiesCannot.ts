import type { ArchDocument, ID, Scenario } from '../model/types'
import { checkScenario } from './engine/graph'
import type { FactoryGraph } from './engine/types'

/** How many steps of one story cannot happen on a drawing that was read as a factory. */
export const cannotHappen = (graph: FactoryGraph, story: Scenario): number => checkScenario(graph, story).filter((problem) => problem.code === 'stepCannotHappen').length

/**
 * How many steps of each scenario's story cannot happen as the drawing stands, by the scenario's id. Empty where
 * the engine cannot read the drawing: nothing is said of its stories then. The drawing is read as a factory at the
 * first scenario that has a step: where none has one, it is not read. The caller hands in how the drawing is read:
 * a batch reads it as it stands between two of its operations.
 */
export function stepsThatCannot(doc: ArchDocument, read: (doc: ArchDocument) => FactoryGraph): Map<ID, number> {
  const out = new Map<ID, number>()
  try {
    let graph: FactoryGraph | undefined
    for (const scenario of doc.factory?.scenarios ?? []) {
      if (!scenario?.steps?.length) continue
      graph ??= read(doc)
      out.set(scenario.id, cannotHappen(graph, scenario))
    }
  } catch {
    out.clear()
  }
  return out
}

/** How many stories have more steps that cannot happen after a change than they had before it. */
export function storiesWorse(before: ReadonlyMap<ID, number>, after: ReadonlyMap<ID, number>): number {
  return [...after].filter(([id, steps]) => steps > (before.get(id) ?? 0)).length
}
