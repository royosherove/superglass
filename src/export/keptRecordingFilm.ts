import type { KeptRefusal } from '../record/takesKept'
import type { VideoFormat } from './video'

/**
 * The film of a kept recording, for a page that makes files for a server (server/render.ts): the page reads the
 * recording from the server as the app that it is, by the door that hands one out, holds it to the drawing on
 * its stage and makes the film as Save of a person makes it where nothing is ticked: in the size as recorded,
 * with no pointer and no tools of the canvas. Nothing of the drawing, of its steps of Undo or of the view is
 * written here: the film has the stage on the loan of the player of recordings, which gives it back.
 *
 * Whoever asks is an agent with no window to look at, so where no film comes this rejects with a whole
 * sentence: the one that the reader of recordings or the film itself says, and one of its own where the page
 * holds only the kind of a refusal.
 *
 * What plays and what encodes is asked for when a film is made, not when this file is read.
 */

/** The status with which the door that hands a recording out says that it hands out as many as it can just now. */
const DOOR_IS_BUSY = 409

/** Said of a recording that was made on another drawing than the one on the stage: a head keeps the name of its drawing and no id. */
export const OF_ANOTHER_DRAWING =
  'This recording was made on another drawing of the same name, with which this drawing shares its list of kept recordings: name another recording of that list as the take.'

/** What is said where the door handed no recording out, by the kind and the status that the page knows of its answer. */
function notHandedOut({ why, status }: KeptRefusal): string {
  if (why === 'no-take') return 'The recording is no longer kept, so no film was made of it.'
  if (status === DOOR_IS_BUSY) return 'The server hands out other recordings just now, so no film was made: ask again in a moment.'
  return `The server did not hand the recording to the page that films it${status > 0 ? ` (status ${status})` : ''}, so no film was made.`
}

/**
 * Makes the film of the kept recording that the server named `take`, in this kind of file. Rejects with a
 * sentence where the door hands the recording out to nobody, where its bytes are no recording, where it was made
 * on another drawing than the one on the stage, and where the film itself says why there is none (a recording
 * that is too long for the kind, a kind that this browser cannot write, a stage that is held).
 */
export async function filmOfKeptRecording(take: string, kind: VideoFormat): Promise<Blob> {
  const [{ readKept, READING_MOST_MS }, { onItsDrawing }, { filmTake }] = await Promise.all([import('../record/takesKept'), import('../record/player'), import('./recording')])
  const read = await readKept(take)
  if (read === null) throw new Error(`The recording was not read within ${READING_MOST_MS / 1000} seconds, so no film was made.`)
  if ('why' in read) throw new Error(notHandedOut(read))
  if ('said' in read) throw new Error(read.said)
  if (!onItsDrawing(read.take)) throw new Error(OF_ANOTHER_DRAWING)
  return filmTake(read.take, { kind })
}
