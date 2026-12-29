import { factoryGraph, openScenario } from '../../../factory'
import type { FactoryGraph } from '../../../factory/engine/types'
import { shapeName } from '../../../factory/story/captions'
import { linkOfHop } from '../../../factory/story/path'
import { isTour } from '../../../model/factory'
import { useDoc } from '../../../store/docStore'
import { useDocWithShapesOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { graphAsDrawn } from '../../lineCard/graphAsDrawn'
import { nextStep } from './nextStep'
import type { NextStep, Selected } from './nextStep'
import { useStory, useWaysOnNow, waysOnNow } from './store'

/**
 * `nextStep()` for the app as it stands: the ways on, the steps, what is selected and whether Record is on, read
 * from the stores, each shape by the name that the stage draws. The same object for as long as none of those
 * changed, so a control can ask at every render.
 */

/** The one selected shape or connector of the diagram on the stage, with the name a sentence calls it by. */
function selectedThing(graph: FactoryGraph): Selected | null {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length + edgeIds.length !== 1) return null
  const diagram = useDoc.getState().doc.openDiagramId ?? null
  if (nodeIds.length === 1) {
    const [node] = nodeIds
    for (const station of graph.stations.values()) {
      if (station.nodeId === node && station.diagram === diagram) return { node, diagram, name: shapeName(station) }
    }
    return { node, diagram, name: 'that shape' }
  }
  const [edge] = edgeIds
  for (const link of graph.links.values()) {
    if (link.edgeId === edge && link.diagram === diagram) return { edge, diagram, name: shapeName(graph.stations.get(link.to)) }
  }
  return { edge, diagram, name: 'where that connector leads' }
}

let read: { from: readonly unknown[]; value: NextStep } | null = null

export function nextStepNow(): NextStep {
  const graph = graphAsDrawn(factoryGraph())
  const scenario = openScenario()
  const { recording } = useStory.getState()
  const from = [graph, scenario, useUI.getState().selection, useDoc.getState().doc.openDiagramId, recording]
  if (read && read.from.every((value, i) => value === from[i])) return read.value
  const now = waysOnNow()
  const value = nextStep({
    recording,
    tour: isTour(scenario),
    from: now.from,
    ways: now.ways,
    steps: scenario.steps,
    roleOf: (hop) => linkOfHop(graph, hop)?.role,
    endsOf: (way) => {
      const link = linkOfHop(graph, way.hop)
      return { from: shapeName(link && graph.stations.get(link.from)), to: shapeName(link && graph.stations.get(link.to)) }
    },
    selected: selectedThing(graph),
  })
  read = { from, value }
  return value
}

/** `nextStepNow()` for a component: it draws again when the drawing, a name on the stage, the scenario, the selection or Record changes. */
export function useNextStep(): NextStep {
  useWaysOnNow()
  useDocWithShapesOnStage()
  useUI((state) => state.selection)
  useDoc((state) => state.doc.openDiagramId)
  useStory((state) => state.recording)
  return nextStepNow()
}
