import type { DiagramContent, ID, NodeItem } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { BOUNDARY_CONCEPTS, isBoundary } from '../../threats/boundaries'
import { readOrNot } from '../../threats/bound'
import { readingOf } from '../../threats/crossings'
import type { Crossing } from '../../threats/crossings'
import { currentDoc, reachableEdges, toast } from '../context'
import type { CommandDef } from '../meta'
import { flowsOverLine, isBoundaryLine } from '../../threats/lines'
import { CROSSING, crossingSays, leftOutSays, lineCrossingSays, ONE_BOUNDARY_FIRST, TITLE } from './crossesWords'

/**
 * "Select the flows that cross this boundary": with one zone selected, every connector that has exactly one of
 * its two ends in the zone is selected, and one sentence counts them. With one trust boundary that is drawn as
 * a line selected, the connectors whose two ends stand on its two sides. Which flows cross is the answer of
 * the one reading of trust boundaries (src/threats), so the count is the same flat and with each boundary on
 * a layer of its own, and the same as every other place that counts a crossing.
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

/** The two ways in which a flow crosses a zone: a boundary line alone is crossed "over". */
type ZoneWay = Exclude<Crossing['way'], 'over'>

/** The connectors that cross a zone, in the order of the file: those that go into it and those that come out of it. */
export function flowsAcross(content: Diagram, zone: ID): Record<ZoneWay, ID[]> {
  const across: Record<ZoneWay, ID[]> = { in: [], out: [] }
  // An id may be any word: the drawing's own entries alone are asked.
  if (!Object.hasOwn(content.nodes, zone)) return across
  for (const flow of readingOf(asBoundary(content, content.nodes[zone])).flows) {
    const crossing = flow.crosses.find((one) => one.boundary === zone)
    if (crossing && crossing.way !== 'over') across[crossing.way].push(flow.connector)
  }
  return across
}

/** The zone or the boundary line that is selected with nothing else. Cheap on purpose: it is asked on every change of the interface. */
function boundaryAlone(): NodeItem | undefined {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length !== 1 || edgeIds.length > 0) return undefined
  const { nodes } = currentDoc()
  const only = Object.hasOwn(nodes, nodeIds[0]) ? nodes[nodeIds[0]] : undefined
  return only && (only.kind === 'zone' || isBoundaryLine(only)) ? only : undefined
}

/** The flows that cross a zone or a boundary line, in the order of the file, and the sentence that counts them. */
function crossingOf(boundary: NodeItem): { flows: ID[]; says: string } {
  if (isBoundaryLine(boundary)) {
    const over = flowsOverLine(currentDoc(), boundary.id)
    const oneWay = over.filter((flow) => flow.from === over[0].from).length
    return { flows: over.map((flow) => flow.connector), says: lineCrossingSays(boundary.label, oneWay, over.length - oneWay) }
  }
  const across = flowsAcross(currentDoc(), boundary.id)
  return { flows: [...across.in, ...across.out], says: crossingSays(boundary.label, across.in.length, across.out.length) }
}

/** Every flow is counted; those the keyboard and the pointer can reach are selected (the rule of "Select the connectors of the selected shapes"). */
function selectCrossing(): void {
  const boundary = boundaryAlone()
  if (!boundary) return
  const crossed = readOrNot(() => crossingOf(boundary))
  if ('notRead' in crossed) return toast(crossed.notRead)
  const { flows, says } = crossed.read
  const crossing = new Set(flows)
  const edgeIds = reachableEdges()
    .filter((edge) => crossing.has(edge.id))
    .map((edge) => edge.id)
  if (edgeIds.length > 0) useUI.getState().select({ edgeIds })
  toast(says + leftOutSays(crossing.size, edgeIds.length))
}

export function crossingCommands(): CommandDef[] {
  return [
    {
      id: CROSSING,
      title: TITLE,
      group: 'Select',
      keywords: 'crossing trust zone enter leave count connectors arrows lines boundary line divider',
      run: selectCrossing,
      enabled: () => boundaryAlone() !== undefined,
      meta: { unavailable: ONE_BOUNDARY_FIRST },
    },
  ]
}
