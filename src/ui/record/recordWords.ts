/**
 * The words of the corner of Record, and the time. None of them says what Record is. The file reads no other,
 * so that a browser case can read the words where they are written.
 */

/** The name of the tab and of its command (../modes/words.ts), and the word on the button. */
export const RECORD = 'Record'
export const STOP = 'Stop'
export const PLAY = 'Play'
export const DISCARD = 'Discard'
/** Beside Play: the take becomes a film, an MP4 file that the browser downloads. */
export const SAVE = 'Save'
/** On the one button while the film is made: the word of the Export window. */
export const CANCEL = 'Cancel'

/** Beside Cancel: how far the film is, from 0 to 1. */
export function savingSaid(fraction: number): string {
  return `Saving ${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`
}

/** The name of the corner, for a screen reader. */
export const RECORD_CORNER = 'Recording'
/** Beside Stop when the take ended by itself at its longest. */
export const TAKE_FULL = 'Ten minutes: full'
/** At a rest on Play while another drawing is on the stage. */
export const PLAYS_ON_ITS_DRAWING = 'Plays on the drawing it was recorded on'
/** At a rest on Save while another drawing is on the stage, and said where one took the stage after the press. */
export const SAVES_ON_ITS_DRAWING = 'Saves on the drawing it was recorded on'
/** At a rest on Save where the take has no length. */
export const NOTHING_RECORDED = 'Nothing was recorded'
/** Said where the browser has no encoder for the film. */
export const CANNOT_WRITE_MP4 = 'This browser cannot write MP4 video, so the take is not saved.'
/** Said where a drag or an export holds the drawing at the press on Save. */
export const STAGE_IS_HELD = 'The drawing is in use. Try Save again in a moment.'
/** Said where the film was ended before its end and the take is still in hand. */
export const SAVING_STOPPED = 'Saving stopped. Nothing was saved.'
