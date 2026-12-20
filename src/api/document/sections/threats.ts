import { GROUP_WORDS } from '../../../factory/advice'
import { inReadingOrder } from '../../../factory/engine/readingOrder'
import { countOf } from '../../../factory/findings/sentences'
import { headLine, inText } from '../../../model/decisionsText'
import { subDiagramsOf } from '../../../model/diagrams'
import type { ArchDocument, DiagramContent, ID } from '../../../model/types'
import { nameByWords } from '../../../model/nameByWords'
import { readOrNot, stepsOf } from '../../../threats/bound'
import { checkOf, drawingsOf, ROWS_BOUND } from '../../../threats/check'
import type { ThreatCheck } from '../../../threats/check'
import { WAYS_SAID } from '../../../threats/crossingSaid'
import type { Crossing, Flow, Reading } from '../../../threats/crossings'
import { levelsShown } from '../../../threats/levels'
import { moveSaid } from '../../../threats/moves'
import { levelsLines, listed } from '../../../threats/text'
import { shapeApart } from '../namesApart'
import type { Telling } from '../telling'
import type { DocBlock } from '../types'
import { dayWords, namedOr, oneLine } from '../words'
import { insideTitle } from './tell'

/** The most names one cell of a table lists: the rest is a count. */
const NAMES_IN_A_CELL = 12

/** What the table of boundaries says stands in a boundary drawn as a line. */
const NO_INSIDE = 'Nothing: a line has two sides and no inside'

/** What the part reads of a telling. */
type Told = Pick<Telling, 'doc' | 'made' | 'inside' | 'decisionsAt'>

/** One diagram in which a trust boundary was read: which (null: the main one), what a row calls it, its content, its reading and whether it shows levels of trust. */
interface Read {
  diagram: ID | null
  called: string
  content: DiagramContent
  reading: Reading
  levels: boolean
}

/** One column of a table: its head, and what it says of a row. */
interface Column<Row> {
  head: string
  cell: (row: Row) => string
}

/** What stands next inside a boundary, by name: the shapes that are no boundary, and the boundaries. A boundary drawn as a line has no inside (`line`). */
interface Held {
  shapes: string[]
  boundaries: string[]
  line?: true
}

/** One row of the table of boundaries, and one of the table of flows: the diagram it was read in, and the boundary or the connector. */
type BoundaryRow = Read & Held & { boundary: ID }
type FlowRow = Read & { connector: ID; crosses: readonly Crossing[]; move: Flow['move'] }

const names = (said: readonly string[], none: string): string => (said.length === 0 ? none : listed(said, NAMES_IN_A_CELL))

/** The diagrams of one reading in which a trust boundary was read, the main one first; one inside a shape is called as its own part of the document is headed. */
function readOf({ doc, inside }: Told, drawings: ReturnType<typeof drawingsOf>): Read[] {
  return drawings
    .filter(({ reading }) => reading.boundaries.all.length + reading.lines.length > 0)
    .map(({ diagramId, content, reading }) => {
      const levels = levelsShown({ content, reading }).length > 0
      if (diagramId === null) return { diagram: null, called: 'The main diagram', content, reading, levels }
      const told = inside.find((one) => one.id === diagramId)
      return { diagram: diagramId, called: told ? insideTitle(told) : oneLine(subDiagramsOf(doc)[diagramId].name) || 'A diagram inside', content, reading, levels }
    })
}

/**
 * The drawing with each shape that has no text carrying the name the document gives it. The list names such a
 * shape by its id, and a document holds no id: asked of this copy, its sentences name the shape as the tables
 * do. What is read as a boundary, and what crosses it, rests on no text.
 */
function withEveryShapeNamed(doc: ArchDocument): ArchDocument {
  const named = <Content extends Pick<DiagramContent, 'nodes'>>(content: Content): Content => ({
    ...content,
    nodes: Object.fromEntries(Object.entries(content.nodes).map(([id, shape]) => [id, shape.label.trim() ? shape : { ...shape, label: nameByWords(shape) }])),
  })
  return { ...named(doc), diagrams: Object.fromEntries(Object.entries(subDiagramsOf(doc)).map(([id, inside]) => [id, named(inside)])) }
}

/** A table of the rows that the list's bound leaves room for, and one sentence that counts the rest. */
function tableOf<Row>(columns: readonly Column<Row>[], rows: readonly Row[]): DocBlock[] {
  const more = rows.length - ROWS_BOUND
  return [
    { block: 'table', head: columns.map((column) => column.head), rows: rows.slice(0, ROWS_BOUND).map((row) => columns.map((column) => column.cell(row))) },
    ...(more > 0 ? [{ block: 'words' as const, words: `${countOf(more, 'more is', 'more are')} not listed.` }] : []),
  ]
}

/** The column that names the diagram of a row: it stands only where a shape holds a diagram with a trust boundary. */
function diagramColumn(read: readonly Read[]): Column<Read>[] {
  return read.every(({ diagram }) => diagram === null) ? [] : [{ head: 'Diagram', cell: ({ called }) => called }]
}

/** The shapes and the boundaries of one diagram by the boundary each stands next inside, in reading order; then the boundary lines, which hold nothing. */
function heldBy({ content, reading }: Read): Map<ID, Held> {
  const boundaries = new Set(reading.boundaries.all)
  const held = new Map(reading.boundaries.all.map((boundary): [ID, Held] => [boundary, { shapes: [], boundaries: [] }]))
  for (const shape of inReadingOrder(content)) {
    const within = reading.boundaries.innermost(shape.id)
    const holder = within === undefined ? undefined : held.get(within)
    if (holder) (boundaries.has(shape.id) ? holder.boundaries : holder.shapes).push(shapeApart(shape))
  }
  for (const line of reading.lines) held.set(line, { shapes: [], boundaries: [], line: true })
  return held
}

/** Each trust boundary, the outermost first: what stands in it and in no boundary inside it, and the boundaries next inside it. A line stands after them and says that it is one. */
function boundariesTable(read: readonly Read[]): DocBlock[] {
  const rows = read.flatMap((one) => [...heldBy(one)].map(([boundary, held]): BoundaryRow => ({ ...one, ...held, boundary })))
  return [
    { block: 'heading', level: 3, words: 'Trust boundaries' },
    ...tableOf<BoundaryRow>(
      [
        ...diagramColumn(read),
        { head: 'Trust boundary', cell: ({ content, boundary }) => shapeApart(content.nodes[boundary]) },
        { head: 'What stands in it', cell: ({ shapes, line }) => names(shapes, line ? NO_INSIDE : 'Nothing') },
        { head: 'Boundaries inside it', cell: ({ boundaries }) => names(boundaries, 'None') },
      ],
      rows,
    ),
  ]
}

/** What a flow leaves, what it enters and the lines it crosses, in the order it meets them: "out of A; into B and C; across D". */
function crossedWords({ content, crosses }: FlowRow): string {
  return WAYS_SAID.flatMap(([way, word]) => {
    const said = crosses.filter((crossing) => crossing.way === way).map(({ boundary }) => shapeApart(content.nodes[boundary]))
    return said.length === 0 ? [] : [`${word} ${listed(said, NAMES_IN_A_CELL)}`]
  }).join('; ')
}

/** Each flow that crosses a trust boundary, in the order of the file: its two ends, its words, what it crosses, how it moves between the levels of trust where a diagram shows some, and its decisions where one of them has some. */
function flowsTable(telling: Told, read: readonly Read[]): DocBlock[] {
  const rows = read.flatMap((one) => one.reading.flows.filter((flow) => flow.crosses.length > 0).map((flow): FlowRow => ({ ...one, connector: flow.connector, crosses: flow.crosses, move: flow.move })))
  if (rows.length === 0) return []
  const end = (which: 'source' | 'target') => ({ content, connector }: FlowRow): string => shapeApart(content.nodes[content.edges[connector][which].nodeId])
  const decisions = ({ diagram, connector }: FlowRow): string[] => telling.decisionsAt(diagram, { edge: connector }).map((record) => headLine(telling.doc, record, inText))
  const decided = rows.slice(0, ROWS_BOUND).some((row) => decisions(row).length > 0)
  return [
    { block: 'heading', level: 3, words: 'Flows that cross a boundary' },
    ...tableOf<FlowRow>(
      [
        ...diagramColumn(read),
        { head: 'From', cell: end('source') },
        { head: 'To', cell: end('target') },
        { head: 'It says', cell: ({ content, connector }) => namedOr(content.edges[connector].label, 'Nothing') },
        { head: 'It crosses', cell: crossedWords },
        ...(read.some(({ levels }) => levels) ? [{ head: 'Level of trust', cell: ({ levels, move }: FlowRow) => (levels ? moveSaid(move) : 'None') }] : []),
        ...(decided ? [{ head: 'Decisions', cell: (row: FlowRow) => decisions(row).join('\n') || 'None' }] : []),
      ],
      rows,
    ),
  ]
}

/** What the list of the threat model found, in its own sentences under its own two groups; or that it found nothing. */
function foundBlocks({ rows, unlisted }: ThreatCheck): DocBlock[] {
  if (rows.length === 0) return [{ block: 'words', words: 'Nothing to look at.' }]
  const groups = (['warning', 'hint'] as const).flatMap((level): DocBlock[] => {
    const group = rows.filter((row) => row.level === level)
    return group.length === 0 ? [] : [{ block: 'heading', level: 4, words: GROUP_WORDS[level] }, { block: 'list', items: group.map((row) => `${row.name}: ${row.sentence}`) }]
  })
  return [{ block: 'heading', level: 3, words: 'What to look at' }, ...groups, ...(unlisted > 0 ? [{ block: 'words' as const, words: `${countOf(unlisted, 'more is', 'more are')} not listed.` }] : [])]
}

/**
 * The part "Threat model": what was read of the drawing as a threat model, its levels of trust where it shows
 * some, each trust boundary with what stands in it, each flow that crosses one, and what the list of the threat
 * model found. Read from the drawing by the
 * one reading (src/threats), once, and said as what the drawing shows. Left out of a drawing in which no trust
 * boundary was read.
 */
export function threatsSection(telling: Told): DocBlock[] {
  const told = readOrNot(() => threatsRead(telling))
  // A drawing that the reading does not read (src/threats/bound.ts) says so in the reading's own sentence, and nothing half read.
  if ('notRead' in told) return [{ block: 'heading', level: 2, words: 'Threat model', page: true }, { block: 'words', words: told.notRead }]
  return told.read
}

/** The blocks of the part for a drawing that the reading reads; nothing where no trust boundary was read. */
function threatsRead(telling: Told): DocBlock[] {
  // The reading and its list under one count, as every door reads them: a drawing is read here where it is read there.
  const steps = stepsOf()
  const drawings = drawingsOf(withEveryShapeNamed(telling.doc), steps)
  const read = readOf(telling, drawings)
  if (read.length === 0) return []
  const check = checkOf(drawings)
  // The tables ask the reading where each shape stands, also one that no flow ends at: under the bound anew.
  steps.again()
  const { shapes, flows, crossing } = check.read
  // The list of boundaries is cut at its bound; the sentence counts them all.
  const boundaries = check.read.boundaries.length + (check.read.boundariesUnlisted ?? 0)
  const crosses = crossing === 0 ? 'No flow crosses' : countOf(crossing, 'flow crosses', 'flows cross')
  return [
    { block: 'heading', level: 2, words: 'Threat model', page: true },
    {
      block: 'words',
      words: `The drawing shows ${countOf(boundaries, 'trust boundary', 'trust boundaries')}, ${countOf(shapes, 'shape', 'shapes')} and ${countOf(flows, 'flow', 'flows')}. ${crosses} a boundary. Read from the drawing on ${dayWords(telling.made)}: it says nothing about the system as built.`,
    },
    ...levelsLines(check.read).map((words): DocBlock => ({ block: 'words', words })),
    ...boundariesTable(read),
    ...flowsTable(telling, read),
    ...foundBlocks(check),
  ]
}
