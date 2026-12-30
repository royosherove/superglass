import { fontAnew } from '../files/fontAnew'
import type { FontCutName } from '../files/fontCut'
import { asItIs } from '../look/brandFiles'
import type { BrandFiles } from '../look/brandFiles'
import { isBrandType } from '../look/brandType'
import type { BrandType } from '../look/brandType'
import { fontName } from '../model/deckFont'
import { bytesToBase64 } from './flat/fonts'
import type { FlatDiagram, FlatLabel } from './flat/types'
import { LABEL_FONT_FAMILY, LABEL_WEIGHT_BOLD, LABEL_WEIGHT_REGULAR, measureTextFromTable } from './text'
import type { TextMeasurer } from './text'

/**
 * Words in the font of a brand, as a file that leaves the app sets them: by the widths that the drawing keeps, never
 * by the canvas of a machine that may not have the font, and in a font that holds the letters that the file uses and
 * no other (src/look/brandFiles.ts).
 */

/** Width of one line of such words: what the drawing keeps of each letter, and what the usual font has for one that it does not keep. */
export const measureIn =
  (type: BrandType): TextMeasurer =>
  (text, fontSize, bold) => {
    let width = 0
    for (const letter of text) width += (type.advance(letter.codePointAt(0)!, bold) ?? measureTextFromTable(letter, 1, bold)) * fontSize
    return width
  }

/** Whether the font has every letter of these words. */
export const hasAllOf = (type: BrandType, text: string): boolean => Array.from(text).every((letter) => /\s/.test(letter) || type.advance(letter.codePointAt(0)!, false) !== undefined)

/** `font-family` for such words, for an attribute: the font that the page or the file carries, the one of that name on the reader's machine, then the usual font. */
export function brandFamily({ short, name }: BrandType): string {
  const own = fontName(name)
  return `'${short}', ${own === null ? '' : `'${own}', `}${LABEL_FONT_FAMILY}`
}

/** The cut in which such words stand: the regular one where the brand has no bold. */
export const cutIn = (type: BrandType, bold: boolean): FontCutName => (bold && type.bold !== type.regular ? 'bold' : 'regular')

/** `font-weight` for such words. */
export const weightIn = (type: BrandType, bold: boolean): number => (cutIn(type, bold) === 'bold' ? LABEL_WEIGHT_BOLD : LABEL_WEIGHT_REGULAR)

/** Every label of a drawing that stands in the font of a brand. */
export function inBrand(flat: FlatDiagram): (FlatLabel & { font: BrandType })[] {
  const labels = flat.layers.flatMap((layer) => [...layer.shapes.map(({ label }) => label), ...layer.connectors.map(({ label }) => label), ...layer.homeLoops.flatMap(({ labels: said }) => said ?? [])])
  return labels.filter((label): label is FlatLabel & { font: BrandType } => !!label && isBrandType(label.font))
}

/** The cuts that these labels stand in, each as a font with the letters of the labels and no other. */
export function cutsUsed(files: BrandFiles, labels: readonly (FlatLabel & { font: BrandType })[]): Partial<Record<FontCutName, Uint8Array>> {
  const letters = new Map<FontCutName, Set<number>>()
  for (const { font, bold, text, lines } of labels) {
    const cut = cutIn(font, bold)
    const used = letters.get(cut) ?? new Set()
    letters.set(cut, used)
    for (const letter of text + lines.join('')) used.add(letter.codePointAt(0)!)
  }
  const cuts: Partial<Record<FontCutName, Uint8Array>> = {}
  for (const [cut, only] of letters) {
    const made = fontAnew(files[cut], asItIs, { name: `${files.type.short}-${cut}`, cut, only })
    if (!('refusal' in made)) cuts[cut] = made
  }
  return cuts
}

/** `@font-face` rules that make an SVG carry the letters of its brand's font inside itself. */
export const brandFaceCss = (files: BrandFiles, labels: readonly (FlatLabel & { font: BrandType })[]): string =>
  Object.entries(cutsUsed(files, labels))
    .map(([cut, bytes]) => `@font-face{font-family:"${files.type.short}";font-style:normal;font-weight:${cut === 'bold' ? LABEL_WEIGHT_BOLD : LABEL_WEIGHT_REGULAR};src:url(data:font/ttf;base64,${bytesToBase64(bytes)}) format("truetype")}`)
    .join('\n')
