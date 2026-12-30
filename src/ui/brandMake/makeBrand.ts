import { wearBrand } from '../../commands/defs/brandCommands'
import type { BrandFrom } from '../../look/brandFrom'
import { askBrands, brandById, keepBrand, useBrands } from '../../remote/brandsKept'
import { brandIdFor } from './brandId'
import { madeSaid, NO_ANSWER } from './brandMakeWords'

/** What came of a press: the brand is kept and worn; a brand of that name stands, whose place has to be asked for; or why it was not kept. */
export type Made = 'made' | 'stands' | { refused: string }

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Keeps the brand that was taken from the drawing in the workspace, under a name and with a logo where one was
 * chosen, and lays it on the drawing: it changes nothing there, and what is made later comes in it. A brand of the
 * same name is replaced only where `replace` says so; its pictures stay, and the new logo takes the place of the old.
 */
export async function makeBrand(from: BrandFrom, name: string, logo: string | undefined, replace: boolean): Promise<Made> {
  await askBrands()
  const { brands } = useBrands.getState()
  const stands = brands.find((one) => sameName(one.name, name))
  if (stands && !replace) return 'stands'
  const id = stands?.id ?? brandIdFor(name, brands.map((one) => one.id))
  const before = stands ? await brandById(stands.id) : undefined
  if (before && !('brand' in before)) return { refused: before.refused ?? NO_ANSWER }
  const pictures = { ...before?.brand.pictures, ...(logo !== undefined && { logo }) }
  const file = { ...from.file, name, ...(Object.keys(pictures).length > 0 && { pictures }) }
  const kept = await keepBrand(id, file, stands !== undefined)
  if (!('kept' in kept)) return kept.status === 409 ? 'stands' : { refused: kept.refused ?? NO_ANSWER }
  // As the workspace has it now, so that the drawing wears the very brand that is kept.
  const found = await brandById(id)
  if (!('brand' in found)) return { refused: found.refused ?? NO_ANSWER }
  await wearBrand({ brand: found.brand, id }, madeSaid(name))
  return 'made'
}
