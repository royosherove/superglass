import { LISTS, tell } from '../drop/tell'
import type { Lists } from '../drop/tell'
import { drawio } from '../import/drawio/format'

/**
 * THE DRAWING THAT A PICTURE CARRIES, AS A FILE FOR THE READER OF draw.io FILES. draw.io may save a drawing as an
 * SVG picture that carries the whole draw.io file (src/drawio/inPicture.ts). Handed such a picture, this answers
 * that file, or nothing: the picture is larger than is asked, no drawing is taken out of it, or what comes out
 * is no draw.io file to the teller of files. It says nothing and opens nothing: where it answers nothing, the
 * picture is the picture it was.
 *
 * ONE LEVEL: what comes out is told and handed on, and is never asked for a drawing again. The size is asked
 * before the picture is read, and it is read once. What is answered is a copy as long as the drawing, so that
 * neither the picture nor the buffer the drawing was taken out into is held once this has answered. The taking
 * out comes with the reader of draw.io files, which is loaded when the first such file or picture comes.
 */

/** The ending of a file's name: from its last full stop on, as the reader of draw.io files cuts one. */
const LAST_ENDING = /\.[^.]*$/

/**
 * The name under which the reader is handed the drawing: the picture's without its ending, with the ending of a
 * draw.io file where none stands before that. The reader names the diagram as its file without one ending, so the
 * diagram is named as the picture without either.
 */
export function drawingNameOf(pictureName: string): string {
  const bare = pictureName.replace(LAST_ENDING, '')
  const lower = bare.toLowerCase()
  return drawio.endings.some((ending) => lower.endsWith(ending)) ? bare : `${bare}${drawio.endings[0]}`
}

/**
 * The draw.io file that an SVG picture carries, of which the teller said `svg-drawio`; null where there is none
 * to open. Never rejects: a picture that cannot be read, or a reader that cannot be loaded, has none.
 */
export async function drawingFileOf(picture: File, lists: Lists = LISTS): Promise<File | null> {
  try {
    const { drawingOf, DRAWIO_LIMITS } = await import('../drawio')
    if (picture.size > DRAWIO_LIMITS.pictureBytes) return null
    const taken = drawingOf(new Uint8Array(await picture.arrayBuffer()))
    if ('refused' in taken) return null
    // The taking out hands on any value: only the teller says whether it is a draw.io file. No name is handed, so the bytes alone tell.
    if (tell(taken.bytes, taken.bytes.length, '', lists) !== drawio.word) return null
    // What was taken out is a view of a buffer as long as the value: the file is made of a copy as long as the drawing.
    return new File([taken.bytes.slice()], drawingNameOf(picture.name))
  } catch {
    return null
  }
}
