import { factoryGraph, graphOfRun } from '../../factory'
import type { FactoryGraph, Station } from '../../factory/engine/types'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { usePartOnStage, withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { asPhaseDraws } from '../find/drawingItems'
import { shapeName } from '../wrap/words'

/** The last answer for each graph, and what it was made from: many sentences ask for one drawing while it stands. */
type Answers = WeakMap<FactoryGraph, { drawn: ArchDocument; ofRun: FactoryGraph; named: FactoryGraph }>
const asDrawn: Answers = new WeakMap()
const underPhase: Answers = new WeakMap()

/** That graph with the shapes of the open diagram named as `drawn` has them where the document does not, in every copy of that diagram; those of another diagram as the drawing of the run names them. */
function namedBy(answers: Answers, graph: FactoryGraph, drawn: ArchDocument): FactoryGraph {
  const { doc } = useDoc.getState()
  const ofRun = graphOfRun()
  if (drawn === doc && ofRun === graph) return graph
  const last = answers.get(graph)
  if (last?.drawn === drawn && last.ofRun === ofRun) return last.named
  const open = doc.openDiagramId ?? null
  const nameOf = (station: Station): string => {
    if (station.diagram !== open) {
      const same = ofRun.stations.get(station.id)
      return same?.nodeId === station.nodeId && same.diagram === station.diagram ? same.label : station.label
    }
    const shape = drawn.nodes[station.nodeId]
    return shape && shape.label !== doc.nodes[station.nodeId]?.label ? shapeName(shape) : station.label
  }
  const renamed = [...graph.stations].flatMap(([id, station]) => {
    const label = nameOf(station)
    return label === station.label ? [] : [[id, { ...station, label }] as const]
  })
  const named = renamed.length === 0 ? graph : { ...graph, stations: new Map([...graph.stations, ...renamed]) }
  answers.set(graph, { drawn, ofRun, named })
  return named
}

/**
 * That graph with each shape named as the stage draws it; the graph itself where it names them so. It is read
 * from the document, and the stage may draw a shape under another name: from a phase on, or at a step of a told
 * story. A shape of the open diagram is named so in every copy of that diagram, through whichever shape it was
 * opened; one of another diagram as the drawing of the run names it, which is the drawing of the phase in hand.
 *
 * Whoever says a sentence of the graph beside the stage asks here; what is written into the drawing, copied or
 * handed to an agent is read from the graph itself. The same graph and the same drawing give the same object.
 */
export function graphAsDrawn(graph: FactoryGraph): FactoryGraph {
  return namedBy(asDrawn, graph, withShapesOnStage(useDoc.getState().doc))
}

/** `graphAsDrawn` without the names that a told story has the shapes wear: for the words about those names, and for what no step tells. */
export function graphUnderPhase(graph: FactoryGraph): FactoryGraph {
  return namedBy(underPhase, graph, asPhaseDraws(useDoc.getState().doc))
}

/** The names that the stage draws in the open diagram in place of the file's, as one text; '' where it draws the names of the file. */
function namesTurned(drawn: ArchDocument): string {
  const { doc } = useDoc.getState()
  if (drawn === doc) return ''
  return Object.values(drawn.nodes)
    .flatMap((shape) => (shape.label === doc.nodes[shape.id]?.label ? [] : [`${shape.id} ${shape.label}`]))
    .join('\n')
}

/** For a component that asks `graphAsDrawn`: it is drawn again when a phase or a step gives a shape another name, and not for a shape that is dragged. */
export function useNamesDrawn(): void {
  usePartOnStage(namesTurned)
  // A shape inside another may have another name in this phase too.
  useUI((ui) => ui.phaseHolds?.phase)
}

/** `graphAsDrawn` of the drawing that the panels read, for a component that hears the changes of the drawing itself. */
export function useGraphAsDrawn(): FactoryGraph {
  useNamesDrawn()
  return graphAsDrawn(factoryGraph())
}

/** The names of a graph's shapes as one text: what is said of a graph is said anew only where this is another. */
export const shapeNames = (graph: FactoryGraph): string => [...graph.stations.values()].map((station) => station.label).join('\n')
