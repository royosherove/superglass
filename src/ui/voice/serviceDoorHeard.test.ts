import { describe, expect, it, vi } from 'vitest'
import { HEARD_SENTENCE } from '../settings/agentVoiceWords'
import { serviceDoor } from './serviceDoor'
import type { SpeechServiceId } from './words'

const ALOUD = '/api/voice/aloud'
const SOUND = (): Response => new Response(Uint8Array.from([1, 2]), { headers: { 'content-type': 'audio/mpeg' } })
const refusal = (status: number): Response => new Response(JSON.stringify({ error: 'A word of the server that no page shows.' }), { status, headers: { 'content-type': 'application/json' } })

/** A server with what it was asked, a sounder that makes no sound, and a kept choice that counts how often it is read. */
function server(aloud: (init?: RequestInit) => Response | Promise<Response> = SOUND) {
  const asked: { path: string; init?: RequestInit }[] = []
  const fetch = async (path: string, init?: RequestInit): Promise<Response> => {
    asked.push({ path, init })
    return aloud(init)
  }
  const sounder = { readied: 0, played: 0, ready: () => void sounder.readied++, play: () => void sounder.played++, silence: () => {} }
  const kept = vi.fn((): string | null => 'kept_voice_3')
  const door = serviceDoor({ fetch, sounder, kept })
  /** One press of Hear it for a voice and its sentence, until the line is over: what the speaker told, and whether the server was asked too often. */
  const press = async (service: SpeechServiceId, voice: unknown): Promise<{ told: string[]; often: boolean } | 'failed'> => {
    const heard = door.heard(service, voice)
    if (heard === 'failed') return heard
    const told: string[] = []
    heard.speaker.speak(HEARD_SENTENCE, (news) => told.push(news))
    await vi.waitFor(() => expect(told.length + sounder.played).toBeGreaterThan(1))
    return { told, often: heard.often() }
  }
  return { asked, sounder, kept, door, press }
}

describe('a voice of a speech service that Settings hears', () => {
  it.each(['elevenlabs', 'cartesia'] as const)('is one request that holds the service, the voice and the sentence and nothing else, with nothing kept of its answer and no redirect followed: %s', async (service) => {
    const { asked, sounder, press } = server()
    expect(await press(service, 'second_of_page')).toEqual({ told: ['began'], often: false })
    expect(asked.map(({ path }) => path)).toEqual([ALOUD])
    const { init } = asked[0]
    expect([init?.method, init?.cache, init?.redirect]).toEqual(['POST', 'no-store', 'error'])
    expect(JSON.parse(String(init?.body))).toEqual({ provider: service, voice: 'second_of_page', text: HEARD_SENTENCE })
    expect(Object.keys(JSON.parse(String(init?.body)) as object).sort()).toEqual(['provider', 'text', 'voice'])
    expect([sounder.readied, sounder.played]).toEqual([1, 1])
  })

  it.each([
    ['a number', 12345],
    ['an object', { id: 'second_of_page' }],
    ['a name that every object bears', 'constructor'],
    ['the id of a service', 'cartesia'],
    ['101 letters', 'v'.repeat(101)],
    ['an id that ends with a line feed', `second_of_page${String.fromCodePoint(10)}`],
    ['nothing', null],
  ])('sends nothing where the id is none: %s', async (_what, voice) => {
    const { asked, sounder, press } = server()
    expect(await press('cartesia', voice)).toBe('failed')
    expect([asked.length, sounder.played]).toEqual([0, 0])
  })

  it('does not read the kept choice, and asks no page of voices', async () => {
    const { asked, kept, press } = server()
    await press('cartesia', 'second_of_page')
    await press('elevenlabs', 'other_voice_4')
    expect(kept).toHaveBeenCalledTimes(0)
    expect(asked.map(({ path }) => path)).toEqual([ALOUD, ALOUD])
  })

  it('ends its request when it is silenced, and a second voice is a request of its own', async () => {
    const signals: AbortSignal[] = []
    const { asked, door } = server((init) => {
      signals.push(init?.signal as AbortSignal)
      return new Promise<Response>(() => {})
    })
    const first = door.heard('cartesia', 'second_of_page')
    const second = door.heard('cartesia', 'second_of_page')
    if (first === 'failed' || second === 'failed') throw new Error('an id of a voice was refused')
    first.speaker.speak(HEARD_SENTENCE, () => {})
    await vi.waitFor(() => expect(signals).toHaveLength(1))
    first.speaker.silence()
    expect(signals.filter((signal) => signal.aborted)).toHaveLength(1)
    second.speaker.speak(HEARD_SENTENCE, () => {})
    await vi.waitFor(() => expect(signals).toHaveLength(2))
    expect([asked.length, signals.filter((signal) => signal.aborted).length]).toEqual([2, 1])
  })

  it.each([
    [429, true],
    [404, false],
    [502, false],
  ])('tells that it failed and whether the server answered that it was asked too often, and no word of the server: %i', async (status, often) => {
    const { press } = server(() => refusal(status))
    expect(await press('cartesia', 'second_of_page')).toEqual({ told: ['began', 'failed'], often })
  })

  it('leaves what the door says of a chosen voice that the service does not have as it stood', async () => {
    const { door, press } = server(() => refusal(404))
    const chosen = await door.speaker('cartesia')
    if (typeof chosen === 'string') throw new Error('the kept voice was not read')
    const told: string[] = []
    chosen.speak('Added Gate after Builder.', (news) => told.push(news))
    await vi.waitFor(() => expect(told).toEqual(['began', 'failed']))
    expect(door.voiceGone()?.id).toBe('cartesia')
    await press('elevenlabs', 'second_of_page')
    expect(door.voiceGone()?.id).toBe('cartesia')
  })

  it('does not say that a chosen voice is gone where its own line is answered 404', async () => {
    const { door, press } = server(() => refusal(404))
    await press('cartesia', 'second_of_page')
    expect(door.voiceGone()).toBeNull()
  })
})
