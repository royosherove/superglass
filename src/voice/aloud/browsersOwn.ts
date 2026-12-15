import type { LineNews, Speaker } from './player'

/**
 * The browser's own voice, and the one file of the app that names it. It speaks ONLY WITH A VOICE THAT THE
 * BROWSER SAYS IS MADE ON THIS MACHINE (`localService`): a browser may list voices of a remote service beside
 * them, and a line said with one of those would leave the machine, so none is ever used, also where it is the
 * browser's default and where no other voice is there. The voice is handed to every line by its object, never
 * left to the browser to choose: a line whose utterance does not carry it is not spoken. A voice of this machine
 * that shares its name and its language with a voice that is not made here is not used either, nor listed. The
 * list may be empty as a page loads and come later: it is asked anew each time. A person may choose which of
 * these voices reads (`voicesOfThisMachine` lists them): the choice is looked for among them alone, anew at
 * every line.
 */

/** The part of a page that speaks. A test hands in a stand-in (./testing/standInVoice.ts). */
export interface SpeakingPage {
  speechSynthesis?: Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel'>
  SpeechSynthesisUtterance?: new (text: string) => SpeechSynthesisUtterance
}

/** A voice of this machine as plain facts for a list: never the browser's object. */
export interface VoiceHere {
  /** What tells it from the other voices of the list, and what is kept of a person's choice. */
  key: string
  name: string
  /** Its language, as the browser writes it. */
  lang: string
  /** The voice that reads where a person chose none. */
  isDefault: boolean
  /** The voice that reads now. */
  reads: boolean
}

/**
 * The voices to read with, and the one question that the list and the speaker both ask. A voice is made on this
 * machine only where its mark is `true` itself; an answer that is no list holds none, and a thing of the list
 * that is no voice is passed over. A browser may find the voice of a line by its name: a voice of this machine
 * whose name a voice that is not made here also bears, in whatever language, is therefore no voice to read with,
 * wherever the two stand in the list.
 */
function toReadWith(listed: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  if (!Array.isArray(listed)) return []
  const voices = listed.filter((voice: unknown): voice is SpeechSynthesisVoice => typeof voice === 'object' && voice !== null)
  /** The names of the voices that are not made here, in whatever language. */
  const elsewhere = new Set<string>()
  for (const voice of voices) if (voice.localService !== true) elsewhere.add(voice.name)
  return voices.filter((voice) => voice.localService === true && !elsewhere.has(voice.name))
}

/**
 * Of the voices to read with, the one a person chose where it is among them; else the browser's default where
 * it is one of them, else the first; null where there is none. A choice that names none of them, a remote voice
 * of that name too, is passed over: what was chosen is only ever compared.
 */
export function voiceOfThisMachine(voices: readonly SpeechSynthesisVoice[], chosen: string | null = null): SpeechSynthesisVoice | null {
  const here = toReadWith(voices)
  return here.find((voice) => voice.voiceURI === chosen) ?? here.find((voice) => voice.default) ?? here[0] ?? null
}

/** What the browser lists now: nothing in a page that cannot speak, and nothing where the browser throws as it is asked. */
function listOf(page: SpeakingPage): readonly SpeechSynthesisVoice[] {
  if (!page.speechSynthesis || !page.SpeechSynthesisUtterance) return []
  try {
    return page.speechSynthesis.getVoices()
  } catch {
    return []
  }
}

/** The voices to read with as the browser lists them now, each once, with the one that reads given what a person chose. */
export function voicesOfThisMachine(page: SpeakingPage = globalThis, chosen: string | null = null): VoiceHere[] {
  const voices = listOf(page)
  const here = toReadWith(voices)
  const [usual, reads] = [voiceOfThisMachine(voices), voiceOfThisMachine(voices, chosen)]
  return here
    .filter((voice, at) => here.findIndex((one) => one.voiceURI === voice.voiceURI) === at)
    .map((voice) => ({ key: voice.voiceURI, name: voice.name, lang: voice.lang, isDefault: voice === usual, reads: voice === reads }))
}

/** How a line that the app itself silenced ends: no fault. */
const SILENCED: readonly SpeechSynthesisErrorCode[] = ['canceled', 'interrupted']

const newsOf = (error: SpeechSynthesisErrorCode): LineNews => (SILENCED.includes(error) ? 'ended' : error === 'not-allowed' ? 'refused' : 'failed')

/** The speaker is told which voice a person chose by its caller, at every line: null where they chose none. */
export function browsersOwnVoice(page: SpeakingPage = globalThis, chosen: () => string | null = () => null): Speaker {
  const voice = (): SpeechSynthesisVoice | null => voiceOfThisMachine(listOf(page), chosen())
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
