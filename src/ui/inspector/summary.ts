import { conceptById, KINDS } from '../../model/defaults'
import { conceptSentence } from '../../model/shapeWords'
import type { EdgeItem, ID, NodeItem } from '../../model/types'
import { packOfCopiedShape } from '../../packs/id'
import type { GroupHeld } from '../groups/held'
import { groupTitle } from '../groups/words'
import { listedPack } from '../myShapes/packsListed'
import { fromCopiedPack, fromPackAway, goneFromPack } from './packWords'

/** Words for what is selected, shown in the header of the properties panel. */

function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

/**
 * "Diagram" when nothing is selected, "Shape" / "Connector" for a single item,
 * "3 shapes", "2 connectors", or "2 shapes, 1 connector" for a mixed selection. Where the shapes are one whole
 * group (`group`), "Group of 3 shapes" stands for the count of the shapes.
 */
export function selectionTitle(shapes: number, connectors: number, group?: GroupHeld): string {
  if (shapes <= 0 && connectors <= 0) return 'Diagram'
  const shapesSaid = group?.kind === 'whole' ? groupTitle(group.shapes) : counted(shapes, 'shape')
  if (connectors <= 0) return shapes === 1 ? 'Shape' : shapesSaid
  if (shapes <= 0) return connectors === 1 ? 'Connector' : counted(connectors, 'connector')
  return `${shapesSaid}, ${counted(connectors, 'connector')}`
}

/** The first line of a text a person typed that holds words; undefined where it holds none. */
export function firstLine(text: string): string | undefined {
  return text
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0)
}

/** What to call a shape in a sentence: the first line of its text, or its kind when it has none. */
export function shapeName(node: NodeItem): string {
  return firstLine(node.label) ?? KINDS[node.kind].name
}

/**
 * Which one, for the quiet text beside the title: the diagram's name, a single shape's text,
 * or the two shapes a single connector joins. Nothing for several items (the title counts them).
 */
export function selectionDetail(
  nodes: readonly NodeItem[],
  edges: readonly EdgeItem[],
  allNodes: Readonly<Record<ID, NodeItem>>,
  diagramName: string,
): string {
  if (nodes.length === 0 && edges.length === 0) return diagramName
  if (nodes.length === 1 && edges.length === 0) return shapeName(nodes[0])
  if (nodes.length === 0 && edges.length === 1) {
    const from = allNodes[edges[0].source.nodeId]
    const to = allNodes[edges[0].target.nodeId]
    return from && to ? `${shapeName(from)} to ${shapeName(to)}` : ''
  }
  return ''
}

/**
 * What the one selected shape is, for the line under the header of the AI factory interface: the one line the
 * catalogue says of the concept it was made from, as a sentence ("Spins up for one task, then goes away.";
 * `conceptSentence` of the model, which the card on pointing reads too).
 * Nothing for a shape that was made from no concept, for several shapes, for a connector and for no selection.
 */
export function selectionHint(nodes: readonly NodeItem[], edges: readonly EdgeItem[]): string {
  if (nodes.length !== 1 || edges.length !== 0) return ''
  return conceptSentence(nodes[0])
}

/**
 * Which pack the one selected shape comes from, for a line of its own under that one, where a person copied the
 * pack into the workspace: read there, away, or read there without this shape. The id of such a shape names its
 * pack's folder (`packOfCopiedShape`: lower-case letters, digits and hyphens, 30 at the most), and that name is
 * what is said.
 * Nothing for a shape of a pack that comes with the app (nearly every shape is one), for a shape of no pack, for
 * several shapes, for a connector and for no selection.
 */
export function selectionPack(nodes: readonly NodeItem[], edges: readonly EdgeItem[]): string {
  if (nodes.length !== 1 || edges.length !== 0) return ''
  const { concept } = nodes[0]
  if (concept === undefined) return ''
  const folder = packOfCopiedShape(concept)
  if (folder === null) return ''
  if (conceptById(concept)) return fromCopiedPack(folder)
  // The one dot of such an id parts the folder's name from the name of the shape's file (src/packs/id.ts).
  return listedPack(folder) === 'read' ? goneFromPack(folder, concept.slice(concept.indexOf('.') + 1)) : fromPackAway(folder)
}
