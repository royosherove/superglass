import { sayShape } from '../api/labelSaid'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, DiagramContent, ID } from '../model/types'
import { readingsOf } from './crossings'
import type { Reading } from './crossings'
import { crossingRows } from './rules/crossing'
import { skipsRows } from './rules/skips'
import { storeRows } from './rules/store'

/**
 * The list of what a threat model shows: what was read as a trust boundary, and one row for each thing that
 * the drawing shows and a person may want to look at. Pure: read from the drawing alone. A row says what the
 * drawing shows, never what a system does.
 */

export interface ThreatRow {
  /** Which finding of which rule: rows of one code have one short name and one group. */
  code: string
  /** The short name of the row. */
  name: string
  /** The group of the list: 'warning' is worth fixing, 'hint' is an idea. */
  level: 'warning' | 'hint'
  /** One sentence. Every word of the drawing in it stands on one line, cut, in quotes that it cannot close. */
  sentence: string
  /** The diagram the row was read in: null for the main one. */
  diagramId: ID | null
  /** The connectors the row is about, in the order of the file. */
  flows: readonly ID[]
  /** The trust boundaries the row is about, in the order its first flow meets them. */
  boundaries: readonly ID[]
}

/** One diagram of a document as a rule reads it. */
export interface Drawing {
  diagramId: ID | null
  content: Pick<DiagramContent, 'nodes' | 'edges' | 'layers'>
  reading: Reading
}

export interface ThreatCheck {
  /** What was read, over the main diagram and every diagram inside a shape. */
  read: {
    /** Each trust boundary as a sentence names it, a diagram after the other, the outermost first. */
    boundaries: readonly string[]
    /** The shapes that are no trust boundary. */
    shapes: number
    flows: number
    /** The flows that cross a trust boundary. */
    crossing: number
  }
  /** What is worth fixing, then the ideas: `ROWS_BOUND` rows at the most. */
  rows: readonly ThreatRow[]
  /** How many rows stand past the bound and are not in `rows`. */
  unlisted: number
}

/** The most rows of one list. */
export const ROWS_BOUND = 100

/** Every rule of the list, in the order in which the rows of one diagram are listed. */
const RULES: readonly ((drawing: Drawing) => ThreatRow[])[] = [crossingRows, skipsRows, storeRows]

const LEVELS: readonly ThreatRow['level'][] = ['warning', 'hint']

const sum = (drawings: readonly Drawing[], count: (drawing: Drawing) => number): number => drawings.reduce((total, drawing) => total + count(drawing), 0)

export function checkThreatModel(doc: ArchDocument): ThreatCheck {
  const flat = flattenToRoot(doc)
  const drawings = readingsOf(doc).map(({ diagramId, ...reading }): Drawing => ({ diagramId, content: diagramId === null ? flat : subDiagramsOf(flat)[diagramId], reading }))
  const found = drawings.flatMap((drawing) => RULES.flatMap((rule) => rule(drawing)))
  const rows = LEVELS.flatMap((level) => found.filter((row) => row.level === level))
  return {
    read: {
      boundaries: drawings.flatMap(({ content, reading }) => reading.boundaries.all.map((boundary) => sayShape(content.nodes[boundary]))),
      shapes: sum(drawings, ({ content, reading }) => Object.keys(content.nodes).length - reading.boundaries.all.length),
      flows: sum(drawings, ({ reading }) => reading.flows.length),
      crossing: sum(drawings, ({ reading }) => reading.flows.filter((flow) => flow.crosses.length > 0).length),
    },
    rows: rows.slice(0, ROWS_BOUND),
    unlisted: Math.max(0, rows.length - ROWS_BOUND),
  }
}
