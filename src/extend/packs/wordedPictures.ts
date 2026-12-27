import { laidSentence, SENT_TEXT_SAYS, walkWordsOfFile, wordsAsPaths } from '../../api/sentArtwork'
import type { WordsLaid } from './packIconSet'

/**
 * The words in the picture of a shape (`shapes/<id>.svg`) or of a picture to place (`icons/<name>.svg`) of a pack.
 *
 * The artwork format keeps no text, and the page leaves the words of a pack's picture out. So the words of the
 * `<text>` elements of such a picture are laid out as paths of their letters where its text is opened without a
 * browser: by an install before it writes the picture, and by the server before it hands the picture of a pack
 * that stands. The walk that lays the words of a picture that is sent to a drawing is asked
 * (`src/api/sentArtwork.ts`), within its bounds, as the reader of a pack's icon set asks it (./packIconSet.ts).
 *
 * A picture is kept with all its words or as it came: where one word cannot be kept whole, the answer is the
 * fixed sentence of the walk and nothing of the element. A word inside a group that says anything is not kept:
 * the walk lays it as if it stood alone and says so, and what a group says of place, size or colour is not read.
 *
 * Pure: it reads no file and no store. Whoever read the picture hands its text.
 */

/** A picture after the reading of its words. */
export type PictureWorded =
  /** It goes on as it came, the very same text: it holds no `<text>` element, or is not walked. */
  | { words: 'none'; text: string }
  /** Every word is a path now: the picture with its paths, and how many `<text>` elements, paths and letters were laid. */
  | { words: 'laid'; text: string; laid: WordsLaid }
  /** A word cannot be kept whole: the first fixed sentence of the walk about it, or the one of a word inside a group. */
  | { words: 'notKept'; says: string }

/** Of a word inside a group: the sentence of the walk says that it was laid, and a picture of a pack keeps no such word. */
export const IN_A_GROUP = 'A <text> element was left out: it stands inside a <g>.'

/** A document type, up to where it ends or opens declarations of its own. */
const DOCUMENT_TYPE = /<!doctype[^>[]*(\[?)/gi

/**
 * Whether a picture holds what a parser reads and the walk of the words does not: a CDATA section, or a
 * document type with declarations of its own. The page leaves the words of such a dropped file out too.
 */
function saysMoreThanTags(text: string): boolean {
  if (text.includes('<![CDATA[')) return true
  for (const type of text.matchAll(DOCUMENT_TYPE)) if (type[1]) return true
  return false
}

/**
 * The picture with its words as paths, as it came, or why it is not kept whole. The picture is walked once;
 * where a word says no raise, the walk that gives it its height above the parts before it is asked for the text.
 */
export function pictureWorded(text: string): PictureWorded {
  if (saysMoreThanTags(text)) return { words: 'none', text }
  const walked = walkWordsOfFile(text)
  const [says] = walked.notes[0] ?? []
  if (says !== undefined) return { words: 'notKept', says: says === SENT_TEXT_SAYS.group ? IN_A_GROUP : says }
  if (walked.laid.texts === 0) return { words: 'none', text }
  return { words: 'laid', text: walked.unraised.length > 0 ? wordsAsPaths(text).text : walked.text, laid: walked.laid }
}

/** The words that were laid of the pictures before and of one more. */
export const wordsOfBoth = (before: WordsLaid | undefined, more: WordsLaid): WordsLaid =>
  before ? { texts: before.texts + more.texts, paths: before.paths + more.paths, letters: before.letters + more.letters } : more

/** What became of the words of the pictures of a pack, in the sentence of the walk. */
export const laidSaid = ({ texts, paths, letters }: WordsLaid): string => laidSentence(texts, paths, letters)
