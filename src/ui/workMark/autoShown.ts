import type { Color, ID } from '../../model/types'
import { whyNoLoopTravels } from '../../sim/loopsPlay'
import { flowStandsDown, syncFlowTopology } from '../../sim/runtime'
import type { BroughtIn, FlowTopology } from '../../sim/topology'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * What Auto gives the open diagram (workMark/auto.ts) and what comes into it from outside (sim/comesIn.ts),
 * read from the graph that the data flow plays (sim/runtime.ts): the row of the properties and the block above
 * the flow's bar then cannot say another colour than the dots wear, and reckon nothing of their own. None in AI factory, where the data flow stands
 * down and work has the colour of what it is.
 */

/** The graph of the data flow as the stage plays it, read anew whenever what it is built from changes; null where the flow stands down. */
export function useFlowGraph(): FlowTopology | null {
  // A connector that is drawn or removed, a layer that is hidden, a role that turns and "show only" each make
  // or unmake a starting point: the whole document and the shapes on the stage are listened to, not the shapes alone.
  useDoc((s) => s.doc)
  useUI((s) => s.shownNodeIds)
  useUI((s) => s.appMode)
  return flowStandsDown() ? null : syncFlowTopology()
}

/** Whether arrowheads would travel round a loop of the diagram on the stage, asked anew whenever the drawing or what is shown of it changes. */
export function useLoopsTravel(): boolean {
  useDoc((s) => s.doc)
  useUI((s) => s.shownNodeIds)
  return whyNoLoopTravels() === null
}

/** Asks for Auto's colour of what leaves a shape: null where Auto gives it none. */
export function useAutoColour(): (id: ID) => Color | null {
  const graph = useFlowGraph()
  return (id) => graph?.nodes.get(id)?.auto ?? null
}

/** Asks which colours come in from outside at a shape: none where it is no starting point at which data comes in. */
export function useComesInAt(): (id: ID) => readonly BroughtIn[] {
  const graph = useFlowGraph()
  return (id) => graph?.comesIn?.get(id) ?? []
}
