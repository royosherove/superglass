import { getCommand, keyWord, shortcutLabel } from '../../commands/registry'
import { bringsItBack, dragsAtRest, MENU, NAME_LIST, SHAPE, SHEET_NAMES, THE_CHAT, THE_NAME, TYPE_ADDS_A_SHAPE, WHAT_IT_DOES, WHAT_IT_IS } from '../../factory/words/leanLines'
import { reworded, rewordedFoot } from '../../factory/words/reworded'
import type { HandedWords } from '../../factory/words/reworded'
import type { Gestures } from '../../pointer/gestures'
import { gestureName, inSentence } from '../../pointer/words'
import { useUI } from '../../store/uiStore'
import { layerChangeInOneSentence } from '../chrome/hints'
import type { KeyNames } from '../chrome/hints'
import { layRewording, nameLeadsHere, placeNow } from '../chrome/leanPlace'
import { pressedOnLine, toolLineStands } from '../chrome/leanStands'
import { PART_TITLE } from '../inspector/partNames'
import { letterStartsAName } from './letterStarts'
import { pressedWords } from './pressed'

/*
 * The one way from the simple UI's (UI-v2's) lines to the table of rewordings (src/factory/words/reworded.ts):
 * every sentence of the classic UI that a line shows passes through here, handed the words of the simple UI's
 * own parts as they stand this moment. A sentence that is read outside the lines comes by the door this file
 * lays as the folder starts (`saidInUse` of ../chrome/leanPlace.ts).
 */

/** "Reopen previous diagram" (src/commands/defs/file.ts): its key brings back the drawing that last left the stage. */
const REOPEN_PREVIOUS = 'file.reopenPrevious'
/** "Hand tool" (src/commands/defs/tools.ts): a sentence names the tool by this command's title. */
const HAND_TOOL = 'tool.hand'

/** The word of the tool line that opens what is pressed does in a run, where the line holds one: over a shape what it does, over connectors what they are. */
function runWordOnLine(): string {
  const words = pressedWords(placeNow(), useUI.getState().selection)
  return words.includes('does') ? WHAT_IT_DOES : words.includes('is') ? WHAT_IT_IS : ''
}

function handed(): HandedWords {
  const key = shortcutLabel(REOPEN_PREVIOUS)
  // Where no tool line stands neither word is handed in: after a line's fault the rail is back at the left, the way to the shapes, and lights the Hand; with the interface hidden neither that line nor the rail is drawn.
  const byToolLine = toolLineStands()
  return {
    menu: MENU,
    name: THE_NAME,
    recent: NAME_LIST.recent,
    back: key ? bringsItBack(key) : '',
    chat: THE_CHAT,
    properties: SHEET_NAMES.properties,
    shape: byToolLine ? SHAPE : '',
    hand: byToolLine ? (getCommand(HAND_TOOL)?.title ?? '') : '',
    // Where names lead the key opens the name of the one pressed thing; everywhere else its options, and the classic sentence is the true one.
    enter: nameLeadsHere() ? keyWord('Enter') : '',
    // Where the tool line holds the word that opens what the pressed thing does in a run, the foot line does not say that deed's key under it.
    does: runWordOnLine(),
    // Where the line holds the tools of what is pressed, a sentence names its look by the title of that part, the word that stands on the line; where the line holds none, the classic sentence is the true one.
    look: pressedOnLine() ? PART_TITLE.colours : '',
    // Where a typed letter starts the name of a shape and the tool line stands, whose list a letter opens, typing is taught and no key.
    typing: byToolLine && letterStartsAName() ? TYPE_ADDS_A_SHAPE : '',
  }
}

/** A sentence of the classic UI as the simple UI says it. */
export const inSimpleWords = (sentence: string): string => reworded(sentence, handed())

/** The same of the foot line's sentence, and of what its facts say at a rest of the pointer. */
export const footInSimpleWords = (sentence: string): string => rewordedFoot(sentence, handed())

/**
 * The foot line's sentence of the two drags, by a person's own arrangement of the pointer and the pointer's own
 * names of its gestures; `mod` is the word of the key that is Cmd on a Mac and Ctrl elsewhere. It is the simple
 * UI's own sentence and names no part of the classic UI: it does not pass through the table.
 */
export const dragsInSimpleWords = (gestures: Gestures, mod: string): string => dragsAtRest(gestureName(gestures.box, mod), inSentence(gestures.pan, mod))

/**
 * The foot line's one sentence of a selection that can change its layer, at rest in the 3D view: the classic
 * UI's `hint` for that state says two, and the foot, which is short of room at 1,280 px, says the one that
 * `layerChangeInOneSentence` hands, in the simple UI's words. Null for every other hint: the foot says it as the
 * table answers it.
 */
export function layerChangeInSimpleWords(hint: string, keys: KeyNames): string | null {
  const short = layerChangeInOneSentence(hint, keys)
  return short === null ? null : footInSimpleWords(short)
}

/** Started once, as the folder's file loads: from here on a sentence that is read outside the two lines is said in the simple UI's words while the simple UI is in use. */
export function startSimpleWords(): void {
  layRewording(inSimpleWords)
}
