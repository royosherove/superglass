import type { KeptRefusal } from '../record/takesKept'
import type { TakeFilmChoice } from './recording'
import type { VideoFormat } from './video'

/**
 * The film of a kept recording, for a page that makes files for a server (server/render.ts): the page reads the
 * recording from the server as the app that it is, by the door that hands one out, holds it to the drawing on
 * its stage and makes the film as Save of a person makes it: in the size as recorded, and where nothing is
 * asked with what the pointer brought up, and with no pointer, no tools of the canvas and no labels. A server that
 * was asked ticks hands on the whole list of those that are on (`FILM_TICKS`), and is answered with the film which
 * of them the recording does not hold. Nothing of the drawing, of its steps of Undo or of the view is written here:
 * the film has the stage on the loan of the player of recordings, which gives it back.
 *
 * Whoever asks is an agent with no window to look at, so where no film comes this rejects with a whole
 * sentence: the one that the reader of recordings or the film itself says, and one of its own where the page
 * holds only the kind of a refusal.
 *
 * What plays and what encodes is asked for when a film is made, not when this file is read.
 */

/**
 * The ticks of "The recording" in the Export window that the film of a kept recording takes, by the names that
 * the window hands the film. A page that makes files for a server says by this list which ticks its build takes.
 */
export const FILM_TICKS = ['hover', 'pointer', 'canvasTools', 'labels'] as const satisfies readonly (keyof TakeFilmChoice)[]
export type FilmTick = (typeof FILM_TICKS)[number]

/** The film of a kept recording that was asked ticks, with the asked ticks that the recording does not hold: the film shows none of those. */
export interface TickedFilm {
  readonly film: Blob
  readonly notRecorded: readonly FilmTick[]
}

/** The status with which the door that hands a recording out says that it hands out as many as it can just now. */
const DOOR_IS_BUSY = 409

/** Said of a recording that was made on another drawing than the one on the stage, whatever name that drawing bears. */
export const OF_ANOTHER_DRAWING = 'This recording was made on another drawing, so no film was made of it: name another recording of the list of kept recordings as the take.'

/** A refusal that bears its kind: the status by which a server answers it to whoever asked for the film. */
const refusedAs = (status: number, sentence: string): Error => Object.assign(new Error(sentence), { status })

/**
 * The refusal where the door handed no recording out, by the kind and the status that the page knows of its
 * answer. One that the page knows no kind of bears none.
 */
function notHandedOut({ why, status }: KeptRefusal): Error {
  if (why === 'no-take') return refusedAs(404, 'The recording is no longer kept, so no film was made of it.')
  if (status === DOOR_IS_BUSY) return refusedAs(DOOR_IS_BUSY, 'The server hands out other recordings just now, so no film was made: ask again in a moment.')
  return new Error(`The server did not hand the recording to the page that films it${status > 0 ? ` (status ${status})` : ''}, so no film was made.`)
}

/**
 * Makes the film of the kept recording that the server named `take`, in this kind of file. Rejects with a
 * sentence where the door hands the recording out to nobody, where its bytes are no recording, where it was made
 * on another drawing than the one on the stage, and where the film itself says why there is none (a recording
 * that is too long for the kind, a kind that this browser cannot write, a stage that is held). A refusal of
 * its own bears its kind as `status`: 404 for a recording that is no longer kept, 409 for a door that is busy,
 * 504 for one that was not read in time, 400 for bytes that are no recording and for one of another drawing.
 *
 * With `ticks`, every tick that is on, the film shows each that the recording holds and no other, so a list of
 * none asks the canvas alone; the answer names those that the recording does not hold beside the film. Without,
 * the film shows what the pointer brought up, as the window that saves one has it at first, and the answer is the film.
 */
export function filmOfKeptRecording(take: string, kind: VideoFormat): Promise<Blob>
export function filmOfKeptRecording(take: string, kind: VideoFormat, ticks: readonly FilmTick[]): Promise<TickedFilm>
export async function filmOfKeptRecording(take: string, kind: VideoFormat, ticks?: readonly FilmTick[]): Promise<Blob | TickedFilm> {
  const [{ readKept, READING_MOST_MS }, { onItsDrawing }, { filmTake }] = await Promise.all([import('../record/takesKept'), import('../record/player'), import('./recording')])
  const read = await readKept(take)
  if (read === null) throw refusedAs(504, `The recording was not read within ${READING_MOST_MS / 1000} seconds, so no film was made.`)
  if ('why' in read) throw notHandedOut(read)
  if ('said' in read) throw refusedAs(400, read.said)
  if (!onItsDrawing(read.take)) throw refusedAs(400, OF_ANOTHER_DRAWING)
  if (ticks === undefined) return filmTake(read.take, { kind, hover: true })
  const { TAKE_CAN_SHOW } = await import('./dialog/takeTicks')
  const on = FILM_TICKS.filter((tick) => ticks.includes(tick))
  const film = await filmTake(read.take, { kind, ...Object.fromEntries(on.map((tick) => [tick, true])) })
  return { film, notRecorded: on.filter((tick) => !TAKE_CAN_SHOW[tick](read.take)) }
}
