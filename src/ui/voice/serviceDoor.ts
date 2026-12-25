import { boundedBody, fetchedVoice } from '../../voice/aloud/fetchedVoice'
import type { Sounder } from '../../voice/aloud/fetchedVoice'
import type { Speaker } from '../../voice/aloud/player'
import { sayingHand } from './server'
import { SPEECH_SERVICES } from './words'
import type { SpeechServiceId } from './words'

/**
 * The speech service of the app's own server as the page reaches it (server/voice): same origin, so no other
 * program's address stands anywhere in the page. IT IS ASKED ONLY INSIDE A PRESS OF THE PERSON, AND A PRESS
 * ASKS THE SERVICE OF ITS ROW ALONE. The first press of a row in a visit asks one page of the voices of its
 * service: the first voice of that page reads, and it is kept for that service in the memory of the page
 * alone, so a later press of the row asks no page. The list of the services is never asked. A line is one
 * request that holds the service, the voice and the text, and nothing else, under a hand of its own name
 * (./server.ts): the server reads one line at a time under a name. No word that the server answers is shown
 * or kept: the page is told a voice, that the server has no such service (its 404 for the first page of
 * voices: no later page is asked, so the answer means nothing else), or that it failed. No request follows a
 * redirect: an answer that sends the page elsewhere is a fault. A page of voices is read under the bound of
 * bytes of a sound: a longer one is ended and is a fault.
 */

const VOICES = '/api/voice/voices'
const ALOUD = '/api/voice/aloud'
/** The id of a voice as the server takes it. */
const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/

type Fetch = (path: string, init?: RequestInit) => Promise<Response>

/** What every request of the page to the speech routes bears: nothing is kept of its answer and no redirect is followed. */
export const ASKED: RequestInit = { cache: 'no-store', redirect: 'error' }

/** The sounder of a page: a browser lets a page sound only once a press has made its sound ready. */
export interface PageSounder extends Sounder {
  /** Makes the sound of the page, or resumes it. Called inside a press. */
  ready(): void
}

/**
 * The first voice of the first page of voices of this service; `none` where the server answers that it has
 * no such service, `failed` where it names no voice.
 */
async function firstVoice(fetch: Fetch, provider: SpeechServiceId): Promise<{ voice: string } | 'none' | 'failed'> {
  try {
    const answer = await fetch(`${VOICES}?provider=${provider}`, ASKED)
    if (answer.status === 404) return 'none'
    if (!answer.ok) return 'failed'
    const bytes = await boundedBody(answer)
    if (bytes === null) return 'failed'
    const list = (JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown> | null)?.voices
    const voice = Array.isArray(list) ? (list.find((one) => typeof one === 'object' && one !== null) as Record<string, unknown> | undefined)?.id : undefined
    return typeof voice === 'string' && VOICE_ID.test(voice) ? { voice } : 'failed'
  } catch {
    return 'failed'
  }
}

export function serviceDoor({ fetch, sounder }: { fetch: Fetch; sounder: PageSounder }): { speaker(provider?: SpeechServiceId): Promise<Speaker | 'none' | 'failed'> } {
  /** The voice that reads for each service, for this visit of the page. */
  const voices = new Map<SpeechServiceId, Speaker>()
  return {
    /** Inside a press of the row of this service (the first, where none is named): has the sound of the page ready, and resolves to the voice that reads. */
    async speaker(provider = SPEECH_SERVICES[0].id) {
      sounder.ready()
      const kept = voices.get(provider)
      if (kept !== undefined) return kept
      const first = await firstVoice(fetch, provider)
      if (typeof first === 'string') return first
      const line = (text: string): string => JSON.stringify({ provider, voice: first.voice, text })
      const ask = (text: string, signal: AbortSignal): Promise<Response> =>
        fetch(ALOUD, { ...ASKED, method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...sayingHand('aloud') }, body: line(text) })
      const voice = fetchedVoice({ ask, sounder })
      voices.set(provider, voice)
      return voice
    },
  }
}

/**
 * The sound of this page for a line that was fetched: ONE sound context, made or resumed inside a press, in
 * which the bytes of a line are read and played. A sound that is longer, once read, than the line may last is
 * not played. It makes no address of a sound and keeps nothing; a film that the app exports has a sound of its
 * own, which this never touches.
 */
export function pageSounder(page: { AudioContext?: typeof AudioContext }): PageSounder {
  let context: AudioContext | null = null
  /** The sound that is read from its bytes or played; null while none is. */
  let sound: { source: AudioBufferSourceNode | null } | null = null

  const silence = (): void => {
    const source = sound?.source
    sound = null
    if (!source) return
    source.onended = null
    source.stop()
    source.disconnect()
  }

  return {
    ready() {
      if (page.AudioContext === undefined) return
      context ??= new page.AudioContext()
      if (context.state === 'suspended') void context.resume().catch(() => undefined)
    },
    play(bytes, tell, longest) {
      silence()
      const plays = context
      if (plays === null || plays.state !== 'running') return tell('refused')
      const mine: NonNullable<typeof sound> = { source: null }
      sound = mine
      plays.decodeAudioData(bytes).then(
        (buffer) => {
          if (sound !== mine) return
          if (buffer.duration * 1000 > longest) {
            sound = null
            return tell('failed')
          }
          const source = plays.createBufferSource()
          source.buffer = buffer
          source.connect(plays.destination)
          source.onended = () => {
            if (sound !== mine) return
            sound = null
            tell('ended')
          }
          mine.source = source
          source.start()
        },
        () => {
          if (sound !== mine) return
          sound = null
          tell('failed')
        },
      )
    },
    silence,
  }
}
