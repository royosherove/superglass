import { boundedBody, fetchedVoice } from '../../voice/aloud/fetchedVoice'
import type { Sounder } from '../../voice/aloud/fetchedVoice'
import type { Speaker } from '../../voice/aloud/player'
import { sayingHand } from './server'
import { isVoiceId } from './serviceVoiceKept'
import { SPEECH_SERVICES } from './words'
import type { SpeechService, SpeechServiceId } from './words'

/**
 * The speech service of the app's own server as the page reaches it (server/voice): same origin, so no other
 * program's address stands anywhere in the page. IT IS ASKED ONLY INSIDE A PRESS OF THE PERSON, AND A PRESS
 * ASKS THE SERVICE OF ITS ROW ALONE. Where a person chose a voice for the service (./serviceVoiceKept.ts), a
 * press of its row asks no page of voices: the line goes with that voice, as the choice stands at that press.
 * With none chosen, the first press of a row in a visit asks one page of the voices of its service: the first
 * voice of that page reads, and it is kept for that service in the memory of the page alone, so a later press
 * of the row asks no page. The list of the services is never asked. A line is one request that holds the
 * service, the voice and the text, and nothing else, under a hand of its own name (./server.ts): the server
 * reads one line at a time under a name. Settings asks one page of the voices of a service at a press of its
 * own, and at a press of "Hear it" sends one line: a sentence of the app with the voice that it names. No word
 * that the server answers for a line is shown or kept: the page is told a voice, that the server has no such
 * service (its 404 for a page of voices), that the service does not have the chosen voice (its 404 for a line
 * that bore one), that it was asked too often (its 429 for a line of Settings), or that it failed. Of a page
 * of voices the ids, names and languages are read, bounded. No request follows a redirect: an answer that
 * sends the page elsewhere is a fault. A page of voices is read under the bound of bytes of a sound: a longer
 * one is ended and is a fault.
 */

const VOICES = '/api/voice/voices'
const ALOUD = '/api/voice/aloud'
/** The most voices of a page that the page keeps, and the most signs of a name and of a language. */
const MOST_VOICES = 200
const MOST_SIGNS = 100

type Fetch = (path: string, init?: RequestInit) => Promise<Response>

/** What every request of the page to the speech routes bears: nothing is kept of its answer and no redirect is followed. */
export const ASKED: RequestInit = { cache: 'no-store', redirect: 'error' }

/** A voice of a page of voices as Settings lists it: its id, and its name and its language as the service wrote them, cut. */
export interface VoiceListed {
  id: string
  name: string
  language: string
}

/**
 * One page of the voices of a service: the voices, the name of the voice that reads where none is chosen
 * (empty where the page begins with none), and whether the service has more than the list shows. `none`:
 * the server has no such service; `often`: it was asked too often; `failed`: anything else.
 */
export type VoicesPage = { voices: VoiceListed[]; first: string; more: boolean } | 'none' | 'often' | 'failed'

/** The sounder of a page: a browser lets a page sound only once a press has made its sound ready. */
export interface PageSounder extends Sounder {
  /** Makes the sound of the page, or resumes it. Called inside a press. */
  ready(): void
}

/** The text of a stranger, cut to its bound: a sign that the cut would leave by half is left out. */
const cut = (value: unknown): string => (typeof value === 'string' ? value.slice(0, MOST_SIGNS).replace(/[\uD800-\uDBFF]$/, '') : '')

/** One page of the voices of this service as the server answered it: what it lists and whether it names a next page; else the status of its answer, 0 where the answer cannot be read. */
async function pageRead(fetch: Fetch, provider: SpeechServiceId, signal?: AbortSignal): Promise<{ list: Record<string, unknown>[]; next: boolean } | number> {
  const answer = await fetch(`${VOICES}?provider=${provider}`, signal === undefined ? ASKED : { ...ASKED, signal })
  if (!answer.ok) {
    void answer.body?.cancel()
    return answer.status
  }
  const bytes = await boundedBody(answer)
  if (bytes === null) return 0
  const said = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown> | null
  const list: unknown = said?.voices
  if (!Array.isArray(list)) return 0
  return { list: list.filter((one): one is Record<string, unknown> => typeof one === 'object' && one !== null), next: typeof said?.next === 'string' && said.next !== '' }
}

/**
 * The first voice of the first page of voices of this service; `none` where the server answers that it has
 * no such service, `failed` where it names no voice.
 */
async function firstVoice(fetch: Fetch, provider: SpeechServiceId): Promise<{ voice: string } | 'none' | 'failed'> {
  try {
    const page = await pageRead(fetch, provider)
    if (typeof page === 'number') return page === 404 ? 'none' : 'failed'
    const voice = page.list[0]?.id
    return isVoiceId(voice) ? { voice } : 'failed'
  } catch {
    return 'failed'
  }
}

/** A voice that Settings hears: what speaks with it, and whether the server answered its last line that it was asked too often. */
export interface VoiceHeard {
  speaker: Speaker
  often(): boolean
}

export interface ServiceDoor {
  /** Inside a press of the row of this service (the first, where none is named): has the sound of the page ready, and resolves to the voice that reads. */
  speaker(provider?: SpeechServiceId): Promise<Speaker | 'none' | 'failed'>
  /** The service whose line bore a chosen voice and was answered that the service has no such voice, since the last press; null else. */
  voiceGone(): SpeechService | null
  /** For Settings, inside a press there: one page of the voices of this service. It sends no text. */
  voicesPage(provider: SpeechServiceId, signal?: AbortSignal): Promise<VoicesPage>
  /** For Settings, inside a press there: has the sound of the page ready and answers this voice of this service, made at the press and kept nowhere; `failed` where the id is none. It asks no page of voices and reads no kept choice. */
  heard(provider: SpeechServiceId, voice: unknown): VoiceHeard | 'failed'
}

/** `kept`: the voice that a person chose for a service, read at each press; a door that is handed none reads with the first voice always. */
export function serviceDoor({ fetch, sounder, kept }: { fetch: Fetch; sounder: PageSounder; kept?: (service: SpeechServiceId) => string | null }): ServiceDoor {
  /** The first voice of each service, for this visit of the page: it reads where none is chosen. */
  const firsts = new Map<SpeechServiceId, Speaker>()
  let gone: SpeechServiceId | null = null

  /** A voice of a service: each line is one request. Of the answer to a line the door reads the status, where it is handed what reads it, and no word. */
  const voiceOf = (provider: SpeechServiceId, voice: string, answered?: (status: number) => void): Speaker => {
    const ask = async (text: string, signal: AbortSignal): Promise<Response> => {
      const answer = await fetch(ALOUD, { ...ASKED, method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...sayingHand('aloud') }, body: JSON.stringify({ provider, voice, text }) })
      answered?.(answer.status)
      return answer
    }
    return fetchedVoice({ ask, sounder })
  }

  return {
    async speaker(provider = SPEECH_SERVICES[0].id) {
      sounder.ready()
      gone = null
      const chosen = kept?.(provider)
      // Made at the press and kept nowhere: the next press reads the choice anew.
      if (isVoiceId(chosen)) {
        return voiceOf(provider, chosen, (status) => {
          if (status === 404) gone = provider
        })
      }
      const before = firsts.get(provider)
      if (before !== undefined) return before
      const first = await firstVoice(fetch, provider)
      if (typeof first === 'string') return first
      const voice = voiceOf(provider, first.voice)
      firsts.set(provider, voice)
      return voice
    },
    voiceGone: () => SPEECH_SERVICES.find((service) => service.id === gone) ?? null,
    async voicesPage(provider, signal) {
      try {
        const page = await pageRead(fetch, provider, signal)
        if (typeof page === 'number') return page === 404 ? 'none' : page === 429 ? 'often' : 'failed'
        const voices = new Map<string, VoiceListed>()
        for (const { id, name, language } of page.list) {
          if (voices.size === MOST_VOICES) break
          if (isVoiceId(id) && !voices.has(id)) voices.set(id, { id, name: cut(name), language: cut(language) })
        }
        const [first] = page.list
        return { voices: [...voices.values()], first: first !== undefined && isVoiceId(first.id) ? cut(first.name) : '', more: page.next || page.list.length > MOST_VOICES }
      } catch {
        return 'failed'
      }
    },
    heard(provider, voice) {
      if (!isVoiceId(voice)) return 'failed'
      sounder.ready()
      let often = false
      const speaker = voiceOf(provider, voice, (status) => {
        often = status === 429
      })
      return { speaker, often: () => often }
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
