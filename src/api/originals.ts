import { placeOfLink } from '../model/linkedDiagram'
import type { ArchDocument, ID } from '../model/types'
import { LIMITS } from '../model/validate'
import { didYouMean, isFoundId, isRecord, OpError, show, showSome } from './fields'

/**
 * THE ORIGINALS OF A BATCH: the diagrams of the workspace that its insertDiagram operations name with "from". A
 * batch is applied in one plain call that waits for nothing, so whoever has a workspace reads them before it
 * (`readOriginals`), each once, however many operations name it, and hands them to the batch (`ApplyOptions`).
 */

/** What the workspace has under an id: the drawing as its reader read it, or why it could not be read. */
type Read = { doc: ArchDocument } | { unreadable: string }

export interface Originals {
  /** The id that the workspace knows the drawing of the batch by: it cannot be put inside itself. Null for one that has none yet. */
  itself: string | null
  /** What was read, by the id. An id that is not here is no diagram of the workspace. */
  read: ReadonlyMap<string, Read>
  /** The diagrams of the workspace, asked for only where an operation names one that it does not have. */
  there: ReadonlyArray<{ id: string; name: string }>
}

/** How a workspace is read: one diagram by its id (null where it has none of that id), and the list of them all. */
export interface OriginalsReader {
  read: (id: string) => Promise<Read | null>
  list: () => Promise<ReadonlyArray<{ id: string; name: string }>>
}

/** The operation as a sentence shows it. */
const INSERT_EXAMPLE = '{ "op": "insertDiagram", "from": "bakery", "shape": "Bread" }'

/** What does it, for whoever asked for it by another name or of another operation. */
export const INSERT_DOES_THAT = `insertDiagram puts a copy of a diagram that you already have inside a shape, with every diagram inside it: ${INSERT_EXAMPLE}.`

/** Said of these fields where another operation is sent with one. */
export const FIELD_OF_INSERT = (field: 'from' | 'document'): string => `"${field}" is a field of insertDiagram, which puts a copy of a diagram inside a shape: ${INSERT_EXAMPLE}.`

/** How many different originals one batch may name: as many as a document may hold diagrams inside shapes. */
export const MOST_ORIGINALS = LIMITS.diagrams

/** How many shapes and connectors the originals of one batch may hold together: past it the count of the batch's work refuses the copies too. One original alone is always read. */
export const MOST_THINGS_OF_ORIGINALS = 250_000

/** The shapes and the connectors of a drawing, with those of the diagrams inside it. */
const thingsOf = (doc: ArchDocument): number => [doc, ...Object.values(doc.diagrams ?? {})].reduce((sum, { nodes, edges }) => sum + Object.keys(nodes).length + Object.keys(edges).length, 0)

/** The id that "from" means, as a link of a Diagram shape is read: an id, or the name of a file in the folder. Null for an address and for a path. */
export function originalId(from: string): string | null {
  const place = placeOfLink(from)
  if (place.kind !== 'file' || /^\s*https?:\/\//i.test(from)) return null
  return place.id ?? place.file
}

/** Whether these operations name a diagram of the workspace that has to be read before them. */
export function namesOriginals(ops: unknown): boolean {
  return Array.isArray(ops) && ops.some((op) => isRecord(op) && op.op === 'insertDiagram' && op.from !== undefined)
}

/** Each diagram that these operations put a copy of somewhere, once, in the order they name them, with the place of the first operation that does. */
function originalsNamed(ops: readonly unknown[]): Map<string, number> {
  const named = new Map<string, number>()
  ops.forEach((op, index) => {
    if (!isRecord(op) || op.op !== 'insertDiagram' || typeof op.from !== 'string') return
    const id = originalId(op.from)
    if (id === null || named.has(id)) return
    if (named.size === MOST_ORIGINALS) throw new OpError(index, 'insertDiagram', `one batch puts in copies of ${MOST_ORIGINALS.toLocaleString('en-US')} different diagrams at the most. Send the operations from this one on as a batch of their own.`)
    named.set(id, index)
  })
  return named
}

/**
 * Reads the originals that the operations name. Nothing is asked of the workspace, and nothing answered, where they
 * name none. Whoever calls it holds no turn of the drawing that the batch is for: two batches that put each other's
 * drawing in cannot wait for each other.
 * @throws OpError where they name more than `MOST_ORIGINALS`, or originals that hold more than `MOST_THINGS_OF_ORIGINALS` together
 */
export async function readOriginals(ops: unknown, itself: string | null, from: OriginalsReader): Promise<Originals | undefined> {
  const named = Array.isArray(ops) ? originalsNamed(ops) : new Map<string, number>()
  if (named.size === 0) return undefined
  const read = new Map<string, Read>()
  let things = 0
  for (const [id, index] of named) {
    const found = id !== itself && isFoundId(id) ? await from.read(id) : null
    if (!found) continue
    if ('doc' in found) things += thingsOf(found.doc)
    if (things > MOST_THINGS_OF_ORIGINALS && read.size > 0) throw new OpError(index, 'insertDiagram', `the diagrams that this batch puts in hold more than ${MOST_THINGS_OF_ORIGINALS.toLocaleString('en-US')} shapes and connectors together. Send the operations from this one on as a batch of their own.`)
    read.set(id, found)
  }
  const missing = [...named.keys()].some((id) => id !== itself && !read.has(id))
  return { itself, read, there: missing ? await from.list() : [] }
}

/** What is said of a "from" that names no diagram of the workspace: the id behind a name, or the nearest, and those there are. */
export function noSuchOriginal(written: string, id: string, { itself, there }: Originals): string {
  const others = there.filter((one) => one.id !== itself)
  const plain = (name: string): string => name.trim().toLowerCase()
  const called = others.filter(({ name }) => plain(name) === plain(written))
  if (called.length === 1) return `"from" ${show(written)} is the name of the diagram ${show(called[0].id)}: send that id.`
  if (called.length > 1) return `"from" ${show(written)} is the name of ${called.length} diagrams: send the id of one, ${showSome(called.map((one) => one.id))}.`
  const ids = others.map((one) => one.id)
  return `"from" ${show(written)}: the workspace has no diagram of that id.${didYouMean(id, ids)} ${ids.length === 0 ? 'It has no other diagram yet: make the small one first.' : `Its diagrams: ${showSome(ids, show, 20)}.`}`
}

/** What a batch says at its end of diagrams that were made empty under the names of diagrams that the workspace has. */
export function madeEmptyButThere(ids: ReadonlySet<ID>): string[] {
  if (ids.size === 0) return []
  const [one] = ids
  return [ids.size === 1 ? `The workspace has a diagram ${show(one)} already: insertDiagram puts a copy of it inside a shape, with every diagram inside it.` : `The workspace has the diagrams ${showSome([...ids])} already: insertDiagram puts a copy of one inside a shape, with every diagram inside it.`]
}
