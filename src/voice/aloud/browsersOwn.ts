import type { LineNews, Speaker } from './player'

/**
 * The browser's own voice, and the one file of the app that names it. It speaks ONLY WITH A VOICE THAT THE
 * BROWSER SAYS IS MADE ON THIS MACHINE (`localService`): a browser may list voices of a remote service beside
 * them, and a line said with one of those would leave the machine, so none is ever used, also where it is the
 * browser's default and where no other voice is there. The voice is handed to every line by its object, never
 * left to the browser to choose: a line whose utterance does not carry it is not spoken. The list may be empty
 * as a page loads and come later: it is asked anew each time.
 */

/** The part of a page that speaks. A test hands in a stand-in (./testing/standInVoice.ts). */
export interface SpeakingPage {
  speechSynthesis?: Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel'>
  SpeechSynthesisUtterance?: new (text: string) => SpeechSynthesisUtterance
}

/**
 * Of the voices made on this machine, the browser's default where it is one of them, else the first; null where
 * there is none. A voice is one of them only where its mark is `true` itself, and an answer that is no list holds none.
 */
export function voiceOfThisMachine(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!Array.isArray(voices)) return null
  const here = voices.filter((voice) => voice.localService === true)
  return here.find((voice) => voice.default) ?? here[0] ?? null
}

/** How a line that the app itself silenced ends: no fault. */
const SILENCED: readonly SpeechSynthesisErrorCode[] = ['canceled', 'interrupted']

const newsOf = (error: SpeechSynthesisErrorCode): LineNews => (SILENCED.includes(error) ? 'ended' : error === 'not-allowed' ? 'refused' : 'failed')

export function browsersOwnVoice(page: SpeakingPage = globalThis): Speaker {
  const voice = (): SpeechSynthesisVoice | null => (page.speechSynthesis && page.SpeechSynthesisUtterance ? voiceOfThisMachine(page.speechSynthesis.getVoices()) : null)
  // Asked once as the page loads: a list that comes later has begun to come before the first answer.
  voice()
  return {
    hasVoice: () => voice() !== null,
    speak(line, tell) {
      const { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance } = page
      const own = voice()
      if (!synth || !Utterance || own === null) return false
      const utterance = new Utterance(line)
      utterance.voice = own
      // An utterance with another voice, or with none, would be said by a voice of the browser's choosing.
      if (utterance.voice !== own) return false
      utterance.lang = own.lang
      utterance.onstart = () => tell('began')
      utterance.onend = () => tell('ended')
      utterance.onerror = (event) => tell(newsOf(event.error))
      synth.speak(utterance)
      return true
    },
    silence: () => page.speechSynthesis?.cancel(),
  }
}
