import { use } from 'react'
import { fontAddress, fontAsked } from '../files/fontAsked'
import { brandCalled } from '../look/brandCalled'
import { hasLettersSaid } from '../look/brandLetters'
import { brandTypeOf, isBrandType, pageMeasuresIn } from '../look/brandType'
import type { BrandType, WordFont } from '../look/brandType'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { labelFont } from './fonts'

/**
 * The font of a brand as the page has it: its files, asked of the server by the hashes that the drawing keeps, and
 * its faces under the name that `BrandType.id` says. The server hands out a font that it wrote anew
 * (src/files/fontAnew.ts); a page reads no font itself. A drawing whose brand has no font asks for nothing.
 *
 * Where a file does not come, the words are drawn in the usual font, broken where the brand's widths break them, and
 * the page says so once for a font. The same holds for a font that came without a letter that the drawing says it has:
 * the text renderer is never handed a letter that its font lacks.
 */

/** The addresses of the two cuts on this page; null where the font is not to be had. */
export type BrandFace = { regular: string; bold: string } | null

/** A font as it came: the addresses of its cuts, and the files, which say what letters they have. */
type Came = { face: NonNullable<BrandFace>; files: readonly Uint8Array[] } | null

const coming = new Map<string, Promise<Came>>()
/** The fonts that have come or have failed to come, for who cannot wait. */
const settled = new Map<string, Came>()

/** One cut on the page. A font without a bold cut draws every weight in the one it has: the browser thickens nothing. */
async function laid(type: BrandType, hash: string, weight: string): Promise<{ at: string; bytes: Uint8Array }> {
  const bytes = await fontAsked(hash)
  const face = await new FontFace(type.id, bytes, { weight, style: 'normal' }).load()
  document.fonts.add(face)
  return { at: fontAddress(bytes), bytes }
}

async function asked(type: BrandType): Promise<Came> {
  try {
    if (type.bold === type.regular) {
      const file = await laid(type, type.regular, '1 1000')
      return { face: { regular: file.at, bold: file.at }, files: [file.bytes] }
    }
    const [regular, bold] = await Promise.all([laid(type, type.regular, '1 599'), laid(type, type.bold, '600 1000')])
    return { face: { regular: regular.at, bold: bold.at }, files: [regular.bytes, bold.bytes] }
  } catch {
    useUI.getState().toast(notHere(type), 'info')
    return null
  }
}

/** What the page says where a font does not come. */
export const notHere = ({ name }: BrandType): string => `The font "${brandCalled(name)}" of this brand is not on this computer. Its words are drawn in the usual font.`
/** And where it lacks a letter that the drawing says it has. */
export const lacksLetters = ({ name }: BrandType): string => `The font "${brandCalled(name)}" on this computer does not have the letters that the drawing says. Its words are drawn in the usual font.`

function cameFor(type: BrandType): Promise<Came> {
  let found = coming.get(type.id)
  if (!found) {
    found = asked(type).then((came) => {
      settled.set(type.id, came)
      return came
    })
    coming.set(type.id, found)
  }
  return found
}

/** What a font is to a drawing: two drawings may say other things of the letters of one font. */
const judged = new WeakMap<BrandType, BrandFace>()
const saidOf = new Set<string>()

function faceFor(type: BrandType, came: Came): BrandFace {
  if (!came) return null
  const before = judged.get(type)
  if (before !== undefined) return before
  const face = hasLettersSaid(type, came.files) ? came.face : null
  judged.set(type, face)
  if (!face && !saidOf.has(type.id)) {
    saidOf.add(type.id)
    // This is asked while the stage is drawn: the page says it behind that.
    queueMicrotask(() => useUI.getState().toast(lacksLetters(type), 'info'))
  }
  return face
}

/** The font of a brand, asked for once and then kept. */
export const brandFace = async (type: BrandType): Promise<BrandFace> => faceFor(type, await cameFor(type))

/** The font of a brand where it has come; null where it has not, or not yet. */
export const brandFaceNow = (type: BrandType): BrandFace => faceFor(type, settled.get(type.id) ?? null)

/** The font of a brand for words on the stage, which wait until it has come or cannot. Words that come later wait for nothing. */
export function useBrandFace(type: BrandType): BrandFace {
  const came = settled.get(type.id)
  return faceFor(type, came === undefined ? use(cameFor(type)) : came)
}

/** The font that the words of the open drawing are set in where their style says none. */
export const useBrandType = (): BrandType | undefined => useDoc((s) => brandTypeOf(s.doc.settings))

/** The file that the text renderer draws words with. */
export function wordFile(isBold: boolean, isItalic: boolean, font: WordFont | undefined, face: BrandFace): string {
  if (!isBrandType(font)) return labelFont(isBold, isItalic, font)
  return face ? face[isBold ? 'bold' : 'regular'] : labelFont(isBold, isItalic)
}

pageMeasuresIn(() => brandTypeOf(useDoc.getState().doc.settings))
