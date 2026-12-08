import { phaseOnTitle } from '../asOf'
import { dayWords } from '../words'
import type { Telling } from '../telling'
import type { DocBlock } from '../types'

/** "Prepared for Northwind by R. Example.", with only what was typed; '' where neither was. */
function preparedLine(forWhom: string | undefined, by: string | undefined): string {
  const parts = [forWhom ? `for ${forWhom}` : '', by ? `by ${by}` : ''].filter((part) => part !== '')
  return parts.length === 0 ? '' : ` Prepared ${parts.join(' ')}.`
}

/** Section 1, the title: the drawing's name, "Design document", the day, who it is for and by where typed, and which phase it is of. */
export function titleSection({ doc, made, cover, phases }: Telling): DocBlock[] {
  return [
    { block: 'heading', level: 1, words: doc.name },
    { block: 'words', words: `Design document, ${dayWords(made)}.${preparedLine(cover.for, cover.by)}${phaseOnTitle(phases)}` },
  ]
}
