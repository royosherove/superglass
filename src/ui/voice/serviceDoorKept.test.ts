import { describe, expect, it, vi } from 'vitest'
import { serviceDoor } from './serviceDoor'
import type { SpeechServiceId } from './words'

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const voice = (id: string, name = `Name of ${id}`, language = 'en') => ({ id, name, language })
const PAGE = { voices: [voice('first_of_page'), voice('second_of_page')] }
const PAGES = '/api/voice/voices?provider='
const LINE = 'Added Gate after Builder.'

/** A server of the two routes with what it was asked, a sounder that makes no sound, and a choice that a row keeps and changes. */
function server({ voices = () => json(PAGE), aloud = () => new Response(Uint8Array.from([1, 2]), { headers: { 'content-type': 'audio/mpeg' } }) }: { voices?: () => Response; aloud?: () => Response } = {}) {
  const asked: { path: string; init?: RequestInit }[] = []
  const fetch = async (path: string, init?: RequestInit): Promise<Response> => {
    asked.push({ path, init })
    return path.startsWith(PAGES) ? voices() : aloud()
  }
  const chosen: Partial<Record<SpeechServiceId, unknown>> = {}
  const sounder = { played: 0, ready: () => {}, play: () => void sounder.played++, silence: () => {} }
  const door = serviceDoor({ fetch, sounder, kept: (service) => (chosen[service] ?? null) as string | null })
  /** One press of the row of a service and its line, until the line is over. */
  const press = async (service: SpeechServiceId): Promise<string[]> => {
    const speaker = await door.speaker(service)
    if (typeof speaker === 'string') return [speaker]
    const told: string[] = []
    speaker.speak(LINE, (news) => told.push(news))
    await vi.waitFor(() => expect(told.length + sounder.played).toBeGreaterThan(1))
    return told
  }
  const pages = (): string[] => asked.filter((one) => one.path.startsWith(PAGES)).map((one) => one.path.slice(PAGES.length))
  const lines = (): unknown[] => asked.filter((one) => one.path === '/api/voice/aloud').map((one) => JSON.parse(String(one.init?.body)))
  return { asked, chosen, door, press, pages, lines }
}

describe('a press of the row of a speech service, with the voice that a person chose', () => {
  it.each(['elevenlabs', 'cartesia'] as const)('asks no page of voices and sends one line that bears the chosen voice: the row of %s', async (service) => {
    const { asked, chosen, press, pages, lines } = server()
    chosen[service] = 'chosen_voice_9'
    await press(service)
    expect([pages(), lines(), asked.length]).toEqual([[], [{ provider: service, voice: 'chosen_voice_9', text: LINE }], 1])
  })

  it('with none chosen asks one page and reads with its first voice, and asks no page at a second press', async () => {
    const { press, pages, lines } = server()
    await press('cartesia')
    await press('cartesia')
    expect([pages(), lines()]).toEqual([['cartesia'], [1, 2].map(() => ({ provider: 'cartesia', voice: 'first_of_page', text: LINE }))])
  })

  it('reads each row with its own: a voice chosen for one service is never sent to the other', async () => {
    const { chosen, press, pages, lines } = server()
    chosen.elevenlabs = 'chosen_for_eleven'
    await press('cartesia')
    await press('elevenlabs')
    expect([pages(), lines()]).toEqual([['cartesia'], [{ provider: 'cartesia', voice: 'first_of_page', text: LINE }, { provider: 'elevenlabs', voice: 'chosen_for_eleven', text: LINE }]])
  })

  it('reads with the choice as it stands at each press: changed between two presses, the second line bears the new voice, and taken back, the next reads with the first voice of one page', async () => {
    const { chosen, press, pages, lines } = server()
    chosen.elevenlabs = 'chosen_a'
    await press('elevenlabs')
    chosen.elevenlabs = 'chosen_b'
    await press('elevenlabs')
    expect(pages()).toEqual([])
    delete chosen.elevenlabs
    await press('elevenlabs')
    expect([pages(), lines().map((line) => (line as { voice: string }).voice)]).toEqual([['elevenlabs'], ['chosen_a', 'chosen_b', 'first_of_page']])
  })

  it.each<[string, unknown]>([
    ['nothing', ''],
    ['101 signs', 'a'.repeat(101)],
    ['a slash', 'voice/one'],
    ['a name of the prototype', '__proto__'],
    ['a number', 42],
    ['the id of the other service', 'cartesia'],
  ])('is the press of today where the choice that it is handed is %s: one page, the first voice', async (_what, wrong) => {
    const { chosen, press, pages, lines } = server()
    chosen.elevenlabs = wrong
    await press('elevenlabs')
    expect([pages(), lines()]).toEqual([['elevenlabs'], [{ provider: 'elevenlabs', voice: 'first_of_page', text: LINE }]])
  })

  it('learns from the status alone that the service does not have the chosen voice: the line fails, nothing is asked after it, and the next press forgets it', async () => {
    const { asked, chosen, door, press } = server({ aloud: () => json({ error: 'A word of the server that nobody reads.' }, 404) })
    chosen.cartesia = 'chosen_gone'
    expect(door.voiceGone()).toBeNull()
    expect(await press('cartesia')).toEqual(['began', 'failed'])
    expect([door.voiceGone()?.id, asked.length, chosen.cartesia]).toEqual(['cartesia', 1, 'chosen_gone'])
    delete chosen.cartesia
    await door.speaker('elevenlabs')
    expect(door.voiceGone()).toBeNull()
  })

  it.each<[string, number, boolean]>([
    ['404 with no chosen voice', 404, false],
    ['502 with a chosen voice', 502, true],
    ['429 with a chosen voice', 429, true],
  ])('says nothing of a chosen voice for a line that is answered %s', async (_what, status, withChoice) => {
    const { chosen, door, press } = server({ aloud: () => json({}, status) })
    if (withChoice) chosen.elevenlabs = 'chosen_a'
    expect(await press('elevenlabs')).toEqual(['began', 'failed'])
    expect(door.voiceGone()).toBeNull()
  })

  it('is the door of today where it is handed no choice: nothing is ever said of a chosen voice', async () => {
    const asked: string[] = []
    const door = serviceDoor({ fetch: async (path) => (asked.push(path), json(PAGE)), sounder: { ready: () => {}, play: () => {}, silence: () => {} } })
    await door.speaker('cartesia')
    expect([asked, door.voiceGone()]).toEqual([['/api/voice/voices?provider=cartesia'], null])
  })
})

describe('one page of the voices of a speech service, for Settings', () => {
  it('asks the page of that service alone, with nothing but the address, no redirect and nothing kept, and ends with its signal', async () => {
    const { asked, door } = server()
    const ends = new AbortController()
    expect(await door.voicesPage('cartesia', ends.signal)).toEqual({ voices: [voice('first_of_page'), voice('second_of_page')], first: 'Name of first_of_page', more: false })
    const [{ path, init }] = asked
    expect([asked.length, path, init?.method, init?.body, init?.cache, init?.redirect, init?.signal]).toEqual([1, '/api/voice/voices?provider=cartesia', undefined, undefined, 'no-store', 'error', ends.signal])
  })

  it('keeps of 250 voices the first 200, and says that the list is not all where it was cut or the service names a next page', async () => {
    const many = Array.from({ length: 250 }, (_, at) => voice(`made_${at}`))
    const cut = await server({ voices: () => json({ voices: many }) }).door.voicesPage('elevenlabs')
    const next = await server({ voices: () => json({ voices: [voice('only')], next: 'page-two' }) }).door.voicesPage('elevenlabs')
    if (typeof cut === 'string' || typeof next === 'string') throw new Error('no page')
    expect([cut.voices.length, cut.voices[199].id, cut.more, next.more]).toEqual([200, 'made_199', true, true])
  })

  it('keeps a voice once, only where its id is one, and cuts a name and a language to 100 signs without leaving half a sign', async () => {
    const long = `${'n'.repeat(99)}${String.fromCodePoint(0x1f600)}${'m'.repeat(5000)}`
    const answer = { voices: [voice('good_one', long, 'l'.repeat(300)), voice('good_one', 'Again'), voice('bad one'), voice('constructor'), voice('cartesia'), { id: 7, name: 'Seven' }, null, 'text', { id: 'good_two', name: 7, language: null }] }
    const page = await server({ voices: () => json(answer) }).door.voicesPage('elevenlabs')
    expect(page).toEqual({ voices: [{ id: 'good_one', name: 'n'.repeat(99), language: 'l'.repeat(100) }, { id: 'good_two', name: '', language: '' }], first: 'n'.repeat(99), more: false })
  })

  it('names no first voice where the first of the page is none that a press would read with', async () => {
    const page = await server({ voices: () => json({ voices: [voice('bad one'), voice('good_one')] }) }).door.voicesPage('elevenlabs')
    expect(page).toEqual({ voices: [voice('good_one')], first: '', more: false })
  })

  it.each<[number, string]>([
    [404, 'none'],
    [429, 'often'],
    [502, 'failed'],
    [401, 'failed'],
  ])('reads of an answer of %i its status alone: %s', async (status, says) => {
    expect(await server({ voices: () => json({ error: 'A word of the server.', voices: [voice('good_one')] }, status) }).door.voicesPage('cartesia')).toBe(says)
  })

  it('is failed where the answer holds no list, cannot be read, or the request ends', async () => {
    expect(await server({ voices: () => json({ voices: 'none' }) }).door.voicesPage('cartesia')).toBe('failed')
    expect(await server({ voices: () => new Response('<p>', { status: 200 }) }).door.voicesPage('cartesia')).toBe('failed')
    expect(await server({ voices: () => { throw new DOMException('ended', 'AbortError') } }).door.voicesPage('cartesia')).toBe('failed')
  })
})
