import { factoryGraph, openScenario, stageScope } from '../../factory'
import { scenariosOf } from '../../model/factory'
import type { ID, Scenario } from '../../model/types'
import { syncFlowTopology } from '../../sim/runtime'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { workLeaves } from '../../workMark/leaves'
import { kindInRun } from './inRun'

/**
 * Where what travels starts in the open diagram, in its one place: "Give every source its own colour" marks
 * these shapes and says when there is none left to mark (./commands.ts).
 */

/** The shapes of the main diagram where a scenario sends its work in (it may start it at any shape, a source or not). */
function sentInAt(scenario: Scenario): ID[] {
  return scenario.starts.flatMap((start) => (start.at.diagram === undefined ? [start.at.node] : []))
}

/**
 * Where the work of AI factory's open diagram starts, in EVERY scenario of the drawing
 * (a person who chooses another scenario afterwards finds its work marked too): where the scenario in hand
 * sends its work in, then every source of the diagram, then where the other scenarios send theirs in. In a
 * diagram inside a shape: its ways in.
 */
function workStarts(): ID[] {
  const graph = factoryGraph()
  const scope = stageScope()
  if (scope !== '') return (graph.stations.get(scope)?.inner?.entries ?? []).flatMap((id) => graph.stations.get(id)?.nodeId ?? [])
  const inHand = openScenario()
  const others = scenariosOf(useDoc.getState().doc).filter((scenario) => scenario.id !== inHand.id)
  return [...new Set([...sentInAt(inHand), ...graph.entries, ...others.flatMap(sentInAt)])]
}

/**
 * The shapes of the open diagram where what travels starts. In Basic: the shapes that send data on their own.
 * In AI factory: where the scenarios of the drawing send their work in and every source of the diagram, in
 * the order of `workStarts`; in a diagram inside a shape, its ways in. Never a shape that work cannot leave (a
 * budget): there is nothing of it to mark.
 */
export function sources(): ID[] {
  if (useUI.getState().appMode !== 'factory') return [...syncFlowTopology().sources]
  return workStarts().filter((id) => workLeaves(kindInRun(id)))
}

/** Of those, the ones that have no mark yet. */
export function unmarkedSources(): ID[] {
  const { nodes } = useDoc.getState().doc
  return sources().filter((id) => nodes[id] !== undefined && nodes[id].mark === undefined)
}
