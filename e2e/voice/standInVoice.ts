import type { Page } from '@playwright/test'

/** A voice as the stand-in lists it. */
export interface ListedVoice {
  name: string
  lang: string
  localService: boolean
  default: boolean
  voiceURI: string
}

/** Three voices of this machine, one of them the browser's default, and one voice of a remote service. */
export const ALBA: ListedVoice = { name: 'Alba', lang: 'en-GB', localService: true, default: true, voiceURI: 'alba' }
export const BRUNO: ListedVoice = { name: 'Bruno', lang: 'pt-BR', localService: true, default: false, voiceURI: 'bruno' }
export const CHIARA: ListedVoice = { name: 'Chiara', lang: 'it-IT', localService: true, default: false, voiceURI: 'chiara' }
export const REMOTE: ListedVoice = { name: 'Remote', lang: 'en-US', localService: false, default: false, voiceURI: 'remote' }

/** What the stand-in was asked: every line with the voice it carried, oldest first, and how often it was silenced. */
export interface VoiceAsked {
  asked: { text: string; voice: string | null }[]
  cancelled: number
}

type WithVoice = Window & { __voiceAsked: VoiceAsked }

/**
 * Before the page loads: a stand-in of the browser's own voice, laid over both names that the app reads of the
 * page. It makes no sound: it notes each line it is asked to say with the voice that the line carries, begins
 * the line at once and never ends it, and counts how often it is silenced.
 */
export async function standInVoice(page: Page, voices: ListedVoice[]): Promise<void> {
  await page.addInitScript((listed) => {
    type Line = { text: string; voice: { voiceURI: string } | null; onstart: (() => void) | null; onerror: ((event: { error: string }) => void) | null }
    let last: Line | null = null
    const noted: VoiceAsked = { asked: [], cancelled: 0 }
    const synth = {
      getVoices: () => listed,
      speak(line: Line) {
        noted.asked.push({ text: line.text, voice: line.voice?.voiceURI ?? null })
        last = line
        setTimeout(() => line.onstart?.(), 0)
      },
      cancel() {
        noted.cancelled += 1
        const line = last
        last = null
        line?.onerror?.({ error: 'canceled' })
      },
    }
    class Utterance {
      voice = null
      lang = ''
      onstart = null
      onend = null
      onerror = null
      text: string
      constructor(text: string) {
        this.text = text
      }
    }
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true })
    ;(window as unknown as WithVoice).__voiceAsked = noted
  }, voices)
}

/** Before the page loads: a page whose speech throws as it is read. */
export async function speechThatThrows(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      get: () => {
        throw new Error('The speech of this page is refused.')
      },
    })
  })
}

export const voiceAsked = (page: Page): Promise<VoiceAsked> => page.evaluate(() => (window as unknown as WithVoice).__voiceAsked)
