import { intendedFact } from '../../../factory/advice'
import { inReadingOrder } from '../../../factory/engine/readingOrder'
import { TRACE_NAMES_FACT } from '../../../factory/traces/place'
import { headLine, inText } from '../../../model/decisionsText'
import type { Decision } from '../../../model/decisions'
import { explanationOf } from '../../../model/explanation'
import { kindName } from '../../../model/shapeWords'
import type { DiagramContent, EdgeItem, ID, Layer, NodeItem } from '../../../model/types'
import { nameByWords } from '../../../model/nameByWords'
import { shapeRunNotes } from '../../factoryText'
import { apart } from '../namesApart'
import { pictureOf } from '../pictures'
import type { InsideDiagram, Telling } from '../telling'
import { shapeListed } from '../states'
import type { DocBlock, HeadingLevel } from '../types'
import { connectorSays, oneLine } from '../words'

/** One level under a heading, as far as a page has levels. */
const under = (level: HeadingLevel): HeadingLevel => Math.min(6, level + 1) as HeadingLevel

/** The diagram that is told: which one (null: the main one), its content, and the level its layers are headed at. */
interface DiagramTold {
  diagram: ID | null
  content: DiagramContent
  level: HeadingLevel
}

/**
 * How the diagram inside a shape is headed, so that a shape that holds it can point there: "Inside CI pipeline".
 * One that several shapes open goes by its own name: the section says under it which shapes hold it.
 */
export function insideTitle({ openedBy, diagram }: InsideDiagram): string {
  const own = oneLine(diagram.name)
  return openedBy.length > 1 && own !== '' ? own : `Inside ${openedBy[0]}`
}

/** What a person said about a shape, a line a fact, without the marks the app keeps among them (what is intended, a trace's names). */
function factLines(node: NodeItem): string[] {
  return Object.entries(node.factory?.facts ?? {})
    .filter(([name]) => !name.startsWith(intendedFact('')) && name !== TRACE_NAMES_FACT)
    .map(([name, value]) => `${oneLine(name)}: ${oneLine(String(value))}`)
    .filter((line) => line !== ':')
}

/** The numbers a person set for a run on a shape, in the app's own words; '' where none was set. */
function runNotes(telling: Telling, content: DiagramContent, node: NodeItem): string {
  if (!node.factory) return ''
  const { facts: _facts, ...numbers } = node.factory
  return shapeRunNotes(telling.doc, content, { ...node, factory: numbers })
}

/** The decisions at an item, by tag and title: one on the line, several as a list under it. */
function decisionBlocks(telling: Telling, records: readonly Decision[]): DocBlock[] {
  const lines = records.map((record) => headLine(telling.doc, record, inText))
  if (lines.length === 0) return []
  return lines.length === 1 ? [{ block: 'words', words: `Decisions: ${lines[0]}` }] : [{ block: 'words', words: 'Decisions:' }, { block: 'list', items: lines }]
}

/** What stands under a shape's own heading; empty for a shape with nothing to say. */
function shapeSays(telling: Telling, { diagram, content, level }: DiagramTold, node: NodeItem): DocBlock[] {
  const blocks: DocBlock[] = []
  const explanation = explanationOf(telling.doc, node.explainedBy)
  if (explanation && explanation.blocks.length > 0) blocks.push({ block: 'explanation', blocks: explanation.blocks, level: under(under(level)) })
  const facts = factLines(node)
  if (facts.length > 0) blocks.push({ block: 'list', items: facts })
  const notes = runNotes(telling, content, node)
  if (notes !== '') blocks.push({ block: 'words', words: `Set for a run: ${notes}.` })
  blocks.push(...decisionBlocks(telling, telling.decisionsAt(diagram, { node: node.id })))
  const inside = telling.inside.find((one) => one.id === node.explodesTo)
  if (inside) blocks.push({ block: 'words', words: `Holds a diagram inside: see "${insideTitle(inside)}"${telling.wanted.has('inside') ? ', under "Diagrams inside"' : ''}.` })
  return blocks
}

/** A shape with something to say, under its own heading (its name, and its state where it has one) with its kind's plain name. */
function shapeBlock(told: DiagramTold, node: NodeItem, says: DocBlock[]): DocBlock {
  const name = nameByWords(node)
  const kind = kindName(node)
  const head: DocBlock[] = [{ block: 'heading', level: under(told.level), words: shapeListed(node) }]
  if (kind.toLowerCase() !== name.toLowerCase()) head.push({ block: 'words', words: `Kind: ${kind}.` })
  return { block: 'together', blocks: [...head, ...says] }
}

/** A connector that has an explanation or a decision: "From {a} to {b}:", then what was written. */
function connectorBlock(telling: Telling, told: DiagramTold, edge: EdgeItem): DocBlock[] {
  const explanation = explanationOf(telling.doc, edge.explainedBy)
  const says: DocBlock[] = []
  if (explanation && explanation.blocks.length > 0) says.push({ block: 'explanation', blocks: explanation.blocks, level: under(under(told.level)) })
  says.push(...decisionBlocks(telling, telling.decisionsAt(told.diagram, { edge: edge.id })))
  return says.length === 0 ? [] : [{ block: 'together', blocks: [{ block: 'words', words: `${connectorSays(told.content, edge)}:` }, ...says] }]
}

/** One layer: its picture where the diagram has several, each shape with something to say, the connectors that begin on it, and the other shapes in one line, each with its state where it has one. */
function layerBlocks(telling: Telling, told: DiagramTold, layer: Layer, shapes: readonly NodeItem[]): DocBlock[] {
  const blocks: DocBlock[] = [{ block: 'heading', level: told.level, words: apart(layer.name), page: true }]
  if (told.content.layers.length > 1) blocks.push({ block: 'picture', ...pictureOf(told.diagram, layer.id), shows: `The layer "${layer.name}", from above.` })
  const quiet: string[] = []
  for (const node of shapes) {
    const says = shapeSays(telling, told, node)
    if (says.length === 0) quiet.push(shapeListed(node))
    else blocks.push(shapeBlock(told, node, says))
  }
  const here = new Set(shapes.map((node) => node.id))
  for (const edge of Object.values(told.content.edges)) if (here.has(edge.source.nodeId)) blocks.push(...connectorBlock(telling, told, edge))
  if (quiet.length > 0) blocks.push({ block: 'others', lead: quiet.length < shapes.length ? 'Also on this layer' : 'On this layer', names: quiet })
  return blocks
}

/** A diagram told layer by layer, from the top down; a layer with no shape is left out. */
export function tellDiagram(telling: Telling, told: DiagramTold): DocBlock[] {
  const ordered = inReadingOrder(told.content)
  return told.content.layers
    .slice()
    .reverse()
    .flatMap((layer) => {
      const shapes = ordered.filter((node) => node.layerId === layer.id)
      return shapes.length === 0 ? [] : layerBlocks(telling, told, layer, shapes)
    })
}
