import { jsonWithin, MOST_PAGE_BYTES } from './ask'
import type { Ask, Asked } from './ask'
import type { Fault, SpeechProvider, Voice, VoicePage } from './provider'
import { MOST_VOICES } from './routes'

/**
 * Cartesia as a speech service of this server (./provider.ts). Whoever makes it hands it `ask`, the key of the
 * person's account and the address that `ask` was made for: this file reads no environment and keeps nothing.
 * The key goes into one header of each request and nowhere else. What the service says where it refuses is
 * never read: a refusal is told by its status alone.
 */

/** The one server of the service. */
export const CARTESIA_SERVER = 'https://api.cartesia.ai'
/** The version of the doors of the service, which every request names. */
export const VERSION = '2026-08-14'
/** The model that speaks a line: the one that follows the newest stable release of the service. */
export const MODEL = 'sonic-3.6'
/** The sound that is asked for: MP3, which the road passes on as audio/mpeg. */
export const SOUND = { container: 'mp3', sample_rate: 44100, bit_rate: 128000 } as const
/** The voices that one page asks for; the service allows 100. A voice that bears every accent the service knows weighs under 8,000 bytes: a page of them stays under half of what is read. */
export const VOICES_A_PAGE = 50

/** The fault that a refusal means, by its status; `failed` for every other. */
const FAULT_OF: Record<number, Fault> = { 401: 'not-signed-in', 403: 'not-signed-in', 404: 'no-such-voice', 413: 'too-long', 429: 'busy' }

const isObject = (said: unknown): said is Record<string, unknown> => typeof said === 'object' && said !== null && !Array.isArray(said)

/** The locale of the accent that a voice was recorded in, or no language where its accents name none. */
function nativeLocale(accents: unknown): string {
  if (!Array.isArray(accents)) return ''
  const native: unknown = accents.find((accent) => isObject(accent) && accent.is_native === true)
  return isObject(native) && typeof native.locale === 'string' ? native.locale : ''
}

/** What the app is told of a voice of the service: its id, its name (its id where it has none) and its language, else the locale of its native accent, or no language. */
function voiceOf(said: unknown): Voice | null {
  if (!isObject(said) || typeof said.id !== 'string') return null
  const { id, name, language, accents } = said
  return { id, name: typeof name === 'string' && name !== '' ? name : id, language: typeof language === 'string' ? language : nativeLocale(accents) }
}

export function cartesia(ask: Ask, key: string, address: string): SpeechProvider {
  /** The answer of a door, or the fault where it refused or did not answer. */
  const door = async (path: string, asked: Asked = {}): Promise<Response | Fault> => {
    const answer = await ask(`${address}${path}`, { ...asked, headers: { ...asked.headers, 'Cartesia-Version': VERSION, Authorization: `Bearer ${key}` } })
    if (typeof answer === 'string' || answer.ok) return answer
    await answer.body?.cancel()
    return FAULT_OF[answer.status] ?? 'failed'
  }
  const pageOf = (size: number, after?: string): string => `/voices?limit=${size}${after === undefined ? '' : `&starting_after=${encodeURIComponent(after)}`}`

  return {
    id: 'cartesia',
    name: 'Cartesia',
    keeps: 'Cartesia may keep the text and the sound unless your organisation has switched on Zero Data Retention.',
    /** One voice is asked for: a list spends no credit of the account. */
    async ready(signal) {
      const answer = await door(pageOf(1), { signal })
      if (typeof answer === 'string') return answer
      await answer.body?.cancel()
      return true
    },
    async voices(after, signal) {
      const answer = await door(pageOf(VOICES_A_PAGE, after), { signal })
      if (typeof answer === 'string') return answer
      const said = await jsonWithin(answer, MOST_PAGE_BYTES)
      if (!isObject(said)) return 'failed'
      const { data: listed, has_more: more, next_page: word } = said
      const list: unknown[] = Array.isArray(listed) ? listed : []
      const places = Math.min(list.length, MOST_VOICES)
      const voices: Voice[] = []
      for (let at = 0; at < places; at++) {
        const voice = voiceOf(list[at])
        if (voice !== null) voices.push(voice)
      }
      if (more !== true) return { voices }
      // The service need not name the page that follows: the id of the last voice of a page begins it too.
      const last: unknown = list[places - 1]
      const next = typeof word === 'string' && word !== '' ? word : isObject(last) ? last.id : undefined
      const page: VoicePage = typeof next === 'string' ? { voices, next } : { voices }
      return page
    },
    async speak(text, voice, signal) {
      const answer = await door('/tts/bytes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: MODEL, transcript: text, voice, output_format: SOUND }),
        signal,
      })
      if (typeof answer === 'string') return answer
      if (answer.body === null) return 'failed'
      const type = answer.headers.get('content-type') ?? ''
      // The service names no type for its sound: any sound is the MP3 that was asked for.
      return { type: /^audio\//i.test(type) ? 'audio/mpeg' : type, pieces: answer.body }
    },
  }
}
