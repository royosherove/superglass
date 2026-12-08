import { useEffect, useRef } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { factoryGraph, stageScope } from '../../../../factory'
import { budgetLine as budgetLineOf, DOER_USUAL, doerWords, isOwn, moreFields, runField, runFields, runKind, usualOf } from '../../../../factory/build'
import type { RunField, RunKind } from '../../../../factory/build'
import type { FactoryGraph, Station } from '../../../../factory/engine/types'
import { formatMoney, formatShare, formatSpan, outcomeWords } from '../../../../factory/words'
import { conceptById, DEFAULT_NODE_SIM, resolveNodeSim } from '../../../../model/defaults'
import type { ArchDocument, Doer, ID, NodeFactory, NodeItem } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { leaveOut, setDoer } from '../actions'
import { ALWAYS_DONE } from './fields'

/**
 * The selected shapes read as rows of "In a run" (docs/design/ai-factory-build.md, 3.4, 3.5 and 7.5), and the
 * edits a row makes. Which rows a shape has, what they are called and what each may hold is `runFields` and
 * `moreFields` of `src/factory/build`; this file reads the selection through them (one value for several
 * shapes, or none when they differ), tells a number a person set from a usual one, and writes an edit to every
 * selected shape in one undo step. The panel (`ShapeRunSections.tsx`), "About it" and the floating toolbar
 * (`quick/ShapeQuick.tsx`) are thin over it. Also here, for the three sections of the Design tab: the keyboard
 * stays in a section when the control that was pressed goes away under it (`useKeyboardStays`).
 */

/** A run property of a shape that has a row. */
export type ShapeKey = Exclude<keyof NodeFactory, 'facts'>

/** One selected shape as a run reads it. */
export interface ShapePart {
  node: NodeItem
  station: Station
  /** Which kind of shape it is in a run: what leads its rows (7.5). */
  kind: RunKind
}

/** The selected shapes of the diagram on the stage, read as a factory. */
export interface ShapeReading {
  doc: ArchDocument
  graph: FactoryGraph
  /** The selected shapes that exist, in the order they were selected. */
  parts: ShapePart[]
}

/** One row for the selection: a run property, what the selected shapes say for it, and whether a person set it. */
export interface ShapeRow {
  field: RunField
  key: ShapeKey
  /** The shapes the row reads and edits: the selected ones that take part in a run. */
  ids: ID[]
  /** What they all say, or null when they do not agree ("Mixed"). */
  value: unknown
  /** A person set it on at least one of them. */
  own: boolean
  /** A person set it on every one of them: entered again as it stands, there is nothing left to make theirs. */
  allOwn: boolean
  /** The usual value in words, when it is the same for all of them. */
  usual?: string
  /** Whose usual that is: "a reviewer", "an agent". */
  usualFor?: string
}

/** The selected shapes as a run reads them. Draws again whenever the document changes. */
export function useShapeReading(nodeIds: readonly ID[]): ShapeReading {
  const doc = useDoc((s) => s.doc)
  const graph = factoryGraph()
  const scope = stageScope()
  const parts: ShapePart[] = []
  for (const id of nodeIds) {
    const node = doc.nodes[id]
    const station = graph.stations.get(scope ? `${scope}/${id}` : id)
    if (node && station) parts.push({ node, station, kind: runKind(station, graph) })
  }
  return { doc, graph, parts }
}

/* ------------------------------------------------------- usual, and one's own */

/**
 * The usual numbers of the doer a person chose for the shape, or null when "Done by" is as the shape has it by
 * itself. A change of "Done by" stores them (7.5): they are usual numbers all the same, the usual of that doer.
 */
function doerUsual(node: NodeItem): Partial<NodeFactory> | null {
  if (!isOwn(node, 'by')) return null
  const by = node.factory?.by
  return by !== undefined && Object.hasOwn(DOER_USUAL, by) ? DOER_USUAL[by] : null
}

/** What the row would say with nothing set by a person. */
export function usualValue(doc: ArchDocument, node: NodeItem, key: ShapeKey): unknown {
  const doer = key === 'by' ? null : doerUsual(node)
  if (doer && Object.hasOwn(doer, key)) return doer[key]
  return usualOf(doc, node)[key]
}

/** True when a person set that run property of the shape: it is stored, and is not a number a change of "Done by" put there. */
export function isSet(node: NodeItem, key: ShapeKey): boolean {
  if (!isOwn(node, key)) return false
  const doer = key === 'by' ? null : doerUsual(node)
  return !(doer && Object.hasOwn(doer, key) && node.factory?.[key] === doer[key])
}

/** What "Use the usual" stores for a row: nothing, or the usual of the doer a person chose. */
function storedForUsual(node: NodeItem, key: ShapeKey): unknown {
  const doer = key === 'by' ? null : doerUsual(node)
  return doer && Object.hasOwn(doer, key) ? doer[key] : undefined
}

/* ------------------------------------------------------------------ in words */

/** 1250 as "1,250". */
function grouped(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** Whether two values of a run property say the same: numbers as near as they are shown, outcomes share for share and in their order. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) return JSON.stringify(a) === JSON.stringify(b)
  return a === b
}

/** A row's value as the row says it: "20 min", "no limit", "A person", "approved 80%, changed 20%". */
export function valueWords(field: RunField, value: unknown): string {
  switch (field.kind) {
    case 'span':
      return value === 0 && field.zero !== undefined ? field.zero : formatSpan(Number(value))
    case 'count':
    case 'tokens':
      return value === 0 && field.zero !== undefined ? field.zero : grouped(Number(value))
    case 'share':
      return formatShare(Number(value))
    case 'money':
      return value === 0 && field.zero !== undefined ? field.zero : formatMoney(Number(value))
    case 'switch':
      return value === true ? 'on' : 'off'
    case 'outcomes': {
      const outcomes = (value ?? {}) as Record<string, number>
      const names = Object.keys(outcomes)
      return names.length === 0 ? (field.zero ?? ALWAYS_DONE) : names.map((name) => `${outcomeWords(name)} ${formatShare(outcomes[name])}`).join(', ')
    }
    case 'choice':
    case 'workKind':
      return field.options?.find((option) => sameValue(option.value, value))?.label ?? String(value)
  }
}

/** A kind of shape as it reads after "The usual for": "a reviewer", "an LLM gateway". */
export function aKindOf(name: string): string {
  const first = name.split(' ')[0]
  const letters = /^[A-Z]{2,}$/.test(first)
  const said = letters ? name : name.charAt(0).toLowerCase() + name.slice(1)
  const an = letters ? /^[AEFHILMNORSX]/.test(first) : /^[aeiou]/i.test(said)
  return `${an ? 'an' : 'a'} ${said}`
}

/* ---------------------------------------------------------------- the rows */

/** The selected shapes that take part in a run: the ones that have rows. */
export function takersOf(reading: ShapeReading): ShapePart[] {
  return reading.parts.filter((part) => part.kind !== 'none')
}

/**
 * The word a shape says after the number of a row, as it says it of several ("agents", "people", "a call"):
 * what the shape is counted in, whatever its own number is. Undefined for a row the shape does not have.
 */
function unitOf(part: ShapePart, graph: FactoryGraph, field: RunField): string | undefined {
  return [...runFields(part.station, graph, true), ...moreFields(part.station, graph, true)].find((each) => each.key === field.key && each.kind === field.kind)?.unit
}

/**
 * The field of a row as it stands for all these shapes. The word after its number is the first shape's: where
 * the others are counted in another word (a reviewer in people, an agent in agents; what an agent costs "a
 * visit", a model "a call"), none is said, and the word's place is kept, as it is for "Mixed", so that the box
 * stays the one it is when the shapes come to be counted alike.
 */
function fieldForAll(reading: ShapeReading, takers: readonly ShapePart[], field: RunField): RunField {
  if (field.unit === undefined || takers.length < 2) return field
  const units = takers.map((part) => unitOf(part, reading.graph, field))
  return units.every((unit) => unit === units[0]) ? field : { ...field, unit: '' }
}

/** One row for these shapes, with the words of the first of them where they hold for all (`fieldForAll`). */
export function rowOf(reading: ShapeReading, takers: readonly ShapePart[], given: RunField): ShapeRow {
  const field = fieldForAll(reading, takers, given)
  const key = field.key as ShapeKey
  const first = takers[0]
  const value = takers.every((part) => sameValue(part.station[key], first.station[key])) ? first.station[key] : null
  const usuals = takers.map((part) => valueWords(field, usualValue(reading.doc, part.node, key)))
  const set = takers.map((part) => isSet(part.node, key))
  const row: ShapeRow = { field, key, ids: takers.map((part) => part.node.id), value, own: set.includes(true), allOwn: !set.includes(false) }
  if (usuals.every((words) => words === usuals[0])) row.usual = usuals[0]
  const doers = takers.map((part) => (key !== 'by' && doerUsual(part.node) && Object.hasOwn(DOER_USUAL.person, key) ? part.node.factory?.by : undefined))
  const concepts = takers.map((part) => part.node.concept)
  if (doers.every((by) => by !== undefined && by === doers[0])) row.usualFor = doerWords(doers[0] as Doer)
  else if (doers.every((by) => by === undefined) && concepts.every((concept) => concept === concepts[0])) {
    const spec = conceptById(concepts[0])
    // A service of AWS is called by its own name: "The usual for Amazon Nova Pro", with no article and no lower case.
    if (spec) row.usualFor = spec.aws ? spec.name : aKindOf(spec.name)
  }
  return row
}

/**
 * The rows of the selection: those that lead and those behind "More", as the first selected shape has them.
 * With several shapes a row is shown when every one of them has it, wherever it stands for the others.
 */
export function shapeRows(reading: ShapeReading): { takers: ShapePart[]; lead: ShapeRow[]; more: ShapeRow[] } {
  const takers = takersOf(reading)
  if (takers.length === 0) return { takers, lead: [], more: [] }
  const { graph } = reading
  const [first, ...others] = takers
  const theirs = others.map((part) => new Set([...runFields(part.station, graph), ...moreFields(part.station, graph)].map((field) => field.key)))
  const shared = (field: RunField) => theirs.every((keys) => keys.has(field.key))
  const row = (field: RunField) => rowOf(reading, takers, field)
  return {
    takers,
    lead: runFields(first.station, graph).filter(shared).map(row),
    more: moreFields(first.station, graph).filter(shared).map(row),
  }
}

/* ------------------------------------------------- rows that stay where they are */

/** What names a row among the rows of a selection: its run property and the kind of its field ("Varies" has two). */
export function rowId(row: { key: string; field: { kind: string } }): string {
  return `${row.key}:${row.field.kind}`
}

/** The slider of "Varies", behind "More": the row for a value that is none of its words (`moreFields` gives it then). */
const SLIDER = 'varies:share'
const SLIDER_FIELD: RunField = { key: 'varies', label: 'Varies', kind: 'share', min: 0, max: 1 }

/**
 * Where the rows of a selection stand, as they were last drawn: which lead and which wait behind "More", and
 * which of them are held in their part. A row is one control: a value typed into it may make it a row that
 * leads for another kind of shape ("Holds each for" once it is a time, "Waits for every part" once it is on,
 * "Done by" once it is an agent), and moved there it would be another control, without the keyboard that was
 * in it and with a key still held down in it (the second check of the shapes' rows, failures 0 and 1).
 */
export interface RowPlaces {
  /** What the first selected shape that takes part is in a run. */
  kind: RunKind
  lead: readonly string[]
  more: readonly string[]
  /** The rows that stay in the part they are in: each had the keyboard when the lists would have moved it. */
  held: readonly string[]
}

const sameIds = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, at) => id === b[at])

/**
 * The rows of the selection, each in the part it is to be drawn in. `places` is how they were drawn last (null
 * the first time: the rows are then as `shapeRows` has them) and `inHand` the row that has the keyboard or
 * whose list is open (`rowId`), if one has. The places that come back are to be handed in the next time, for
 * as long as the selection is mounted; they are the ones handed in (the same object) when nothing has changed
 * its place. Pure.
 *
 * - The row in hand stays in the part it is in, whichever part the lists give it now, and is held there until
 *   the next selection: it is the same control before and after what was typed into it.
 * - The slider of "Varies" stays once it has been shown, also when the value it was moved to is one of the
 *   words: it can be moved past a word, and the gesture that moves it ends where it began.
 * - A held row the lists give no longer ("May spend" typed to nothing) stays while the shape is the kind it
 *   was; once a person has made it another kind of thing ("In a run it"), the rows that kind does not have go.
 * - Every other row is where the lists have it.
 */
export function settledRows(
  reading: ShapeReading,
  places: RowPlaces | null,
  inHand: string | null = null,
): { takers: ShapePart[]; lead: ShapeRow[]; more: ShapeRow[]; places: RowPlaces | null } {
  const fresh = shapeRows(reading)
  const { takers } = fresh
  // Nothing takes part: no rows, and the places are kept for when something does again.
  if (takers.length === 0) return { ...fresh, places }
  const kind = takers[0].kind
  if (places === null) return { ...fresh, places: { kind, lead: fresh.lead.map(rowId), more: fresh.more.map(rowId), held: [] } }

  const sameKind = places.kind === kind
  const given = { lead: new Map(fresh.lead.map((row) => [rowId(row), row])), more: new Map(fresh.more.map((row) => [rowId(row), row])) }
  const held = new Set(places.held)
  /** A row the lists give no longer, as every selected shape reads that number today. The slider is no row of `runField`. */
  const gone = (id: string): ShapeRow | null => {
    const key = id.slice(0, id.indexOf(':'))
    if (!takers.every((part) => runField(part.station, reading.graph, key) !== undefined)) return null
    const field = id === SLIDER ? SLIDER_FIELD : runField(takers[0].station, reading.graph, key)
    return field && rowId({ key, field }) === id ? rowOf(reading, takers, field) : null
  }
  const settle = (part: 'lead' | 'more'): { ids: string[]; rows: ShapeRow[] } => {
    const other = part === 'lead' ? 'more' : 'lead'
    const rows: ShapeRow[] = []
    const ids: string[] = []
    // The rows that were here, in the order they had: those the lists still have here, and those that are kept here.
    for (const id of places[part]) {
      let row = given[part].get(id)
      if (!row) {
        const stays = id === SLIDER || ((held.has(id) || id === inHand) && (sameKind || given[other].has(id)))
        if (!stays) continue
        row = given[other].get(id) ?? gone(id) ?? undefined
        if (!row) continue
        if (id !== SLIDER) held.add(id)
      }
      rows.push(row)
      ids.push(id)
    }
    // The rows that come here: after the row each follows in the list, when that one stands here; else last.
    const there = new Set(places[other])
    const list = [...given[part].values()]
    list.forEach((row, at) => {
      const id = rowId(row)
      if (ids.includes(id)) return
      // One that is kept in the other part does not come.
      if (there.has(id) && (held.has(id) || id === inHand || id === SLIDER)) return
      const before = at === 0 ? -1 : ids.indexOf(rowId(list[at - 1]))
      const index = at === 0 ? 0 : before < 0 ? rows.length : before + 1
      rows.splice(index, 0, row)
      ids.splice(index, 0, id)
    })
    return { ids, rows }
  }
  const lead = settle('lead')
  const more = settle('more')
  const still = [...held].filter((id) => lead.ids.includes(id) || more.ids.includes(id))
  const unchanged = sameKind && sameIds(lead.ids, places.lead) && sameIds(more.ids, places.more) && sameIds(still, places.held)
  return { takers, lead: lead.rows, more: more.rows, places: unchanged ? places : { kind, lead: lead.ids, more: more.ids, held: still } }
}

/** The row of one run property for the selection, wherever it stands; null when a selected shape does not have it. */
export function rowFor(reading: ShapeReading, takers: readonly ShapePart[], key: ShapeKey): ShapeRow | null {
  if (takers.length === 0) return null
  const field = runField(takers[0].station, reading.graph, key)
  return field ? rowOf(reading, takers, field) : null
}

/* --------------------------------------------------------------- the edits */

/** Several changes to the document as one undo step (inside a gesture that is already open, as part of it). */
export function inOneStep(edit: () => void): void {
  const store = useDoc.getState()
  if (store.inGesture()) {
    edit()
    return
  }
  store.begin()
  try {
    edit()
  } finally {
    useDoc.getState().commit()
  }
}

/** Writes a row's new value to every shape it stands for, in one undo step. */
export function editRow(row: ShapeRow, value: unknown): void {
  if (row.ids.length === 0) return
  if (row.key === 'by') setDoer(row.ids, value as Doer)
  else if (row.key === 'role' && value === 'none') leaveOut(row.ids, true)
  else useDoc.getState().updateNodes(row.ids, { factory: { [row.key]: value } })
}

/** What each shape of a row has as its outcomes, in the row's order: for the lines of shapes that differ. */
export function eachOutcomes(reading: ShapeReading, row: ShapeRow): Array<Record<string, number>> {
  return row.ids.map((id) => reading.parts.find((part) => part.node.id === id)?.station.outcomes ?? {})
}

/** One edit of the outcomes, made on each shape's own (shapes that differ stay different in what was not edited): one undo step. */
export function editEachOutcomes(reading: ShapeReading, row: ShapeRow, edit: (outcomes: Record<string, number>) => Record<string, number>): void {
  if (row.ids.length === 0) return
  const now = new Map(reading.parts.map((part) => [part.node.id, part.station.outcomes]))
  useDoc.getState().updateNodes(row.ids, (node) => ({ factory: { outcomes: edit(now.get(node.id) ?? {}) } }))
}

/** "Use the usual" for one row: takes what a person set away from every shape the row stands for, in one undo step. */
export function putRowBack(reading: ShapeReading, row: ShapeRow): void {
  const { doc } = reading
  if (row.key === 'by') {
    // Each shape goes back to the doer it has by itself, and its numbers that followed the doer go with it.
    inOneStep(() => {
      for (const id of row.ids) {
        const node = useDoc.getState().doc.nodes[id]
        if (node) setDoer([id], usualOf(doc, node).by)
      }
    })
    return
  }
  useDoc.getState().updateNodes(row.ids, (node) => ({ factory: { [row.key]: storedForUsual(node, row.key) } }))
}

/** "Let it take part": shapes that were left out go back to what they are; a note or a zone becomes a shape that does work. */
export function takePart(reading: ShapeReading): void {
  const left: ID[] = []
  const never: ID[] = []
  for (const { node } of reading.parts) (usualOf(reading.doc, node).role === 'none' ? never : left).push(node.id)
  inOneStep(() => {
    if (left.length > 0) leaveOut(left, false)
    if (never.length > 0) useDoc.getState().updateNodes(never, { factory: { role: 'work' } })
  })
}

/* ------------------------------------------------------- sentences and facts */

/** The name of the diagram inside a shape, or '' when it has none. */
export function innerName(doc: ArchDocument, node: NodeItem): string {
  return (node.explodesTo && doc.diagrams?.[node.explodesTo]?.name) || ''
}

/**
 * "Its spending counts against Budget, $500.": the budgets that watch what the selected shapes spend, as a run
 * counts them (the core's R15: a shape with a budget watches the shapes of the zone it stands in, or the whole
 * diagram when it stands in none). The reading is `budgetLine` of `src/factory/build`; with several shapes the
 * line is shown when it is the same for every one of them.
 */
export function budgetLine(reading: ShapeReading, takers: readonly ShapePart[]): string | null {
  if (takers.length === 0) return null
  const lines = takers.map((part) => budgetLineOf(part.station, reading.graph))
  const line = lines[0]
  if (line === null || lines.some((each) => each !== line)) return null
  return takers.length === 1 ? line : line.replace(/^Its spending counts/, 'Their spending counts')
}

/**
 * Said once at the foot of a shape's rows when its data flow settings were changed in Basic (the specification's
 * 2.10): a run reads neither its rate nor its delay, which are speeds of an animation and not times in a factory.
 */
export const BASIC_FLOW_LINE = 'Its data flow settings from Basic are not used here.'

/**
 * True when a shape's rate or delay in Basic's data flow is another than its kind of shape is given when it is
 * dropped (`createNode` stores the concept's own): someone set it in Basic. Not for a shape as it was dropped.
 */
export function hasBasicFlowSettings(node: NodeItem): boolean {
  const given = { ...DEFAULT_NODE_SIM, ...conceptById(node.concept)?.sim }
  const has = resolveNodeSim(node)
  return has.rate !== given.rate || has.delay !== given.delay
}

/** What is said about a shape, as stored. */
function factsOf(node: NodeItem): Record<string, string> {
  return node.factory?.facts ?? {}
}

/** Says one thing about shapes, or takes it back with an empty text, keeping everything else said about each: one undo step. */
export function setFact(ids: readonly ID[], key: string, text: string): void {
  const { doc } = useDoc.getState()
  const targets = ids.filter((id) => {
    const node = doc.nodes[id]
    if (!node) return false
    const facts = factsOf(node)
    const has = Object.hasOwn(facts, key)
    if (text === '') return has
    // A shape that already holds as many facts as a file keeps is left as it is.
    return has ? facts[key] !== text : Object.keys(facts).length < FACTORY_LIMITS.facts
  })
  if (targets.length === 0) return
  useDoc.getState().updateNodes(targets, (node) => {
    const facts = { ...factsOf(node) }
    if (text === '') delete facts[key]
    else facts[key] = text
    return { factory: { facts: Object.keys(facts).length > 0 ? facts : undefined } }
  })
}

/* ------------------------------------------------- words that are read whole */

/**
 * The class of a list whose words are read whole in a row of the Design tab: where they are longer than the
 * room beside the row's label they take a second line rather than losing their end ("Sometimes much longer"
 * under "Varies", a kind with a long name under "Takes only" and "Carries"). The rule is in connectors.css
 * and holds inside a row only: on the floating toolbar, which has none, the class changes nothing.
 */
export const WORDS = 'bc-words'

/* ------------------------------------------- the keyboard stays in the section */

/** What can take the keyboard in a part of the section, in the order Tab meets it. */
const CONTROLS = ':is(button, input, textarea, select, [tabindex]):not(:disabled):not([tabindex="-1"])'

/** The controls of a row that hold its value: not the button at its end that puts the usual value back. */
function controlsOf(row: HTMLElement): HTMLElement[] {
  return [...row.querySelectorAll<HTMLElement>(CONTROLS)].filter((control) => control.closest('.bf-row__back') === null)
}

/** The control of a section that had the keyboard when a key or a click was given to it, and where it stood. */
interface Pressed {
  control: HTMLElement
  /** The row it stood in (`data-build-row`), and its place among the controls of that row; null outside every row. */
  row: string | null
  at: number
}

/**
 * Keeps the keyboard in a section of "In a run" when the control that was pressed goes away under it: an
 * outcome that was named or removed, "Put the usual numbers back for everything here" once nothing is the person's own,
 * "Takes no part", "Let it take part" (the second check of the shapes' rows). The keyboard then lands on what
 * stands in that control's place in its row, else on the first control of the section, where Shift+Q puts it.
 *
 * Only a press does it (Enter, Space or a click on a control of the section, or in a list or a menu it opened),
 * and only for what goes away in answer to that press. Esc, Tab and a click elsewhere take the keyboard away
 * as they always do. Returns the ref and the two handlers for the element that carries `data-build-run`.
 */
export function useKeyboardStays(): [RefObject<HTMLDivElement | null>, { onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => void; onClickCapture: () => void }] {
  const section = useRef<HTMLDivElement>(null)
  const pressed = useRef<Pressed | null>(null)
  const forget = useRef<ReturnType<typeof setTimeout> | null>(null)
  const note = () => {
    const root = section.current
    const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
    if (!root || !active) return
    // The keyboard is in the section, or in a list or a menu that one of its rows has open.
    const inside = root.contains(active) ? active : root.querySelector<HTMLElement>('[data-build-row] [aria-expanded="true"]')
    if (!inside) return
    const row = inside.closest<HTMLElement>('[data-build-row]')
    pressed.current = { control: active, row: row?.dataset.buildRow ?? null, at: row ? controlsOf(row).indexOf(inside) : -1 }
    // A press answers at once. What goes away later went for another reason.
    if (forget.current !== null) clearTimeout(forget.current)
    forget.current = setTimeout(() => {
      pressed.current = null
      forget.current = null
    }, 0)
  }
  // After every drawing: has what was pressed gone, with the keyboard in it?
  useEffect(() => {
    const was = pressed.current
    const root = section.current
    if (!was || !root) return
    if (was.control.isConnected && !was.control.matches(':disabled')) return
    pressed.current = null
    // Something has taken the keyboard already: a box that opened itself, a list that gave it back to its row.
    const active = document.activeElement
    if (active !== null && active !== document.body && active !== was.control) return
    const row = was.row === null ? null : [...root.querySelectorAll<HTMLElement>('[data-build-row]')].find((each) => each.dataset.buildRow === was.row)
    const inRow = row ? controlsOf(row) : []
    const next = inRow.length > 0 ? inRow[Math.min(Math.max(was.at, 0), inRow.length - 1)] : root.querySelector<HTMLElement>(CONTROLS)
    next?.focus()
  })
  useEffect(
    () => () => {
      if (forget.current !== null) clearTimeout(forget.current)
    },
    [],
  )
  return [
    section,
    {
      onKeyDownCapture: (event) => {
        if (event.key === 'Enter' || event.key === ' ') note()
      },
      onClickCapture: note,
    },
  ]
}

/* ------------------------------------------------------ the floating toolbar */

/** Which rows the toolbar shows for a kind of shape (3.5), left to right. */
export function quickKeys(part: ShapePart): ShapeKey[] {
  switch (part.kind) {
    case 'none':
    case 'budget':
      return []
    case 'inner':
      return ['workers']
    case 'start':
      return ['every', 'makes']
    case 'wait':
      return ['holds', 'patience']
    default:
      // A system that is called (a store, a tool, a model) has nobody to choose: how many at once, and how long.
      return part.station.by === 'system' ? ['workers', 'takes'] : ['by', 'workers', 'takes']
  }
}

/** The toolbar's rows for the selection: those of the first selected shape that every other one has too. */
export function quickRows(reading: ShapeReading): ShapeRow[] {
  const takers = takersOf(reading)
  if (takers.length === 0) return []
  const [first, ...others] = takers
  const theirs = others.map((part) => quickKeys(part))
  const rows: ShapeRow[] = []
  for (const key of quickKeys(first)) {
    if (!theirs.every((keys) => keys.includes(key))) continue
    const row = rowFor(reading, takers, key)
    if (row) rows.push(row)
  }
  return rows
}
