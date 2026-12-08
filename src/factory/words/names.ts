import type { ArchDocument, FactoryRun, RunItem } from '../../model/types'
import { kindName } from './format'

/**
 * What a piece of work is called and how a share is said, the same in every view (docs/design/ai-factory-spec.md,
 * 14.1 item 10). Pure: no React, no stores.
 */

/** A share from 0 to 1 as a whole percentage: "83%". */
export function formatShare(share: number): string {
  if (!Number.isFinite(share)) return '–'
  return `${Math.round(share * 100)}%`
}

/**
 * How many pieces of work entered before each one, by its id, read as far as the record has grown; and where in
 * the record an entering item is when that is not at its own id (a record that was not written by the engine).
 */
const workNumbers = new WeakMap<FactoryRun, { read: number; numbers: Map<number, number>; places: Map<number, number> }>()

/** The item a piece of work became part of, followed to the last: work gathered into another counts by what became of that one. */
function becameOf(items: readonly RunItem[], item: RunItem): RunItem {
  let at = item
  for (let hops = 0; hops < items.length && at.fate === 'merged' && at.into !== null; hops++) {
    const into = at.into
    // Items are in order of id, so an item is found at its id; in a record that is not, it is looked for.
    const next = items[into]?.id === into ? items[into] : items.find((one) => one.id === into)
    if (!next || next === at) break
    at = next
  }
  return at
}

/**
 * What a piece of work is called, the same in every view: its own name when it has one ("Dark mode for the
 * dashboard"), else the kind it ended as and its number in the order of entering: "Pull request 27". The kind
 * it ended as is the one it is now, and for work that was gathered into another piece of work the kind of that
 * one (three tasks gathered into a release are "Release 1", "Release 2", "Release 3"), as the reader's list of
 * work names them (`RunReader.cases()`). `caseId` is the id of the item that entered (`RunItem.case`). A piece
 * of work the record does not have reads "A piece of work". The record is read once, and again only as far as
 * it has grown: a name costs the same for the last piece of work of a long record as for the first.
 */
export function workName(doc: ArchDocument, run: Pick<FactoryRun, 'items'>, caseId: number): string {
  const items = Array.isArray(run.items) ? run.items : []
  const key = run as FactoryRun
  let known = workNumbers.get(key)
  // A record that was replaced by a shorter one under the same object is read from its start again.
  if (!known || known.read > items.length) {
    known = { read: 0, numbers: new Map(), places: new Map() }
    workNumbers.set(key, known)
  }
  for (; known.read < items.length; known.read++) {
    const item = items[known.read]
    if (item.parent !== null) continue
    if (!item.call) known.numbers.set(item.case, known.numbers.size + 1)
    // Items are in order of id, so an item is found at its id; the first of an id that is not is remembered.
    if (item.id !== known.read && !known.places.has(item.id)) known.places.set(item.id, known.read)
  }
  const number = known.numbers.get(caseId)
  const at = items[caseId]
  const entered = at !== undefined && at.id === caseId && at.parent === null ? at : items[known.places.get(caseId) ?? -1]
  if (number === undefined || !entered) return 'A piece of work'
  const own = entered.label?.trim()
  if (own) return own
  const first = Array.isArray(entered.kinds) && entered.kinds.length > 0 ? entered.kinds[0][1] : 'task'
  const last = becameOf(items, entered)
  const kinds = Array.isArray(last.kinds) ? last.kinds : []
  const name = kindName(doc, kinds.length > 0 ? kinds[kinds.length - 1][1] : first)
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${number}`
}
