import { inReadingOrder } from '../../factory/engine/readingOrder'
import type { FactoryGraph, Station } from '../../factory/engine/types'
import { outcomeWords } from '../../factory/words/format'
import { KINDS } from '../../model/defaults'
import { subDiagramsOf, trailOf } from '../../model/diagrams'
import { resolveEdgeFactory, resolveNodeFactory } from '../../model/factory'
import { labelWords } from '../../model/noteDocPlain'
import type { ArchDocument, DiagramContent, EdgeItem, ID, LinkRole, NodeItem, ShapeKind } from '../../model/types'
import { FIELD_WORDS, NO_PART, nothingSaidWords, otherEnd, relatedWords, wayWords } from './words'
import type { EndName } from './words'

/**
 * Where a connector goes in and comes out of a diagram inside a shape, read from the document (and, for what
 * the app chooses, from the graph the runtime already holds). Pure: nothing here asks a store.
 *
 * W is a shape with a diagram inside, X a shape directly inside it. An end of a connector at W may say X in
 * its field `inside` (`EdgeEnd`): on the end the arrow points at it is the way in, on the end it starts from
 * the way out. The reading is forgiving: a name that finds no shape is nothing said.
 *
 * A connector lies either in the diagram that is open (`'open'`: `doc.edges`) or, while a diagram inside is
 * open, in the diagram above it (`'above'`: the top frame of `doc.trail`, whose `viaNodeId` is the shape the
 * person came through).
 */

export type { EndName } from './words'

/** Which diagram a connector lies in: the open one, or the one above the open one. */
export type Where = 'open' | 'above'

/** Shapes nothing can be led to: they are scenery in every interface. */
const NOT_LED_TO: ReadonlySet<ShapeKind> = new Set<ShapeKind>(['zone', 'text', 'note', 'image'])

export interface InsideRow {
  id: ID
  name: string
  node: NodeItem
  /** The shape as the stage draws it, whose name and picture a list shows. */
  drawn: NodeItem
  /** AI factory, for a connector that carries work or a unit: the shape takes no part in a run. */
  greyed: boolean
  /** Why it is greyed. */
  reason?: string
  /** The one that holds. */
  chosen: boolean
}

export interface EndReading {
  edge: EdgeItem
  end: EndName
  where: Where
  /** W: the shape this end is at, which has a diagram inside. */
  shape: NodeItem
  shapeName: string
  diagramId: ID
  /** What the connector is in a run (the model's reading, in Basic too). */
  role: LinkRole
  /** "Goes in at" or "Comes out of". */
  field: string
  /** The shapes inside that can be led to, as a drawing is read. */
  rows: InsideRow[]
  /** The shape said, when it is there; null when nothing is said (or the shape said is gone). */
  said: InsideRow | null
  /** AI factory: a way is said at a shape that takes no part in a run, so a run reads it as nothing said. */
  idle: boolean
  /** The row for nothing said: "Where the app chooses", or what a run does at a starting end by the role. */
  nothingSaid: string
  /** AI factory, an arriving end: the names of the shapes the app sends the work to, the first first. */
  chooses: string[]
  /** The same shapes by their ids in the diagram inside, one for each name: two shapes inside may share a name. */
  choosesIds: ID[]
}

export interface ReadOptions {
  /** Which diagram the connector lies in. Default: the open one. */
  where?: Where
  /** The interface is AI factory: shapes that take no part are greyed, and the app's choice is named. */
  factory?: boolean
  /** AI factory: the graph the runtime holds (`factoryGraph()`), for what the app chooses. */
  graph?: FactoryGraph
  /** How the stage draws a shape of the document, for its name and its picture alone. Default: as the document has it. */
  as?: DrawnAs
}

/** A shape as the stage draws it: under a phase, and at a step of a told story, it may have another name. */
export type DrawnAs = (doc: ArchDocument, shape: NodeItem) => NodeItem

/** Each shape of a document as `as` draws it; as the document has it where nobody says how it is drawn. */
export const drawnBy =
  (doc: ArchDocument, { as }: Pick<ReadOptions, 'as'>) =>
  (shape: NodeItem): NodeItem =>
    as?.(doc, shape) ?? shape

/** How much of a text a person typed is read: every line of it, on one line, or its first line alone. Lines that hold no words count for nothing. */
export type Lines = 'all' | 'first'

function readText(text: unknown, lines: Lines): string {
  const held = (typeof text === 'string' ? text : '')
    .split('\n')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  return lines === 'first' ? (held[0] ?? '') : held.join(' ')
}

/** What to call a shape by so much of its text; by its kind when it has none. */
export function nameBy(node: NodeItem, lines: Lines): string {
  return readText(labelWords(node), lines) || KINDS[node.kind]?.name || 'Shape'
}

/** What to call a shape in a sentence: its text, or its kind when it has none. */
export function nameOf(node: NodeItem): string {
  return nameBy(node, 'all')
}

/** Whether a connector can be led to this shape at all: every shape but a zone, a text, a note and a picture. */
export function canBeLedTo(node: NodeItem): boolean {
  return !NOT_LED_TO.has(node.kind)
}

/** The diagram a connector lies in: the open one, or the one above it (null at the root, which has none above). */
export function contentAt(doc: ArchDocument, where: Where): DiagramContent | null {
  if (where === 'open') return doc
  const trail = trailOf(doc)
  return trail[trail.length - 1] ?? null
}

/**
 * A diagram's shapes and connectors as they are now: the open diagram's live content is the document's top
 * level and a diagram underneath it lies in the trail (their entries in `diagrams` are out of date meanwhile).
 */
export function diagramContent(doc: ArchDocument, diagramId: ID): DiagramContent | null {
  if (doc.openDiagramId === diagramId) return doc
  const frame = trailOf(doc).find((one) => one.diagramId === diagramId)
  return frame ?? subDiagramsOf(doc)[diagramId] ?? null
}

/** The run's name for a shape of the diagram a connector lies in: the shapes opened to reach it, then its id. */
export function stationId(doc: ArchDocument, where: Where, nodeId: ID): string {
  const vias = trailOf(doc).map((frame) => frame.viaNodeId)
  const scope = where === 'open' ? vias : vias.slice(0, -1)
  return [...scope, nodeId].join('/')
}

/**
 * One end of a connector, when it is at a shape whose diagram has at least one shape that can be led to; else
 * null, and nothing of this feature is drawn or offered for that end.
 */
export function readEnd(doc: ArchDocument, edgeId: ID, end: EndName, options: ReadOptions = {}): EndReading | null {
  const where = options.where ?? 'open'
  const content = contentAt(doc, where)
  const edge = content?.edges[edgeId]
  if (!content || !edge) return null
  const shape = content.nodes[edge[end].nodeId]
  if (!shape || !shape.explodesTo) return null
  const inside = diagramContent(doc, shape.explodesTo)
  if (!inside) return null
  const role = resolveEdgeFactory(content, edge).role
  // A relation carries nothing, so nothing of a run greys a shape for it.
  const judged = options.factory === true && role !== 'link'
  const drawnOf = drawnBy(doc, options)
  const saidId = typeof edge[end].inside === 'string' ? edge[end].inside : null
  const rows: InsideRow[] = inReadingOrder(inside)
    .filter(canBeLedTo)
    .map((node) => {
      const greyed = judged && resolveNodeFactory(inside, node).role === 'none'
      const drawn = drawnOf(node)
      return { id: node.id, name: nameOf(drawn), node, drawn, greyed, ...(greyed ? { reason: NO_PART } : {}), chosen: node.id === saidId }
    })
  if (rows.length === 0) return null
  const said = rows.find((row) => row.chosen) ?? null
  const name = nameOf(drawnOf(shape))
  const station = end === 'target' && options.factory && options.graph ? options.graph.stations.get(stationId(doc, where, shape.id)) : undefined
  // The shapes the app sends the work to, as the graph names them: each with the id it has in the diagram inside.
  // One that is drawn under another name is said by that.
  const chosenName = ({ nodeId, label }: Station): string => {
    const node = inside.nodes[nodeId]
    const drawn = node && drawnOf(node)
    return drawn && drawn.label !== node.label ? nameOf(drawn) : label
  }
  const entries = (station?.inner?.entries ?? []).flatMap((id) => {
    const entry = options.graph?.stations.get(id)
    return entry && entry.label.length > 0 ? [entry] : []
  })
  return {
    edge,
    end,
    where,
    shape,
    shapeName: name,
    diagramId: shape.explodesTo,
    role,
    field: FIELD_WORDS[end],
    rows,
    said,
    idle: said !== null && said.greyed,
    nothingSaid: nothingSaidWords(end, role, name),
    chooses: entries.map(chosenName),
    choosesIds: entries.map((entry) => entry.nodeId),
  }
}

/** Both ends of a connector that apply, the starting end first. */
export function readEnds(doc: ArchDocument, edgeId: ID, options: ReadOptions = {}): EndReading[] {
  return (['source', 'target'] as const).map((end) => readEnd(doc, edgeId, end, options)).filter((one): one is EndReading => one !== null)
}

/* ------------------------------------------------------------------ sentences */

/** What the closed field shows: the shape said, or the row for nothing said. */
export function valueWords(reading: EndReading): string {
  return reading.said ? reading.said.name : reading.nothingSaid
}

/**
 * What holds at an end, for the button's tooltip: "Goes in at PR event"; "Goes in where the app chooses" (in AI
 * factory with the name the app chooses); "Comes out of All green?"; or, at a starting end with nothing said,
 * what a run does there.
 */
export function holdsWords(reading: EndReading): string {
  // A way said at a shape that takes no part in a run: said as the mark says it, so that nobody trusts it in a run.
  if (reading.said && reading.idle) return (markWords(reading) ?? '').replace(/\.$/, '')
  if (reading.said) return `${reading.field} ${reading.said.name}`
  if (reading.end === 'source') return reading.nothingSaid
  const [first, ...more] = reading.chooses
  if (first === undefined) return 'Goes in where the app chooses'
  return more.length > 0 ? `Goes in where the app chooses: ${first}, or another by the kind of work` : `Goes in where the app chooses: ${first}`
}

/**
 * What an end mark says on pointing: "Goes in at PR event, inside CI pipeline." And where the shape said takes
 * no part in a run (AI factory), what a run does instead. Null where nothing is said.
 */
export function markWords(reading: EndReading): string | null {
  if (!reading.said) return null
  const head = `${reading.field} ${reading.said.name}`
  if (!reading.idle) return `${head}, inside ${reading.shapeName}.`
  if (reading.end === 'target') return `${head}, which takes no part in a run: the app chooses.`
  return `${head}, which takes no part in a run. ${reading.nothingSaid}.`
}

/* ------------------------------------------------------------ a shape's ways */

export interface Way {
  edge: EdgeItem
  /** The end of the connector that is at the shape. */
  end: EndName
  /** "from Source control", "to Coding agent · failed", "calls LLM gateway", "uses Cloud computers". */
  name: string
  reading: EndReading
}

/** The connector's own text, else the outcome a hand-off waits for; '' when it has neither. */
export function sayOf(content: DiagramContent, edge: EdgeItem, lines: Lines = 'all'): string {
  const text = readText(edge.label, lines)
  if (text) return text
  const run = resolveEdgeFactory(content, edge)
  return run.role === 'flow' && run.on ? outcomeWords(run.on) : ''
}

/** What a connector of a shape is called from that shape: the name of the other shape (`drawnOf`: as it is drawn), then its text or outcome. */
export function wayName(content: DiagramContent, edge: EdgeItem, end: EndName, lines: Lines = 'all', drawnOf: (node: NodeItem) => NodeItem = (node) => node): string {
  const other = content.nodes[edge[otherEnd(end)].nodeId]
  const role = resolveEdgeFactory(content, edge).role
  const name = other ? nameBy(drawnOf(other), lines) : 'a shape that is gone'
  const say = sayOf(content, edge, lines)
  // A relation whose flow is on still carries what its words say, and keeps "from" and "to"; so does one with words of its own.
  const words = role === 'link' && edge.flow?.enabled === false && !say ? relatedWords(name) : wayWords(end, role, name)
  return say ? `${words} · ${say}` : words
}

/**
 * Every connector of a shape with a diagram inside, each named for the other shape, the arriving ones first,
 * each list in the order the document keeps them. Empty for a shape nothing applies to.
 */
export function waysOf(doc: ArchDocument, nodeId: ID, options: ReadOptions = {}): Way[] {
  const content = contentAt(doc, options.where ?? 'open')
  if (!content || !content.nodes[nodeId]?.explodesTo) return []
  const drawnOf = drawnBy(doc, options)
  const ways: Way[] = []
  for (const end of ['target', 'source'] as const) {
    for (const edge of Object.values(content.edges)) {
      if (edge[end].nodeId !== nodeId) continue
      const reading = readEnd(doc, edge.id, end, options)
      if (reading) ways.push({ edge, end, name: wayName(content, edge, end, 'all', drawnOf), reading })
    }
  }
  return ways
}
