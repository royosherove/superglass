import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { PackFound } from '../packs/take'

/**
 * Which shape files under builtin/ are drafts: a file whose id the kept list of ids does not hold is not laid
 * yet. This file loads nothing of the model, so a test can leave the drafts out of the folders before the model
 * reads them, and ask the catalogue as it stands today.
 */

/** A shape file that is not laid yet: the folder of its pack under builtin/, its id and its text. */
export interface Draft {
  pack: string
  id: string
  text: string
}

/** The kept list of every shape's id, which a command writes when a shape is laid. */
export const KEPT_IDS = 'src/model/kept/shape-ids.txt'

/** The ids that the kept list holds. */
export function keptIds(): ReadonlySet<string> {
  return new Set(readFileSync(fileURLToPath(new URL(`../../${KEPT_IDS}`, import.meta.url)), 'utf8').split('\n'))
}

/** The shape files of `packs` whose id `kept` does not hold. */
export function draftsAmong(packs: readonly PackFound[], kept: ReadonlySet<string>): Draft[] {
  return packs.flatMap((pack) => pack.shapes.filter((file) => !kept.has(file.id)).map((file) => ({ pack: pack.id, id: file.id, text: file.text })))
}

/** The packs with the shape files that are laid, and no draft. */
export function laidAmong(packs: readonly PackFound[], kept: ReadonlySet<string>): PackFound[] {
  return packs.map((pack) => ({ ...pack, shapes: pack.shapes.filter((file) => kept.has(file.id)) }))
}
