import type { DocBlock, HeadingLevel } from './types'

/** The script of a story marks a step's opening words as bold; as plain words they stand without the marks. */
const OPENING = /^\*\*(.+?)\*\*/

/**
 * A text of the app (the results, a story's script) as blocks of the document: A LINE A
 * PARAGRAPH, lines that begin "- " a list, lines that begin "1. " a numbered list, a line that begins "#" a
 * heading set at `level`. Never a code fence and never a quote: every line is plain words, escaped by the
 * format that writes it.
 */
export function ownLines(lines: readonly string[], level: HeadingLevel): DocBlock[] {
  const blocks: DocBlock[] = []
  const listed = (ordered: boolean, item: string): void => {
    const last = blocks[blocks.length - 1]
    if (last?.block === 'list' && (last.ordered === true) === ordered) last.items.push(item)
    else blocks.push(ordered ? { block: 'list', items: [item], ordered: true } : { block: 'list', items: [item] })
  }
  for (const written of lines) {
    const line = written.trim()
    const numbered = /^\d+\.\s+(.*)$/.exec(line)
    if (line === '') continue
    if (line.startsWith('- ')) listed(false, line.slice(2).trim())
    else if (numbered) listed(true, numbered[1].replace(OPENING, '$1'))
    else if (/^#+\s/.test(line)) blocks.push({ block: 'heading', level, words: line.replace(/^#+\s+/, '') })
    else blocks.push({ block: 'words', words: line })
  }
  return blocks
}
