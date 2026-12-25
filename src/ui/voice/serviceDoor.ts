import { boundedBody, fetchedVoice } from '../../voice/aloud/fetchedVoice'
import type { Sounder } from '../../voice/aloud/fetchedVoice'
import type { Speaker } from '../../voice/aloud/player'
import { sayingHand } from './server'
import { ANSWER_ONCE_SERVICE } from './words'

/**
 * The speech service of the app's own server as the page reaches it (server/voice): same origin, so no other
 * program's address stands anywhere in the page. IT IS ASKED ONLY INSIDE A PRESS OF THE PERSON. The first press
 * of a visit asks which services the server has and one page of the voices of the first that says it is ready:
 * the first voice of that page reads, and it is kept in the memory of the page alone, so a later press asks no
 * list. A line is one request that holds the service, the voice and the text, and nothing else, under a hand
 * of its own name (./server.ts): the server reads one line at a time under a name. No word that
 * the server answers is shown or kept: the page is told a voice, that there is no service, or that it failed.
 * No request follows a redirect: an answer that sends the page elsewhere is a fault. A list is read under the
 * bound of bytes of a sound: a longer one is ended and is a fault.
 */

const VOICES = '/api/voice/voices'
const ALOUD = '/api/voice/aloud'
/** The id of a voice as the server takes it. */
const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/

type Fetch = (path: string, init?: RequestInit) => Promise<Response>

/** What every request of the door bears: nothing is kept of its answer and no redirect is followed. */
const ASKED: RequestInit = { cache: 'no-store', redirect: 'error' }

/** The sounder of a page: a browser lets a page sound only once a press has made its sound ready. */
export interface PageSounder extends Sounder {
  /** Makes the sound of the page, or resumes it. Called inside a press. */
  ready(): void
}

/** The list that the server answers under `key`; null where its answer holds none, or is longer than a sound may be. */
async function listOf(fetch: Fetch, path: string, key: 'providers' | 'voices'): Promise<Record<string, unknown>[] | null> {
  const answer = await fetch(path, ASKED)
  if (!answer.ok) return null
  const bytes = await boundedBody(answer)
  if (bytes === null) return null
  const list = (JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown> | null)?.[key]
  return Array.isArray(list) ? list.filter((one) => typeof one === 'object' && one !== null) : null
}

/**
 * The first voice of the first service that says it is ready, where that is the service that the words of the
 * row name; `none` where no service is ready or another one is, `failed` where the server names no voice.
 */
async function firstVoice(fetch: Fetch): Promise<{ provider: string; voice: string } | 'none' | 'failed'> {
  try {
    const services = await listOf(fetch, VOICES, 'providers')
    if (services === null) return 'failed'
    const provider = services.find((one) => one.ready === true)?.id
    if (typeof provider !== 'string') return services.some((one) => one.ready === true) ? 'failed' : 'none'
    // A line never goes to one service under the name of another.
    if (provider !== ANSWER_ONCE_SERVICE.id) return 'none'
    const voice = (await listOf(fetch, `${VOICES}?provider=${encodeURIComponent(provider)}`, 'voices'))?.[0]?.id
    return typeof voice === 'string' && VOICE_ID.test(voice) ? { provider, voice } : 'failed'
  } catch {
    return 'failed'
  }
}

export function serviceDoor({ fetch, sounder }: { fetch: Fetch; sounder: PageSounder }): { speaker(): Promise<Speaker | 'none' | 'failed'> } {
  /** The voice that reads, for this visit of the page. */
  let voice: Speaker | null = null
  return {
    /** Inside a press: has the sound of the page ready, and resolves to the voice that reads. */
    async speaker() {
      sounder.ready()
      if (voice !== null) return voice
      const first = await firstVoice(fetch)
      if (typeof first === 'string') return first
      const line = (text: string): string => JSON.stringify({ provider: first.provider, voice: first.voice, text })
      const ask = (text: string, signal: AbortSignal): Promise<Response> =>
        fetch(ALOUD, { ...ASKED, method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...sayingHand('aloud') }, body: line(text) })
      voice = fetchedVoice({ ask, sounder })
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
