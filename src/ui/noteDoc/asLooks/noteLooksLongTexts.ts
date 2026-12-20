/**
 * Long texts of short lines, and the Markdown of notes to lay them into: for the rows of a text of many lines
 * laid into a note as it looks, in the unit rows and in the browser. Nothing is imported here.
 */

/** So many lines of one letter, laid as lists of a hundred items, with dots and with numbers by turns. */
export function listsByTurns(lines: number, letter = 'a'): string {
  const rows: string[] = []
  for (let line = 0; line < lines; line += 1) {
    const inList = line % 100
    if (inList === 0 && line > 0) rows.push('')
    rows.push(inList === 0 ? `${(line / 100) % 2 === 0 ? '-' : '1.'} ${letter}` : letter)
  }
  return rows.join('\n')
}

/** An outline: so many headings, each with so many points under it. */
export const outlineOf = (headings: number, points: number): string =>
  Array.from({ length: headings }, (_, h) => ['', `# Part ${h + 1}`, ...Array.from({ length: points }, (_, p) => `- point ${p + 1}`)].join('\n')).join('\n')

/** So many lines of one letter, each a paragraph of its own. */
export const lettersAsParagraphs = (lines: number): string => Array.from({ length: lines }, () => 'a').join('\n')

/** The Markdown of a note of three words, of a note of 150 paragraphs, and of a note of twelve lists of a hundred items with a paragraph after them. */
export const THREE_WORDS = 'Ask the night'
export const PARAGRAPHS_150 = Array.from({ length: 150 }, (_, i) => `line ${i}`).join('\n\n')
export const LISTS_12 = `${Array.from({ length: 12 }, (_, list) => Array.from({ length: 100 }, () => `${list % 2 === 0 ? '-' : '1.'} i`).join('\n')).join('\n\n')}\n\nEnd`
