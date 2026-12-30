import { fontAnew } from '../../files/fontAnew'
import { readCut } from '../../files/fontCut'
import type { FontCut } from '../../files/fontCut'
import { lettersIn } from '../../files/fontLetters'
import type { BlockFonts } from '../block/blockFonts'
import { bytesOfBase64 } from '../build/bytesOfBase64.ts'

/** A block brings a .ttf: nothing in it is packed. */
const asItIs = (packed: Uint8Array): Uint8Array => packed

/**
 * The fonts of a block as this page draws in them, by their hashes. A block is text that anybody may have written,
 * and a browser that is handed a font walks every letter of it: so each is judged and written anew here first, and
 * one that is refused is left out. Its words are then in the usual font.
 */
export function fontsOfBlock(fonts: BlockFonts = {}): Map<string, Uint8Array> {
  const taken = new Map<string, Uint8Array>()
  for (const [hash, file] of Object.entries(fonts)) {
    const made = fontAnew(bytesOfBase64(file), asItIs, { name: 'brand', cut: 'regular', cutDown: true })
    if (!('refusal' in made)) taken.set(hash, made)
  }
  return taken
}

/** The widths of the letters that a page brought, and of no other: a letter that it has not is measured and drawn in the usual font. */
function broughtOf(cut: FontCut, file: Uint8Array | undefined): FontCut {
  if (!file) return cut
  const letters = lettersIn(file)
  return { hash: cut.hash, widths: cut.widths.flatMap(([first, run]) => run.flatMap((width, n): [number, number[]][] => (letters.has(first + n) ? [[first + n, [width]]] : []))) }
}

/** What a diagram keeps of its brand's font: the widths of the letters, by which its words are measured and broken. Read here from the diagram as it was written; nothing else of the brand is. `files`: the fonts that the page brought, by their hashes. */
export function fontKept(diagram: unknown, files: ReadonlyMap<string, Uint8Array>): { name: string; cuts: { regular: FontCut; bold?: FontCut } } | undefined {
  const at = (value: unknown, key: string): unknown => (typeof value === 'object' && value !== null && Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined)
  const font = at(at(at(diagram, 'settings'), 'brand'), 'font')
  const [name, cuts] = [at(font, 'name'), at(font, 'cuts')]
  const regular = readCut(at(cuts, 'regular'))
  const bold = readCut(at(cuts, 'bold'))
  const brought = (cut: FontCut): FontCut => broughtOf(cut, files.get(cut.hash))
  return typeof name === 'string' && regular ? { name: name.slice(0, 80), cuts: { regular: brought(regular), ...(bold && { bold: brought(bold) }) } } : undefined
}
