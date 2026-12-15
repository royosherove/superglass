import { heldForList, ownWord } from './store'
import type { VoiceState } from './store'
import { TRY_IS_LISTENING } from './hearing/words'
import { FAULT, HOLDING, LISTENING, MIC_OFF, MIC_OFF_BRIEF, NO_PAUSE, OPENING, OPENING_BRIEF, PAUSED, PAUSED_BRIEF, READING_ALOUD, READING_BRIEF, SENT, WORKING, WRITING } from './words'

/** What the sign says, worked out of the voice's state in one place for its two forms (./VoiceOnStage.tsx). */

/**
 * The sign's head: what the microphone is doing, and the same in the one word the short sign has room for.
 * `agentSignOff`: the sign of an agent at work is kept off the stage (`agentSignKeptOff` of ./where.ts); there,
 * and there alone, the short sign's word says that the agent works. `trying`: "Try it" of "How the app hears…"
 * holds a track (`trialListens`): a sign that stands behind that dialog says so for as long. While an answer is
 * read aloud the head says so, with the microphone on or off, and what it said before after.
 */
export function headOf(state: VoiceState, agentSignOff: boolean, trying = false): { whole: string; brief: string } {
  if (trying) return { whole: TRY_IS_LISTENING, brief: LISTENING }
  if (state.reading === 'aloud') return { whole: READING_ALOUD, brief: READING_BRIEF }
  // Under the list of commands nothing asks for a press: the listening goes on by itself.
  if (state.mic === 'paused') return { whole: heldForList(state) ? PAUSED_BRIEF : PAUSED, brief: PAUSED_BRIEF }
  if (state.mic === 'opening') return { whole: OPENING, brief: OPENING_BRIEF }
  if (state.mic !== 'on') return { whole: MIC_OFF, brief: MIC_OFF_BRIEF }
  return { whole: state.stretch === 'writing' ? WRITING : LISTENING, brief: state.agentWorking && agentSignOff ? WORKING : LISTENING }
}

/** The state as the sign reads it while "Try it" holds a track: nothing under its head says paused or off for as long. */
export const underTrial = (state: VoiceState): VoiceState => ({ ...state, fault: null, says: null })

/** The words the sign shows (those that still come before those last heard), whether heard words were not taken, and what became of them. */
export function heardOf(state: VoiceState): { words: string | undefined; struck: boolean; says: string | null } {
  const coming = state.soFar !== ''
  return { words: coming ? state.soFar : state.heard?.words, struck: !coming && state.heard?.struck === true, says: state.says ?? (state.holding ? HOLDING : null) }
}

/**
 * What the sign says for the agent where the chat is off the page: its one line once it has answered. While
 * the agent works it says "Working" only where the sign of an agent at work is kept off the stage (`agentSignOff`).
 */
export function agentOf(state: VoiceState, chatSeen: boolean, agentSignOff: boolean): string | null {
  if (chatSeen || !state.spokenTurn) return null
  if (state.spokenTurn.working) return agentSignOff ? WORKING : null
  return state.spokenTurn.line
}

/** The short sign's one line: words in quotation marks, cut first where the line is too long, and a sentence after them. */
export interface ShortLine {
  words: string | null
  struck: boolean
  then: string | null
}

/**
 * THE ONE LINE OF THE SHORT SIGN (without it a person with the side panel hidden could
 * not tell that they were heard): the last words heard and what becomes of them; the words alone as they come;
 * one of the app's own words by the sentence that names it; the agent's one line once it has answered; after a
 * fault, why the microphone is off; after a dialog paused it, why; under the list of commands, that it goes on. Empty before a word is said.
 */
export function shortLineOf(state: VoiceState, chatSeen: boolean): ShortLine {
  const only = (then: string | null): ShortLine => ({ words: null, struck: false, then })
  if (state.mic !== 'opening' && state.mic !== 'on') return only(state.fault === null ? state.says : FAULT[state.fault])
  // The line never says that the agent works: it is asked for the agent's one line alone.
  const answered = agentOf(state, chatSeen, false)
  if (answered !== null && answered !== '' && !state.spokenTurn?.working) return only(answered)
  const noPause = state.noPause === null ? null : NO_PAUSE[state.noPause]
  const { words, struck, says } = heardOf(state)
  if (words === undefined) return only(says ?? noPause)
  if (state.soFar !== '') return { words, struck, then: noPause }
  if (says !== null && ownWord(words)) return only(says)
  return { words, struck, then: says ?? noPause ?? (state.sent ? SENT : null) }
}
