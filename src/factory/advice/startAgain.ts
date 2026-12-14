import type { ArchDocument, ID, ScenarioStep } from '../../model/types'
import { mayStartAgain } from '../engine/told'
import type { FactoryGraph, Station } from '../engine/types'
import { callsOnlyFrom, standsThereWords, startOf } from './callAlone'
import { nameOf } from './rules'
import type { Fix } from './types'

/**
 * The shape at which a step that cannot happen could start the work again (`ScenarioStep.startsAgain`): the
 * shape it leaves, where that is one at which the engine starts work. Undefined for a step of several hops
 * (the work starts again on a step of one hop alone), for a step whose connector is gone, for a step that
 * already says so, and for a call alone, which has fixes of its own (callAlone.ts).
 * Read from the graph alone: an operation that writes four hundred steps asks it of each.
 */
export function startsAgainAt(graph: FactoryGraph, step: ScenarioStep): Station | undefined {
  const from = (step.hops ?? []).length === 1 ? startOf(graph, step) : undefined
  return from && !step.startsAgain && mayStartAgain(from) && !callsOnlyFrom(graph, step) ? from : undefined
}

/** The id of the fix that starts the work again at the shape a step leaves. */
export const START_AGAIN_FIX = 'startAgain'

/**
 * The fix of a step that cannot happen because the work is elsewhere: the step says that the work starts again
 * at the shape it leaves. None where that would not cure it: no such shape (`startsAgainAt`), or the told work
 * stands at that very shape and does not take the hop.
 */
export function startAgainFixes(doc: ArchDocument, graph: FactoryGraph, scenario: ID, step: ID): Fix[] {
  const told = doc.factory?.scenarios?.find((one) => one.id === scenario)
  const place = told?.steps.findIndex((one) => one.id === step) ?? -1
  const from = told && place >= 0 ? startsAgainAt(graph, told.steps[place]) : undefined
  if (!told || !from || standsThereWords(graph, told, place) !== null) return []
  return [
    {
      id: START_AGAIN_FIX,
      label: `Start the work again at ${nameOf(from)}`,
      say: `Step ${place + 1} now starts the work again at ${nameOf(from)}.`,
      apply: (draft) => {
        const laid = draft.factory?.scenarios?.find((one) => one.id === scenario)?.steps.find((one) => one.id === step)
        if (laid) laid.startsAgain = true
        return { nodes: [], edges: [] }
      },
    },
  ]
}
