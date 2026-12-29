import { stageScope } from '../../factory'
import type { FactoryGraph } from '../../factory/engine/types'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { shapeName } from '../wrap/words'

/** The last answer, and what it was made from: many sentences ask for one drawing while it stands. */
let last: { graph: FactoryGraph; drawn: ArchDocument; named: FactoryGraph } | null = null

/**
 * That graph with the shapes of the open diagram named as the stage draws them; the graph itself where it names
 * them so. It is read from the document, and the stage may draw a shape under another name: from a phase on, or
 * at a step of a told story. Whoever says a sentence of the graph beside the stage asks here. The same graph and
 * the same drawing give the same object. A component that asks also hears `useDocWithShapesOnStage`.
 */
export function graphAsDrawn(graph: FactoryGraph): FactoryGraph {
  const { doc } = useDoc.getState()
  const drawn = withShapesOnStage(doc)
  if (drawn === doc) return graph
  if (last?.graph === graph && last.drawn === drawn) return last.named
  const scope = stageScope()
  const renamed = Object.values(drawn.nodes).flatMap((shape) => {
    const id = scope === '' ? shape.id : `${scope}/${shape.id}`
    const station = shape === doc.nodes[shape.id] ? undefined : graph.stations.get(id)
    return station ? [[id, { ...station, label: shapeName(shape) }] as const] : []
  })
  const named = renamed.length === 0 ? graph : { ...graph, stations: new Map([...graph.stations, ...renamed]) }
  last = { graph, drawn, named }
  return named
}
