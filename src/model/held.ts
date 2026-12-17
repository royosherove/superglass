import { flattenToRoot, subDiagramsOf } from './diagrams'
import type { ArchDocument } from './types'
import { LIMITS, tooManyInAll } from './validate'
import type { TooManyInAll } from './validate'

/** How many entries a table of shapes or of connectors holds. */
type SizeOf = (table: object) => number

const listed: SizeOf = (table) => Object.keys(table).length

/**
 * A count that lists each table once and knows it from then on: for a caller whose tables never change once they
 * stand, as those of the page's store. On 20,000 shapes a listing is what the count costs.
 */
export function countedOnce(): SizeOf {
  const sizes = new WeakMap<object, number>()
  return (table) => {
    const known = sizes.get(table)
    if (known !== undefined) return known
    const size = listed(table)
    sizes.set(table, size)
    return size
  }
}

/**
 * How many shapes and connectors the whole document holds, the diagrams inside its shapes with it: what its file
 * counts, whichever of its diagrams is open on the stage.
 */
export function heldInAll(doc: ArchDocument, sizeOf = listed): { shapes: number; connectors: number } {
  const file = flattenToRoot(doc)
  const held = { shapes: 0, connectors: 0 }
  for (const content of [file, ...Object.values(subDiagramsOf(file))]) {
    held.shapes += sizeOf(content.nodes)
    held.connectors += sizeOf(content.edges)
  }
  return held
}

/**
 * The shapes or the connectors of which a change left more in all than a file may hold and more than stood
 * before it: the first of the two; nothing where the change added none past the bound. A document that lay past a
 * bound before the change may be changed in every way that adds nothing to what is past it.
 */
export function grewPastInAll(before: ArchDocument, after: ArchDocument, sizeOf = listed): TooManyInAll | undefined {
  const is = heldInAll(after, sizeOf)
  const past = [tooManyInAll(is.shapes, 0), tooManyInAll(0, is.connectors)].filter((one) => one !== undefined)
  // What stood before is counted only for a drawing that is past a bound now: no other change pays for it.
  if (past.length === 0) return undefined
  const was = heldInAll(before, sizeOf)
  return past.find((one) => one.found > was[one.of])
}

/** A thing of which a change left more than the reader of a file takes. */
export interface PastABound {
  of: TooManyInAll['of'] | 'diagrams inside shapes'
  /** The most of them that the reader of a file takes. */
  limit: number
}

/** The tables of a document that hold what is counted here: a change that left each the object it was added nothing. */
const TABLES = ['nodes', 'edges', 'diagrams', 'trail'] as const

/**
 * The first bound of the reader of a file that a change grew a document past: its shapes and connectors in all,
 * then the diagrams inside its shapes. Nothing where the change added nothing past a bound, so removing is never
 * refused by it. A change that left every counted table the object it was costs nothing; any other lists the
 * keys of each table of shapes and of connectors of what it left, or asks `sizeOf` for them.
 */
export function grewPastABound(before: ArchDocument, after: ArchDocument, sizeOf = listed): PastABound | undefined {
  if (TABLES.every((table) => before[table] === after[table])) return undefined
  const inAll = grewPastInAll(before, after, sizeOf)
  if (inAll) return { of: inAll.of, limit: inAll.limit }
  const inside = (doc: ArchDocument): number => Object.keys(subDiagramsOf(doc)).length
  return inside(after) > Math.max(LIMITS.diagrams, inside(before)) ? { of: 'diagrams inside shapes', limit: LIMITS.diagrams } : undefined
}

/** Said to a person whose change was not done because it would leave more of a thing than a file may hold. */
export function holdsNoMore({ of, limit }: PastABound): string {
  const instead = of === 'diagrams inside shapes' ? '' : ', or put part of it into another drawing'
  return `This drawing holds ${limit.toLocaleString('en-US')} ${of} at the most, so nothing was changed. Remove some first${instead}.`
}
