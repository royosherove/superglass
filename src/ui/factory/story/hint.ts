import { useSyncExternalStore } from 'react'
import { keyWord, shortcutLabel } from '../../../commands/registry'
import { factoryGraph, openScenario, useRun } from '../../../factory'
import { PLAY_KEY } from '../../../factory/words/playKey'
import { leanInUse } from '../../../store/shellChoice'
import { useUI } from '../../../store/uiStore'
import { nextStepNow } from './nextStepNow'
import { questionNow, WHERE_TO } from './question'
import type { Question } from './question'
import { useStory, watchStores } from './store'

/**
 * The hint of the status bar while Story is open (9.10): recording, telling a story, or, for a scenario with
 * no steps, what the chord of `story.addStep` does now. What a press does is asked of `nextStep`, so the line
 * never promises a step that the press does not add: where several ways lead on it says that the chord asks,
 * and after a press that asked it is the question itself, with the way that the key takes in the rows; where
 * the simple UI's foot line has no room for all of that, the way the key takes is kept whole and the list of
 * ways is left to the stage card and the rows. While recording a story that has neither a step nor a start yet,
 * the first click says where the work starts. While a story plays by itself the simple UI's line says that the
 * key of "Play" pauses it. Null when Story is not the open view and when there is nothing to
 * step through.
 */

/** The key that chooses a row, by its word on the keyboard in front of the person. */
const ENTER = keyWord('Enter')

/** What the chord that adds a step does for a scenario with no steps; '' where it adds one and has no key to name. */
function firstPress(): string {
  const { press, line } = nextStepNow()
  if (press.does === 'nothing') return ` ${line}`
  const chord = shortcutLabel('story.addStep')
  if (chord === undefined) return ''
  return press.does === 'choose' ? ` ${chord} asks where the work goes: ${press.among}.` : ` ${chord} adds the first step.`
}

/** The status bar's line that draws the hint, in both of the window's interfaces (../../StatusBar.tsx, ../../lean/FootLine.tsx). */
const LINE = '.chrome-status__hint'

/** What measures a sentence in the line's own font: made when first asked for. */
let pen: CanvasRenderingContext2D | null = null

/**
 * Whether the simple UI's foot line, as it is laid out now, has room for a sentence whole: the sentence in the
 * line's own font against the room the line gives its sentence, with a pixel to spare. True wherever that is
 * not this rule's to ask: the classic UI, whose bar makes room for its sentence by its own rule (its switch
 * gives way, ../../chrome/pairFit.ts; the simple UI's switch is the way back and never does), a page with no
 * line, and one with nothing to measure by.
 */
function footHasRoomFor(sentence: string): boolean {
  if (!leanInUse()) return true
  const line = document.querySelector<HTMLElement>(LINE)
  if (line === null || line.clientWidth === 0) return true
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return true
  const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(line)
  pen.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`
  return Math.ceil(pen.measureText(sentence).width) < line.clientWidth
}

/**
 * The question as the status bar asks it: what to choose among, then the way the key takes. Where the line has
 * no room for both, the list of ways goes first: the stage card and the tab's rows list them.
 */
function asks({ among, takes }: Question): string {
  const key = `${ENTER} takes ${takes.name}.`
  const whole = `${WHERE_TO}: ${among}. ${key}`
  return footHasRoomFor(whole) ? whole : `${WHERE_TO}. ${key}`
}

export function storyHint(): string | null {
  const { appMode, factoryView } = useUI.getState()
  if (appMode !== 'factory' || factoryView !== 'story') return null
  const scenario = openScenario()
  if (useStory.getState().recording) {
    const begun = scenario.steps.length > 0 || scenario.starts.length > 0
    return begun ? 'Recording. Click the shape the work goes to next.' : 'Recording. Click the shape the work starts at.'
  }
  const question = questionNow()
  if (question !== null) return asks(question)
  if (scenario.steps.length > 0) return `' next step, ; back, ${PLAY_KEY} ${leanInUse() && useRun.getState().playing ? 'pauses' : 'plays by itself'}`
  if (factoryGraph().entries.length === 0) return null
  return `This scenario has no steps yet.${firstPress()}`
}

/** `storyHint()` for a component. */
export function useStoryHint(): string | null {
  return useSyncExternalStore(watchStores, storyHint, storyHint)
}
