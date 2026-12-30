/**
 * The font of a brand in a block (./blockForm.ts): the files of its cuts beside the diagram, each as base64 by the
 * hash that the diagram keeps of it. The page of the block asks no server, so it brings the letters of the diagram
 * with it. A block of a diagram whose brand has no font holds none.
 */

/** The key of the fonts in the object of a block. */
export const FONTS_KEY = 'fonts'

/** The files of a block's fonts, each in base64 by its hash. */
export type BlockFonts = Readonly<Record<string, string>>

/** The longest text of one font in a block, and the most of them: a brand has two cuts, each with the letters of one diagram. */
const FONT_AT_MOST = 400_000
const FONTS_AT_MOST = 2

const HASH = /^[0-9a-f]{64}$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** The fonts that an object of a block holds, or nothing where it holds none in this form. */
export function fontsHeld(held: object): BlockFonts | undefined {
  const fonts = Object.hasOwn(held, FONTS_KEY) ? (held as Record<string, unknown>)[FONTS_KEY] : undefined
  if (typeof fonts !== 'object' || fonts === null || Array.isArray(fonts)) return undefined
  const entries = Object.entries(fonts)
  const inForm = entries.length > 0 && entries.length <= FONTS_AT_MOST && entries.every(([hash, file]) => HASH.test(hash) && typeof file === 'string' && file.length <= FONT_AT_MOST && file.length % 4 === 0 && BASE64.test(file))
  return inForm ? (fonts as BlockFonts) : undefined
}
