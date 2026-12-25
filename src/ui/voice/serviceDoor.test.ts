import { describe, expect, it, vi } from 'vitest'
import { headerNames } from '../../api/wire.mjs'
import type { LineNews } from '../../voice/aloud/player'
import { pageSounder, serviceDoor } from './serviceDoor'

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const SERVICES = {
  providers: [
    { id: 'asleep', name: 'Asleep', keeps: '', ready: false, missing: 'A key.' },
    { id: 'standin', name: 'Stand-in', keeps: '', ready: true },
  ],
}
const VOICES = { voices: [{ id: 'voice_one', name: 'One', language: 'en' }, { id: 'voice_two', name: 'Two', language: 'en' }] }

/** A server of the two routes that the row answers, and a sounder that makes no sound. */
function server(answers: { services?: () => Response | never; voices?: () => Response } = {}) {
  const asked: { path: string; init?: RequestInit }[] = []
  const fetch = async (path: string, init?: RequestInit): Promise<Response> => {
    asked.push({ path, init })
    if (path === '/api/voice/voices') return (answers.services ?? (() => json(SERVICES)))()
    if (path.startsWith('/api/voice/voices?')) return (answers.voices ?? (() => json(VOICES)))()
    return new Response(Uint8Array.from([1, 2]), { headers: { 'content-type': 'audio/mpeg' } })
  }
  const sounder = { readied: 0, played: 0, ready: () => void sounder.readied++, play: () => void sounder.played++, silence: () => {} }
  return { asked, sounder, door: serviceDoor({ fetch, sounder }) }
}

describe('the door of the page to the speech service of its server', () => {
  it('has the sound ready inside the press, then asks the services and one page of the voices of the first that is ready', async () => {
    const { asked, sounder, door } = server()
    const speaker = door.speaker()
    expect([sounder.readied, asked.map((one) => one.path)]).toEqual([1, ['/api/voice/voices']])
    expect(typeof (await speaker)).toBe('object')
    expect(asked.map((one) => one.path)).toEqual(['/api/voice/voices', '/api/voice/voices?provider=standin'])
    expect(asked.every((one) => one.init?.cache === 'no-store')).toBe(true)
  })

  it('asks no list at a later press: the first voice is kept for the visit', async () => {
    const { asked, sounder, door } = server()
    await door.speaker()
    await door.speaker()
    expect([sounder.readied, asked.length]).toEqual([2, 2])
  })

  it('sends a line as one request whose body holds provider, voice and text alone, under a hand of its own name', async () => {
    const { asked, sounder, door } = server()
    const speaker = await door.speaker()
    if (typeof speaker === 'string') throw new Error(speaker)
    const told: LineNews[] = []
    speaker.speak('Added Gate after Builder.', (news) => told.push(news))
    await vi.waitFor(() => expect(sounder.played).toBe(1))
    const { path, init } = asked[2]
    const headers = new Headers(init?.headers)
    expect([asked.length, path, init?.method, init?.cache, headers.get('content-type')]).toEqual([3, '/api/voice/aloud', 'POST', 'no-store', 'application/json'])
    expect(JSON.parse(String(init?.body))).toEqual({ provider: 'standin', voice: 'voice_one', text: 'Added Gate after Builder.' })
    expect(headers.get(headerNames('client')[0])).toMatch(/^aloud-[a-z0-9]+$/)
    expect([init?.signal?.aborted, told]).toEqual([false, ['began']])
  })

  it.each<[string, () => Response]>([
    ['it has none', () => json({ providers: [] })],
    ['none of them is ready', () => json({ providers: [SERVICES.providers[0]] })],
  ])('says that the server has no service that is ready where %s, and asks again at the next press', async (_name, services) => {
    const { asked, door } = server({ services })
    expect([await door.speaker(), await door.speaker(), asked.length]).toEqual(['none', 'none', 2])
  })

  it.each<[string, Parameters<typeof server>[0]]>([
    ['the server refuses the list', { services: () => json({ error: 'Not for this page.' }, 403) }],
    ['the server has had its lists of the minute', { services: () => json({ error: 'Wait.', wait: 1000 }, 429) }],
    ['the list is no list', { services: () => new Response('<p>providers</p>', { headers: { 'content-type': 'text/html' } }) }],
    ['the list names no services', { services: () => json({ voices: [] }) }],
    ['the server does not answer', { services: () => {
      throw new Error('no answer')
    } }],
    ['the service does not list its voices', { voices: () => json({ error: 'The speech service failed.' }, 502) }],
    ['the service has no voice', { voices: () => json({ voices: [] }) }],
    ['the first voice bears an id that is none', { voices: () => json({ voices: [{ id: 'one two', name: 'One', language: 'en' }] }) }],
  ])('says that it failed where %s', async (_name, answers) => {
    expect(await server(answers).door.speaker()).toBe('failed')
  })
})

/** A sound context that makes no sound: what was asked of it. */
function standInContext(state: 'running' | 'suspended' = 'running', decodes = true) {
  const made: Context[] = []
  interface Source {
    started: number
    stopped: number
    onended: (() => void) | null
  }
  class Context {
    state = state
    resumed = 0
    destination = {}
    sources: Source[] = []
    constructor() {
      made.push(this)
    }
    resume(): Promise<void> {
      this.resumed++
      return Promise.resolve()
    }
    decodeAudioData(): Promise<object> {
      return decodes ? Promise.resolve({}) : Promise.reject(new Error('no sound'))
    }
    createBufferSource(): object {
      const source = { buffer: null, started: 0, stopped: 0, onended: null, connect: () => {}, disconnect: () => {}, start: () => void source.started++, stop: () => void source.stopped++ }
      this.sources.push(source)
      return source
    }
  }
  return { made, page: { AudioContext: Context as unknown as typeof AudioContext } }
}

describe('the sound of the page for a line that was fetched', () => {
  const SOUND = new ArrayBuffer(8)

  it('is one context, made at the first press and resumed where the browser holds it', () => {
    const { made, page } = standInContext('suspended')
    const sounder = pageSounder(page)
    expect(made.length).toBe(0)
    sounder.ready()
    sounder.ready()
    expect([made.length, made[0].resumed]).toEqual([1, 2])
  })

  it('plays a sound whole and tells its end', async () => {
    const { made, page } = standInContext()
    const sounder = pageSounder(page)
    const told: string[] = []
    sounder.ready()
    sounder.play(SOUND, (news) => told.push(news))
    await vi.waitFor(() => expect(made[0].sources.map((source) => source.started)).toEqual([1]))
    made[0].sources[0].onended?.()
    expect(told).toEqual(['ended'])
  })

  it('is silent at once and tells nothing of a sound that was silenced', async () => {
    const { made, page } = standInContext()
    const sounder = pageSounder(page)
    const told: string[] = []
    sounder.ready()
    sounder.play(SOUND, (news) => told.push(news))
    await vi.waitFor(() => expect(made[0].sources.length).toBe(1))
    const [source] = made[0].sources
    sounder.silence()
    expect([source.stopped, source.onended, told]).toEqual([1, null, []])
  })

  it.each<[string, ReturnType<typeof standInContext>['page'] | object, boolean]>([
    ['the browser has no sound for a page', {}, true],
    ['the browser holds the sound of the page back', standInContext('suspended').page, true],
    ['no press made the sound ready', standInContext().page, false],
  ])('tells a sound as refused where %s', (_name, page, readied) => {
    const sounder = pageSounder(page)
    const told: string[] = []
    if (readied) sounder.ready()
    sounder.play(SOUND, (news) => told.push(news))
    expect(told).toEqual(['refused'])
  })

  it('tells bytes that are no sound as failed', async () => {
    const sounder = pageSounder(standInContext('running', false).page)
    const told: string[] = []
    sounder.ready()
    sounder.play(SOUND, (news) => told.push(news))
    await vi.waitFor(() => expect(told).toEqual(['failed']))
  })
})
