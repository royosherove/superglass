import { EXPLAIN_LIMITS, pictureOf } from './explanationRead'
import { count } from './countWritten'

/*
 * The pictures of a sticky note that reads as Markdown: the list `pictures` of the note, which a line of its
 * label names by number ("picture 2" is the second of the list). The one place that answers for the list: what
 * a file or a copy may bring of it, and what is said of what it may not. Which of its pictures a label names
 * is asked of ./noteDocBlocks.ts, which reads the label. A file of its own: the reader of a file loads it, and
 * it loads no reader of marks.
 */

/** A picture that is gone. It keeps its place in the list, so that no line comes to name another picture. */
export const PICTURE_GONE = ''

/** What the line of a new picture says that it shows, until somebody writes that. */
export const PICTURE_SHOWS = 'what it shows'

/** How many pictures of a list are there: none for a shape without a list, and a picture that is gone is none. */
export const picturesThere = (pictures: readonly string[] | undefined): number => (pictures ?? []).filter((picture) => picture !== PICTURE_GONE).length

/** What takes the room of a picture among all pictures of one drawing, and how much room there is in all. */
export interface PictureRoom {
  /** True where this picture still has room, which it then takes. */
  fits: (picture: string) => boolean
  /** The characters that the pictures of a drawing may take together. */
  characters: number
}

/** Said where a list holds more pictures than a note keeps. */
export const picturesOfNoteAtMost = (): string => `a note keeps ${EXPLAIN_LIMITS.pictures} pictures at most: the rest were left out.`

/** Said of an entry that is no picture a note may hold. */
export const notAPictureOfNote = (n: number): string =>
  `picture ${n} is not an embedded PNG, JPEG, GIF or WebP of ${count(EXPLAIN_LIMITS.picture)} characters at the most: kept as a picture that is gone.`

/** Said of a picture that the drawing has no room left for. */
export const noRoomForPicture = (n: number, characters: number): string =>
  `picture ${n} is past the ${count(characters)} characters that the pictures of a drawing may take together: kept as a picture that is gone.`

/** Said where copies of sticky notes, or the explanations that came with a paste, were laid without some of their pictures, for which the drawing has no room left. */
export const picturesLeftOutOfCopies = (n: number, characters: number, of: 'notes' | 'explanations' = 'notes'): string =>
  `${n === 1 ? '1 picture' : `${count(n)} pictures`} of the copied ${of} ${n === 1 ? 'was' : 'were'} left out: a drawing holds ${count(characters)} characters of pictures at the most.`

/** A list of pictures as a note keeps it, and one sentence for each thing that was left out or kept another way. */
export interface ReadNotePictures {
  pictures: string[]
  notes: string[]
}

/**
 * Reads the list of pictures of a note from a stranger's list. It never throws. As many entries as a note
 * keeps; each is a picture by the one rule of an embedded picture (`pictureOf`: one of four kinds told by its
 * first bytes, never SVG, never an address) that has room in the drawing, or a picture that is gone. An entry
 * that is refused stays in its place as a picture that is gone: the number of every later picture stays its own.
 * `room` left out: every picture has room, as where a copy is laid into a drawing that is open.
 */
export function readNotePictures(written: readonly unknown[], room?: PictureRoom): ReadNotePictures {
  const pictures: string[] = []
  const notes: string[] = []
  const kept = Math.min(written.length, EXPLAIN_LIMITS.pictures)
  for (let i = 0; i < kept; i++) {
    const entry = written[i]
    const picture = entry === PICTURE_GONE ? PICTURE_GONE : pictureOf(entry)
    if (picture === null) notes.push(notAPictureOfNote(i + 1))
    else if (picture !== PICTURE_GONE && room && !room.fits(picture)) notes.push(noRoomForPicture(i + 1, room.characters))
    else {
      pictures.push(picture)
      continue
    }
    pictures.push(PICTURE_GONE)
  }
  if (written.length > kept) notes.push(picturesOfNoteAtMost())
  return { pictures, notes }
}
