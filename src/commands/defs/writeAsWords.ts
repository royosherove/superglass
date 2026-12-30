/** The words of the commands that write a drawing in another notation (./writeAs.ts): each stands here once, where a browser case reads it too. */

/** The words of the operation `setNotation` that a person has a command for: the services of AWS come back by "none". */
export type WrittenAs = 'c4' | 'threat' | 'plain' | 'none'

interface WriteAsWords {
  title: string
  hint: string
  /** What the list of commands finds the row by, beside its title. */
  keywords: string
}

export const WRITE_AS: Readonly<Record<WrittenAs, WriteAsWords>> = {
  c4: { title: 'Write as a C4 model', hint: 'The same drawing with the shapes of C4', keywords: 'notation' },
  threat: { title: 'Write as a threat model', hint: 'The same drawing with the shapes of a threat model', keywords: 'notation' },
  plain: { title: 'Write in plain shapes', hint: 'The same drawing with plain shapes', keywords: 'notation' },
  none: { title: 'Write as it was before', hint: 'The same drawing with the shapes it had', keywords: 'notation' },
}

export const writeAsCommand = (to: WrittenAs): string => `notation.${to}`

/** Why a row is greyed. */
export const NOTHING_TO_WRITE = { noShapes: 'The drawing has no shapes yet', noTurned: 'No shape was written in another notation' }

/** What is said where the operation refuses: the two things that may stand in the way of a turn. */
export const WRITE_REFUSED = 'Nothing changed: a shape connected to itself would become a zone, or the file would grow too large.'

/** How many shapes changed, and how many stay as they are because the notation has no shape for them. */
export interface WrittenCounts {
  turned: number
  stay: number
}

const shapes = (count: number): string => `${count} ${count === 1 ? 'shape' : 'shapes'}`

/** What is said once the drawing is written so; `undo`: the key of Undo as this machine writes it, in brackets. */
export function writtenSaid(to: WrittenAs, { turned, stay }: WrittenCounts, undo: string): string {
  if (turned === 0) return stay === 0 ? 'The drawing is written so already.' : `No shape changed: ${shapes(stay)} ${stay === 1 ? 'has' : 'have'} no counterpart.`
  const stays = stay === 0 ? '' : ` ${stay} ${stay === 1 ? 'stays as it is' : 'stay as they are'}.`
  if (to === 'none') return `${shapes(turned)} ${turned === 1 ? 'is what it was' : 'are what they were'} again.${stays}`
  return `${shapes(turned)} changed.${stays} Undo${undo} brings the drawing back.`
}
