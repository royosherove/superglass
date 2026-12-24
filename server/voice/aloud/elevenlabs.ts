import { jsonWithin, MOST_PAGE_BYTES } from './ask'
import type { Ask, Asked } from './ask'
import type { Fault, SpeechProvider, Voice, VoicePage } from './provider'
import { MOST_VOICES } from './routes'

/**
 * ElevenLabs as a speech service of this server (./provider.ts). Whoever makes it hands it `ask`, the key of the
 * person's account and the address that `ask` was made for: this file reads no environment and keeps nothing.
 * The key goes into one header of each request and nowhere else. What the service says where it refuses is
 * never read: a refusal is told by its status alone.
 */

/** The servers of the service, the usual one first. */
export const ELEVENLABS_SERVERS = ['https://api.elevenlabs.io', 'https://api.us.elevenlabs.io', 'https://api.eu.residency.elevenlabs.io', 'https://api.in.residency.elevenlabs.io', 'https://api.sg.residency.elevenlabs.io'] as const
/** The model that speaks a line: the one of the service for talk as it happens. */
export const MODEL = 'eleven_flash_v2_5'
/** The sound that is asked for: MP3, which the road passes on as audio/mpeg. */
export const SOUND = 'mp3_44100_128'
/** The voices that one page asks for; the service allows 100, and its first page may hold more than it was asked for. */
export const VOICES_A_PAGE = 50
/** The header that the key is sent in. */
const KEY_HEADER = 'xi-api-key'

/** The fault that a refusal means, by its status; `failed` for every other. */
const FAULT_OF: Record<number, Fault> = { 401: 'not-signed-in', 403: 'not-signed-in', 404: 'no-such-voice', 413: 'too-long', 429: 'busy' }

const isObject = (said: unknown): said is Record<string, unknown> => typeof said === 'object' && said !== null && !Array.isArray(said)

/** What the app is told of a voice of the service: its id, its name (its id where it has none) and the language that its labels name, or no language. */
function voiceOf(said: unknown): Voice | null {
  if (!isObject(said) || typeof said.voice_id !== 'string') return null
  const { voice_id: id, name, labels } = said
  const language = isObject(labels) ? labels.language : undefined
  return { id, name: typeof name === 'string' && name !== '' ? name : id, language: typeof language === 'string' ? language : '' }
}

export function elevenLabs(ask: Ask, key: string, address: string): SpeechProvider {
  /** The answer of a door, or the fault where it refused or did not answer. */
  const door = async (path: string, asked: Asked = {}): Promise<Response | Fault> => {
    const answer = await ask(`${address}${path}`, { ...asked, headers: { ...asked.headers, [KEY_HEADER]: key } })
    if (typeof answer === 'string' || answer.ok) return answer
    await answer.body?.cancel()
    return FAULT_OF[answer.status] ?? 'failed'
  }
  const pageOf = (size: number, after?: string): string => `/v2/voices?page_size=${size}&include_total_count=false${after === undefined ? '' : `&next_page_token=${encodeURIComponent(after)}`}`

  return {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    keeps: "By default ElevenLabs keeps the text and the sound in your account's history, and may keep logs after you delete them.",
    /** One voice is asked for: that spends no characters of the account. */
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
      const { voices: listed, has_more: more, next_page_token: next } = said
      const list: unknown[] = Array.isArray(listed) ? listed : []
      const voices: Voice[] = []
      for (let at = 0; at < Math.min(list.length, MOST_VOICES); at++) {
        const voice = voiceOf(list[at])
        if (voice !== null) voices.push(voice)
      }
      const page: VoicePage = more === true && typeof next === 'string' ? { voices, next } : { voices }
      return page
    },
    async speak(text, voice, signal) {
      const answer = await door(`/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=${SOUND}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, model_id: MODEL }),
        signal,
      })
      if (typeof answer === 'string') return answer
      return answer.body === null ? 'failed' : { type: answer.headers.get('content-type') ?? '', pieces: answer.body }
    },
  }
}
