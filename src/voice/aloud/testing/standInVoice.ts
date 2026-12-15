import type { SpeakingPage } from '../browsersOwn'

/** A voice as a browser lists it. */
export interface ListedVoice {
  name: string
  localService: boolean
  default: boolean
  lang: string
  /** What the browser tells one voice from another by. */
  voiceURI: string
}

/** A line that the stand-in was asked to say, and the voice it was handed with. */
interface Asked {
  text: string
  voice: ListedVoice | null
}

/** The hand a test plays the browser's voice with, and what was asked of it. */
interface Script {
  /** The voices the browser lists from now on. */
  voices: ListedVoice[]
  /** Every line it was asked to say, oldest first. */
  asked: Asked[]
  /** How often it was silenced. */
  cancelled: number
  /** The line last asked for begins, ends, is refused by the browser, or fails. */
  begin(): void
  end(): void
  refuse(): void
  fail(): void
}

export const OF_THIS_MACHINE: ListedVoice = { name: 'Machine', localService: true, default: false, lang: 'en-GB', voiceURI: 'machine' }
export const REMOTE_DEFAULT: ListedVoice = { name: 'Remote', localService: false, default: true, lang: 'en-US', voiceURI: 'remote' }

type Handler = ((event: { error?: string }) => void) | null

/**
 * A browser's voice that makes no sound: it notes what it was asked to say and with which voice, and a test
 * begins, ends, refuses or fails the line. Silenced, it tells the line as cancelled, as a browser does. Never part of the app.
 */
export function standInVoice(voices: ListedVoice[] = [OF_THIS_MACHINE]): { page: SpeakingPage; voice: Script } {
  let last: { onstart: Handler; onend: Handler; onerror: Handler } | null = null
  const tell = (how: 'onstart' | 'onend' | 'onerror', error?: string): void => {
    const line = last
    if (how !== 'onstart') last = null
    line?.[how]?.({ error })
  }
  const voice: Script = {
    voices,
    asked: [],
    cancelled: 0,
    begin: () => tell('onstart'),
    end: () => tell('onend'),
    refuse: () => tell('onerror', 'not-allowed'),
    fail: () => tell('onerror', 'synthesis-failed'),
  }
  class Utterance {
    voice: ListedVoice | null = null
    lang = ''
    onstart: Handler = null
    onend: Handler = null
    onerror: Handler = null
    readonly text: string
    constructor(text: string) {
      this.text = text
    }
  }
  const page = {
    speechSynthesis: {
      getVoices: () => voice.voices,
      speak(utterance: Utterance) {
        voice.asked.push({ text: utterance.text, voice: utterance.voice })
        last = utterance
      },
      cancel() {
        voice.cancelled += 1
        tell('onerror', 'canceled')
      },
    },
    SpeechSynthesisUtterance: Utterance,
  }
  return { page: page as unknown as SpeakingPage, voice }
}
