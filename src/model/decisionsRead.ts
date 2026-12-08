import { DECISION_LIMITS, DECISION_STATES, HIGHEST_NUMBER, PART_NAMES, orderedDecision, sameItem, tagOf } from './decisions'
import type { Considered, Decision, DecisionAbout, DecisionFields, DecisionState, DecisionTable } from './decisions'
import { cutTo, withLineBreaks } from './line'
import { cleanText } from './validate'

/**
 * How a decision is read from outside: a file, the dialog, an operation. Pure. THE ONE READER of a record's
 * parts (`readDecisionFields`) with every limit, and the reader of a file's table (`readDecisions`). Nothing is
 * kept as it came: every record is a fresh object of the known parts, in the order a file writes them.
 *
 * Nothing is cut in silence: the reader says what was too long (`cuts`) and what it left out (`notes`). The
 * dialog and an operation refuse with the first of them; a file keeps what is left and is told once.
 */

type Raw = Record<string, unknown>
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
/** A field as the object's own property: nothing is read through a prototype. */
const own = (raw: Raw, key: string): unknown => (Object.hasOwn(raw, key) && raw[key] !== null ? raw[key] : undefined)

/** An id as a record, a shape and a diagram have one: a short word of plain characters. */
const isId = (value: unknown): value is string => typeof value === 'string' && /^[\w.:-]{1,80}$/.test(value)

/** A number as a record has one, and as a table says the highest that it gave: none past `HIGHEST_NUMBER`. */
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= HIGHEST_NUMBER

/** A whole number past the highest that a decision has. */
const isPastHighest = (value: unknown): boolean => typeof value === 'number' && Number.isInteger(value) && value > HIGHEST_NUMBER

const count = (n: number): string => n.toLocaleString('en-US')

export interface ReadDecision {
  /** The parts as a record keeps them; null where there is no decision to keep (no title). */
  fields: DecisionFields | null
  /** A sentence for each part that was longer than a record keeps, or more than it keeps: shortened here. */
  cuts: string[]
  /** A sentence for each thing that was left out or read another way than it was written. */
  notes: string[]
}

/** A real day written `YYYY-MM-DD`. */
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
}

/**
 * Reads what a person or a file says of one decision. It never throws. With no "state" it is "decided": a
 * decision is written the moment the room agrees.
 */
export function readDecisionFields(raw: unknown): ReadDecision {
  const cuts: string[] = []
  const notes: string[] = []
  if (!isRecord(raw)) return { fields: null, cuts, notes: ['A decision is an object with a "title".'] }

  /** Words of one part: a separator of lines or of paragraphs read as a line break, cleaned as a file keeps text, trimmed, and no longer than `max`. */
  const words = (value: unknown, part: string, max: number, mode: 'line' | 'label'): string => {
    if (value === undefined) return ''
    if (typeof value !== 'string') {
      notes.push(`"${part}" is words. It was left out.`)
      return ''
    }
    const clean = cleanText(withLineBreaks(value), mode).trim()
    if (clean.length <= max) return clean
    cuts.push(`"${part}" has ${count(max)} characters at most; this has ${count(clean.length)}.`)
    return cutTo(clean, max).trimEnd()
  }
  /** A list of one part, no longer than `max` entries. */
  const listOf = (value: unknown, part: string, max: number): unknown[] => {
    if (value === undefined) return []
    if (!Array.isArray(value)) {
      notes.push(`"${part}" is a list. It was left out.`)
      return []
    }
    if (value.length > max) cuts.push(`"${part}" has ${max} entries at most; this has ${count(value.length)}.`)
    return value.slice(0, max)
  }

  const title = words(own(raw, 'title'), PART_NAMES.title, DECISION_LIMITS.title, 'line')
  if (title === '') return { fields: null, cuts, notes: [...notes, `A decision needs "${PART_NAMES.title}".`] }

  const considered: Considered[] = listOf(own(raw, 'considered'), PART_NAMES.considered, DECISION_LIMITS.considered).flatMap((entry) => {
    const what = words(typeof entry === 'string' ? entry : isRecord(entry) ? own(entry, 'what') : undefined, PART_NAMES.considered, DECISION_LIMITS.what, 'line')
    const why = isRecord(entry) ? words(own(entry, 'why'), `${PART_NAMES.considered}, why not`, DECISION_LIMITS.whyNot, 'label') : ''
    if (what === '') {
      if (why !== '') notes.push(`A "why not" needs the option it is about ("${PART_NAMES.considered}").`)
      return []
    }
    return [why ? { what, why } : { what }]
  })

  const about: DecisionAbout[] = []
  for (const entry of listOf(own(raw, 'about'), PART_NAMES.about, DECISION_LIMITS.about)) {
    const read = aboutOf(entry)
    if (!read) notes.push(`"${PART_NAMES.about}" names a shape by { "node", "name" } or a connector by { "edge", "name" }. An entry was left out.`)
    else if (!about.some((one) => sameItem(one, read))) about.push(read)
  }

  const fields: DecisionFields = { title, state: stateOf(own(raw, 'state'), notes), about }
  const replacedBy = own(raw, 'replacedBy')
  if (isId(replacedBy)) fields.replacedBy = replacedBy
  const why = words(own(raw, 'why'), PART_NAMES.why, DECISION_LIMITS.why, 'label')
  if (why) fields.why = why
  if (considered.length > 0) fields.considered = considered
  const follows = words(own(raw, 'follows'), PART_NAMES.follows, DECISION_LIMITS.follows, 'label')
  if (follows) fields.follows = follows
  const by = words(own(raw, 'by'), PART_NAMES.by, DECISION_LIMITS.by, 'line')
  if (by) fields.by = by
  const on = own(raw, 'on')
  if (typeof on === 'string' && isDay(on.trim())) fields.on = on.trim()
  else if (on !== undefined && on !== '') notes.push(`"${PART_NAMES.on}" is a day written as 2026-11-27. It was left out.`)
  return { fields, cuts, notes }
}

function stateOf(value: unknown, notes: string[]): DecisionState {
  if (value === undefined) return 'decided'
  const state = DECISION_STATES.find((one) => one === value)
  if (state) return state
  notes.push(`"${PART_NAMES.state}" is "decided", "proposed" or "replaced". It was read as "proposed".`)
  return 'proposed'
}

function aboutOf(entry: unknown): DecisionAbout | null {
  if (!isRecord(entry)) return null
  const node = own(entry, 'node')
  const edge = own(entry, 'edge')
  const diagram = own(entry, 'diagram')
  const said = own(entry, 'name')
  if (isId(node) === isId(edge) || (diagram !== undefined && !isId(diagram))) return null
  const name = typeof said === 'string' ? cutTo(cleanText(withLineBreaks(said), 'name').trim(), DECISION_LIMITS.name) : ''
  const at = isId(node) ? { node } : { edge: edge as string }
  return diagram === undefined ? { ...at, name } : { ...at, diagram, name }
}

type Warn = (note: string) => void

/**
 * Reads a document's table of decisions with nothing trusted. No table is no table: a file that never had a
 * decision is written as it always was. A record with no title, id or number of its own is left out, and so
 * is one whose number is past the highest; what is too long is shortened; each is said in ONE warning for the
 * whole table. The highest number given is never under a record's; a table's word of it that is no such number
 * is said, and the highest number of a record that was read is taken.
 */
export function readDecisions(value: unknown, warn: Warn): DecisionTable | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    warn('"decisions" was not an object; ignored.')
    return undefined
  }
  const written = own(value, 'records')
  const list = Array.isArray(written) ? written : []
  const records: Decision[] = []
  let leftOut = 0
  let pastHighest = 0
  let shortened = 0
  let otherwise = 0
  for (const raw of list) {
    const { fields, cuts, notes } = readDecisionFields(raw)
    const id = isRecord(raw) ? own(raw, 'id') : undefined
    const number = isRecord(raw) ? own(raw, 'number') : undefined
    if (fields && isId(id) && isPastHighest(number)) {
      pastHighest += 1
      continue
    }
    const numbered = isNumber(number)
    if (!fields || !isId(id) || !numbered || records.some((record) => record.id === id || record.number === number)) {
      leftOut += 1
      continue
    }
    shortened += cuts.length
    otherwise += notes.length
    records.push(orderedDecision(id, number, fields))
  }
  records.sort((a, b) => a.number - b.number)
  const tooMany = Math.max(0, records.length - DECISION_LIMITS.records)
  const kept = records.slice(0, DECISION_LIMITS.records).map((record) => {
    const names = record.replacedBy !== undefined && record.replacedBy !== record.id && records.some((other) => other.id === record.replacedBy)
    if (record.replacedBy !== undefined && !names) otherwise += 1
    return names ? record : orderedDecision(record.id, record.number, { ...record, replacedBy: undefined })
  })
  if (leftOut > 0) warn(`Left out ${leftOut === 1 ? '1 decision' : `${count(leftOut)} decisions`} that had no title, id or number of its own.`)
  if (pastHighest > 0) warn(`Left out ${pastHighest === 1 ? '1 decision whose number is' : `${count(pastHighest)} decisions whose numbers are`} past the highest that a decision can have (${tagOf({ number: HIGHEST_NUMBER })}).`)
  if (tooMany > 0) warn(`A drawing holds ${DECISION_LIMITS.records} decisions at most: the ${count(tooMany)} with the highest numbers were left out.`)
  if (shortened > 0) warn(`Shortened ${shortened === 1 ? '1 part' : `${count(shortened)} parts`} of the decisions that ${shortened === 1 ? 'was' : 'were'} longer than a decision keeps.`)
  if (otherwise > 0) warn(`Left out ${otherwise === 1 ? '1 part' : `${count(otherwise)} parts`} of the decisions that could not be read.`)
  const said = own(value, 'given')
  const given = Math.max(isNumber(said) ? said : 0, ...records.map((record) => record.number))
  if (said !== undefined && said !== 0 && !isNumber(said)) {
    const readAs = given === 0 ? 'none given' : `${tagOf({ number: given })}, the highest number of a decision that was read`
    warn(`The highest number given to a decision ("given") was not a number that a decision can have: it was read as ${readAs}.`)
  }
  return given === 0 ? undefined : { given, records: kept }
}
