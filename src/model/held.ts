import { flattenToRoot, subDiagramsOf } from './diagrams'
import { SANKEY_LIMITS, sankeysHeld } from './sankey'
import type { ArchDocument, DiagramContent, ID } from './types'
import { count, LIMITS, tooManyInAll } from './validate'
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

/** The two lists of a diagram that the reader of a file bounds for each diagram by itself, as it names them. */
const LISTS = [
  { list: 'layers', of: 'layers', limit: LIMITS.layers },
  { list: 'views', of: 'saved views', limit: LIMITS.views },
] as const

type List = (typeof LISTS)[number]

/**
 * How many of a thing each diagram of a document holds as its file will hold it: the main one under '', one
 * inside a shape under its id.
 */
function heldInEach(doc: ArchDocument, sizeOf: (content: DiagramContent) => number): Map<ID, number> {
  const file = flattenToRoot(doc)
  const held = new Map([['', sizeOf(file)]])
  for (const [id, inside] of Object.entries(subDiagramsOf(file))) held.set(id, sizeOf(inside))
  return held
}

/** How long that list is in each diagram of a document. */
const lengthsOf = (doc: ArchDocument, list: List['list']): Map<ID, number> => heldInEach(doc, (content) => content[list].length)

/** The tables of a document in which a list of a diagram stands: a change that left each the object it was grew no list. */
const HOLD_LISTS = ['layers', 'views', 'diagrams', 'trail'] as const

/** The first of those lists that a change left longer, in one diagram, than a file takes and than it was. */
function grewPastAList(before: ArchDocument, after: ArchDocument): List | undefined {
  if (HOLD_LISTS.every((table) => before[table] === after[table])) return undefined
  return LISTS.find(({ list, limit }) => {
    const past = [...lengthsOf(after, list)].filter(([, length]) => length > limit)
    // What stood before is asked only for a diagram that is past the bound now.
    return past.length > 0 && past.some(([id, length]) => length > (lengthsOf(before, list).get(id) ?? 0))
  })
}

/** The tables of a document in which a Sankey stands: a change that left each the object it was made no Sankey. */
const HOLD_SANKEYS = ['sankeys', 'diagrams', 'trail'] as const

const SANKEYS_OF_A_DIAGRAM = { of: 'Sankeys', limit: SANKEY_LIMITS.sankeys } as const
const SANKEYS_IN_ALL = { of: 'Sankeys in all', limit: SANKEY_LIMITS.sankeysOfDocument } as const

const sum = (held: Map<ID, number>): number => [...held.values()].reduce((all, one) => all + one, 0)

/** The ids that the shapes of a whole document bear: those of its main diagram and of every diagram inside a shape. */
export function shapeIdsInAll(doc: ArchDocument): ReadonlySet<ID> {
  const file = flattenToRoot(doc)
  return new Set([file, ...Object.values(subDiagramsOf(file))].flatMap((content) => Object.keys(content.nodes)))
}

/** How many Sankeys a whole document holds, as its file counts them: those of its main diagram and of every diagram inside a shape. */
export const sankeysInAll = (doc: ArchDocument): number => sum(heldInEach(doc, sankeysHeld))

/** The bound of the Sankeys that a change grew a document past: those of one diagram first, then those of the whole document. */
export function grewPastSankeys(before: ArchDocument, after: ArchDocument): typeof SANKEYS_OF_A_DIAGRAM | typeof SANKEYS_IN_ALL | undefined {
  if (HOLD_SANKEYS.every((table) => before[table] === after[table])) return undefined
  const is = heldInEach(after, sankeysHeld)
  const past = [...is].filter(([, held]) => held > SANKEYS_OF_A_DIAGRAM.limit)
  // What stood before is asked only for a document that is past a bound now.
  if (past.length === 0 && sum(is) <= SANKEYS_IN_ALL.limit) return undefined
  const was = heldInEach(before, sankeysHeld)
  if (past.some(([id, held]) => held > (was.get(id) ?? 0))) return SANKEYS_OF_A_DIAGRAM
  return sum(is) > Math.max(SANKEYS_IN_ALL.limit, sum(was)) ? SANKEYS_IN_ALL : undefined
}

/** A thing of which a change left more than the reader of a file takes. */
export interface PastABound {
  of: TooManyInAll['of'] | 'diagrams inside shapes' | List['of'] | 'Sankeys' | 'Sankeys in all'
  /** The most of them that the reader of a file takes. */
  limit: number
}

/** The tables of a document that hold what is counted here: a change that left each the object it was added nothing. */
const TABLES = ['nodes', 'edges', 'diagrams', 'trail', 'layers', 'views', 'sankeys'] as const

/**
 * The first bound of the reader of a file that a change grew a document past: its shapes and connectors in all,
 * then the diagrams inside its shapes, then the layers and the saved views of one diagram, then its Sankeys and
 * those of the whole document. Nothing where the
 * change added nothing past a bound, so removing is never refused by it. A change that left every counted table
 * the object it was costs nothing; any other lists the keys of each table of shapes and of connectors of what it
 * left, or asks `sizeOf` for them.
 */
export function grewPastABound(before: ArchDocument, after: ArchDocument, sizeOf = listed): PastABound | undefined {
  if (TABLES.every((table) => before[table] === after[table])) return undefined
  const inAll = grewPastInAll(before, after, sizeOf)
  if (inAll) return { of: inAll.of, limit: inAll.limit }
  const inside = (doc: ArchDocument): number => Object.keys(subDiagramsOf(doc)).length
  if (inside(after) > Math.max(LIMITS.diagrams, inside(before))) return { of: 'diagrams inside shapes', limit: LIMITS.diagrams }
  const list = grewPastAList(before, after)
  if (list) return { of: list.of, limit: list.limit }
  return grewPastSankeys(before, after)
}

/** Who holds no more of a thing, and what a person can do about it. */
const SAID: Record<PastABound['of'], { holder: string; way: string }> = {
  shapes: { holder: 'This drawing', way: 'Remove some first, or put part of it into another drawing.' },
  connectors: { holder: 'This drawing', way: 'Remove some first, or put part of it into another drawing.' },
  'diagrams inside shapes': { holder: 'This drawing', way: 'Remove some first.' },
  layers: { holder: 'A diagram', way: 'Remove or merge some first.' },
  'saved views': { holder: 'A diagram', way: 'Remove some first.' },
  Sankeys: { holder: 'A diagram', way: 'Remove some first.' },
  'Sankeys in all': { holder: 'This drawing', way: 'Remove some first.' },
}

/** Said to a person whose change was not done because it would leave more of a thing than a file may hold. */
export function holdsNoMore({ of, limit }: PastABound): string {
  const { holder, way } = SAID[of]
  return `${holder} holds ${count(limit)} ${of} at the most, so nothing was changed. ${way}`
}
