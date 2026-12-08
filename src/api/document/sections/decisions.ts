import { aboutReader, decisionsOf } from '../../../model/decisions'
import { CONSIDERED_HEAD, decisionsText, inText, recordParts } from '../../../model/decisionsText'
import type { ArchDocument } from '../../../model/types'
import type { Telling } from '../telling'
import type { DocBlock, HeadingLevel } from '../types'

/**
 * A sentence, or a part of a record, as ONE block of words with its line breaks; no block where there is none.
 * Markdown parts two paragraphs at an empty line, so an empty line of a part is handed on as a line of one
 * blank: the part is one paragraph in every format, and no line of it begins a paragraph of its own.
 */
const words = (said: string | undefined): DocBlock[] => (said ? [{ block: 'words', words: said.replace(/\n(?=\n)/g, '\n ') }] : [])

/**
 * Each record in full, BY ITS PARTS: its head line as a heading at `level`, then each part as one block of
 * words and the options as one list. The words of a part are a stranger's (an agent may have sent them): no
 * line of them is read for a mark here, so none is a heading, a list item or a numbered item of its own, and
 * none stands where a record's head stands. The format that writes a block escapes what would begin one.
 */
export function decisionsInFull(doc: ArchDocument, level: HeadingLevel): DocBlock[] {
  const read = aboutReader(doc)
  return decisionsOf(doc).flatMap((record): DocBlock[] => {
    const { head, about, why, considered, follows, signed } = recordParts(doc, record, record.about.map(read), inText)
    const options: DocBlock[] = considered ? [...words(CONSIDERED_HEAD), { block: 'list', items: considered }] : []
    return [{ block: 'heading', level, words: head }, ...words(about), ...words(why), ...options, ...words(follows), ...words(signed)]
  })
}

/**
 * Section 8, the decisions: the register (the counts, then a line a record), then each record in full under a
 * heading of its own (a reader is told why each decision stands twice). Left out where none is recorded.
 */
export function decisionsSection({ doc }: Telling): DocBlock[] {
  const register = decisionsText(doc, { whole: false })
  if (register.length === 0) return []
  return [{ block: 'heading', level: 2, words: 'Decisions' }, ...register.flatMap((line) => words(line)), { block: 'heading', level: 3, words: 'Each decision in full' }, ...decisionsInFull(doc, 4)]
}
