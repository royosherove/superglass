import type { Color, ID } from '../../model/types'
import { flowStandsDown, syncFlowTopology } from '../../sim/runtime'
import type { FlowTopology } from '../../sim/topology'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * What Auto gives the open diagram (workMark/auto.ts), read from the graph that the data flow plays
 * (sim/runtime.ts): the row of the properties and the block above the flow's bar then cannot say another
 * colour than the dots wear, and reckon nothing of their own. None in AI factory, where the data flow stands
 * down and work has the colour of what it is.
 */

/** The graph of the data flow as the stage plays it, read anew whenever what it is built from changes; null where the flow stands down. */
function useFlowGraph(): FlowTopology | null {
  // A connector that is drawn or removed, a layer that is hidden, a role that turns and "show only" each make
  // or unmake a starting point: the whole document and the shapes on the stage are listened to, not the shapes alone.
  useDoc((s) => s.doc)
  useUI((s) => s.shownNodeIds)
  useUI((s) => s.appMode)
  return flowStandsDown() ? null : syncFlowTopology()
}

/** Asks for Auto's colour of what leaves a shape: null where Auto gives it none. */
export function useAutoColour(): (id: ID) => Color | null {
  const graph = useFlowGraph()
  return (id) => graph?.nodes.get(id)?.auto ?? null
}

/** The starting points that Auto colours, in the order of the document, each with its colour. */
export function useAutoStarts(): Array<{ id: ID; color: Color }> {
  const graph = useFlowGraph()
  if (graph === null) return []
  return graph.sources.flatMap((id) => {
    const color = graph.nodes.get(id)?.auto
    return color ? [{ id, color }] : []
  })
}
