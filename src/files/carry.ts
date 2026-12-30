/**
 * What a copy of shapes carries of the files they name, and what a file's id is where the copy lands. An id of
 * one document's table names nothing in another, or another file: a copy travels with its entries (their
 * cards, with the bytes only where they are inside), and where it lands a file is found by its hash.
 */

import { shapePictureFill } from '../model/pictureFill'
import type { NodeItem } from '../model/types'
import { readFileRef, readShapeFile } from './refs'
import { addEntry, entryOf, idOfHash, pastInside } from './table'
import type { DocFile, FileTable } from './table'

/**
 * The entries these shapes name, by the ids they have in the document the shapes are copied from: the file that
 * a shape shows, and the picture that it wears (src/model/pictureFill.ts). A word that names no entry carries
 * nothing, and neither does the word of a picture that names a file of another kind.
 */
export function carriedFiles(doc: { files?: FileTable }, shapes: Iterable<Pick<NodeItem, 'file'> & Partial<Pick<NodeItem, 'style'>>>): FileTable | undefined {
  const carried: FileTable = {}
  for (const shape of shapes) {
    const named = entryOf(doc, shape.file)
    if (named && shape.file !== undefined) carried[shape.file] = named
    const worn = shape.style && shapePictureFill(doc, { style: shape.style })
    if (worn) carried[worn.id] = worn.entry
  }
  return Object.keys(carried).length > 0 ? carried : undefined
}

/**
 * The id, in the table of the document a copy lands in, of the file a copied shape names: the entry that holds
 * the same bytes. Undefined where the copy carries no such entry or that document has not the file.
 */
export function arrivingFile(file: string | undefined, carried: FileTable | undefined, landing: FileTable | undefined): string | undefined {
  const card = entryOf({ files: carried }, file)
  return card ? idOfHash(landing, card.hash) : undefined
}

/** The ids that the files of a copy have in the table it landed in. */
export interface LandedIds {
  /** The file that a shape shows, where it came along and is one that a shape of its kind may show. */
  file(shape: Pick<NodeItem, 'kind' | 'file'>): string | undefined
  /** The picture that a style names by this id, where it came along and is a picture. */
  picture(id: string): string | undefined
}

/** `LandedIds` of a copy and the table it landed in, which is searched once for each file, however many shapes name it. */
export function landedIds(carried: FileTable | undefined, landing: FileTable | undefined): LandedIds {
  const found = new Map<string, string | undefined>()
  const idHere = (id: string | undefined): string | undefined => {
    if (id !== undefined && !found.has(id)) found.set(id, arrivingFile(id, carried, landing))
    return id === undefined ? undefined : found.get(id)
  }
  return {
    file: (shape) => readShapeFile(idHere(shape.file), landing, shape.kind, () => undefined),
    picture: (id) => readFileRef(idHere(id), landing, 'picture', () => undefined),
  }
}

/** The table that a copy landed in, and how many of the files that the copy carries it did not take, by why. */
export interface Landed {
  files: FileTable | undefined
  /** The files that a full table could not take. */
  tableFull: number
  /** The files whose bytes, inside their entries, would have taken the drawing past all that it keeps inside itself. */
  insideFull: number
}

/** How many of a copy's files a landing left out. */
const leftOut = (landed: Landed): number => landed.tableFull + landed.insideFull

/**
 * A table with these files of a copy, laid in this order: each is found there by its hash or made under a new
 * id, above every id of `above` (as `addEntry`'s). A file that the table cannot take is left out and counted, by
 * why: the table is full, or the file's bytes are inside its entry and the drawing would keep more inside itself
 * than any door lets in (`pastInside`).
 */
function laidIn(table: FileTable | undefined, files: readonly DocFile[], above: FileTable | undefined): Landed {
  const landed: Landed = { files: table, tableFull: 0, insideFull: 0 }
  for (const file of files) {
    const laid = addEntry(landed.files, file, above)
    if (laid === null) landed.tableFull += 1
    else if (file.data !== undefined && pastInside(landed.files, file)) landed.insideFull += 1
    else landed.files = laid.files
  }
  return landed
}

/**
 * The table of the document a copy lands in, with the entries the copy carries (`laidIn`). The same table back,
 * untouched, where it holds them all. The shape of a file that is left out lands as one whose file did not come
 * along. `roomy`: the same table with room made (src/files/refs.ts `withRoom`), which the copy lands in instead
 * where the table as it is left a file out, by its count or by its bytes, and the room leaves fewer out: a
 * landing that takes no file more lets nothing go. The room may have let go of a file that the copy carries, so
 * there the files that the table holds are laid first, whichever place they have in the copy; the copy's own
 * order stands only where it leaves fewer files out than that.
 */
export function landCarried(landing: FileTable | undefined, carried: FileTable | undefined, roomy?: () => FileTable | undefined): Landed {
  const files = Object.values(carried ?? {})
  const asItIs = laidIn(landing, files, landing)
  if (leftOut(asItIs) === 0 || !roomy) return asItIs
  const room = roomy()
  const held = (file: DocFile): boolean => idOfHash(landing, file.hash) !== undefined
  const heldFirst = [...files.filter(held), ...files.filter((file) => !held(file))]
  const orders = heldFirst.some((file, at) => file !== files[at]) ? [heldFirst, files] : [files]
  return orders.map((order) => laidIn(room, order, landing)).reduce((fewest, next) => (leftOut(next) < leftOut(fewest) ? next : fewest), asItIs)
}

/** The table alone of what `landCarried` answers: a plan of the paste reads it and says nothing. */
export const withCarried = (landing: FileTable | undefined, carried: FileTable | undefined, roomy?: () => FileTable | undefined): FileTable | undefined =>
  landCarried(landing, carried, roomy).files
