import { openedDiagrams } from './diagrams'
import { liveDiagrams } from './insideEnds'
import { cutTo } from './line'
import type { ArchDocument, DiagramContent, EdgeItem, EdgeRef, ID, NodeRef } from './types'
import { nameOf } from './unwrap'

/**
 * A decision recorded on a drawing: what was decided, why, what else was considered and what follows, about
 * shapes and connectors of any diagram of the document, or about the whole drawing. Pure: the record and its
 * table, the readers, and the edits (in place, for the store's recipe and a batch of operations).
 *
 * A decision is a thing of the DOCUMENT (`ArchDocument.decisions`), not of a shape: it outlives the shape it
 * is about (`aboutReader` says "gone", nothing stores it), it has a number that is given once and never used
 * again (`DecisionTable.given`), and every part of it is plain words.
 *
 * What comes from outside is read in `decisionsRead.ts`; what follows a shape that is renamed or goes into a
 * diagram inside is `decisionsFollow.ts`; the words a list, a mail and a document say are `decisionsText.ts`.
 */

export type DecisionState = 'proposed' | 'decided' | 'replaced'

/** The three states, in the order a person chooses among them. */
export const DECISION_STATES: readonly DecisionState[] = ['decided', 'proposed', 'replaced']

/** A shape or a connector a decision is about, with the name it had when it was last seen in the drawing. */
export type DecisionAbout = (NodeRef | EdgeRef) & { name: string }

export interface Considered {
  what: string
  /** Why not. */
  why?: string
}

/** What a person writes of a decision. Every part is plain words; `why`, `follows` and a "why not" keep their line breaks. */
export interface DecisionFields {
  title: string
  state: DecisionState
  /** The record that took this one's place: only with the state "replaced", and only a record of the table. */
  replacedBy?: ID
  why?: string
  considered?: Considered[]
  follows?: string
  /** What it is about; none: the whole drawing. */
  about: DecisionAbout[]
  by?: string
  /** The day it was decided, `YYYY-MM-DD`: handed in by the window, never read from a clock here. */
  on?: string
}

export interface Decision extends DecisionFields {
  id: ID
  /** Given once, never used again: "D4" of a document mailed last week is D4 today. */
  number: number
}

export interface DecisionTable {
  /** The highest number ever given in this document. Removing a record lowers nothing. */
  given: number
  /** In the order of their numbers. */
  records: Decision[]
}

export const DECISION_LIMITS = {
  records: 200,
  title: 140,
  why: 1_200,
  follows: 1_200,
  /** Things considered in one record, the characters of each and of its "why not". */
  considered: 8,
  what: 140,
  whyNot: 400,
  /** Shapes and connectors one record is about, and the characters kept of the name of each. */
  about: 24,
  name: 140,
  by: 80,
} as const

/**
 * The highest number that a decision has: fifteen digits. Up to it every whole number is told from the next,
 * and a tag is read to as many digits.
 */
export const HIGHEST_NUMBER = 999_999_999_999_999

/** What each part of a record is called, on the page and in every text. */
export const PART_NAMES = {
  title: 'What was decided',
  why: 'Why',
  considered: 'What else was considered',
  follows: 'What follows',
  state: 'State',
  replacedBy: 'Replaced by',
  by: 'Decided by',
  on: 'On',
  about: 'About',
} as const

/** Said where a record cannot be added to a table that is full. */
export const TABLE_FULL = `A drawing holds ${DECISION_LIMITS.records} decisions at most. Delete one you no longer need first.`

/* ------------------------------------------------------------- the readers */

/** The document's table of decisions; undefined while no number was ever given. */
export const decisionTable = (doc: ArchDocument): DecisionTable | undefined => doc.decisions

const NONE: readonly Decision[] = []

/** Every decision of the document, in the order of their numbers. */
export const decisionsOf = (doc: ArchDocument): readonly Decision[] => decisionTable(doc)?.records ?? NONE

export const decisionOf = (doc: ArchDocument, id: ID | undefined): Decision | undefined => decisionsOf(doc).find((record) => record.id === id)

/** How a record is named everywhere: "D1". */
export const tagOf = (record: Pick<Decision, 'number'>): string => `D${record.number}`

export const isShape = (entry: NodeRef | EdgeRef): entry is NodeRef => 'node' in entry

type Content = Pick<DiagramContent, 'nodes' | 'edges'>

/** The name kept of an item: one line, no longer than a title, cut by whole letters and with no space after the last of them. */
const kept = (name: string): string => cutTo(name, DECISION_LIMITS.name).trimEnd()

/** What a connector is called in a sentence: its own words on one line, else the two shapes it joins. */
function connectorName(content: Content, edge: EdgeItem): string {
  const words = edge.label.replace(/\s+/g, ' ').trim()
  if (words) return words
  const end = (id: ID): string => (Object.hasOwn(content.nodes, id) ? nameOf(content.nodes[id]) : 'a shape')
  return `${end(edge.source.nodeId)} to ${end(edge.target.nodeId)}`
}

/** The name an entry keeps of a shape or a connector of `content`; undefined where the item is not there. */
export function nameIn(content: Content | undefined, ref: NodeRef | EdgeRef): string | undefined {
  if (!content) return undefined
  if (isShape(ref)) return Object.hasOwn(content.nodes, ref.node) ? kept(nameOf(content.nodes[ref.node])) : undefined
  return Object.hasOwn(content.edges, ref.edge) ? kept(connectorName(content, content.edges[ref.edge])) : undefined
}

/** What an entry of a record is about as the drawing stands now. */
export interface AboutNow {
  type: 'shape' | 'connector'
  id: ID
  /** The diagram it is in: null for the main one. */
  diagram: ID | null
  /** Its name now; of an item that is gone, the name it had. */
  name: string
  /** False for an item that is no longer in the drawing: deleted, or in a diagram no shape opens any more. */
  live: boolean
}

/**
 * Reads entries against the document as it stands: one walk of its diagrams for any number of entries. "Gone"
 * is never stored; this says it. An item of a diagram that the document keeps and no shape opens is gone too:
 * nobody can reach it.
 */
export function aboutReader(doc: ArchDocument): (entry: DecisionAbout) => AboutNow {
  const opened = openedDiagrams(doc)
  const reached = new Map(liveDiagrams(doc).filter(({ id }) => id === null || opened.has(id)).map(({ id, content }) => [id, content]))
  return (entry) => {
    const diagram = entry.diagram ?? null
    const name = nameIn(reached.get(diagram), entry)
    return { type: isShape(entry) ? 'shape' : 'connector', id: isShape(entry) ? entry.node : entry.edge, diagram, name: name ?? entry.name, live: name !== undefined }
  }
}

/** The decisions that name the live shapes and connectors of the OPEN diagram, by the item's id, in the order of their numbers. */
export interface DecisionsHere {
  shapes: ReadonlyMap<ID, Decision[]>
  connectors: ReadonlyMap<ID, Decision[]>
}

export function decisionsHere(doc: ArchDocument): DecisionsHere {
  const open = doc.openDiagramId ?? null
  const shapes = new Map<ID, Decision[]>()
  const connectors = new Map<ID, Decision[]>()
  const add = (to: Map<ID, Decision[]>, id: ID, record: Decision): void => {
    const list = to.get(id)
    if (list) list.push(record)
    else to.set(id, [record])
  }
  for (const record of decisionsOf(doc)) {
    for (const entry of record.about) {
      if ((entry.diagram ?? null) !== open) continue
      if (isShape(entry)) {
        if (Object.hasOwn(doc.nodes, entry.node)) add(shapes, entry.node, record)
      } else if (Object.hasOwn(doc.edges, entry.edge)) add(connectors, entry.edge, record)
    }
  }
  return { shapes, connectors }
}

/** The decisions that name one live shape or connector of the OPEN diagram, in the order of their numbers. */
export function decisionsAbout(doc: ArchDocument, ref: { node: ID } | { edge: ID }): Decision[] {
  const at = aboutOpen(doc, ref)
  return at ? decisionsOf(doc).filter((record) => record.about.some((entry) => sameItem(entry, at))) : []
}

/** An entry for a shape or a connector of the open diagram, as a record keeps it; undefined where it is not there. */
export function aboutOpen(doc: ArchDocument, ref: { node: ID } | { edge: ID }): DecisionAbout | undefined {
  const at: NodeRef | EdgeRef = doc.openDiagramId ? { ...ref, diagram: doc.openDiagramId } : ref
  const name = nameIn(doc, at)
  return name === undefined ? undefined : { ...at, name }
}

/** True where two entries name the same item. */
export const sameItem = (a: NodeRef | EdgeRef, b: NodeRef | EdgeRef): boolean =>
  (a.diagram ?? null) === (b.diagram ?? null) && (isShape(a) ? isShape(b) && a.node === b.node : !isShape(b) && a.edge === b.edge)

/* --------------------------------------------------------------- the edits */

/** A record with its parts in the order a file writes them, and no part that says nothing. */
export function orderedDecision(id: ID, number: number, fields: DecisionFields): Decision {
  const considered = (fields.considered ?? []).map(({ what, why }) => (why ? { what, why } : { what }))
  const about = fields.about.map((entry) => {
    const at = isShape(entry) ? { node: entry.node } : { edge: entry.edge }
    return entry.diagram === undefined ? { ...at, name: entry.name } : { ...at, diagram: entry.diagram, name: entry.name }
  })
  return {
    id,
    number,
    title: fields.title,
    state: fields.state,
    ...(fields.state === 'replaced' && fields.replacedBy !== undefined ? { replacedBy: fields.replacedBy } : {}),
    ...(fields.why ? { why: fields.why } : {}),
    ...(considered.length > 0 ? { considered } : {}),
    ...(fields.follows ? { follows: fields.follows } : {}),
    about,
    ...(fields.by ? { by: fields.by } : {}),
    ...(fields.on ? { on: fields.on } : {}),
  }
}

/** "Replaced by" names another record of the table, or nothing. */
function settled(table: DecisionTable, id: ID, fields: DecisionFields): DecisionFields {
  const names = fields.replacedBy !== undefined && fields.replacedBy !== id && table.records.some((record) => record.id === fields.replacedBy)
  return names ? fields : { ...fields, replacedBy: undefined }
}

/** True where the drawing has given the last number that a decision can have: no number is given twice, so none is left. */
const lastNumberGiven = (doc: ArchDocument): boolean => (decisionTable(doc)?.given ?? 0) >= HIGHEST_NUMBER

/** True where `addDecision` would write nothing: the drawing has given its last number, or its table is full. */
export const takesNoDecision = (doc: ArchDocument): boolean => lastNumberGiven(doc) || decisionsOf(doc).length >= DECISION_LIMITS.records

/**
 * What is said where a drawing takes no new decision. A full table that has also given its last number says
 * the number: deleting a record frees none.
 */
export const takesNoneSays = (doc: ArchDocument): string =>
  lastNumberGiven(doc) ? `This drawing has given the highest number that a decision can have (${tagOf({ number: HIGHEST_NUMBER })}): no decision can be added to it.` : TABLE_FULL

/**
 * Records a new decision, in place, under the next number: one more than the highest ever given. Undefined,
 * and nothing written, where the drawing takes none (`takesNoDecision`; `takesNoneSays` says why). Whoever
 * adds a decision adds it here: the dialog and an operation are held by the same two bounds.
 */
export function addDecision(doc: ArchDocument, id: ID, fields: DecisionFields): Decision | undefined {
  if (takesNoDecision(doc)) return undefined
  const table = decisionTable(doc) ?? (doc.decisions = { given: 0, records: [] })
  table.given += 1
  const record = orderedDecision(id, table.given, settled(table, id, fields))
  table.records.push(record)
  return record
}

/** The id of a new record: of its number, which is given once, so that a tag and an id never name two records. */
export function idOfNewDecision(doc: ArchDocument): ID {
  const number = (decisionTable(doc)?.given ?? 0) + 1
  const taken = new Set(decisionsOf(doc).map((record) => record.id))
  let id = `dec${number}`
  for (let n = 2; taken.has(id); n += 1) id = `dec${number}_${n}`
  return id
}

/** Changes the record of this id, in place: its number stays. Undefined where the document has no such record. */
export function changeDecision(doc: ArchDocument, id: ID, fields: DecisionFields): Decision | undefined {
  const table = decisionTable(doc)
  const at = table ? table.records.findIndex((record) => record.id === id) : -1
  if (!table || at < 0) return undefined
  const record = orderedDecision(id, table.records[at].number, settled(table, id, fields))
  table.records[at] = record
  return record
}

/**
 * Removes the record of this id, in place. The table stays, also when it was the last one: the next record
 * takes a number nobody has seen. A record it had replaced stays "replaced" and names nothing.
 */
export function removeDecision(doc: ArchDocument, id: ID): void {
  const table = decisionTable(doc)
  if (!table) return
  table.records = table.records.filter((record) => record.id !== id)
  for (const record of table.records) if (record.replacedBy === id) delete record.replacedBy
}
