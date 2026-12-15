/**
 * The seven things a person says that are the app's own and never reach the agent, in one table. Each counts
 * only when it is the WHOLE of one stretch: "undo." is Undo, "undo the reviewer" is a message for the agent.
 * Never matched as the list of commands matches a typing: that list always has a first row.
 */

export type SpokenAct = 'stop-listening' | 'stop-agent' | 'quiet' | 'send' | 'scratch' | 'undo' | 'redo'

export interface SpokenWord {
  act: SpokenAct
  /** The phrase the page teaches. */
  phrase: string
  /** Taken as the same. */
  also: readonly string[]
  /**
   * Heard while a dialog is open; the others are shown struck and do nothing there. A dialog of the app ends the
   * listening as it comes, so this is asked only under a dialog that told nobody: there it keeps "stop listening"
   * and "stop" working.
   */
  underDialog: boolean
}

export const SPOKEN: readonly SpokenWord[] = [
  { act: 'stop-listening', phrase: 'stop listening', also: ['microphone off'], underDialog: true },
  { act: 'stop-agent', phrase: 'stop', also: ['stop the agent'], underDialog: true },
  { act: 'quiet', phrase: 'quiet', also: [], underDialog: true },
  { act: 'send', phrase: 'send it', also: [], underDialog: false },
  { act: 'scratch', phrase: 'scratch that', also: [], underDialog: false },
  { act: 'undo', phrase: 'undo', also: ['undo that'], underDialog: false },
  { act: 'redo', phrase: 'redo', also: ['redo that'], underDialog: false },
]

/** The marks a recogniser adds at a word's end ("Undo." "Stop!" "Scratch that…"). */
const END_MARKS = /[.,!?;:…]+$/

/**
 * The app's own word that these words are, whole, or null. `words` are the words of one stretch as the app
 * compares a text (in lower case, cut at their spaces: `typedWords(fold(heard))` of src/commands/fuzzy.ts,
 * which this folder may not import).
 */
export function spokenWord(words: readonly string[]): SpokenWord | null {
  const said = words
    .map((word) => word.replace(END_MARKS, ''))
    .filter(Boolean)
    .join(' ')
  return SPOKEN.find((word) => word.phrase === said || word.also.includes(said)) ?? null
}
