import type { AppliedOps } from '../cli/client'
import { resultLine } from '../cli/format'
import { isRecord } from '../src/api/fields'

/**
 * What a batch of operations is told by. Up to `TOLD_WHOLE` operations: a line for each. A larger one is told in short,
 * since a line for each would fill what its reader can hold: how many of each kind, the ids that the app gave, what went
 * with the things that were removed, every warning, and the lines of the operations that say more than that they were done.
 */

type Results = AppliedOps['results']
type Result = Results[number]

/** The most operations that are told one by one. */
const TOLD_WHOLE = 200
/** The most letters of the answer to a larger batch. */
const LETTERS_MOST = 24_000
/** A kind with no more operations than this keeps the line of each. */
const A_FEW = 5
/** The most lines of single operations beside the counts. */
const LINES_MOST = 40
/** The most ranges of ids that one kind says. */
const RANGES_MOST = 20
/** The most letters of those ranges: an id that a caller gave may be long. */
const RANGES_LETTERS = 800

const thousands = (count: number): string => count.toLocaleString('en-US')

/** What the answer to a batch is made from. */
export interface BatchTold {
  results: Results
  warnings: readonly string[]
  /** What operation i was about ("Orders"), for the tools that know. */
  labels?: ReadonlyArray<string | undefined>
  /** The operations as they were sent: an id that one of them gave is not told as new. */
  sent?: readonly unknown[]
  /** How many operations the tool itself put before those of `results`: the warnings count them. */
  before?: number
  /** How many letters stand before this text in the same answer. */
  lettersBefore?: number
}

const lineOf = ({ results, labels }: BatchTold, at: number): string => `${at + 1}. ${resultLine(results[at])}${labels?.[at] ? ` (${labels[at]})` : ''}`

/** The ids that an operation gave to what it made; none for one that made nothing. */
function idsMade(result: Result): string[] {
  const own = result.id === undefined || result.created === false ? [] : [result.id]
  switch (result.op) {
    case 'addLayer':
    case 'addShape':
    case 'connect':
    case 'addLoop':
    case 'createSubDiagram':
    case 'splitLayer':
    case 'wrapShapes':
    case 'groupShapes':
    case 'setScenario':
    case 'setMovie':
    case 'setWorkKind':
    case 'setDecision':
    case 'setPhase':
      return own
    // The ids beside its own are the parts of what it made.
    case 'addLegend':
    case 'setSankey':
    case 'insertDiagram':
      return own.length > 0 ? [...new Set([...own, ...(result.ids ?? [])])] : []
    case 'copyShapes':
      return [...(result.ids ?? []), ...(result.connectors ?? [])]
    default:
      return []
  }
}

/** Ids as ranges, where they count on by one: "n1 to n40", "n44". */
function idRanges(ids: readonly string[]): string[] {
  const found: Array<{ first: string; last: string; next?: string }> = []
  for (const id of ids) {
    const [, head, digits] = /^(.*?)(0|[1-9]\d{0,14})$/.exec(id) ?? []
    const next = digits === undefined ? undefined : `${head}${Number(digits) + 1}`
    const open = found.at(-1)
    if (open?.next === id) Object.assign(open, { last: id, next })
    else found.push({ first: id, last: id, next })
  }
  return found.map(({ first, last }) => (first === last ? first : `${first} to ${last}`))
}

/** Ids in the order that people count them: "e9" before "e10". */
const COUNTED = new Intl.Collator('en', { numeric: true })

/** Ids as ranges in one text, cut after `RANGES_MOST` of them or `RANGES_LETTERS`. */
function rangesSaid(ids: readonly string[]): string {
  const { shown, left } = fitting(idRanges(ids), RANGES_LETTERS, RANGES_MOST)
  return `${shown.join(', ')}${left > 0 ? `${shown.length > 0 ? ' and ' : ''}${thousands(left)} more` : ''}`
}

/** What operations took out of the drawing beside the thing that they name: "with them went 469 connectors (e1 to e469)". None where nothing went. */
function wentWith(done: ReadonlyArray<{ result: Result }>): string[] {
  const gone = [
    // The bars of a removed Sankey are shapes: its answer has them as its own ids.
    { thing: 'shape', ids: done.flatMap(({ result }) => (result.op === 'removeSankey' ? result.ids : result.removedShapes) ?? []) },
    { thing: 'connector', ids: done.flatMap(({ result }) => result.removedConnectors ?? []) },
    { thing: 'loop', ids: done.flatMap(({ result }) => result.removedLoops ?? []) },
  ].filter(({ ids }) => ids.length > 0)
  const said = gone.map(({ thing, ids }) => `${thousands(ids.length)} ${thing}${ids.length === 1 ? '' : 's'} (${rangesSaid(ids.toSorted(COUNTED.compare))})`)
  if (said.length === 0) return []
  const last = said.pop()
  return [`with ${done.length === 1 ? 'it' : 'them'} went ${said.length > 0 ? `${said.join(', ')} and ${last}` : last}`]
}

/** How many operations of a kind there were, the ids that the app gave, and what went with them. */
function kindLine(op: string, done: ReadonlyArray<{ result: Result; sent: unknown }>): string {
  let given = 0
  const made: string[] = []
  for (const { result, sent } of done) {
    const gave = isRecord(sent) && typeof sent.id === 'string' ? sent.id : undefined
    const ids = idsMade(result)
    if (gave !== undefined && ids.includes(gave)) given++
    made.push(...ids.filter((id) => id !== gave))
  }
  const said = [
    ...(given === 0 ? [] : [given === done.length ? 'each with the id you gave it' : `${thousands(given)} with the id you gave it`]),
    ...(made.length === 0 ? [] : [`made ${rangesSaid(made)}, in the order of the batch`]),
    ...wentWith(done),
  ]
  return `- ${op} (${thousands(done.length)})${said.length > 0 ? `: ${said.join('; ')}` : ''}`
}

/** Whether an operation says more than that it was done. */
const saysMore = (result: Result): boolean => Boolean(result.say) || result.created === false || result.matched === 0

/** The lines that fit into `room` letters, each with its line break, and how many do not. */
function fitting(lines: readonly string[], room: number, most = Number.POSITIVE_INFINITY): { shown: string[]; left: number; letters: number } {
  const shown: string[] = []
  let letters = 0
  for (const line of lines) {
    if (shown.length >= most || letters + line.length + 1 > room) continue
    shown.push(line)
    letters += line.length + 1
  }
  return { shown, left: lines.length - shown.length, letters }
}

/** Room for the sentences that count what was left out. */
const COUNTS_ROOM = 200

/**
 * The answer to a batch. `written` writes it from what is told of the operations and from the block of the warnings
 * (its heading first, empty where there is none), each a list of lines.
 */
export function batchTold(batch: BatchTold, written: (told: readonly string[], warnings: readonly string[]) => string): string {
  const { results, warnings, sent = [], before = 0, lettersBefore = 0 } = batch
  if (results.length <= TOLD_WHOLE) return written(results.map((_, at) => lineOf(batch, at)), warnings.length > 0 ? ['Warnings:', ...warnings.map((warning) => `- ${warning}`)] : [])

  const kinds = new Map<string, Array<{ result: Result; sent: unknown }>>()
  for (const [at, result] of results.entries()) {
    const done = kinds.get(result.op) ?? []
    done.push({ result, sent: sent[at] })
    kinds.set(result.op, done)
  }
  const head = [`${thousands(results.length)} operations, told in short:`, ...[...kinds].map(([op, done]) => kindLine(op, done))]
  const heading = `Warnings, by operation (ops[0] is the first${before > 0 ? `; the first ${before} make the layers of "layers"` : ''}):`

  const room = LETTERS_MOST - lettersBefore - written(head, [heading]).length - COUNTS_ROOM
  const warned = fitting(warnings.map((warning) => `- ${warning}`), room)
  const single = results.flatMap((result, at) => (saysMore(result) || (kinds.get(result.op)?.length ?? 0) <= A_FEW ? [lineOf(batch, at)] : []))
  const lines = fitting(single, room - warned.letters, LINES_MOST)
  return written(
    [...head, ...lines.shown, ...(lines.left > 0 ? [`and ${thousands(lines.left)} more that said something of their own.`] : [])],
    warnings.length === 0 ? [] : [heading, ...warned.shown, ...(warned.left > 0 ? [`and ${thousands(warned.left)} more ${warned.left === 1 ? 'warning' : 'warnings'}.`] : [])],
  )
}

/** Whether a batch of so many operations is told in short. */
export const isToldInShort = (operations: number): boolean => operations > TOLD_WHOLE
