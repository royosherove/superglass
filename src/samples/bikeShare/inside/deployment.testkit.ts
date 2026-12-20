import { CLASSIC_THEME } from '../../../art/registry'
import type { ArchDocument, DiagramContent, NodeItem } from '../../../model/types'
import { flowShape } from '../../quality'
import { c4Deployment } from '../c4Deployment'
import { called } from './messagesAndTables.testkit'

/** For the tests of "Where a bike share runs" and of the diagrams inside its machines: how a node is worded, and one diagram inside read as a row says it. */

/** The name of a node or of a part of a machine: its first line. */
export const NAME = /^[A-Z][A-Za-z' ]+$/

/** The second line of a deployment node, with its technology after a colon where it has one, or of an infrastructure node. */
export const kindOf = (node: NodeItem): RegExp => (node.kind === 'zone' ? /^\[Deployment node(: [^\]]+)?\]$/ : /^\[Infrastructure node\]$/)

/** "Where a bike share runs" with the diagram inside one of its machines, by the key of that diagram's row in the list. */
export function machine(key: string, theme: string = CLASSIC_THEME): { drawing: ArchDocument; diagram: DiagramContent & { name: string } } {
  const drawing = c4Deployment(theme)
  const diagram = drawing.diagrams?.[`g_${key}`]
  if (!diagram) throw new Error(`"Where a bike share runs" has no diagram "${key}" inside`)
  return { drawing, diagram }
}

/** The shapes of the sheet that open a diagram, by their names. */
export const openedBy = (drawing: ArchDocument, id: string): string[] => Object.values(drawing.nodes).filter((node) => node.explodesTo === id).map(called)

/** The nodes and the parts of a diagram that are worded as the nodes of the sheet are: each as its two lines and the pattern of its second. */
export const nodesAndParts = (diagram: DiagramContent): NodeItem[] => Object.values(diagram.nodes).filter((node) => node.concept === 'c4-deployment-node' || node.concept === 'c4-infrastructure-node')

/** What a shape is drawn as: its words, its shape and its size, to hold a shape that is drawn again against the one of the sheet. */
export const drawnAs = ({ label, concept, size }: NodeItem): unknown[] => [label, concept, size]

/** The lines of a diagram by the keys of the shapes at their ends, where two shapes of a diagram bear one name. */
export const endsOf = (diagram: DiagramContent, key: string): string[] => Object.values(diagram.edges).map((edge) => `${edge.source.nodeId} -> ${edge.target.nodeId}`.replaceAll(`n_${key}_`, ''))

/** The data flow of a diagram inside: where it starts, where it ends, how many shapes take part, and the shapes it reaches that pass nothing on. */
export function flowOf(drawing: ArchDocument, diagram: DiagramContent): { starts: string[]; ends: string[]; takePart: number; stranded: string[] } {
  const flow = flowShape({ ...drawing, ...diagram })
  const ends = new Set(flow.sinks.map((node) => node.id))
  const stranded = [...flow.reachable].filter((id) => !ends.has(id) && (flow.outgoing.get(id)?.length ?? 0) === 0)
  return { starts: flow.sources.map(called), ends: flow.sinks.map(called), takePart: flow.reachable.size, stranded }
}
