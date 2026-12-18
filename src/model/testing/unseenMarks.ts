/** One character by its number: a mark that nobody sees is made, never typed into a row. */
export const markOf = (code: number): string => String.fromCodePoint(code)

/**
 * Marks that a text of a diagram loses when it is cleaned: an escape, a bell, NUL, DEL, a control after DEL, the
 * two non-characters that XML forbids, a byte order mark inside a text and a letter of the tag block.
 */
export const MARKS_THAT_GO: readonly string[] = [0x1b, 0x07, 0x00, 0x7f, 0x9b, 0xfffe, 0xffff, 0xfeff, 0xe0041].map(markOf)

/** Two parts of a text with every such mark between them. */
export const withMarksThatGo = (before: string, after: string): string => `${before}${MARKS_THAT_GO.join('')}${after}`

/** The letters a, b and c with marks between them that a label loses: NUL, the word joiner and two letters of the tag block. */
export const ABC_WITH_MARKS_THAT_GO: string = ['a', markOf(0x00), 'b', markOf(0x2060), markOf(0xe0041), markOf(0xe0042), 'c'].join('')

/**
 * A text that a label keeps letter for letter: a tab, line breaks, three faces joined into one emoji by the
 * zero-width joiner and a Persian word with its zero-width non-joiner.
 */
export const TEXT_THAT_STAYS: string = [
  'one\ttwo',
  '',
  [0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467].map(markOf).join(''),
  [0x0645, 0x06cc, 0x200c, 0x062e, 0x0648, 0x0627, 0x0647, 0x0645].map(markOf).join(''),
].join('\n')

/** The numbers of the marks that go which a text still holds. */
export const marksLeftIn = (text: string): string[] => MARKS_THAT_GO.filter((mark) => text.includes(mark)).map((mark) => (mark.codePointAt(0) as number).toString(16))
