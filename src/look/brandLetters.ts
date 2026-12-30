import { MEASURED } from '../files/fontCut'
import { lettersIn } from '../files/fontLetters'
import type { BrandType } from './brandType'

/**
 * Whether the files of a font have the letters that a drawing says they have. A drawing is measured by the widths
 * that it keeps; it is drawn in a font only where the font has each of those letters, since whoever draws would
 * otherwise look for a letter elsewhere.
 */
export function hasLettersSaid(type: BrandType, files: readonly Uint8Array[]): boolean {
  const found = files.map(lettersIn)
  return MEASURED.every(([first, last]) => {
    for (let code = first; code <= last; code++) if (type.advance(code, false) !== undefined && !found.every((letters) => letters.has(code))) return false
    return true
  })
}
