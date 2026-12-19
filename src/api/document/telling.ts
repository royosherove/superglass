import type { Finding } from '../../factory/advice'
import { readFactory } from '../../factory/engine'
import type { FactoryGraph } from '../../factory/engine'
import { inReadingOrder } from '../../factory/engine/readingOrder'
import { coverOf } from '../../model/cover'
import type { Cover } from '../../model/cover'
import { aboutReader, decisionsOf } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import { factoryOf } from '../../model/factory'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, DiagramContent, ID, Scenario, SubDiagram } from '../../model/types'
import { nameByWords } from '../../model/nameByWords'
import { factoryProblems } from '../factoryText'
import { drawingTold, phasesTold } from './asOf'
import type { PhasesTold } from './asOf'
import { runFor, runsAsOf } from './runs'
import type { ScenarioRun } from './runs'
import type { DocumentTold, SectionId } from './types'

/** The most scenarios a document runs: more are named in one line. */
export const SCENARIOS_AT_MOST = 8

/** A diagram inside a shape, as the document tells it once: with the names of every shape that opens it. */
export interface InsideDiagram {
  id: ID
  diagram: SubDiagram
  openedBy: string[]
}

/** Everything the sections are written from: the drawing read ONCE, and its runs. */
export interface Telling {
  /** The drawing with its main diagram on top, whatever diagram is open on the stage; as of the phase the document is of, where one is told. */
  doc: ArchDocument
  made: string
  cover: Cover
  /** The sections that are written, in the order they were asked: what one section says of another rests on it. */
  wanted: ReadonlySet<SectionId>
  /**
   * The drawing as a factory; null for one that is marked as not meant to run, in which no shape takes part in
   * a run, or that is made in Basic and holds no scenario of its own.
   */
  graph: FactoryGraph | null
  /** What the check found, read once; empty where nothing runs. */
  findings: readonly Finding[]
  marked: boolean
  /** What the document says of the drawing's phases; null for a drawing with none. */
  phases: PhasesTold | null
  runs: ScenarioRun[]
  /** The names of the scenarios past the most that are run. */
  notRun: string[]
  inside: InsideDiagram[]
  /** The decisions that stand at a shape or a connector of a diagram (null: the main one), in the order of their numbers. */
  decisionsAt: (diagram: ID | null, item: { node: ID } | { edge: ID }) => Decision[]
}

/** Every diagram inside a shape that a reader can reach from the main diagram, each once, in reading order. */
function insideOf(doc: ArchDocument): InsideDiagram[] {
  const subs = subDiagramsOf(doc)
  const found = new Map<ID, InsideDiagram>()
  const unread: DiagramContent[] = [doc]
  for (let content = unread.shift(); content; content = unread.shift()) {
    for (const node of inReadingOrder(content)) {
      const id = node.explodesTo
      if (id === undefined || !Object.hasOwn(subs, id)) continue
      const known = found.get(id)
      if (known) {
        known.openedBy.push(nameByWords(node))
        continue
      }
      found.set(id, { id, diagram: subs[id], openedBy: [nameByWords(node)] })
      unread.push(subs[id])
    }
  }
  return [...found.values()]
}

/** The decisions by the item they stand at, for the items that are in the drawing now. */
function decisionsBy(doc: ArchDocument): Telling['decisionsAt'] {
  const read = aboutReader(doc)
  const at = new Map<string, Decision[]>()
  const key = (diagram: ID | null, type: 'shape' | 'connector', id: ID): string => [diagram ?? '', type, id].join('\n')
  for (const record of decisionsOf(doc)) {
    for (const entry of record.about) {
      const now = read(entry)
      if (!now.live) continue
      const where = key(now.diagram, now.type, now.id)
      at.set(where, [...(at.get(where) ?? []), record])
    }
  }
  return (diagram, item) => at.get('node' in item ? key(diagram, 'shape', item.node) : key(diagram, 'connector', item.edge)) ?? []
}

/**
 * The drawing as a factory, as the document tells it: null for one that is marked as not meant to run, in which
 * no shape takes part in a run, or that is made in Basic and holds no scenario of its own. Of a drawing with its
 * main diagram on top.
 */
export function factoryTold(doc: ArchDocument, inBasic: boolean): FactoryGraph | null {
  const read = readFactory(doc)
  const takesPart = [...read.stations.values()].some((station) => station.role !== 'none')
  // A plain box takes part by its kind's usual numbers. In Basic nothing on the screen runs or is checked:
  // only a drawing that holds a scenario of its own is told as a factory there.
  const drawnOnly = inBasic && factoryOf(doc).scenarios.length === 0
  return notMeantToRun(doc) || !takesPart || drawnOnly ? null : read
}

/** The scenarios that are run: those asked by name, else every scenario the drawing holds; and the names past the most. */
export function scenariosFor(doc: ArchDocument, asked: readonly string[] | undefined): { run: Scenario[]; notRun: string[] } {
  const own = factoryOf(doc).scenarios
  const chosen = asked === undefined ? own : own.filter((scenario) => asked.includes(scenario.name))
  return { run: chosen.slice(0, SCENARIOS_AT_MOST), notRun: chosen.slice(SCENARIOS_AT_MOST).map((scenario) => scenario.name) }
}

/** Reads the drawing for the document, and runs its scenarios where the section "Scenarios" is wanted. */
export function tellingOf(document: ArchDocument, told: DocumentTold, wanted: ReadonlySet<SectionId>): Telling {
  const doc = flattenToRoot(drawingTold(document, told))
  const phases = phasesTold(document, told)
  const graph = factoryTold(doc, told.inBasic === true)
  const scenarios = graph !== null && wanted.has('scenarios') ? scenariosFor(doc, told.scenarios) : { run: [], notRun: [] }
  // What the document's runs may record together, where the asker bounds it: each run takes its visits off.
  const room = told.visitsAtMost === undefined ? undefined : { left: told.visitsAtMost }
  return {
    doc,
    made: told.made,
    cover: coverOf(doc),
    wanted,
    graph,
    findings: graph ? factoryProblems(doc, graph) : [],
    marked: notMeantToRun(doc),
    phases,
    runs: phases ? scenarios.run.flatMap((scenario) => runsAsOf(document, scenario, phases.asOf?.id, room)) : scenarios.run.map((scenario) => runFor(doc, scenario, room)),
    notRun: scenarios.notRun,
    inside: insideOf(doc),
    decisionsAt: decisionsBy(doc),
  }
}
