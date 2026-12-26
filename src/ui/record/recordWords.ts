/**
 * The words of the corner of Record, and the time, and what the Export window says of the video of a
 * recording. None of the corner's says what Record is. The file reads no other, so that a
 * browser case can read the words where they are written.
 */

/** The name of the tab and of its command (../modes/words.ts), and the word on the button. */
export const RECORD = 'Record'
export const STOP = 'Stop'
export const PLAY = 'Play'
/** Beside Stop while a take is looked at and runs: the take stands at its moment. While it stands the button reads Play. */
export const PAUSE = 'Pause'
/** What a rest on a button says while a take is looked at: what its press does, in words that the button does not say. */
export const LOOK_TIPS = { pause: 'Hold this moment', play: 'Run on from here', stop: 'Back to your drawing' }
/** The keys that do the same as those buttons, each named after the words of its tip. */
export const LOOK_KEYS = { pauseOrPlay: 'Space', stop: 'Escape' }
/** The track of a take that is looked at, for a screen reader: its name, and the time it is at of the length of the take. */
export const MOMENT = 'Moment of the recording'
export const momentSaid = (at: string, length: string): string => `${at} of ${length}`
export const DISCARD = 'Discard'
/** Beside Play: the Export window opens on the take, where it becomes a film that the browser downloads. The dots say that a window follows. */
export const SAVE = 'Save…'
/** After Stop, beside Discard, where the take is kept: the take leaves the corner and stays in the folder. */
export const CLOSE = 'Close'
/** On the one button while the film is made: the word of the Export window. */
export const CANCEL = 'Cancel'
/** Over the bar of the Export window while the film is made. */
export const SAVING = 'Saving'
/**
 * Under the size and the ticks of The recording in the Export window: that the video shows the canvas only and
 * that ticks add the pointer and the tools; then, where a tick is not offered, one more sentence that says what
 * was not recorded. Each set of ticks has its words whole; a missing tick is named by every word that it can bear.
 */
export const VIDEO_HOLDS = {
  everyTick: 'The video shows the canvas only. Ticks add the pointer and tools.',
  noPointer: 'The video shows the canvas only. Ticks add the pointer and tools. No Pointer tick here: no pointer movement was recorded.',
  noTools: 'The video shows the canvas only. Ticks add the pointer and tools. No Handles, Grid or View cube tick here: no grid, selection or 3D view was recorded.',
  noLabels: 'The video shows the canvas only. Ticks add the pointer and tools. No Phase name or Commands tick here: no phase or command was recorded.',
  noPointerNoTools: 'The video shows the canvas only. Ticks add the pointer and tools. No Pointer, Handles, Grid or View cube tick here: no pointer movement, grid, selection or 3D view was recorded.',
  noPointerNoLabels: 'The video shows the canvas only. Ticks add the pointer and tools. No Pointer, Phase name or Commands tick here: no pointer movement, phase or command was recorded.',
  noToolsNoLabels: 'The video shows the canvas only. Ticks add the pointer and tools. No Handles, Grid, View cube, Phase name or Commands tick here: no grid, selection, 3D view, phase or command was recorded.',
  noTick: 'The video shows the canvas only. Ticks add the pointer and tools. No ticks here: no pointer movement, grid, selection, 3D view, phase or command was recorded.',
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
/** Said where a drag or an export holds the drawing at the press on Save. */
export const STAGE_IS_HELD = 'The drawing is in use. Try Save again in a moment.'
/** Said where the film was ended before its end and the take is still in hand. */
export const SAVING_STOPPED = 'Saving stopped. Nothing was saved.'

/** The list of the kept recordings, as its command and its row name it. The dots say that a list follows. */
export const RECORDINGS = 'Recordings…'
/** Said after Stop where the folder of recordings answered and the take was not kept. The take is still in hand. */
export const NOT_KEPT = {
  full: `The recordings folder is full, so this recording was not kept. To make room, forget recordings in ${RECORDINGS}`,
  /** The same where forgetting recordings makes no room: what fills the folder is not the app's to forget. */
  fullOfOthers: (folder: string): string => `The folder “${folder}” of the workspace is full of files that are not recordings, so this recording was not kept. Remove them by hand in that folder.`,
  tooLarge: 'This recording is too large to keep. You can still play and save it.',
  cannotWrite: (folder: string): string => `The folder “${folder}” of the workspace cannot be written, so this recording was not kept.`,
  other: 'This recording could not be kept. You can still play and save it.',
}

/** The words of the list of the kept recordings. */
export const TAKE_LIST = {
  /** The name of the list, for a screen reader. */
  name: 'Recordings',
  /** In the place of the name of a drawing that has none. */
  untitled: 'Untitled diagram',
  /** In a row, before Forget: the recording comes back into the corner and plays; it comes back and the Export window opens on it. */
  play: PLAY,
  saveAgain: 'Save again…',
  /** At a rest on Play and Save again of a row while they are greyed: what holds the corner. */
  held: {
    recording: 'Stop recording first',
    playing: 'Stop the replay first',
    saving: 'A recording is being saved',
    'not-kept': 'The recording in the corner is not kept. Save or discard it first',
    reading: 'A recording is being read',
  },
  /** Said where a row was pressed and its recording did not come back: the folder no longer keeps it; it did not hand it out; the reading was ended. */
  gone: 'That recording is no longer in its folder.',
  notOpened: 'That recording could not be read just now, so it was not opened.',
  readEnded: 'Reading that recording was stopped, so it was not opened.',
  /** The last thing to press in a row, and the two answers of its question: the second holds the keyboard. */
  forget: 'Forget',
  forgetIt: 'Forget it',
  keepIt: 'Keep it',
  /** In the place of the rows while nothing is kept. */
  none: 'A recording is kept when you press Stop.',
  /** In the place of the rows where the folder answered and could not be read. */
  notRead: 'The recordings could not be read just now.',
  /** Said where the folder could not remove a recording. */
  notRemoved: 'The recording could not be removed from its folder.',
  /** Under the rows: where the recordings are kept. */
  where: (folder: string): string => `Kept in the folder “${folder}” of the workspace.`,
  /** Under the rows where the folder holds what the app cannot forget: how many, where the folder looked at all of them; no number (0) where it holds more than it looked at. */
  notRecordings: (count: number): string =>
    count === 1 ? '1 file in that folder is not a recording. Remove it by hand in that folder.' : `${count > 1 ? `${count} files` : 'Files'} in that folder are not recordings. Remove them by hand in that folder.`,
}
