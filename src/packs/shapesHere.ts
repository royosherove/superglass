import type { ConceptGroup } from '../model/defaults'
import type { ShapeKind } from '../model/types'
import type { ShapeSaid } from './shape'

/**
 * The shapes of the packs of a workspace in a process that has no page (the server's, the command line's on a
 * folder): what the last look at the folder of packs handed, kept until a look hands again.
 *
 * A folder of packs changes with no notice, so what is kept is of the last look that read the folder: each such
 * look puts its whole handing in the place of what stood, and a turn of the process in which no look reads keeps
 * it. One workspace is kept, the one that was named last: naming a workspace forgets at once what was kept. It
 * is named by its folder, and an asker of a few packs says the folder that it asks for: it is answered the kept
 * packs only where the two are the same text.
 *
 * Pure: it reads no folder, joins no path and loads no code. The reader of the packs hands what it took within its own bounds,
 * so no bound is written here. Whoever asks is answered a copy: a handed shape may hold the very size or data
 * flow of the shape of the app that its file says it is like, so nothing is frozen and nothing an asker does
 * reaches what is kept.
 *
 * A look may hand, beside the packs, a way to read the picture of one shape that it listed (`PictureRead`). It is
 * kept beside the packs and never copied, and it goes with them: with the next handing, and the moment another
 * workspace is named.
 */

/** A shape of a pack as the app's reader makes it of its file. */
export type PackShape = ShapeSaid<ShapeKind, ConceptGroup>

/** A shape that was taken of a pack. */
export interface ShapeHanded {
  /** The name of its file without ".json". */
  file: string
  shape: PackShape
  /** Whether a picture of its own stands beside its file. */
  picture: boolean
}

/** A pack of the list: read, or listed with a fault and then with no shape. A folder that the list does not hold is not handed. */
export interface PackHanded {
  /** The name of its folder. */
  folder: string
  /** Its name as its row of the list says it. */
  name: string
  stands: 'read' | 'unreadable'
  shapes: readonly ShapeHanded[]
}

/**
 * How the text of the picture of one listed shape is read: asked by the folder of a pack and the name of the file
 * of a shape, as the look listed them. Null where no such picture was listed, or its file can no longer be read
 * as the look listed it.
 */
export type PictureRead = (folder: string, file: string) => string | null

/**
 * What this process knows of the packs of a workspace: `none` where no look was handed to it, so no pack is read
 * here; `not-yet` where a workspace is named and its folder was not looked at since; or the packs of the last
 * look, each by the name of its folder.
 */
export type PacksHere = { look: 'none' } | { look: 'not-yet' } | { look: 'made'; packs: ReadonlyMap<string, PackHanded> }

/** How many workspaces were named: a look hands for the naming that it was made for. */
let namings = 0
/** The folder of the workspace that was named last, as it was written; null before any is named. */
let keptFor: string | null = null
let kept: ReadonlyMap<string, PackHanded> | null = null
/** The way to read a picture that came with the kept packs; null where they came with none. */
let keptRead: PictureRead | null = null

/**
 * From now on the packs that are kept are those of one workspace, the one in the folder `dir` that this call names:
 * what was kept goes at once. Answers the way to hand what a look at that workspace read: every pack of its list, in the
 * order of the list, and the way to read the pictures of their shapes where the look has one. Once another
 * workspace is named, it hands nothing.
 */
export function keepShapesOfWorkspace(dir: string): (packs: readonly PackHanded[], readPicture?: PictureRead) => void {
  namings += 1
  const mine = namings
  keptFor = dir
  kept = null
  keptRead = null
  return (packs, readPicture) => {
    if (mine !== namings) return
    kept = new Map(packs.map((pack) => [pack.folder, pack]))
    keptRead = readPicture ?? null
  }
}

/** What this process knows, with the kept packs answered as `copy` makes them the asker's own. */
function answered(copy: (all: ReadonlyMap<string, PackHanded>) => ReadonlyMap<string, PackHanded>): PacksHere {
  if (namings === 0) return { look: 'none' }
  return kept === null ? { look: 'not-yet' } : { look: 'made', packs: copy(kept) }
}

/** The packs that the last look handed, as a copy that is the asker's own. */
export function packsHere(): PacksHere {
  return answered((all) => structuredClone(all))
}

/**
 * The same of the packs in these folders alone, for an asker that needs a few of the workspace in the folder
 * `dir`: only they are copied. A folder that is not kept is absent from the answer. An asker that says no
 * workspace, or another than the one that is kept, is answered that no pack is read here, and nothing is copied.
 */
export function packsNamedHere(folders: Iterable<string>, dir: string | undefined): PacksHere {
  if (dir === undefined || dir !== keptFor) return { look: 'none' }
  return answered((all) => {
    const named = new Map<string, PackHanded>()
    for (const folder of folders) {
      const pack = named.has(folder) ? undefined : all.get(folder)
      if (pack) named.set(folder, structuredClone(pack))
    }
    return named
  })
}

/**
 * The text of the picture of one shape of a kept pack, by the name of the folder of its pack and the name of its
 * file, for an asker of the workspace in the folder `dir`. The way that the last look handed is asked only for a
 * shape that the same look listed with a picture, and only by an asker of the kept workspace: every other asking
 * is answered nothing, and so is every asking where the look handed no way.
 */
export function pictureOfShapeHere(folder: string, file: string, dir: string | undefined): string | null {
  if (dir === undefined || dir !== keptFor || keptRead === null) return null
  const listed = kept?.get(folder)?.shapes.some((shape) => shape.file === file && shape.picture)
  return listed ? keptRead(folder, file) : null
}

/**
 * Whether the packs that are kept are those of the workspace in the folder `dir` and one of them stands read with
 * a shape or more. Nothing is copied and no folder is read.
 */
export function keepsAShapeOf(dir: string | undefined): boolean {
  if (dir === undefined || dir !== keptFor || kept === null) return false
  for (const pack of kept.values()) if (pack.stands === 'read' && pack.shapes.length > 0) return true
  return false
}
