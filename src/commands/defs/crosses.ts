import type { DiagramContent, ID, NodeItem } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { BOUNDARY_CONCEPTS, isBoundary } from '../../threats/boundaries'
import { readingOf } from '../../threats/crossings'
import type { Crossing } from '../../threats/crossings'
import { currentDoc, reachableEdges, toast } from '../context'
import type { CommandDef } from '../meta'
import { CROSSING, crossingSays, leftOutSays, ONE_ZONE_FIRST, TITLE } from './crossesWords'

/**
 * "Select the flows that cross this boundary": with one zone selected, every connector that has exactly one of
 * its two ends in the zone is selected, and one sentence counts them. Which flows cross is the answer of the
 * one reading of trust boundaries (src/threats), so the count is the same flat and with each boundary on a
 * layer of its own, and the same as every other place that counts a crossing.
 */

type Diagram = Pick<DiagramContent, 'nodes' | 'edges' | 'layers'>

/**
 * The diagram as the reading is asked about one zone. The reading knows the zones of a few kinds as trust
 * boundaries, and the command is for any zone: a zone of another kind is handed over wearing a boundary's
 * kind, in a list of shapes of its own. Nothing of the drawing is written.
 */
function asBoundary(content: Diagram, zone: NodeItem): Diagram {
  if (isBoundary(zone)) return content
  return { layers: content.layers, edges: content.edges, nodes: { ...content.nodes, [zone.id]: { ...zone, concept: BOUNDARY_CONCEPTS[0] } } }
}

/** The connectors that cross a zone, in the order of the file: those that go into it and those that come out of it. */
export function flowsAcross(content: Diagram, zone: ID): Record<Crossing['way'], ID[]> {
  const across: Record<Crossing['way'], ID[]> = { in: [], out: [] }
  // An id may be any word: the drawing's own entries alone are asked.
  if (!Object.hasOwn(content.nodes, zone)) return across
  for (const flow of readingOf(asBoundary(content, content.nodes[zone])).flows) {
    const crossing = flow.crosses.find((one) => one.boundary === zone)
    if (crossing) across[crossing.way].push(flow.connector)
  }
  return across
}

/** The zone that is selected with nothing else. Cheap on purpose: it is asked on every change of the interface. */
function zoneAlone(): NodeItem | undefined {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length !== 1 || edgeIds.length > 0) return undefined
  const { nodes } = currentDoc()
  const only = Object.hasOwn(nodes, nodeIds[0]) ? nodes[nodeIds[0]] : undefined
  return only?.kind === 'zone' ? only : undefined
}

/** Every flow is counted; those the keyboard and the pointer can reach are selected (the rule of "Select the connectors of the selected shapes"). */
function selectCrossing(): void {
  const zone = zoneAlone()
  if (!zone) return
  const across = flowsAcross(currentDoc(), zone.id)
  const crossing = new Set([...across.in, ...across.out])
  const edgeIds = reachableEdges()
    .filter((edge) => crossing.has(edge.id))
    .map((edge) => edge.id)
  if (edgeIds.length > 0) useUI.getState().select({ edgeIds })
  toast(crossingSays(zone.label, across.in.length, across.out.length) + leftOutSays(crossing.size, edgeIds.length))
}

export function crossingCommands(): CommandDef[] {
  return [
    {
      id: CROSSING,
      title: TITLE,
      group: 'Select',
      keywords: 'crossing trust zone enter leave count connectors arrows lines',
      run: selectCrossing,
      enabled: () => zoneAlone() !== undefined,
      meta: { unavailable: ONE_ZONE_FIRST },
    },
  ]
}
