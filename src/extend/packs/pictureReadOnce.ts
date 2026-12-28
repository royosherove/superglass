import { parseArtwork } from '../../art/parse'
import { PACK_LIMITS } from './manifest'
import { pictureWorded } from './wordedPictures'

/**
 * The two costly readings of a picture's text, for a check of a pack: the check judges each picture and also asks
 * the look of an install how much would be written, and both read the same texts. Within `eachReadOnce` a text is
 * read once and the answer is handed to both, who write nothing in it. Outside of it nothing is kept.
 *
 * What is kept is bounded: words as paths make a small picture large, so a small pack can hold more of them than
 * the memory of a computer. Past the letters of the largest pack that installs, a text is read each time.
 */

type Read<Answer> = (text: string) => Answer

/** What was read of each text, by its reader; null where nothing is kept. */
let before: Map<Read<unknown>, Map<string, unknown>> | null = null

/** How many letters the texts have whose answers are kept, or would be: past `PACK_LIMITS.packBytes` no more are. */
let letters = 0

/** What `work` answers. Whatever it read is let go when it ends. */
export function eachReadOnce<Answer>(work: () => Answer): Answer {
  const around = before
  const lettersAround = letters
  before = new Map()
  letters = 0
  try {
    return work()
  } finally {
    before = around
    letters = lettersAround
  }
}

const once = <Answer>(read: Read<Answer>): Read<Answer> => (text) => {
  if (before === null) return read(text)
  const answers = (before.get(read) ?? before.set(read, new Map()).get(read)!) as Map<string, Answer>
  const found = answers.get(text)
  if (found !== undefined) return found
  const answer = read(text)
  letters += text.length
  if (letters <= PACK_LIMITS.packBytes) answers.set(text, answer)
  return answer
}

/** The picture with its words as paths (`pictureWorded`). */
export const wordedOf = once(pictureWorded)

/** The picture as the artwork format reads it (`parseArtwork`). */
export const artworkOf = once(parseArtwork)
