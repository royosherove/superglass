import { base64Of } from '../files/base64Of'
import { fontAnew } from '../files/fontAnew'
import { fontAsked } from '../files/fontAsked'
import type { ArchDocument } from '../model/types'
import { hasLettersSaid } from './brandLetters'
import { brandTypeOf } from './brandType'
import type { BrandType } from './brandType'

/**
 * The files of the font of a drawing's brand for whoever makes a file or a page of the drawing: asked of whoever has
 * them, and cut down to the letters that are used. A font that says it may not be put into files never comes this
 * far: a brand does not take it (src/files/fontRead.ts).
 */

/** The two cuts of a font, each written anew (src/files/fontAnew.ts). The same bytes twice where the brand has no bold one. */
export interface BrandFiles {
  type: BrandType
  regular: Uint8Array
  bold: Uint8Array
}

/** Hands out a cut by the hash of its file: the server of the app to a page of its own, a workspace to its server. */
export type AsksFont = (hash: string) => Promise<Uint8Array | null> | Uint8Array | null

/** The files of the font of a drawing; null where its brand has none, where they are not to be had, or where they lack a letter that the drawing says they have: its words then go out in the usual font. */
export async function brandFilesOf(doc: Pick<ArchDocument, 'settings'>, ask: AsksFont = fontAsked): Promise<BrandFiles | null> {
  const type = brandTypeOf(doc.settings)
  if (!type) return null
  try {
    const [regular, bold] = await Promise.all([ask(type.regular), ask(type.bold)])
    return regular && bold && hasLettersSaid(type, [regular, bold]) ? { type, regular, bold } : null
  } catch {
    return null
  }
}

/** The files are .ttf that the app wrote: nothing in them is packed. */
export const asItIs = (packed: Uint8Array): Uint8Array => packed

/** The letters that a text holds, each cut in base64 by the hash of its file: what a page that asks no server brings with it. */
export function lettersOfText({ type, regular, bold }: BrandFiles, text: string): Record<string, string> {
  const only = new Set(Array.from(text, (letter) => letter.codePointAt(0)!))
  return Object.fromEntries(
    ([['regular', type.regular, regular], ['bold', type.bold, bold]] as const).flatMap(([cut, hash, file]) => {
      const made = cut === 'bold' && type.bold === type.regular ? null : fontAnew(file, asItIs, { name: `${type.short}-${cut}`, cut, only })
      return made && !('refusal' in made) ? [[hash, base64Of(made)]] : []
    }),
  )
}
