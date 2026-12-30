/**
 * Which characters a font has a letter for, asked of the file itself. A drawing says how wide each letter of its
 * brand's font is, and that is what its words are measured by; whether the font that came can draw them, only the
 * font knows. Read alone are the fonts that the app writes (./fontAnew.ts): a file of any other form has none.
 */

/** More tables or characters than any font has that the app wrote. */
const MOST = { tables: 64, characters: 5_000 } as const

const [CMAP, MAXP] = ['cmap', 'maxp'].map((tag) => Array.from(tag, (letter) => letter.charCodeAt(0)).reduce((sum, code) => sum * 256 + code, 0))

/** The characters of a font that the app wrote; none for another file. */
export function lettersIn(file: Uint8Array): ReadonlySet<number> {
  try {
    return listed(new DataView(file.buffer, file.byteOffset, file.byteLength)) ?? new Set()
  } catch (error) {
    if (error instanceof RangeError) return new Set() // a number that points behind the end of the file
    throw error
  }
}

function listed(file: DataView): Set<number> | null {
  const tables = file.getUint16(4)
  if (tables > MOST.tables) return null
  const places = Array.from({ length: tables }, (_, n) => 12 + n * 16)
  const startOf = (tag: number): number | null => {
    const found = places.filter((place) => file.getUint32(place) === tag)
    return found.length === 1 ? file.getUint32(found[0] + 8) : null
  }
  const [cmap, maxp] = [startOf(CMAP), startOf(MAXP)]
  if (cmap === null || maxp === null) return null
  // One list alone, in segments: whoever draws with the file has no other to choose.
  if (file.getUint16(cmap + 2) !== 1 || file.getUint32(cmap + 8) !== 12 || file.getUint16(cmap + 12) !== 4) return null
  const letters = file.getUint16(maxp + 4)
  const twice = file.getUint16(cmap + 18)
  const [ends, starts, steps, others] = [26, 28 + twice, 28 + twice * 2, 28 + twice * 3].map((from) => cmap + from)
  const found = new Set<number>()
  let read = 0
  for (let at = 0; at < twice; at += 2) {
    const [first, last, step] = [starts, ends, steps].map((from) => file.getUint16(from + at))
    if (first === 0xffff) continue
    read += last - first + 1
    if (last < first || file.getUint16(others + at) !== 0 || read > MOST.characters) return null
    for (let code = first; code <= last; code++) {
      const letter = (code + step) & 0xffff
      if (letter > 0 && letter < letters) found.add(code)
    }
  }
  return found
}
