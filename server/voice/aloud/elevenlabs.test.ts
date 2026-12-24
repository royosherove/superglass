import { describe, expect, it, vi } from 'vitest'
import { rowClock } from '../testing/plainPage'
import { STAND_IN_SOUND, STAND_IN_VOICES, startStandInElevenLabs } from '../testing/standInElevenLabs'
import type { Told } from '../testing/standInElevenLabs'
import { OWN_LIST, ownLine, service } from '../testing/voiceServer'
import { ANSWER_MS, askOnly } from './ask'
import type { Ask } from './ask'
import { ELEVENLABS_SERVERS, elevenLabs, MODEL, SOUND, VOICES_A_PAGE } from './elevenlabs'
import { FAULTS } from './provider'
import type { Fault } from './provider'
import { LINES_A_MINUTE, LINES_AT_ONCE, LISTS_A_MINUTE, MOST_CHARACTERS, MOST_VOICES } from './routes'
import type { After } from './routes'

/** A key that no service ever gave: plainly made up. */
const KEY = 'made-up-key-of-no-service-0001'
const LINE = { provider: 'elevenlabs', voice: 'juniper-01', text: 'Add a gate after the builder.' }
const READY = 'GET /v2/voices?page_size=1&include_total_count=false'
const PAGE = `GET /v2/voices?page_size=${VOICES_A_PAGE}&include_total_count=false`

/** So many made-up voices, each with a name and a language. */
const manyVoices = (count: number) => Array.from({ length: count }, (_, at) => ({ voice_id: `made-${at}`, name: `Made ${at}`, labels: { language: 'en' }, preview_url: 'http://127.0.0.1:1/preview.mp3' }))

/** The voice service with ElevenLabs handed in, and the stand-in that it asks. */
async function road({ boundMs = ANSWER_MS, after, now, loopbackOnly = true, ...standInHas }: { boundMs?: number; after?: After; now?: () => number; loopbackOnly?: boolean; voices?: unknown[]; firstPageMore?: number } = {}) {
  const standIn = await startStandInElevenLabs(KEY, standInHas)
  const provider = elevenLabs(askOnly([{ host: '127.0.0.1', port: standIn.port }], boundMs), KEY, standIn.url)
  const url = await service({}, loopbackOnly, { providers: [provider], after, now })
  const aloud = (line: unknown = LINE, headers: Record<string, string> = {}, signal?: AbortSignal) =>
    fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url), ...headers }, body: JSON.stringify(line), signal })
  const voices = (query = '', headers: Record<string, string> = OWN_LIST) => fetch(`${url}/api/voice/voices${query}`, { headers })
  const doors = () => standIn.asked.map(({ method, path }) => `${method} ${path}`)
  return { standIn, provider, url, aloud, voices, doors }
}

/** The status and the sentence of an answer that is no sound. */
const said = async (answer: Response) => [answer.status, ((await answer.json()) as { error?: string }).error]
const sentence = (fault: Fault) => [FAULTS[fault].status, FAULTS[fault].error]

describe('ElevenLabs as a speech service', () => {
  it('is named by one word and one name, and says in one sentence of 120 letters at the most what the service keeps', () => {
    const { id, name, keeps } = elevenLabs(async () => 'failed', KEY, ELEVENLABS_SERVERS[0])
    expect([id, name]).toEqual(['elevenlabs', 'ElevenLabs'])
    expect(keeps.length).toBeLessThanOrEqual(120)
    expect(keeps).toMatch(/^By default ElevenLabs keeps [^.]*\.$/)
  })

  it('knows five servers of the service, the usual one first, each https and a host alone', () => {
    expect(ELEVENLABS_SERVERS).toHaveLength(5)
    expect(ELEVENLABS_SERVERS[0]).toBe('https://api.elevenlabs.io')
    for (const server of ELEVENLABS_SERVERS) expect(server).toMatch(/^https:\/\/api\.([a-z]+\.)*elevenlabs\.io$/)
  })

  it('is listed as ready after one request that asks for one voice and no count', async () => {
    const { standIn, provider, voices, doors } = await road()
    const list = await voices()
    expect([list.status, await list.json()]).toEqual([200, { providers: [{ id: 'elevenlabs', name: 'ElevenLabs', keeps: provider.keeps, ready: true }] }])
    expect(doors()).toEqual([READY])
    expect(standIn.asked[0].headers['xi-api-key']).toBe(KEY)
  })

  it('hands a page of voices on as id, name and language alone, and the page that follows by its word', async () => {
    const { standIn, voices, doors } = await road()
    const [first, second, third] = STAND_IN_VOICES
    // The ready request comes first and is answered as usual: the page that the row writes is the answer after it.
    const page = { voices: [first, second, third], has_more: true, next_page_token: 'the word of page two', total_count: 6 }
    const told: Told[] = [{ page: { voices: [], has_more: false } }, { page }]
    standIn.next(...told)
    const one = await voices('?provider=elevenlabs')
    expect([one.status, await one.json()]).toEqual([
      200,
      {
        voices: [
          { id: 'juniper-01', name: 'Juniper', language: 'en' },
          { id: 'marlow_02', name: 'Marlow', language: 'de' },
          { id: 'quill-03', name: 'Quill', language: 'fr' },
        ],
        next: 'the word of page two',
      },
    ])
    const two = await voices(`?provider=elevenlabs&after=${encodeURIComponent('the word of page two')}`)
    expect(two.status).toBe(200)
    expect(doors()).toEqual([READY, PAGE, READY, `${PAGE}&next_page_token=the%20word%20of%20page%20two`])
  })

  it('names a voice that has no name by its id, and hands an empty language for a voice whose labels name none', async () => {
    const { voices } = await road()
    const { voices: all, next } = (await (await voices('?provider=elevenlabs')).json()) as { voices: unknown[]; next?: string }
    expect(all.slice(4)).toEqual([
      { id: 'thatch-05', name: 'thatch-05', language: 'es' },
      { id: 'wren-06', name: 'Wren', language: '' },
    ])
    expect([all.length, next]).toEqual([6, undefined])
  })

  it('walks the list of the service page by page, and keeps a first page that holds five voices more than it asked for', async () => {
    const { voices } = await road({ voices: manyVoices(VOICES_A_PAGE + 15), firstPageMore: 5 })
    const first = (await (await voices('?provider=elevenlabs')).json()) as { voices: { id: string }[]; next?: string }
    expect([first.voices.length, first.voices.at(-1)?.id, first.next]).toEqual([VOICES_A_PAGE + 5, `made-${VOICES_A_PAGE + 4}`, `from-${VOICES_A_PAGE + 5}`])
    const second = (await (await voices(`?provider=elevenlabs&after=${first.next}`)).json()) as { voices: { id: string }[]; next?: string }
    expect([second.voices.length, second.voices[0].id, second.next]).toEqual([10, `made-${VOICES_A_PAGE + 5}`, undefined])
  })

  it('looks at no more places of a page than the road tells the app voices, and leaves out a voice whose id the road does not take', async () => {
    const { standIn, provider, voices } = await road()
    standIn.next({ page: { voices: manyVoices(MOST_VOICES + 50), has_more: false } })
    const long = await provider.voices()
    expect((long as { voices: unknown[] }).voices).toHaveLength(MOST_VOICES)
    standIn.next({ page: { voices: [] } }, { page: { voices: [{ voice_id: 'an id with spaces', name: 'Odd' }, { name: 'No id' }, 'no voice', null, STAND_IN_VOICES[0]], has_more: false, next_page_token: 'a word that is not handed on' } })
    expect(await (await voices('?provider=elevenlabs')).json()).toEqual({ voices: [{ id: 'juniper-01', name: 'Juniper', language: 'en' }] })
  })

  it('writes the id of a voice into the path and the word after into the query as text of an address', async () => {
    const urls: string[] = []
    const ask: Ask = async (url) => (urls.push(url), 'failed')
    const provider = elevenLabs(ask, KEY, 'http://127.0.0.1:9')
    await provider.speak('A line.', 'a/b?c#d', new AbortController().signal)
    await provider.voices('a b&c=d/e#f')
    expect(urls).toEqual([`http://127.0.0.1:9/v1/text-to-speech/a%2Fb%3Fc%23d/stream?output_format=${SOUND}`, `http://127.0.0.1:9/v2/voices?page_size=${VOICES_A_PAGE}&include_total_count=false&next_page_token=a%20b%26c%3Dd%2Fe%23f`])
  })

  it('makes one request for one line: the voice in the path, the key in one header, the text and the model in the body, and the sound comes back to the byte', async () => {
    const { standIn, aloud } = await road()
    const read = await aloud()
    expect([read.status, read.headers.get('content-type')]).toEqual([200, 'audio/mpeg'])
    expect(Buffer.from(await read.arrayBuffer()).equals(STAND_IN_SOUND)).toBe(true)
    expect(standIn.asked).toHaveLength(1)
    const [{ method, path, headers, body }] = standIn.asked
    expect([method, path]).toEqual(['POST', `/v1/text-to-speech/juniper-01/stream?output_format=${SOUND}`])
    expect(body).toBe(JSON.stringify({ text: LINE.text, model_id: MODEL }))
    expect([MODEL, SOUND]).toEqual(['eleven_flash_v2_5', 'mp3_44100_128'])
    expect(headers['content-type']).toBe('application/json')
    expect(Object.entries(headers).filter(([, value]) => String(value).includes(KEY))).toEqual([['xi-api-key', KEY]])
    expect(`${path} ${body}`).not.toContain(KEY)
  })
})

describe('what ElevenLabs answers where it does not speak', () => {
  /** What the stand-in is told to answer, and the fault that the road says for it. */
  const REFUSALS: [number, Fault][] = [
    [400, 'failed'],
    [401, 'not-signed-in'],
    [402, 'failed'],
    [403, 'not-signed-in'],
    [404, 'no-such-voice'],
    [413, 'too-long'],
    [422, 'failed'],
    [429, 'busy'],
    [500, 'failed'],
    [503, 'failed'],
  ]

  it.each(REFUSALS)('is one standing sentence for the status %i, and nothing that the service said comes out', async (status, fault) => {
    const logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map((way) => vi.spyOn(console, way))
    const { standIn, aloud, voices } = await road()
    const mark = `mark-of-row-${status}`
    const answers: Response[] = []
    standIn.next({ status, mark })
    answers.push(await aloud())
    standIn.next({ status, mark })
    answers.push(await voices('?provider=elevenlabs'))
    standIn.next({ status, mark })
    answers.push(await voices())
    expect(answers.map(({ status: answered }) => answered)).toEqual([FAULTS[fault].status, FAULTS[fault].status, 200])
    const texts = await Promise.all(answers.map(async (answer) => `${answer.status} ${[...answer.headers].flat().join(' ')} ${await answer.text()}`))
    for (const text of texts) for (const word of [KEY, mark, 'refused']) expect(text).not.toContain(word)
    expect([JSON.parse(texts[0].slice(texts[0].indexOf('{'))).error, JSON.parse(texts[1].slice(texts[1].indexOf('{'))).error]).toEqual([FAULTS[fault].error, FAULTS[fault].error])
    expect(JSON.parse(texts[2].slice(texts[2].indexOf('{'))).providers[0]).toMatchObject({ ready: false, missing: FAULTS[fault].error })
    // Each refusal said the key back: the stand-in was sent it, and no line of the console holds a word.
    expect(standIn.asked).toHaveLength(3)
    for (const spy of logged) expect(spy).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('is the sentence of a failed line for a redirect, which is not followed, and for an answer that is no sound', async () => {
    const { standIn, aloud } = await road()
    standIn.next({ redirect: `${standIn.url}/v2/voices?page_size=1` })
    expect(await said(await aloud())).toEqual(sentence('failed'))
    expect(standIn.asked).toHaveLength(1)
    standIn.next({ type: 'text/html' })
    expect(await said(await aloud())).toEqual(sentence('failed'))
    standIn.next({ type: 'application/json' })
    expect(await said(await aloud())).toEqual(sentence('failed'))
    expect(standIn.asked).toHaveLength(3)
  })

  it('is the sentence of a failed list for a page of voices of three million bytes', async () => {
    const { standIn, voices } = await road()
    standIn.next({ page: { voices: [] } }, { bytes: 3 * 1024 * 1024 })
    expect(await said(await voices('?provider=elevenlabs'))).toEqual(sentence('failed'))
  })

  it('is the sentence of no answer where an answer never begins', async () => {
    const { standIn, aloud } = await road({ boundMs: 50 })
    standIn.next({ silent: true })
    expect(await said(await aloud())).toEqual(sentence('no-answer'))
    expect(standIn.held()).toBe(1)
  })

  it('ends a sound that stops in its middle as a sound that broke off, not as a whole one', async () => {
    const { standIn, aloud } = await road()
    standIn.next({ stops: true })
    const read = await aloud()
    expect(read.status).toBe(200)
    await expect(read.arrayBuffer()).rejects.toThrow()
  })
})

describe('the bounds of the road, with ElevenLabs behind it', () => {
  const pageNamed = (name: string) => ({ 'X-Superglass-Client': name })

  it('hold before a byte is sent: a line of 1,001 characters and a request that is not of the app’s own page reach the service with nothing', async () => {
    const { standIn, aloud, voices } = await road()
    expect((await aloud({ ...LINE, text: 'a'.repeat(MOST_CHARACTERS + 1) })).status).toBe(413)
    expect((await aloud(LINE, { Origin: 'http://speech.invalid' })).status).toBe(403)
    expect((await voices('', {})).status).toBe(403)
    expect((await voices('?provider=elevenlabs', { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403)
    expect(standIn.asked).toEqual([])
  })

  it('hold on a server that answers other computers too: it asks the service nothing', async () => {
    const { standIn, aloud, voices } = await road({ loopbackOnly: false })
    expect([(await aloud()).status, (await voices()).status, (await voices('?provider=elevenlabs')).status]).toEqual([403, 403, 403])
    expect(standIn.asked).toEqual([])
  })

  it('send thirty lines in a minute and not the thirty-first', async () => {
    const { standIn, aloud } = await road({ now: () => 5_000 })
    for (let at = 0; at < LINES_A_MINUTE; at++) {
      const read = await aloud()
      expect(read.status).toBe(200)
      await read.arrayBuffer()
    }
    expect((await aloud()).status).toBe(429)
    expect(standIn.asked).toHaveLength(LINES_A_MINUTE)
  })

  it('ask for six lists in a minute and not for the seventh: a list of the services is one request, a page of voices two', async () => {
    const { standIn, voices } = await road({ now: () => 5_000 })
    expect((await voices()).status).toBe(200)
    expect(standIn.asked).toHaveLength(1)
    for (let at = 1; at < LISTS_A_MINUTE; at++) expect((await voices('?provider=elevenlabs')).status).toBe(200)
    expect(standIn.asked).toHaveLength(1 + 2 * (LISTS_A_MINUTE - 1))
    expect([(await voices()).status, (await voices('?provider=elevenlabs')).status]).toEqual([429, 429])
    expect(standIn.asked).toHaveLength(1 + 2 * (LISTS_A_MINUTE - 1))
  })

  it('have four lines with the service at once and not a fifth', async () => {
    // No wait of the road ends by itself in this row: the four lines stay with the stand-in until the row cuts in.
    const { standIn, aloud } = await road({ after: rowClock().after })
    const cutIn = new AbortController()
    const held: Promise<unknown>[] = []
    for (let at = 0; at < LINES_AT_ONCE; at++) {
      standIn.next({ silent: true })
      held.push(aloud(LINE, pageNamed(`page-${at}`), cutIn.signal).catch(() => 'cut'))
      await expect.poll(() => standIn.held()).toBe(at + 1)
    }
    expect((await aloud(LINE, pageNamed('a-fifth-page'))).status).toBe(429)
    expect(standIn.asked).toHaveLength(LINES_AT_ONCE)
    cutIn.abort()
    expect(await Promise.all(held)).toEqual(['cut', 'cut', 'cut', 'cut'])
  })
})
