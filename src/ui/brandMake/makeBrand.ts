import { wearBrand } from '../../commands/defs/brandCommands'
import { brandCalled } from '../../look/brandCalled'
import type { BrandFrom } from '../../look/brandFrom'
import { askBrands, brandById, keepBrand, useBrands } from '../../remote/brandsKept'
import { brandIdFor, idOfName } from './brandId'
import { madeSaid, NO_ANSWER, TAKEN } from './brandMakeWords'
import type { BrandStands } from './brandMakeWords'

/** What came of a press: the brand is kept and worn; one stands in its place, which has to be asked for; or why it was not kept. */
export type Made = 'made' | { stands: BrandStands } | { refused: string }

const sameName = (a: string, b: string): boolean => brandCalled(a).toLowerCase() === brandCalled(b).toLowerCase()

/** The brand of this name with its pictures, or a file under the id of the name that is no brand; null where neither is there. */
async function standingAs(name: string): Promise<{ stands: BrandStands; pictures: Record<string, string> } | { refused: string } | null> {
  await askBrands()
  const { brands, unreadable } = useBrands.getState()
  const same = brands.filter((one) => sameName(one.name, name))
  const plain = idOfName(name)
  const id = same.length > 0 ? same[0].id : unreadable.includes(plain) ? plain : undefined
  if (id === undefined) return null
  const found = await brandById(id, 'with pictures')
  if ('brand' in found) return { stands: { id, named: same.length, ...(found.picturesLeft && { lost: found.picturesLeft }) }, pictures: found.brand.pictures ?? {} }
  // It went away since the list was read.
  if (found.status === 404) return null
  return found.refused === null ? { refused: NO_ANSWER } : { stands: { id, named: same.length, unreadable: found.refused }, pictures: {} }
}

/** Whether what stands there now is what the person was asked about, and no more of it is lost than was said. */
const isAgreed = (now: BrandStands, agreed: BrandStands | null): boolean =>
  agreed !== null && now.id === agreed.id && (now.unreadable === undefined) === (agreed.unreadable === undefined) && (now.lost ?? []).every((name) => agreed.lost?.includes(name))

/**
 * Keeps the brand that was taken from the drawing in the workspace, under a name and with a logo where one was
 * chosen, and lays it on the drawing: it changes nothing there, and what is made later comes in it. A brand of the
 * same name is replaced only where it is the one that the person `agreed` to; its pictures stay but for those that
 * were said to be lost, and the new logo takes the place of the old.
 */
export async function makeBrand(from: BrandFrom, name: string, logo: string | undefined, agreed: BrandStands | null): Promise<Made> {
  const there = await standingAs(name)
  if (there && 'refused' in there) return there
  if (there && !isAgreed(there.stands, agreed)) return { stands: there.stands }
  const { brands, unreadable } = useBrands.getState()
  const id = there?.stands.id ?? brandIdFor(name, [...brands.map((one) => one.id), ...unreadable])
  const pictures = { ...there?.pictures, ...(logo !== undefined && { logo }) }
  const file = { ...from.file, name, ...(Object.keys(pictures).length > 0 && { pictures }) }
  const kept = await keepBrand(id, file, there !== null)
  if (!('kept' in kept)) return { refused: kept.status === 409 ? TAKEN : (kept.refused ?? NO_ANSWER) }
  // As the workspace has it now, so that the drawing wears the very brand that is kept.
  const found = await brandById(id, 'no pictures')
  if (!('brand' in found)) return { refused: found.refused ?? NO_ANSWER }
  await wearBrand({ brand: found.brand, id }, madeSaid(brandCalled(name)))
  return 'made'
}
