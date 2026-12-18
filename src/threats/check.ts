import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, DiagramContent, ID } from '../model/types'
import { crossingSaid } from './crossingSaid'
import type { CrossingFlow } from './crossingSaid'
import { stepsOf } from './bound'
import type { Steps } from './bound'
import { readingsOf } from './crossings'
import type { Reading } from './crossings'
import { levelsShown } from './levels'
import { crossingRows } from './rules/crossing'
import { skipsRows } from './rules/skips'
import { storeRows } from './rules/store'
import { named } from './text'

/**
 * The list of what a threat model shows: what was read as a trust boundary (a zone or a line), the flows that cross one, and one
 * row for each thing that the drawing shows and a person may want to look at. Pure: read from the drawing
 * alone. A row says what the drawing shows, never what a system does. A drawing whose reading passes its bound
 * has no list: `NotRead` is thrown (src/threats/bound.ts).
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
  /** The connectors the row is about, in the order of the file: `ROWS_BOUND` at the most. */
  flows: readonly ID[]
  /** The trust boundaries the row is about, in the order its first flow meets them: `ROWS_BOUND` at the most. */
  boundaries: readonly ID[]
  /** How many more connectors the row is about; only where `flows` does not list them all. */
  flowsUnlisted?: number
  /** How many more trust boundaries the row is about; only where `boundaries` does not list them all. */
  boundariesUnlisted?: number
}

/** One diagram of a document as a rule reads it. */
export interface Drawing {
  diagramId: ID | null
  /** The name of a diagram inside a shape. */
  name?: string
  content: Pick<DiagramContent, 'nodes' | 'edges' | 'layers'>
  reading: Reading
}

/** The levels of trust of one diagram as a sentence names them, from the least trusted one on. */
export interface LevelsRead {
  /** `ROWS_BOUND` at the most. */
  levels: readonly string[]
  /** How many more levels the diagram shows; only where `levels` does not name them all. */
  levelsUnlisted?: number
}

/** The levels of trust of one diagram inside a shape. */
export interface LevelsInside extends LevelsRead {
  diagramId: ID
  /** The diagram as a sentence names it: its name, or its id where it has none. */
  diagram: string
}

export interface ThreatCheck {
  /** What was read, over the main diagram and every diagram inside a shape. */
  read: {
    /** Each trust boundary as a sentence names it, a diagram after the other: its zones, the outermost first, then its boundary lines in the order of the file: `ROWS_BOUND` at the most. */
    boundaries: readonly string[]
    /** How many more trust boundaries were read; only where `boundaries` does not list them all. */
    boundariesUnlisted?: number
    /** The levels of trust of the main diagram as a sentence names them, from the least trusted one on: `ROWS_BOUND` at the most. Only where the main diagram shows levels (src/threats/levels.ts). */
    levels?: readonly string[]
    /** How many more levels the main diagram shows; only where `levels` does not name them all. */
    levelsUnlisted?: number
    /** The levels of trust of each diagram inside a shape that shows some, a diagram after the other: `ROWS_BOUND` diagrams at the most. Only where one shows levels. */
    levelsInside?: readonly LevelsInside[]
    /** How many more diagrams inside a shape show levels; only where `levelsInside` does not hold them all. */
    levelsInsideUnlisted?: number
    /** The shapes that are no trust boundary. */
    shapes: number
    flows: number
    /** The flows that cross a trust boundary. */
    crossing: number
  }
  /** The flows that cross a trust boundary, a diagram after the other, each in the order of the file: `ROWS_BOUND` at the most, and `read.crossing` counts them all. */
  crossings: readonly CrossingFlow[]
  /** What is worth fixing, then the ideas: `ROWS_BOUND` rows at the most. */
  rows: readonly ThreatRow[]
  /** How many rows stand past the bound and are not in `rows`. */
  unlisted: number
}

/** The most entries of each list: the rows, the flows that cross, the boundaries that were read, the levels of one diagram, the diagrams inside a shape that show levels, the flows and the boundaries of one row. */
export const ROWS_BOUND = 100

/** How many entries of a list stand past the bound, under the name given; nothing where the list is whole, so that a short list is answered as it always was. */
function unlistedOf<Name extends string>(name: Name, all: number): Partial<Record<Name, number>> {
  return all > ROWS_BOUND ? ({ [name]: all - ROWS_BOUND } as Partial<Record<Name, number>>) : {}
}

/** A row with its two lists cut to the bound and the rest of each counted. */
function bounded(row: ThreatRow): ThreatRow {
  return {
    ...row,
    flows: row.flows.slice(0, ROWS_BOUND),
    boundaries: row.boundaries.slice(0, ROWS_BOUND),
    ...unlistedOf('flowsUnlisted', row.flows.length),
    ...unlistedOf('boundariesUnlisted', row.boundaries.length),
  }
}

/** One diagram with the levels of trust that it shows. */
interface Asked {
  drawing: Drawing
  levels: readonly ID[]
}

/** The levels of one diagram as the answer names them. */
function levelsNamed({ drawing, levels }: Asked): LevelsRead {
  const names = new Map(drawing.content.layers.map((layer) => [layer.id, layer.name]))
  return { levels: levels.slice(0, ROWS_BOUND).map((level) => named(names.get(level) ?? '', level)), ...unlistedOf('levelsUnlisted', levels.length) }
}

/** The levels of the main diagram and of each diagram inside a shape, as the answer names them; nothing of a diagram that shows none, so that a drawing without levels is answered as it always was. */
function levelsRead(asked: readonly Asked[]): Pick<ThreatCheck['read'], 'levels' | 'levelsUnlisted' | 'levelsInside' | 'levelsInsideUnlisted'> {
  const shown = asked.filter(({ levels }) => levels.length > 0)
  const inside = shown.flatMap((one) => (one.drawing.diagramId === null ? [] : [{ ...one, diagramId: one.drawing.diagramId }]))
  return {
    ...shown.filter(({ drawing }) => drawing.diagramId === null).map(levelsNamed)[0],
    ...(inside.length === 0 ? {} : { levelsInside: inside.slice(0, ROWS_BOUND).map((one) => ({ diagramId: one.diagramId, diagram: named(one.drawing.name ?? '', one.diagramId), ...levelsNamed(one) })) }),
    ...unlistedOf('levelsInsideUnlisted', inside.length),
  }
}

/** Every rule of the list, in the order in which the rows of one diagram are listed. */
const RULES: readonly ((drawing: Drawing) => ThreatRow[])[] = [crossingRows, skipsRows, storeRows]

const LEVELS: readonly ThreatRow['level'][] = ['warning', 'hint']

const sum = (drawings: readonly Drawing[], count: (drawing: Drawing) => number): number => drawings.reduce((total, drawing) => total + count(drawing), 0)

/** The diagrams of a document as the rules read them, the main one first: one reading, under one count of steps. */
export function drawingsOf(doc: ArchDocument, steps: Steps = stepsOf()): (Drawing & { content: DiagramContent })[] {
  const flat = flattenToRoot(doc)
  const inside = subDiagramsOf(flat)
  return readingsOf(doc, steps).map(({ diagramId, ...reading }) => (diagramId === null ? { diagramId, content: flat, reading } : { diagramId, name: inside[diagramId].name, content: inside[diagramId], reading }))
}

export function checkThreatModel(doc: ArchDocument): ThreatCheck {
  return checkOf(drawingsOf(doc))
}

/** The list of what the diagrams of one reading show. */
export function checkOf(drawings: readonly Drawing[]): ThreatCheck {
  const found = drawings.flatMap((drawing) => RULES.flatMap((rule) => rule(drawing)))
  const rows = LEVELS.flatMap((level) => found.filter((row) => row.level === level))
  // The levels that each diagram shows: asked once of each.
  const asked = drawings.map((drawing) => ({ drawing, levels: levelsShown(drawing) }))
  const crossing = asked.flatMap(({ drawing, levels }) => drawing.reading.flows.filter((flow) => flow.crosses.length > 0).map((flow) => ({ drawing, flow, levels: levels.length > 0 })))
  const boundaries = drawings.flatMap(({ content, reading }) => [...reading.boundaries.all, ...reading.lines].map((boundary) => content.nodes[boundary]))
  return {
    read: {
      boundaries: boundaries.slice(0, ROWS_BOUND).map((boundary) => named(boundary.label, boundary.id)),
      ...unlistedOf('boundariesUnlisted', boundaries.length),
      ...levelsRead(asked),
      shapes: sum(drawings, ({ content }) => Object.keys(content.nodes).length) - boundaries.length,
      flows: sum(drawings, ({ reading }) => reading.flows.length),
      crossing: crossing.length,
    },
    crossings: crossing.slice(0, ROWS_BOUND).map(({ drawing, flow, levels }) => crossingSaid(drawing, flow, levels)),
    rows: rows.slice(0, ROWS_BOUND).map(bounded),
    unlisted: Math.max(0, rows.length - ROWS_BOUND),
  }
}
