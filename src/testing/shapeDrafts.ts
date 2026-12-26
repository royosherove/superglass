import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { PackFound } from '../packs/take'

type Products = typeof import('../model/productShapes')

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

/** The packs as they stand once this one draft is laid: the shape files that are laid, and the draft in the folder of its pack. */
export function laidWith(packs: readonly PackFound[], kept: ReadonlySet<string>, draft: Draft): PackFound[] {
  return laidAmong(packs, kept).map((pack) => (pack.id === draft.pack ? { ...pack, shapes: [...pack.shapes, { id: draft.id, text: draft.text }] } : pack))
}

/**
 * The table of the shapes that name a product (src/model/productShapes.ts) as it stands once the row of a draft
 * is typed: the draft is the newest shape of its pack, with no word of its own, in the last set of the pack. A
 * search asks that table whether a shape gives way, so a draft laid without its row would take typings that it
 * gives back the minute the row is typed. No rule of the table is said here: what the table answers for a row
 * like the draft, a shape of its pack with no word of its own, it answers for the draft. The table as it is
 * where the pack is no cloud maker's.
 */
export function withItsRow(table: Products, draft: Draft): Products {
  const ofThePack = (shape: string): boolean => shape.startsWith(`${draft.pack}-`)
  const alike = table.MAKER_SHAPES.find(([shape, own]) => ofThePack(shape) && own.length === 0)?.[0]
  const newest = table.MAKER_SHAPES.at(-1)?.[0]
  if (alike === undefined || newest === undefined || !ofThePack(draft.id)) return table
  const MAKER_SHAPES: Products['MAKER_SHAPES'] = [...table.MAKER_SHAPES, [draft.id, []]]
  const sets = table.setsOfMakers(table.MAKER_SETS, MAKER_SHAPES)
  const afterTheMakers = table.PRODUCT_SHAPES.indexOf(newest) + 1
  return {
    ...table,
    MAKER_SHAPES,
    PRODUCT_SHAPES: [...table.PRODUCT_SHAPES.slice(0, afterTheMakers), draft.id, ...table.PRODUCT_SHAPES.slice(afterTheMakers)],
    makerSetOf: (shape) => sets.get(shape),
    aProductGivesWay: (shape, word) => table.aProductGivesWay(shape === draft.id ? alike : shape, word),
    aWholeLabelLeads: (typed, labelOf) => {
      const leads = table.aWholeLabelLeads(typed, labelOf)
      const likeIt = table.aWholeLabelLeads(typed, () => labelOf(draft.id))
      return (shape) => (shape === draft.id ? likeIt(alike) : leads(shape))
    },
  }
}
