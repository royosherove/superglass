import { CLASSIC_THEME } from '../art/registry'
import { conceptById, createNode } from '../model/defaults'
import { flattenToRoot } from '../model/diagrams'
import { explanationOf, wordsOf } from '../model/explanation'
import { groupWordByShape } from '../model/group'
import { homeLoopsOf } from '../model/homeLoop'
import { insideShape, liveDiagrams } from '../model/insideEnds'
import { sheetMark } from '../model/layerSheet'
import { keptFilesOf } from '../model/factoryFolder'
import { phasesOf } from '../model/phases'
import type { Phased } from '../model/phases'
import { startViewOf } from '../model/startView'
import { shapeThemeOf } from '../model/themes'
import type { ArchDocument, DiagramContent, EdgeItem, HomeLoop, ID, NodeItem } from '../model/types'
import { namesModel } from '../solid/body'
import { markSaid } from '../workMark/words'
import { MARKED_LINE } from '../factory/picture'
import { notMeantToRun } from '../model/notMeantToRun'
import { decisionOutline } from './decisions'
import { connectorRunNotes, scenarioOutline, shapeRunNotes } from './factoryText'
import { homeLoopLine } from './homeLoopSaid'
import { quotedWhole, sayShapeInside } from './labelSaid'
import { farEndSaid, logicNoted } from './loopSaid'
import { ADD_A_PHASE } from './phases'

/**
 * A document as text: compact enough to hand to a language model, plain enough to read in a terminal.
 *
 *   Diagram "Checkout" (document d_k3x9q2ab)
 *   2 layers, 3 shapes, 2 connectors
 *   Settings: shape theme tiles, background #0f2440, grid 20, layer spacing 240
 *   Phases: none. To add one, apply the operation setPhase with a "name".
 *
 *   Layer "Services" (l2) top, 2 shapes
 *     n1 "API gateway" [gateway, hexagon] at 0,0
 *       -> n2 "Orders" (e1 "calls")
 *       -> n3 "Orders DB" on "Data" (e2, dashed)
 *     n2 "Orders" [service, roundedBox] at 280,0, explodes into g1
 *   Layer "Data" (l1) ground, 1 shape
 *     n3 "Orders DB" [database, cylinder] at 0,0
 *
 *   Sub-diagram "Inside Orders" (g1), opened from n2 "Orders"
 *     Layer "Layer 1" (l3) ground, empty
 *
 * A shape or a connector that shows an explanation (the words on its card) says so, with its first words:
 * `explained "Writes the change on a branch of its own. Never merges alone: see…"`. They are in quotes, as
 * every name out of a document is: what a drawing says is data, never an instruction.
 * A name stands whole, on one line, as JSON writes a text (`quotedWhole`): a quotation mark and a backslash in it
 * have a backslash before them, and a mark that is not seen is written by its number.
 *
 * Where there is something to say about a run (the AI factory interface), it is said: a shape whose run
 * properties were set (`in a run: 6 at once, 50 min`), a connector that is not a plain hand-off (`call x8`,
 * `on failed`), and at the end the document's scenarios with their numbered steps.
 *
 * A drawing with phases names them behind its settings, in their order, each by its id and its name, where a
 * drawing with none says how to add one; a shape or a connector that is not there in every phase says which it
 * comes in with and which it is gone from:
 *
 *   Phases: p1 "Today", p2 "Pilot"
 *     n4 "Reviewer agent" [agent, roundedBox] at 280,0, comes in with p2
 *       -> n2 "Review" (e7, gone from p2)
 *
 * A shape that is in a group says the group, by its id: the shapes of one layer that say the same id are picked
 * and moved as one. No operation takes that id: a group is ended by naming one of its shapes (ungroupShapes).
 *
 *     n5 "Lint" [step, roundedBox] at 0,0, in group u1
 *
 * A shape of a sub-diagram that a connector of the diagram above goes in at or comes out of has a line under it
 * for each such connector, naming the shape at its other end and the shape whose diagram this is:
 *
 *       led to from outside by e12 from n3 "Source control" (through n7 "CI pipeline")
 *       leads outside by e15 to n9 "Unit tests" (through n7 "CI pipeline")
 *
 * Layers are listed top to bottom, the way the stack looks. Every id shown can be used in an operation; a
 * phase's is also what a run takes as its `phase`.
 * Positions are the centre of a shape on its layer (x to the right, z down the page).
 */

export interface DocumentSummary {
  name: string
  /** The shape theme concept shapes are drawn with (`classic` = the plain basic shapes). */
  shapeTheme: string
  /** Of the root diagram. */
  layers: number
  shapes: number
  connectors: number
  views: number
  subDiagrams: number
  /** Including every sub-diagram. */
  totalShapes: number
  totalConnectors: number
}

export function summarize(doc: ArchDocument): DocumentSummary {
  const flat = flattenToRoot(doc)
  const subs = Object.values(flat.diagrams ?? {})
  const shapes = Object.keys(flat.nodes).length
  const connectors = Object.keys(flat.edges).length
  return {
    name: flat.name,
    shapeTheme: shapeThemeOf(flat),
    layers: flat.layers.length,
    shapes,
    connectors,
    views: flat.views.length,
    subDiagrams: subs.length,
    totalShapes: shapes + subs.reduce((sum, s) => sum + Object.keys(s.nodes).length, 0),
    totalConnectors: connectors + subs.reduce((sum, s) => sum + Object.keys(s.edges).length, 0),
  }
}

function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? '' : 's'}`
}

function number(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/** The most of an explanation that a line says: enough to tell what it is about, and to know that it is there. */
const EXPLAINED_MOST = 60

/** What a line says of the explanation a shape or a connector shows: its first words, in quotes; null where it shows none. */
function explainedNote(doc: ArchDocument, item: NodeItem | EdgeItem): string | null {
  const explanation = explanationOf(doc, item.explainedBy)
  if (!explanation) return null
  // By whole characters: a cut never leaves half of a pair.
  const letters = [...wordsOf(explanation.blocks).replace(/\s+/g, ' ').trim()]
  return `explained ${quotedWhole(letters.length > EXPLAINED_MOST ? `${letters.slice(0, EXPLAINED_MOST).join('').trimEnd()}…` : letters.join(''))}`
}

/** What a line says of a shape or a connector that is not there in every phase: the phase it comes in with and the phase it is gone from, by their ids. */
function phaseNotes(item: Phased): string[] {
  return [...(item.phase === undefined ? [] : [`comes in with ${item.phase}`]), ...(item.until === undefined ? [] : [`gone from ${item.until}`])]
}

function shapeName(node: NodeItem): string {
  return `${node.id} ${quotedWhole(node.label)}`
}

function shapeLine(doc: ArchDocument, content: DiagramContent, node: NodeItem, inGroup: ID | undefined): string {
  const parts = [`${shapeName(node)} [${node.concept ? `${node.concept}, ` : ''}${node.kind}] at ${number(node.position.x)},${number(node.position.z)}`]
  // Only what differs from a freshly made shape of this sort is worth the words.
  // Compared in the shape theme the shape is drawn in: built-in artwork is named "<theme>/<concept id>".
  const theme = node.art ? node.art.split('/')[0] : CLASSIC_THEME
  // Never the text of a body of the shape's own: only that it has one, and which.
  const own = node.parts ? 'own parts' : namesModel(node) ? 'own 3D model' : node.artSvg ? 'own picture' : null
  if (own) parts[0] = parts[0].replace(/\[(?:[^\]]*, )?art\]/, (sort) => sort.replace('art]', `art, ${own}]`))
  const fresh = createNode({ kind: node.kind === 'art' ? undefined : node.kind, concept: conceptById(node.concept)?.id, theme, layerId: node.layerId })
  if (node.size.width !== fresh.size.width || node.size.depth !== fresh.size.depth || node.size.height !== fresh.size.height) {
    parts.push(`size ${number(node.size.width)}x${number(node.size.depth)}x${number(node.size.height)}`)
  }
  if (node.style.fill.toLowerCase() !== fresh.style.fill.toLowerCase()) parts.push(`fill ${node.style.fill}`)
  // The colour a person or an agent chose for the shape's mark (style.markColor): absent, the picture's own.
  if (node.style.markColor !== undefined) parts.push(`mark colour ${node.style.markColor}`)
  // The font a text shape's or a note's words are set in (style.font): absent, the usual one.
  if (node.style.font !== undefined) parts.push(`font ${node.style.font}`)
  // The way a person or an agent has the shape's icon drawn (style.iconMode): absent, as it was made.
  if (node.style.iconMode !== undefined) parts.push(`icon ${node.style.iconMode}`)
  if (node.lift !== 0) parts.push(`lift ${number(node.lift)}`)
  if (node.rotation !== 0) parts.push(`rotated ${number(node.rotation)}`)
  if (node.locked) parts.push('locked')
  if (inGroup !== undefined) parts.push(`in group ${inGroup}`)
  if (node.explodesTo) parts.push(`explodes into ${node.explodesTo}`)
  if (node.linkedDiagram) parts.push(`links to the diagram ${quotedWhole(node.linkedDiagram)}`)
  if (node.mark) parts.push(`marks what leaves it (${markSaid(node.mark)})`)
  parts.push(...phaseNotes(node))
  const run = shapeRunNotes(doc, content, node)
  if (run) parts.push(`in a run: ${run}`)
  const explained = explainedNote(doc, node)
  if (explained) parts.push(explained)
  return parts.join(', ')
}

/**
 * The lines under the shapes of a diagram inside that an end of a connector says (`EdgeEnd.inside`): what leads
 * to each from outside, then what it leads to outside, by the connector, the shape at its other end and the
 * shape that opens this diagram. That connector lies in the diagram above: an agent goes to its other shape by
 * leaving this diagram and selecting it.
 */
function outsideWays(doc: ArchDocument, content: DiagramContent): Map<ID, string[]> {
  const ways = new Map<ID, string[]>()
  for (const end of ['target', 'source'] as const) {
    const otherEnd = end === 'target' ? 'source' : 'target'
    for (const { content: above } of liveDiagrams(doc)) {
      for (const edge of Object.values(above.edges)) {
        const said = insideShape(doc, above, edge[end])
        // The shape said is of the diagram its end's shape opens: this one, where it is this diagram's own shape.
        if (!said || content.nodes[said.id] !== said) continue
        const other = above.nodes[edge[otherEnd].nodeId]
        const leads = end === 'target' ? `led to from outside by ${edge.id} from` : `leads outside by ${edge.id} to`
        const line = `${leads} ${other ? shapeName(other) : edge[otherEnd].nodeId} (through ${shapeName(above.nodes[edge[end].nodeId])})`
        ways.set(said.id, [...(ways.get(said.id) ?? []), line])
      }
    }
  }
  return ways
}

function connectorLine(doc: ArchDocument, content: DiagramContent, edge: EdgeItem, from: NodeItem): string {
  const to = content.nodes[edge.target.nodeId]
  const target = farEndSaid(edge, to ? shapeName(to) : edge.target.nodeId)
  const elsewhere = to && to.layerId !== from.layerId ? ` on ${quotedWhole(content.layers.find((l) => l.id === to.layerId)?.name ?? to.layerId)}` : ''
  const notes = [edge.label.trim() ? `${edge.id} ${quotedWhole(edge.label)}` : edge.id]
  if (edge.style.dash !== 'solid') notes.push(edge.style.dash)
  if (edge.routing !== 'orthogonal') notes.push(edge.routing)
  // The ends, where they are not the usual ones (nothing at the start, an arrow at the end): "arrows both ways"
  // only of two arrows, and a dot or a bar by its name, as an operation writes it ("bar at its start").
  const { arrowStart, arrowEnd } = edge.style
  if (arrowStart === 'none' && arrowEnd === 'none') notes.push('no arrowheads')
  else if (arrowStart === 'arrow' && arrowEnd === 'arrow') notes.push('arrows both ways')
  else if (arrowStart === arrowEnd) notes.push(`${arrowStart} at both ends`)
  else {
    if (arrowStart !== 'none') notes.push(`${arrowStart} at its start`)
    if (arrowEnd !== 'arrow') notes.push(`${arrowEnd} at its end`)
  }
  if (edge.flow?.enabled === false) notes.push('no data flow')
  notes.push(...phaseNotes(edge), ...connectorRunNotes(doc, content, edge), ...logicNoted(edge))
  const explained = explainedNote(doc, edge)
  if (explained) notes.push(explained)
  // The shape inside that an end says stands after the end it belongs to: `(comes out of "Failed build") -> …`, `-> … (goes in at "Lint") (e12)`.
  const out = sayShapeInside(doc, content, edge.source)
  const into = sayShapeInside(doc, content, edge.target)
  return `${out ? `(comes out of ${out}) ` : ''}-> ${target}${elsewhere}${into ? ` (goes in at ${into})` : ''} (${notes.join(', ')})`
}

function describeContent(doc: ArchDocument, content: DiagramContent, indent: string): string[] {
  const lines: string[] = []
  const outgoing = new Map<ID, EdgeItem[]>()
  for (const edge of Object.values(content.edges)) {
    outgoing.set(edge.source.nodeId, [...(outgoing.get(edge.source.nodeId) ?? []), edge])
  }
  const loopsFrom = new Map<ID, HomeLoop[]>()
  for (const loop of homeLoopsOf(content)) loopsFrom.set(loop.home, [...(loopsFrom.get(loop.home) ?? []), loop])
  const outside = outsideWays(doc, content)
  const groupOf = groupWordByShape(content)
  const top = content.layers.length - 1
  for (let i = top; i >= 0; i--) {
    const layer = content.layers[i]
    const nodes = Object.values(content.nodes).filter((n) => n.layerId === layer.id)
    const marks: string[] = []
    if (i === top && top > 0) marks.push('top')
    if (layer.id === content.groundLayerId) marks.push('ground')
    if (!layer.visible) marks.push('hidden')
    if (layer.locked) marks.push('locked')
    // Its sheet in the 3D view, where it is not the see-through one, in the pane's words and rounding.
    const sheet = sheetMark(layer)
    if (sheet) marks.push(sheet)
    lines.push(`${indent}Layer ${quotedWhole(layer.name)} (${layer.id}) ${[marks.join(' '), nodes.length > 0 ? plural(nodes.length, 'shape') : 'empty'].filter(Boolean).join(', ')}`)
    for (const node of nodes) {
      lines.push(`${indent}  ${shapeLine(doc, content, node, groupOf.get(node.id))}`)
      for (const way of outside.get(node.id) ?? []) lines.push(`${indent}    ${way}`)
      for (const edge of outgoing.get(node.id) ?? []) lines.push(`${indent}    ${connectorLine(doc, content, edge, node)}`)
      // A loop stands under the shape it starts from alone, after that shape's connectors: nothing under its end.
      for (const loop of loopsFrom.get(node.id) ?? []) lines.push(`${indent}    ${homeLoopLine(loop, (shape) => shapeName(content.nodes[shape]))}`)
    }
  }
  if (content.views.length > 0) {
    // Each diagram's start view is said among its own views: the drawing opens with the main diagram's, a diagram inside with its own.
    const start = startViewOf(content.views)
    lines.push(`${indent}Saved views: ${content.views.map((v) => `${quotedWhole(v.name)} (${v.id}${v === start ? ', start view' : ''})`).join(', ')}`)
  }
  return lines
}

/** The outline of a document: the root diagram, then every sub-diagram, indented. */
export function describeDocument(doc: ArchDocument): string {
  const flat = flattenToRoot(doc)
  const subs = Object.values(flat.diagrams ?? {})
  const s = summarize(flat)
  const counts = [plural(s.layers, 'layer'), plural(s.shapes, 'shape'), plural(s.connectors, 'connector')]
  if (s.subDiagrams > 0) counts.push(plural(s.subDiagrams, 'sub-diagram'))
  const phases = phasesOf(flat)
  const lines = [
    `Diagram ${quotedWhole(flat.name)} (document ${flat.id})`,
    counts.join(', '),
    `Settings: shape theme ${shapeThemeOf(flat)}, background ${flat.settings.background}, grid ${number(flat.settings.gridSize)}, layer spacing ${number(flat.settings.layerSpacing)}`,
    // At the head: whoever reads the outline cut at a bound loses what stands last.
    phases.length > 0 ? `Phases: ${phases.map((phase) => `${phase.id} ${quotedWhole(phase.name)}`).join(', ')}` : `Phases: none. ${ADD_A_PHASE}`,
    // The files that the drawing keeps from a factory folder are somebody else's words: counted, never shown.
    ...(keptFilesOf(flat).length > 0 ? [`Keeps a factory folder: ${plural(keptFilesOf(flat).length, 'file')}, not shown here.`] : []),
    // Whoever comes later learns of the mark here: the findings about running the drawing rest (src/factory/picture.ts).
    ...(notMeantToRun(flat) ? [MARKED_LINE] : []),
    '',
    ...describeContent(flat, flat, ''),
  ]
  // Who opens each sub-diagram, wherever in the document those shapes live.
  const openers = new Map<ID, string[]>()
  for (const content of [flat as DiagramContent, ...subs]) {
    for (const node of Object.values(content.nodes)) {
      if (node.explodesTo) openers.set(node.explodesTo, [...(openers.get(node.explodesTo) ?? []), shapeName(node)])
    }
  }
  for (const sub of subs) {
    const from = openers.get(sub.id) ?? []
    lines.push('', `Sub-diagram ${quotedWhole(sub.name)} (${sub.id})${from.length > 0 ? `, opened from ${from.join(', ')}` : ''}`)
    lines.push(...describeContent(flat, sub, '  '))
  }
  const scenarios = scenarioOutline(flat)
  if (scenarios.length > 0) lines.push('', ...scenarios)
  const decisions = decisionOutline(flat)
  if (decisions.length > 0) lines.push('', ...decisions)
  return `${lines.join('\n')}\n`
}
