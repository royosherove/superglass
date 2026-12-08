import { foldName, namesToKeep, sayNotKept, TRACE_NAMES_FACT } from '../../../factory/traces'
import type { NamesToKeep, Placing } from '../../../factory/traces'
import type { FactoryGraph } from '../../../factory/engine'
import { subDiagramsOf, trailOf } from '../../../model/diagrams'
import type { ArchDocument, ID, NodeItem, StationId } from '../../../model/types'
import { FACTORY_LIMITS } from '../../../model/validate'
import { browserKey, readItem, removeItem, writeItem } from '../../../store/browserMemory'
import { useDoc } from '../../../store/docStore'

/**
 * What stays of a table of names once a recorded run is opened (docs/traces.md): the names a person placed, and
 * the names that were guessed, are written into the fact "Trace names" of their shapes, in ONE undo step, so that
 * the next trace of the same system asks nothing. A kept name is the one thing of a trace that leaves with the
 * diagram: it is saved in its file and read by whoever reads the diagram, the agent in the chat too. That is why
 * only plain names are kept (`namesToKeep` says which are not), and why nothing else of a file is ever written
 * into the document.
 *
 * Names a person left with no shape are no fact of a shape: they are remembered in this browser, by the
 * document's id, and never leave it. What is remembered is the ROW of the table (its kind with its name, as the
 * table's choices are keyed): a "No shape" for a tool says nothing of a step that is spelled the same. What this browser remembers never edits the diagram either: only a word
 * said in the table that is before the person takes a name out of a fact, and the reader answers that too
 * (`namesToKeep(placing, graph, { choices })`): ONE place says what a person's words do to the names shapes keep.
 * And the diagram wins over this browser's memory: a remembered name that a shape's fact keeps is not handed to
 * the reader and is forgotten here (`leftOutNow`).
 */

/** Where this browser remembers the names a person left with no shape. */
export const LEFT_OUT_KEY = browserKey('traces')

/**
 * The name of the trace that a remembered entry is about. An entry is a row's key ("tool", a line break, the
 * name: what the reader tells a row apart by); one with no line break in it is a bare name, as this browser
 * remembered them before it remembered rows, and it still leaves every row of that name with no shape.
 */
export function nameOfLeftOut(entry: string): string {
  const parts = entry.split('\n')
  return parts.length > 1 ? parts[1] : entry
}

/** True for an entry that is a row's key, not a bare name. */
export function isRowLeftOut(entry: string): boolean {
  return entry.includes('\n')
}
/** Names remembered for one document, and documents remembered: the newest stay. */
export const LEFT_OUT_NAMES = 2000
export const LEFT_OUT_DOCUMENTS = 50

/** What was kept, and what could not be. */
export interface Kept {
  /** How many names were written into facts, on how many shapes. */
  names: number
  shapes: number
  /** How many names cannot be kept: not plain, or no room left in the fact or on the shape. Never a name of `still`. */
  notKept: number
  /** `sayNotKept` of that count, and of how many of them the next trace puts back where the diagram keeps them: "" for none. */
  say: string
  /** How many names a person left with no shape the diagram goes on keeping, because another name of the trace stands on their shape by them. */
  still: number
  /** `sayStillKept` of that count: "" for none. */
  sayStill: string
}

/** The shapes of one diagram of a document as they can be written: the open one, one above it, or one that is closed. */
function shapesOf(doc: ArchDocument, diagram: ID | null): Record<ID, NodeItem> | undefined {
  if ((doc.openDiagramId ?? null) === diagram) return doc.nodes
  const frame = trailOf(doc).find((one) => one.diagramId === diagram)
  if (frame) return frame.nodes
  return diagram === null ? undefined : subDiagramsOf(doc)[diagram]?.nodes
}

/** The names a fact "Trace names" holds, as they are written: separated by commas. */
function namesIn(fact: string | undefined): string[] {
  return typeof fact !== 'string'
    ? []
    : fact
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name !== '')
}

/** The person's word for rows of the table: a shape, or null for no shape, by a row's key (or by its name, as the reader looks it up). */
export type TableChoices = ReadonlyMap<string, StationId | null>

/**
 * How the names the reader says cannot be kept are counted. A person's "No shape" for a name that stays in a
 * shape's fact (the reader's `noShape` beside `stays`: another name of this trace stands on that shape by it)
 * is counted into NEITHER count of `sayNotKept`: it is said in a sentence of the
 * door's own, `sayStillKept`. `stays`: the others that the next trace puts back where the diagram keeps them.
 */
export function countNotKept(notKept: NamesToKeep['notKept']): { count: number; stays: number; still: number } {
  let stays = 0
  let still = 0
  for (const one of notKept) {
    if (one.noShape) still++
    else if (one.stays !== undefined) stays++
  }
  return { count: notKept.length - still, stays, still }
}

/**
 * What the foot says of names a person left with no shape that the diagram goes on keeping: "The diagram still
 * keeps 1 of them, because another name of this trace stands on its shape by it: the next trace finds it there, in
 * any browser." It stands after "Names you leave with no shape are remembered in this browser.", which is not so
 * of these: the diagram's word wins over what a browser remembers (`leftOutNow`). "" for none.
 */
export function sayStillKept(count: number): string {
  if (count <= 0) return ''
  if (count === 1) return 'The diagram still keeps 1 of them, because another name of this trace stands on its shape by it: the next trace finds it there, in any browser.'
  return `The diagram still keeps ${count.toLocaleString('en-US')} of them, because other names of this trace stand on their shapes by them: the next trace finds them there, in any browser.`
}

/**
 * Writes what `namesToKeep` answers into the fact "Trace names" of each shape, in one undo step. Nothing is
 * written where there is nothing to keep, so that no empty step goes onto the undo stack. A shape that already
 * has as many facts as a shape may have, and none of them "Trace names", keeps nothing: its names are counted as
 * not kept.
 *
 * A person's word takes a kept name OUT of the fact of the shape that kept it: put on another shape, or left
 * with no shape in this table. The reader answers both (`choices`: the table's own words, handed to it as they
 * were handed to placing), and this writes what it is answered: no step of the door's own takes a name out.
 * **Where no name is left the fact goes**: its key is deleted in the same step and no empty fact is written, so
 * the document holds no fact that says nothing (and no empty list of facts on a shape that has no other).
 */
export function keepNames(placing: Placing, graph: FactoryGraph, choices: TableChoices): Kept {
  const answer = namesToKeep(placing, graph, { choices })
  const counted = countNotKept(answer.notKept)
  let notKept = counted.count
  // The fact of each shape as it is to be written, and how many names were added to it.
  const values = new Map<StationId, { value: string; added: number }>()
  for (const fact of answer.facts) values.set(fact.shape, { value: fact.value, added: fact.added.length })
  const writes: Array<{ diagram: ID | null; node: ID; facts: Record<string, string>; names: number }> = []
  for (const [shape, fact] of values) {
    const station = graph.stations.get(shape)
    if (!station) continue
    // The shape's facts as they are read, with the one fact more: whatever a shape of this concept says by itself stays said.
    const facts: Record<string, string> = {}
    for (const [name, value] of Object.entries(station.facts ?? {})) if (name !== TRACE_NAMES_FACT) facts[name] = value
    if (fact.value !== '') {
      if (Object.keys(facts).length >= FACTORY_LIMITS.facts) {
        notKept += fact.added
        continue
      }
      facts[TRACE_NAMES_FACT] = fact.value
    }
    writes.push({ diagram: station.diagram, node: station.nodeId, facts, names: fact.added })
  }
  let names = 0
  let shapes = 0
  if (writes.length > 0) {
    useDoc.getState().apply((draft) => {
      for (const write of writes) {
        const node = shapesOf(draft, write.diagram)?.[write.node]
        if (!node) continue
        const factory = { ...node.factory }
        if (Object.keys(write.facts).length > 0) factory.facts = write.facts
        else delete factory.facts
        if (Object.keys(factory).length > 0) node.factory = factory
        else delete node.factory
        names += write.names
        // A shape a name was only taken out of keeps no name more: it is not counted.
        if (write.names > 0) shapes++
      }
    })
  }
  return { names, shapes, notKept, say: sayNotKept(notKept, counted.stays), still: counted.still, sayStill: sayStillKept(counted.still) }
}

/* ----------------------------------------------- names left with no shape */

type Remembered = Array<[string, string[]]>

/** What this browser remembers, as pairs of a document's id and its names: never an object keyed by text of a file. */
function remembered(): Remembered {
  try {
    const raw = readItem(LEFT_OUT_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const out: Remembered = []
    for (const pair of parsed) {
      if (!Array.isArray(pair) || typeof pair[0] !== 'string' || !Array.isArray(pair[1])) continue
      out.push([pair[0], pair[1].filter((name): name is string => typeof name === 'string').slice(0, LEFT_OUT_NAMES)])
    }
    return out.slice(0, LEFT_OUT_DOCUMENTS)
  } catch {
    return []
  }
}

/** The names a person left with no shape in this document, in this browser. */
export function leftOut(docId: string): string[] {
  return remembered().find(([id]) => id === docId)?.[1] ?? []
}

/**
 * What this browser remembers as left with no shape (rows by their keys, and bare names of an older sitting), as
 * it is handed to the reader: NONE whose name a shape's fact keeps. The fact wins: a name that stands in a fact "Trace names" is the diagram's
 * word, the later one and the shared one, whoever wrote it there, and such a name is forgotten in this browser at
 * the same moment. Held against the facts as the reader's rule 2 compares a kept name (folded), on the shapes
 * that take part in a run: the fact of another is read by nobody.
 */
export function leftOutNow(docId: string, graph: FactoryGraph): string[] {
  const names = leftOut(docId)
  if (names.length === 0) return names
  const kept = new Set<string>()
  for (const station of graph.stations.values()) {
    if (station.role === 'none') continue
    for (const name of namesIn(station.facts?.[TRACE_NAMES_FACT])) kept.add(foldName(name))
  }
  // A name that is compared as nothing is found by no fact.
  kept.delete('')
  const gone = names.filter((entry) => kept.has(foldName(nameOfLeftOut(entry))))
  if (gone.length === 0) return names
  rememberLeftOut(docId, [], gone)
  return names.filter((entry) => !kept.has(foldName(nameOfLeftOut(entry))))
}

/**
 * Remembers the names a person left with no shape, and forgets those they have placed since. The newest names
 * and the newest documents stay where there are more than are remembered. Answers how many names this document
 * now has there.
 */
export function rememberLeftOut(docId: string, left: Iterable<string>, placed: Iterable<string>): number {
  const gone = new Set(placed)
  const names = new Set(leftOut(docId).filter((name) => !gone.has(name)))
  for (const name of left) {
    // Asked for again, it moves to the end: the newest stay.
    names.delete(name)
    names.add(name)
  }
  const list = [...names].slice(-LEFT_OUT_NAMES)
  const others = remembered().filter(([id]) => id !== docId)
  const next: Remembered = list.length > 0 ? [[docId, list], ...others] : others
  // In a browser that keeps nothing the next trace asks again, and nothing else is lost.
  if (next.length === 0) removeItem(LEFT_OUT_KEY)
  else writeItem(LEFT_OUT_KEY, JSON.stringify(next.slice(0, LEFT_OUT_DOCUMENTS)))
  return list.length
}

/**
 * The rows of a placing that stand on a shape: what a person placed, for forgetting it among what was left out.
 * Each by its key, and by its bare name too, as an older sitting of this browser remembered it.
 */
export function placedNames(placing: Placing): string[] {
  return placing.rows.filter((row) => row.shape !== null && row.more === undefined).flatMap((row) => [row.key, row.name])
}

/** The rows of a placing a person left with no shape, by their keys: a step only where the person said so in this table. */
export function leftOutRows(placing: Placing, choices: TableChoices): string[] {
  return placing.rows.filter((row) => row.shape === null && row.more === undefined && (row.what !== 'step' || choices.get(row.key) === null)).map((row) => row.key)
}

/** A shape's id as the table's control holds it, and back: "" stands for no shape. */
export const NO_SHAPE = ''
export function shapeValue(shape: StationId | null): string {
  return shape ?? NO_SHAPE
}
