/** One character by its number: a mark that nobody sees is made, never typed into a row. */
export const markOf = (code: number): string => String.fromCodePoint(code)

/**
 * Marks that a text of a diagram loses when it is cleaned: an escape, a bell, NUL, DEL, a control after DEL, the
 * two non-characters that XML forbids, a byte order mark inside a text and a letter of the tag block.
 */
export const MARKS_THAT_GO: readonly string[] = [0x1b, 0x07, 0x00, 0x7f, 0x9b, 0xfffe, 0xffff, 0xfeff, 0xe0041].map(markOf)

/** Two parts of a text with every such mark between them. */
export const withMarksThatGo = (before: string, after: string): string => `${before}${MARKS_THAT_GO.join('')}${after}`

/** The numbers of the marks that go which a text still holds. */
export const marksLeftIn = (text: string): string[] => MARKS_THAT_GO.filter((mark) => text.includes(mark)).map((mark) => (mark.codePointAt(0) as number).toString(16))
