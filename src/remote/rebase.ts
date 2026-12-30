import { decisionsOf, HIGHEST_NUMBER } from '../model/decisions'
import type { Decision } from '../model/decisions'
import { sameDrawing } from '../model/stageGaps'
import type { ArchDocument, ID } from '../model/types'

/**
 * A person's unsaved work, kept when a newer version of the diagram arrives (docs/ARCHITECTURE.md §4.11).
 *
 * The workspace file moved on (an agent changed it) while this tab held changes of its own that had not been
 * sent yet: a drag that was still held, or an edit made a moment before. Both started from the same version,
 * the one the tab and the file last agreed on, so the two can be put together: everything the newer version
 * has, with what the person changed on top of it. Where both changed the very same thing, the person's own
 * hand wins; what the newer version removed stays removed. The table of decisions keeps its one rule on top of
 * that: a number is given once (`givenOnce`).
 *
 * This file is the arithmetic, with no store in it; `sync.ts` decides when it applies.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** True for values that hold the same data (a document is plain data all the way down). */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((item, i) => same(item, b[i]))
  if (!isRecord(a) || !isRecord(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]))
}

type Listed = Record<string, unknown> & { id: string }

/** Layers and saved views are lists of things with ids: they are put together thing by thing, not as a whole. */
function isListed(value: unknown): value is Listed[] {
  return Array.isArray(value) && value.every((item) => isRecord(item) && typeof item.id === 'string')
}

/** One value three ways: what it was, what the person made of it, and what the newer version has. */
function merge(base: unknown, mine: unknown, theirs: unknown): unknown {
  // Untouched by the person: the newer version's own object, so nothing that did not change is redrawn.
  if (same(mine, base) || same(mine, theirs)) return theirs
  if (same(theirs, base)) return mine
  if (isRecord(base) && isRecord(mine) && isRecord(theirs)) return mergeRecords(base, mine, theirs)
  if (isListed(base) && isListed(mine) && isListed(theirs)) return mergeLists(base, mine, theirs)
  return mine
}

/**
 * True where something that the person made or changed since `base` is not in `carried`, the two put together:
 * a shape that the newer version took away, one on a layer that it does not have, a connector with an end gone.
 */
function leftOut(base: unknown, mine: unknown, carried: unknown): boolean {
  if (same(mine, base)) return false
  if (isListed(mine) && isListed(carried)) return leftOut(isListed(base) ? byId(base) : {}, byId(mine), byId(carried))
  if (!isRecord(mine) || !isRecord(carried)) return false
  const was = isRecord(base) ? base : {}
  return Object.keys(mine).some((key) => !same(mine[key], was[key]) && (!Object.hasOwn(carried, key) || leftOut(was[key], mine[key], carried[key])))
}

const byId = (list: Listed[]): Record<string, unknown> => Object.fromEntries(list.map((item) => [item.id, item]))

/** What something new on both sides is merged against: nothing, of the same sort. */
function blank(mine: unknown, theirs: unknown): unknown {
  if (isRecord(mine) && isRecord(theirs)) return {}
  if (isListed(mine) && isListed(theirs)) return []
  return undefined
}

function mergeRecords(base: Record<string, unknown>, mine: Record<string, unknown>, theirs: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(theirs)) {
    const was = Object.hasOwn(base, key)
    if (Object.hasOwn(mine, key)) out[key] = merge(was ? base[key] : blank(mine[key], theirs[key]), mine[key], theirs[key])
    // Removed by the person: it stays removed, unless the newer version made it or changed it meanwhile.
    else if (!was || !same(theirs[key], base[key])) out[key] = theirs[key]
  }
  // New with the person. What the newer version removed is not brought back, changed here or not.
  for (const key of Object.keys(mine)) {
    if (!Object.hasOwn(theirs, key) && !Object.hasOwn(base, key)) out[key] = mine[key]
  }
  return out
}

function mergeLists(base: Listed[], mine: Listed[], theirs: Listed[]): Listed[] {
  const find = (list: Listed[], id: string): Listed | undefined => list.find((item) => item.id === id)
  const one = (id: string): Listed | undefined => {
    const was = find(base, id)
    const my = find(mine, id)
    const their = find(theirs, id)
    if (their === undefined) return was === undefined ? my : undefined
    if (my === undefined) return was !== undefined && same(their, was) ? undefined : their
    return merge(was ?? {}, my, their) as Listed
  }
  const ids = (list: Listed[]): string[] => list.map((item) => item.id)
  // The order is the newer version's, unless only the person changed it.
  const [first, second] = same(ids(theirs), ids(base)) ? [ids(mine), ids(theirs)] : [ids(theirs), ids(mine)]
  const order = [...first, ...second.filter((id) => !first.includes(id))]
  return order.map(one).filter((item): item is Listed => item !== undefined)
}

/**
 * Two changes that were each sound can leave something loose when put together (the person joined two shapes
 * while the agent removed one of them): a connector without both its shapes, and a shape on a layer that is
 * gone, are dropped. A connector from a shape to itself is sound, and stays.
 */
function tidy(doc: ArchDocument): ArchDocument {
  const layers = new Set(doc.layers.map((layer) => layer.id))
  const lost = new Set<ID>(Object.values(doc.nodes).filter((node) => !layers.has(node.layerId)).map((node) => node.id))
  const loose = Object.values(doc.edges)
    .filter((edge) => {
      const from = edge.source.nodeId
      const to = edge.target.nodeId
      return !doc.nodes[from] || !doc.nodes[to] || lost.has(from) || lost.has(to)
    })
    .map((edge) => edge.id)
  const grounded = layers.has(doc.groundLayerId)
  if (lost.size === 0 && loose.length === 0 && grounded) return doc
  const nodes = { ...doc.nodes }
  for (const id of lost) delete nodes[id]
  const edges = { ...doc.edges }
  for (const id of loose) delete edges[id]
  return { ...doc, nodes, edges, groundLayerId: grounded ? doc.groundLayerId : doc.layers[0].id }
}

/**
 * The table of decisions has one rule that the arithmetic above knows nothing of: a number is given once. Both
 * sides may have recorded a decision since they last agreed, each under the next number. A record that the newer
 * version does not hold is the person's own: it keeps its number where the newer version has given none that
 * high, and else takes the next one above every number that the newer version has given, in the order in which
 * the person recorded them. So the highest number given is never under a record's. Where no number is left
 * (`HIGHEST_NUMBER`), that record alone is not carried over: `decisionsLeft` names it.
 */
function givenOnce(merged: ArchDocument, theirs: ArchDocument): ArchDocument {
  const table = merged.decisions
  if (!table || table === theirs.decisions) return merged
  const held = new Set(decisionsOf(theirs).map((record) => record.id))
  let last = theirs.decisions?.given ?? 0
  const records: Decision[] = []
  for (const record of table.records) {
    if (held.has(record.id)) records.push(record)
    else if (record.number > last) {
      last = record.number
      records.push(record)
    } else if (last < HIGHEST_NUMBER) {
      last += 1
      records.push({ ...record, number: last })
    }
  }
  const given = Math.max(table.given, last)
  const asMerged = given === table.given && records.length === table.records.length && records.every((record, at) => record === table.records[at])
  return asMerged ? merged : { ...merged, decisions: { given, records } }
}

/**
 * The person's own decisions that a carrying over could give no number: recorded since `base`, in `mine`, and
 * not in what was `carried`. A decision that the newer version took away was in `base`, and is not one of them.
 */
export function decisionsLeft(base: ArchDocument, mine: ArchDocument, carried: ArchDocument): Decision[] {
  const ids = (doc: ArchDocument): Set<ID> => new Set(decisionsOf(doc).map((record) => record.id))
  const before = ids(base)
  const after = ids(carried)
  return decisionsOf(mine).filter((record) => !before.has(record.id) && !after.has(record.id))
}

/** A decision that a carrying over gave another number: the number under which the person saw it, and its number now. */
export interface Renumbered {
  was: number
  now: number
}

/** The decisions of `mine` that have another number in what was `carried`, in the order in which they stand there. */
export function decisionsRenumbered(mine: ArchDocument, carried: ArchDocument): Renumbered[] {
  const had = new Map(decisionsOf(mine).map((record) => [record.id, record.number]))
  return decisionsOf(carried).flatMap((record) => {
    const was = had.get(record.id)
    return was === undefined || was === record.number ? [] : [{ was, now: record.number }]
  })
}

/** The diagram a version of a document has on the stage. */
function stageOf(doc: ArchDocument): string {
  return `${doc.id} ${doc.openDiagramId ?? ''}`
}

/**
 * The newer version (`theirs`) with what the person changed between `base` and `mine` on top of it. All three
 * are versions of one document with the same diagram on the stage; null when they are not, or when the result
 * would have no layer to stand on (then there is nothing sound to carry over).
 *
 * What the person did not touch is the newer version's own object, and when they changed nothing at all the
 * result is the newer version itself. A decision of theirs may have another number in it than it had (`givenOnce`).
 */
export function carryOver(base: ArchDocument, mine: ArchDocument, theirs: ArchDocument): ArchDocument | null {
  if (stageOf(base) !== stageOf(mine) || stageOf(mine) !== stageOf(theirs)) return null
  if (mine === base) return theirs
  const merged = merge(base, mine, theirs) as ArchDocument
  if (merged === theirs) return theirs
  if (!Array.isArray(merged.layers) || merged.layers.length === 0) return null
  return tidy(givenOnce(merged, theirs))
}

/**
 * The undo history and the stage after a newer version arrived under unsaved work.
 *
 * `past` is the tab's undo history, `synced` the version the file and the tab last agreed on, `live` what the
 * person has now. When `synced` is a step of the history, everything after it is theirs alone and has not been
 * sent: the newer version takes its place in the history right after `synced` (so undoing far enough takes
 * back what the agent did, and only that), and each later step and the stage are redone on top of it.
 * Where the newer version has no place for something of theirs (`leftOut`), their steps as they were stand
 * before it as well: Undo brings that back.
 *
 * Null when there is nothing of the person's to keep (`live` is `synced`), when `synced` is not in the
 * history (they stepped back past it), or when a step cannot be carried over. A document is `synced` also
 * where it differs from it by the room under its layers alone: that is no part of a version.
 * The one exception is the link's: while a save is under way, and after one that did not end with the file taking
 * it, it sends such a document all the same (`fileHolds`, sync.ts).
 */
export function rebaseUnsaved(past: readonly ArchDocument[], synced: ArchDocument, live: ArchDocument, theirs: ArchDocument): { past: ArchDocument[]; doc: ArchDocument } | null {
  if (sameDrawing(live, synced)) return null
  const at = past.findLastIndex((step) => sameDrawing(step, synced))
  if (at < 0) return null
  const redone: ArchDocument[] = []
  for (const step of [...past.slice(at + 1), live]) {
    const next = carryOver(synced, step, theirs)
    if (next === null) return null
    redone.push(next)
  }
  const doc = redone.pop() as ArchDocument
  // Nothing of theirs was left to keep after all (they had made the very change that arrived).
  if (doc === theirs) return null
  const before = past.slice(0, at + 1)
  if (!leftOut(synced, live, doc)) return { past: [...before, theirs, ...redone], doc }
  const asTheyWere = [...past.slice(at + 1), live]
  // Nothing of theirs found a place: the newer version is on the stage, and no step stands between it and theirs.
  if ([...redone, doc].every((step) => same(step, theirs))) return { past: [...before, ...asTheyWere], doc: theirs }
  return { past: [...before, ...asTheyWere, theirs, ...redone], doc }
}
