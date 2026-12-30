import type { PackStands } from '../packs/packStands'
import { keepsAShapeOf } from '../packs/shapesHere'
import type { PackHanded } from '../packs/shapesHere'

/**
 * What the batch that runs now was answered of the packs of its workspace: the state alone, so that whoever only
 * asks how a pack stands (./conceptNamed.ts) loads nothing of what lays a pack's shapes (./packsForBatch.ts).
 */

/** No id of a shape: what a batch keeps that laid no shape with a picture of its own. */
const NO_IDS: ReadonlySet<string> = new Set()

/**
 * The pictures of packs that one batch read: each once, under the id of its shape, as the drawing keeps it, or
 * null where the shape stands as its outline; how many letters were read for them; and the ids that came after
 * the batch had read as much as one batch reads. It goes with the batch: nothing of a picture is kept after.
 */
interface PicturesRead {
  kept: Map<string, string | null>
  letters: number
  past: Set<string>
}

export const noPictures = (): PicturesRead => ({ kept: new Map(), letters: 0, past: new Set() })

/**
 * What the asker of a batch was answered of the packs: the folder of the workspace that it works in, undefined
 * for a drawing that is a file alone, and how each pack that it asked for stands there, by its folder; null where
 * no pack is read for it. And `pictured`: the ids that its operations name and the batch laid, whose file has a
 * picture of its own beside it, with what the batch read of those pictures so far.
 */
export interface Told {
  dir: string | undefined
  packs: ReadonlyMap<string, PackHanded['stands']> | null
  pictured: ReadonlySet<string>
  pictures: PicturesRead
}

/** What a batch was answered that laid no shape with a picture of its own. */
export const toldNoPicture = (dir: string | undefined): Told => ({ dir, packs: null, pictured: NO_IDS, pictures: noPictures() })

/** What the batch that runs now was answered. Outside a batch nothing was asked. */
let told: Told = toldNoPicture(undefined)

/** The same, for the file that lays the shapes. */
export const toldNow = (): Told => told

/** Runs `run` as a batch that was answered this, and puts back what the batch around it was answered. */
export function answered<T>(now: Told, run: () => T): T {
  const around = told
  told = now
  try {
    return run()
  } finally {
    told = around
  }
}

/**
 * How the pack in this folder stands for the asker of the batch that runs now, by the same ask that laid its
 * shapes: a word of `PACK_STANDS`, or `none` where no pack is read here: the asker works in no workspace, or
 * the process keeps no look at that workspace. `workspace` says which of the two.
 */
export function packForBatch(folder: string): { stands: PackStands | 'none'; workspace: boolean } {
  return { stands: told.packs === null ? 'none' : (told.packs.get(folder) ?? 'away'), workspace: told.dir !== undefined }
}

/**
 * Whether the workspace of the batch that runs now keeps a shape of an installed pack: the last look at its packs
 * handed one that is read with a shape or more. It asks what is kept and makes no look. No outside a batch, for a
 * drawing that is a file alone, in a process that was handed no look, and for another workspace than the kept one.
 */
export const batchKeepsAPackShape = (): boolean => keepsAShapeOf(told.dir)
