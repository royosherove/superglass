/**
 * The monospace font a shape's words may be set in: DejaVu Sans Mono, of this repository's own files
 * (src/assets/fonts/dejavu-sans-mono, with its licence). Every character is one advance wide, so columns line
 * up: a frame of box-drawing characters, a code block, a title of dots.
 */

/**
 * What both cuts of the font draw, of what a diagram writes: Latin, punctuation, the euro and the trade mark
 * signs, arrows, the minus sign and the division slash, boxes, blocks, shapes.
 * mono.test.ts asks the two files for every character these ranges name.
 */
const COVERED: ReadonlyArray<readonly [number, number]> = [
  [0x0020, 0x007e],
  [0x00a0, 0x017f],
  [0x2010, 0x2023],
  [0x2026, 0x2026],
  [0x2030, 0x2037],
  [0x2039, 0x203a],
  [0x20ac, 0x20ac],
  [0x2122, 0x2122],
  [0x2190, 0x21ff],
  [0x2212, 0x2212],
  [0x2215, 0x2215],
  [0x2500, 0x25ff],
]

/**
 * How wide the font sets every character it draws, in both cuts, as a share of the font size: 1233 of its 2048
 * units. mono.test.ts reads the widths from the two files.
 */
export const MONO_ADVANCE = 1233 / 2048

/**
 * How far apart the font's own lines stand, as a share of the font size: its ascender and its descender, 2384 of
 * its 2048 units. Its box-drawing and block characters are drawn to meet at that distance, and to overlap by a
 * hair: set further apart, the sides of a frame are broken between its lines. mono.test.ts reads the two files.
 */
export const MONO_LINE_HEIGHT = 2384 / 2048

/** True where a text holds a box-drawing or a block character (U+2500 to U+259F). */
export function holdsBoxCharacters(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) as number
    if (code >= 0x2500 && code <= 0x259f) return true
  }
  return false
}

/** True where the font draws every character of the text itself, so that none falls to the browser's font. */
export function monoCovers(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) as number
    if (char !== '\n' && !COVERED.some(([from, to]) => code >= from && code <= to)) return false
  }
  return true
}

const NO_BREAK_SPACE = '\u00a0'

/** A line whose spaces before its first character, and every run of two or more, neither break nor collapse. */
function withColumns(line: string): string {
  let out = ''
  let at = 0
  while (at < line.length) {
    let end = at
    while (line[end] === ' ') end++
    if (end === at) out += line[at++]
    else {
      out += at === 0 || end - at > 1 ? NO_BREAK_SPACE.repeat(end - at) : ' '
      at = end
    }
  }
  return out
}

/**
 * A label as it is drawn in the monospace font: every space inside it and before a line is kept, so that
 * columns stay columns. Only the ends of lines and the empty lines at the head and the foot go.
 */
export function monoText(label: string): string {
  const lines = label.split('\n').map((line) => line.trimEnd())
  const first = lines.findIndex((line) => line !== '')
  if (first < 0) return ''
  return lines.slice(first, lines.findLastIndex((line) => line !== '') + 1).map(withColumns).join('\n')
}
