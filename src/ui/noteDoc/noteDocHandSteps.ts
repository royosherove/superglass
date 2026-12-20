/*
 * THE HANDS THAT STOOD in the dialog of a sticky note (./NoteDocBody.tsx): every text that the editor has been
 * through, in its order, with the hand of pictures (./noteDocHand.ts) as it stood with that text. A step back
 * or ahead, of the look that is typed into or of the Markdown field, comes to a text of this list and is handed
 * the hand of that text, so that a line that names a picture is drawn with the picture it had.
 *
 * ONE LIST FOR BOTH WAYS OF TYPING, because their steps live apart: those of the look are the dialog's own
 * (./asLooks/noteLooksTyping.ts), those of the field are the browser's, which takes several keys back at once.
 * So a step says only which way it went, and the list finds the nearest text that way.
 *
 * A HAND IS NEVER WRITTEN TO: a picture that comes in makes a new one, and the hands of earlier texts stay as
 * they were. They are let go with the dialog, with what stood ahead once a new text comes, and past
 * `HANDS_KEPT` the oldest first of those that stand between two texts of their own hand: the last text before
 * a picture came in and the first after it stay, so steps back past the texts let go still meet each hand in
 * its turn. A step back or ahead lets go nothing, also where the list holds its text no more. The pictures
 * of the hands have a bound of their own (./noteDocHandLetters.ts).
 */

/** How the editor came to a text: by typing (or any other new change), or by a step back or ahead. */
export type Way = 'new' | 'back' | 'ahead'

/** A text of the note with the hand as it stood with it. */
interface Stood {
  text: string
  hand: readonly string[]
}

/** The texts in their order, which of them the editor shows now, and the hand that the dialog opened with. */
export interface HandSteps {
  stood: Stood[]
  at: number
  began: readonly string[]
}

/**
 * As many texts as the list holds after a new text. More than the steps of the look: in the field every key is
 * a text of its own, and the browser may step back past many of them at once.
 */
export const HANDS_KEPT = 1000

/** The list of a dialog that opens with this text and this hand. */
export const handSteps = (text: string, hand: readonly string[]): HandSteps => ({ stood: [{ text, hand }], at: 0, began: hand })

/** The way that a change of the field says of itself: the two kinds of a browser's history, else a new text. */
export function wayOfInput(event: Event): Way {
  const kind = 'inputType' in event ? event.inputType : undefined
  return kind === 'historyUndo' ? 'back' : kind === 'historyRedo' ? 'ahead' : 'new'
}

/** The nearest text of the list `way` from the one shown that reads the same; -1 where there is none. */
function nearest(steps: HandSteps, text: string, way: Way): number {
  if (way === 'back') return steps.stood.findLastIndex((one, place) => place < steps.at && one.text === text)
  if (way === 'ahead') return steps.stood.findIndex((one, place) => place > steps.at && one.text === text)
  return -1
}

/** The oldest text that stands between two texts of its own hand; the oldest of all where there is none. */
function oldestBetween(stood: readonly Stood[]): number {
  return Math.max(0, stood.findIndex((one, place) => stood[place - 1]?.hand === one.hand && stood[place + 1]?.hand === one.hand))
}

/**
 * The editor shows `text` from now on, come to by `way`: answers the hand that goes with it. A step back or
 * ahead that finds its text is handed the hand of that text; one that finds none keeps `hand` as it is and
 * stands in the list beside the text shown, before it or after it as the step went. A new text keeps `hand`
 * as it is too: what stood ahead of the text shown is let go, and past the bound the oldest text between two of
 * its own hand.
 */
export function handWith(steps: HandSteps, text: string, hand: readonly string[], way: Way): readonly string[] {
  const found = nearest(steps, text, way)
  if (found >= 0) {
    steps.at = found
    return steps.stood[found].hand
  }
  if (way !== 'new') {
    if (way === 'ahead') steps.at += 1
    steps.stood.splice(steps.at, 0, { text, hand })
    return hand
  }
  steps.stood.splice(steps.at + 1)
  steps.stood.push({ text, hand })
  while (steps.stood.length > HANDS_KEPT) steps.stood.splice(oldestBetween(steps.stood), 1)
  steps.at = steps.stood.length - 1
  return hand
}
