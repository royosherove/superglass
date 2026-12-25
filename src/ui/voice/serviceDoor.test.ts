import { describe, expect, it, vi } from 'vitest'
import { headerNames } from '../../api/wire.mjs'
import { MOST_SOUND_BYTES } from '../../voice/aloud/fetchedVoice'
import type { LineNews } from '../../voice/aloud/player'
import { pageSounder, serviceDoor } from './serviceDoor'

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const VOICES = { voices: [{ id: 'voice_one', name: 'One', language: 'en' }, { id: 'voice_two', name: 'Two', language: 'en' }] }

/** A server of the routes that a row asks, and a sounder that makes no sound. The list of the services answers too: no press asks it. */
function server(answers: { voices?: () => Response } = {}) {
  const asked: { path: string; init?: RequestInit }[] = []
  const fetch = async (path: string, init?: RequestInit): Promise<Response> => {
    asked.push({ path, init })
    if (path === '/api/voice/voices') return json({ providers: [{ id: 'elevenlabs', name: 'Stand-in', keeps: '', ready: true }] })
    if (path.startsWith('/api/voice/voices?')) return (answers.voices ?? (() => json(VOICES)))()
    return new Response(Uint8Array.from([1, 2]), { headers: { 'content-type': 'audio/mpeg' } })
  }
  const sounder = { readied: 0, played: 0, ready: () => void sounder.readied++, play: () => void sounder.played++, silence: () => {} }
  return { asked, sounder, door: serviceDoor({ fetch, sounder }) }
}

describe('the door of the page to the speech service of its server', () => {
  it('has the sound ready inside the press, then asks one page of the voices of the service of its row, and never the list of the services', async () => {
    const { asked, sounder, door } = server()
    const speaker = door.speaker()
    expect([sounder.readied, asked.map((one) => one.path)]).toEqual([1, ['/api/voice/voices?provider=elevenlabs']])
    expect(typeof (await speaker)).toBe('object')
    expect(asked.map((one) => one.path)).toEqual(['/api/voice/voices?provider=elevenlabs'])
    expect(asked.every((one) => one.init?.cache === 'no-store')).toBe(true)
  })

  it('asks no page at a later press: the first voice is kept for the visit', async () => {
    const { asked, sounder, door } = server()
    await door.speaker()
    await door.speaker()
    expect([sounder.readied, asked.length]).toEqual([2, 1])
  })

  it('keeps a voice for each service: each row asks one page of its own service, once, and a call that names no service is the call of the first', async () => {
    const { asked, door } = server()
    const second = await door.speaker('cartesia')
    const first = await door.speaker()
    expect([await door.speaker('cartesia'), await door.speaker('elevenlabs')]).toEqual([second, first])
    expect(second).not.toBe(first)
    expect(asked.map((one) => one.path)).toEqual(['/api/voice/voices?provider=cartesia', '/api/voice/voices?provider=elevenlabs'])
  })

  it.each(['elevenlabs', 'cartesia'] as const)('sends a line as one request whose body holds provider, voice and text alone, under a hand of its own name: the row of %s', async (provider) => {
    const { asked, sounder, door } = server()
    const speaker = await door.speaker(provider)
    if (typeof speaker === 'string') throw new Error(speaker)
    const told: LineNews[] = []
    speaker.speak('Added Gate after Builder.', (news) => told.push(news))
    await vi.waitFor(() => expect(sounder.played).toBe(1))
    const { path, init } = asked[1]
    const headers = new Headers(init?.headers)
    expect([asked.length, path, init?.method, init?.cache, headers.get('content-type')]).toEqual([2, '/api/voice/aloud', 'POST', 'no-store', 'application/json'])
    expect(JSON.parse(String(init?.body))).toEqual({ provider, voice: 'voice_one', text: 'Added Gate after Builder.' })
    expect(headers.get(headerNames('client')[0])).toMatch(/^aloud-[a-z0-9]+$/)
    expect([init?.signal?.aborted, told]).toEqual([false, ['began']])
  })

  it('follows no redirect: the page of voices and the line are each asked so that a redirect is a fault', async () => {
    const { asked, sounder, door } = server()
    const speaker = await door.speaker()
    if (typeof speaker === 'string') throw new Error(speaker)
    speaker.speak('Added Gate after Builder.', () => {})
    await vi.waitFor(() => expect(sounder.played).toBe(1))
    expect(asked.map((one) => one.init?.redirect)).toEqual(['error', 'error'])
  })

  it('reads a page of voices under the bound of bytes of a sound: a longer one is ended and told as failed', async () => {
    const PIECE = 1 << 20
    const read = { pieces: 0, ended: 0 }
    /** A list of four megabytes more than the bound, a megabyte a piece: it ends by itself, so that no reader of it reads on for ever. */
    const pieces = MOST_SOUND_BYTES / PIECE + 4
    const long = (): Response =>
      new Response(
        new ReadableStream<Uint8Array>(
          {
            pull(to) {
              if (read.pieces === pieces) return to.close()
              read.pieces++
              to.enqueue(new Uint8Array(PIECE).fill(32))
            },
            cancel: () => void read.ended++,
          },
          { highWaterMark: 0 },
        ),
        { headers: { 'content-type': 'application/json' } },
      )
    expect(await server({ voices: long }).door.speaker()).toBe('failed')
    expect([read.pieces, read.ended]).toEqual([MOST_SOUND_BYTES / PIECE + 1, 1])
  })

  it('reads no byte of a page of voices that says a length over that bound', async () => {
    const read = { pieces: 0, ended: 0 }
    const long = (): Response =>
      new Response(
        new ReadableStream<Uint8Array>(
          {
            // Three pieces and no more: a reader that reads on ends with them.
            pull: (to) => (read.pieces === 3 ? to.close() : void (read.pieces++, to.enqueue(new Uint8Array(8)))),
            cancel: () => void read.ended++,
          },
          { highWaterMark: 0 },
        ),
        { headers: { 'content-type': 'application/json', 'content-length': String(MOST_SOUND_BYTES + 1) } },
      )
    expect(await server({ voices: long }).door.speaker()).toBe('failed')
    expect([read.pieces, read.ended]).toEqual([0, 1])
  })

  it('says that the server has no such service where it answers 404 for the page of voices, keeps nothing, and asks again at the next press', async () => {
    const { asked, door } = server({ voices: () => json({ error: 'This server has no such speech service.' }, 404) })
    expect([await door.speaker(), await door.speaker(), asked.map((one) => one.path)]).toEqual(['none', 'none', ['/api/voice/voices?provider=elevenlabs', '/api/voice/voices?provider=elevenlabs']])
  })

  it.each<[string, Parameters<typeof server>[0]]>([
    ['the server refuses the page', { voices: () => json({ error: 'Not for this page.' }, 403) }],
    ['the server has had its lists of the minute', { voices: () => json({ error: 'Wait.', wait: 1000 }, 429) }],
    ['the page is no list', { voices: () => new Response('<p>voices</p>', { headers: { 'content-type': 'text/html' } }) }],
    ['the page names no voices', { voices: () => json({ providers: [] }) }],
    ['the server does not answer', { voices: () => {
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
function standInContext(state: 'running' | 'suspended' = 'running', decodes = true, seconds = 1) {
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
      return decodes ? Promise.resolve({ duration: seconds }) : Promise.reject(new Error('no sound'))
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
  /** The longest sound that the rows let play, in milliseconds. */
  const LONGEST = 12_000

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
    sounder.play(SOUND, (news) => told.push(news), LONGEST)
    await vi.waitFor(() => expect(made[0].sources.map((source) => source.started)).toEqual([1]))
    made[0].sources[0].onended?.()
    expect(told).toEqual(['ended'])
  })

  it('is silent at once and tells nothing of a sound that was silenced', async () => {
    const { made, page } = standInContext()
    const sounder = pageSounder(page)
    const told: string[] = []
    sounder.ready()
    sounder.play(SOUND, (news) => told.push(news), LONGEST)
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
    sounder.play(SOUND, (news) => told.push(news), LONGEST)
    expect(told).toEqual(['refused'])
  })

  it.each<[number, string[], number]>([
    [12, [], 1],
    [12.001, ['failed'], 0],
    [7200, ['failed'], 0],
  ])('plays a sound of %d seconds under a bound of twelve only where it is no longer: told %j, %d sound begun', async (seconds, tells, begun) => {
    const { made, page } = standInContext('running', true, seconds)
    const sounder = pageSounder(page)
    const told: string[] = []
    sounder.ready()
    sounder.play(SOUND, (news) => told.push(news), LONGEST)
    await vi.waitFor(() => expect(made[0].sources.length + told.length).toBe(1))
    expect([told, made[0].sources.length]).toEqual([tells, begun])
  })

  it('tells bytes that are no sound as failed', async () => {
    const sounder = pageSounder(standInContext('running', false).page)
    const told: string[] = []
    sounder.ready()
    sounder.play(SOUND, (news) => told.push(news), LONGEST)
    await vi.waitFor(() => expect(told).toEqual(['failed']))
  })
})
