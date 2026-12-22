import { encode, refusedForItsPixels } from '../../commands/images'
import { pictureOf } from '../../model/explanationRead'

/**
 * A file a person chose or pasted, as a picture an explanation keeps; or why it is none: it could not be read; it
 * is too large for an explanation even as the door wrote it (its bytes); or it is too heavy for the door to draw
 * at all (its pixels), which no other way of saving it mends.
 */
export type Arrived = { picture: string } | { trouble: 'unreadable' | 'too large' | 'too heavy' }

/**
 * Brings a picture in through the app's ONE door for pictures (`encode`: drawn on a canvas and written again as
 * PNG or JPEG, 1,600 px at the most, so an SVG comes in as its drawing and a GIF stands still), and holds what
 * comes out to an explanation's own rule (`pictureOf`). It never throws.
 */
export async function pictureFromFile(file: Blob): Promise<Arrived> {
  try {
    const picture = pictureOf((await encode(file)).dataUrl)
    return picture === null ? { trouble: 'too large' } : { picture }
  } catch (error) {
    // A picture the door did not draw for its pixels was read: it is told apart from one over an explanation's own bound, whose advice would not help it.
    return { trouble: refusedForItsPixels(error) ? 'too heavy' : 'unreadable' }
  }
}

/** A line that is an address and nothing else: what a browser lays beside a picture that was copied in it. */
const ADDRESS_ALONE = /^(https?|blob|data|file):\S+$/i

/**
 * THE ONE RULE OF WHICH WORDS OF A PASTE OR OF A DROP ARE THE PERSON'S OWN: true where a line of its words neither
 * names one of `files` (a file that was copied or dragged carries its own name or path as its words) nor is an
 * address alone.
 */
function hasOwnWords(data: DataTransfer, files: readonly File[]): boolean {
  const lines = data.getData('text/plain').split('\n').map((line) => line.trim()).filter((line) => line !== '')
  const namesAFile = (line: string): boolean => files.some((file) => file.name !== '' && line.endsWith(file.name))
  return lines.some((line) => !namesAFile(line) && !ADDRESS_ALONE.test(line))
}

/**
 * The pictures among the files that a paste carries: a screenshot that was copied, a picture copied in another
 * program. NONE where the paste carries words of its own as well: a spreadsheet and a slide program put a picture
 * of the copied cells or text beside the words, and the words are what was copied; the field takes them. A file
 * that was copied carries its own name or path as its words, and a picture copied in a browser its address:
 * those are no words of the person's.
 */
export function pastedPictures(data: DataTransfer): File[] {
  const pictures = [...data.files].filter((file) => file.type.startsWith('image/'))
  return hasOwnWords(data, pictures) ? [] : pictures
}

/**
 * What a drop of files brings: EVERY file that it carries, a picture or not (the place that they are let go on
 * says which of them it takes), and whether words of the person's own came with them. The rule of a paste is
 * asked with all of the files, so the path that a file manager lays beside a file of any kind is no word of
 * the person's. A drag that carries no list of files brings none.
 */
export function droppedWithWords(data: DataTransfer): { files: File[]; ownWords: boolean } {
  const files = [...(data.files ?? [])]
  return { files, ownWords: hasOwnWords(data, files) }
}

/**
 * What a paste brings into a box that takes pictures AND words (the agent's message box): its pictures (the
 * files that say they are one, and the files that say no type: the door tells what those are), its files of
 * another type, and whether words of the person's own came with them. The files are read from `files` and, where
 * that holds none, from `items`, as some browsers hand a copied picture over.
 */
export function pastedWithWords(data: DataTransfer): { pictures: File[]; others: File[]; ownWords: boolean } {
  const direct = [...data.files]
  const files = direct.length > 0 ? direct : [...(data.items ?? [])].flatMap((item) => (item.kind === 'file' ? (item.getAsFile() ?? []) : []))
  const mayBePicture = (file: File): boolean => file.type === '' || file.type.startsWith('image/')
  return { pictures: files.filter(mayBePicture), others: files.filter((file) => !mayBePicture(file)), ownWords: hasOwnWords(data, files) }
}
