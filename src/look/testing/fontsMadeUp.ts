import { fontAnew } from '../../files/fontAnew'
import { madeTtf } from '../../files/testing/fontMade'
import type { ArchDocument } from '../../model/types'
import type { BrandFont } from '../brand'
import { brandTypeOf } from '../brandType'
import type { BrandType } from '../brandType'

/** The font of a made-up brand as a drawing keeps it: the letters of a keyboard, each as wide as a row says, in thousandths. */

export const REGULAR_HASH = 'a1'.repeat(32)
export const BOLD_HASH = 'b2'.repeat(32)

const letters = (width: number): [number, number[]][] => [[32, Array<number>(95).fill(width)]]

export const fontSaid = (width: number, boldWidth?: number): BrandFont => ({
  name: 'Kettle Sans',
  regular: 'KettleSans.ttf',
  ...(boldWidth === undefined ? null : { bold: 'KettleSansBold.ttf' }),
  cuts: { regular: { hash: REGULAR_HASH, widths: letters(width) }, ...(boldWidth === undefined ? null : { bold: { hash: BOLD_HASH, widths: letters(boldWidth) } }) },
})

/** The file of such a font as the server writes it: with the letters of a keyboard, or with some of them. */
export function fileMade(only?: string): Uint8Array<ArrayBuffer> {
  const made = fontAnew(madeTtf(), (packed) => packed, { name: 'brand-made', cut: 'regular', ...(only !== undefined && { only: new Set(Array.from(only, (letter) => letter.codePointAt(0)!)) }) })
  if ('refusal' in made) throw new Error(made.refusal)
  return new Uint8Array(made)
}

/** The drawing in a brand that has this font and nothing else. */
export const inFont = (doc: ArchDocument, font: BrandFont): ArchDocument => ({ ...doc, settings: { ...doc.settings, brand: { name: 'Crumb & Kettle', ...doc.settings.brand, font } } })

export function typeSaid(font: BrandFont): BrandType {
  const type = brandTypeOf({ brand: { name: 'Crumb & Kettle', font } })
  if (!type) throw new Error('The font of a row must have its widths')
  return type
}
