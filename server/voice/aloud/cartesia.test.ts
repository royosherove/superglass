import { describe, expect, it, vi } from 'vitest'
import { importsOf } from '../../../src/testing/imports'
import { LEFT_OUT } from '../../../src/voice/aloud/withoutSecrets'
import { manyVoices, STAND_IN_SOUND, STAND_IN_VOICES, startStandInCartesia } from '../testing/standInCartesia'
import type { Told } from '../testing/standInElevenLabs'
import { OWN_LIST, ownLine, service } from '../testing/voiceServer'
import { ANSWER_MS, askOnly } from './ask'
import type { Ask } from './ask'
import { cartesia, CARTESIA_SERVER, MODEL, SOUND, VERSION, VOICES_A_PAGE } from './cartesia'
import { FAULTS } from './provider'
import type { Fault } from './provider'
import { MOST_CHARACTERS, MOST_VOICES } from './routes'

/** A key that no service ever gave: plainly made up. */
const KEY = 'made-up-key-of-no-service-0006'
const [BRAMBLE, FENNEL, HOLLIS, LINDEN, UNNAMED, OSIER] = STAND_IN_VOICES
const LINE = { provider: 'cartesia', voice: BRAMBLE.id, text: 'Add a gate after the builder.' }
const READY = 'GET /voices?limit=1'
const PAGE = `GET /voices?limit=${VOICES_A_PAGE}`
/** An answer to the ready request that comes before a page: the page that a row writes is the answer after it. */
const READY_ANSWER: Told = { page: { data: [], has_more: false } }

/** The voice service with Cartesia handed in, and the stand-in that it asks. */
async function road({ boundMs = ANSWER_MS, loopbackOnly = true, voices: listed }: { boundMs?: number; loopbackOnly?: boolean; voices?: unknown[] } = {}) {
  const standIn = await startStandInCartesia(KEY, { voices: listed })
  const provider = cartesia(askOnly([{ host: '127.0.0.1', port: standIn.port }], boundMs), KEY, standIn.url)
  const url = await service({}, loopbackOnly, { providers: [provider] })
  const aloud = (line: unknown = LINE, headers: Record<string, string> = {}) =>
    fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url), ...headers }, body: JSON.stringify(line) })
  const voices = (query = '', headers: Record<string, string> = OWN_LIST) => fetch(`${url}/api/voice/voices${query}`, { headers })
  const doors = () => standIn.asked.map(({ method, path }) => `${method} ${path}`)
  /** The page of voices that the app is told where the service answers this. */
  const pageFor = async (answered: unknown) => {
    standIn.next(READY_ANSWER, { page: answered })
    return (await (await voices('?provider=cartesia')).json()) as { voices: { id: string; name: string; language: string }[]; next?: string }
  }
  /** What the service was sent as the text of each line. */
  const transcripts = () => standIn.asked.map(({ body }) => (JSON.parse(body) as { transcript: string }).transcript)
  return { standIn, provider, url, aloud, voices, doors, pageFor, transcripts }
}

/** The status and the sentence of an answer that is no sound. */
const said = async (answer: Response) => [answer.status, ((await answer.json()) as { error?: string }).error]
const sentence = (fault: Fault) => [FAULTS[fault].status, FAULTS[fault].error]

describe('Cartesia as a speech service', () => {
  it('is named by one word and one name, and says in one sentence of 120 letters at the most what the service may keep', () => {
    const { id, name, keeps } = cartesia(async () => 'failed', KEY, CARTESIA_SERVER)
    expect([id, name]).toEqual(['cartesia', 'Cartesia'])
    expect(keeps.length).toBeLessThanOrEqual(120)
    expect(keeps).toBe('Cartesia may keep the text and the sound unless your organisation has switched on Zero Data Retention.')
  })

  it('knows one server of the service, https and a host alone, and one version of its doors', () => {
    expect([CARTESIA_SERVER, VERSION]).toEqual(['https://api.cartesia.ai', '2026-08-14'])
  })

  it('is written with the asker, the contract and the road of its folder, and with nothing else', () => {
    expect(
      importsOf('server/voice/aloud/cartesia.ts')
        .map(({ from }) => from)
        .sort(),
    ).toEqual(['./ask', './ask', './provider', './routes'])
  })

  it('is listed as ready after one request that asks for one voice, with the version and the key in a header each', async () => {
    const { standIn, provider, voices, doors } = await road()
    const list = await voices()
    expect([list.status, await list.json()]).toEqual([200, { providers: [{ id: 'cartesia', name: 'Cartesia', keeps: provider.keeps, ready: true }] }])
    expect(doors()).toEqual([READY])
    expect([standIn.asked[0].headers.authorization, standIn.asked[0].headers['cartesia-version']]).toEqual([`Bearer ${KEY}`, VERSION])
  })

  it('hands a page of three voices on as id, name and language alone, and the page that follows by its word', async () => {
    const { voices, doors, pageFor } = await road()
    expect(await pageFor({ data: [BRAMBLE, FENNEL, HOLLIS], has_more: true, next_page: HOLLIS.id })).toEqual({
      voices: [
        { id: BRAMBLE.id, name: 'Bramble', language: 'en' },
        { id: FENNEL.id, name: 'Fennel', language: 'de' },
        { id: HOLLIS.id, name: 'Hollis', language: 'fr' },
      ],
      next: HOLLIS.id,
    })
    const two = (await (await voices(`?provider=cartesia&after=${HOLLIS.id}`)).json()) as { voices: { id: string }[]; next?: string }
    expect([two.voices.map(({ id }) => id), two.next]).toEqual([[LINDEN.id, UNNAMED.id, OSIER.id], undefined])
    expect(doors()).toEqual([READY, PAGE, READY, `${PAGE}&starting_after=${HOLLIS.id}`])
  })

  it('names a voice that has no name by its id, and tells its language, else the locale of its native accent, else none', async () => {
    const { voices } = await road()
    const { voices: all, next } = (await (await voices('?provider=cartesia')).json()) as { voices: unknown[]; next?: string }
    expect(all.slice(3)).toEqual([
      { id: LINDEN.id, name: 'Linden', language: 'es-ES' },
      { id: UNNAMED.id, name: UNNAMED.id, language: 'it' },
      { id: OSIER.id, name: 'Osier', language: '' },
    ])
    expect([all.length, next]).toEqual([6, undefined])
  })

  it.each<[string, Record<string, unknown>, string | undefined]>([
    ['more and a next page', { has_more: true, next_page: 'the-word-of-page-two' }, 'the-word-of-page-two'],
    ['more and no next page', { has_more: true }, FENNEL.id],
    ['more and a next page that is no text', { has_more: true, next_page: 7 }, FENNEL.id],
    ['more and an empty next page', { has_more: true, next_page: '' }, FENNEL.id],
    ['no more and a next page', { has_more: false, next_page: 'a-word-that-is-not-handed-on' }, undefined],
    ['no word on more', { next_page: 'a-word-that-is-not-handed-on' }, undefined],
  ])('begins the page that follows where the service says %s: by its word, else by the id of the last voice of the page', async (_what, has, next) => {
    const { pageFor } = await road()
    const page = await pageFor({ data: [BRAMBLE, FENNEL], ...has })
    expect([page.voices.length, page.next]).toEqual([2, next])
  })

  it('reads the list under the word data: an answer whose data is no list is a page of no voices', async () => {
    const { pageFor } = await road()
    expect(await pageFor({ data: 'no list', has_more: false })).toEqual({ voices: [] })
    expect(await pageFor({ voices: [BRAMBLE], has_more: false })).toEqual({ voices: [] })
    expect(await pageFor({ data: { 0: BRAMBLE, length: 1 }, has_more: true })).toEqual({ voices: [] })
  })

  it('walks the list of the service page by page', async () => {
    const all = manyVoices(VOICES_A_PAGE + 15)
    const { voices } = await road({ voices: all })
    const first = (await (await voices('?provider=cartesia')).json()) as { voices: { id: string }[]; next?: string }
    expect([first.voices.length, first.next]).toEqual([VOICES_A_PAGE, all[VOICES_A_PAGE - 1].id])
    const second = (await (await voices(`?provider=cartesia&after=${first.next}`)).json()) as { voices: { id: string }[]; next?: string }
    expect([second.voices.length, second.voices[0].id, second.next]).toEqual([15, all[VOICES_A_PAGE].id, undefined])
  })

  it('looks at no more places of a page than the road tells the app voices, and leaves out a voice whose id the road does not take while the rest of its page stays', async () => {
    const { standIn, provider, pageFor } = await road()
    standIn.next({ page: { data: manyVoices(MOST_VOICES + 50), has_more: false } })
    expect(((await provider.voices()) as { voices: unknown[] }).voices).toHaveLength(MOST_VOICES)
    expect(await pageFor({ data: [{ id: 'an id with spaces', name: 'Odd' }, { name: 'No id' }, 'no voice', null, BRAMBLE], has_more: false })).toEqual({ voices: [{ id: BRAMBLE.id, name: 'Bramble', language: 'en' }] })
  })

  it('writes the word after into the query as text of an address, asks for no preview, and asks one path for every line', async () => {
    const urls: string[] = []
    const ask: Ask = async (url) => (urls.push(url), 'failed')
    const provider = cartesia(ask, KEY, 'http://127.0.0.1:9')
    await provider.voices('a b&c=d/e#f')
    await provider.speak('A line.', 'a/b?c#d', new AbortController().signal)
    expect(urls).toEqual([`http://127.0.0.1:9/voices?limit=${VOICES_A_PAGE}&starting_after=a%20b%26c%3Dd%2Fe%23f`, 'http://127.0.0.1:9/tts/bytes'])
    expect(urls.join(' ')).not.toContain('expand')
  })

  it('makes one request for one line: four words in the body, the key in one header and nowhere else, and the sound comes back to the byte as audio/mpeg', async () => {
    const { standIn, aloud } = await road()
    const read = await aloud()
    expect([read.status, read.headers.get('content-type')]).toEqual([200, 'audio/mpeg'])
    expect(Buffer.from(await read.arrayBuffer()).equals(STAND_IN_SOUND)).toBe(true)
    expect(standIn.asked).toHaveLength(1)
    const [{ method, path, headers, body }] = standIn.asked
    expect([method, path]).toEqual(['POST', '/tts/bytes'])
    expect(body).toBe(JSON.stringify({ model_id: MODEL, transcript: LINE.text, voice: BRAMBLE.id, output_format: SOUND }))
    expect([MODEL, SOUND]).toEqual(['sonic-3.6', { container: 'mp3', sample_rate: 44100, bit_rate: 128000 }])
    expect([headers['content-type'], headers['cartesia-version']]).toEqual(['application/json', VERSION])
    expect(Object.entries(headers).filter(([, value]) => String(value).includes(KEY))).toEqual([['authorization', `Bearer ${KEY}`]])
    expect(`${path} ${body}`).not.toContain(KEY)
  })

  it('speaks a line that only talks of a password or a key to the letter', async () => {
    const { aloud, transcripts } = await road()
    const text = 'Keep the password of the judge and the key of the builder out of the drawing.'
    await (await aloud({ ...LINE, text })).arrayBuffer()
    expect(transcripts()).toEqual([text])
  })
})

describe('what Cartesia answers where it does not speak', () => {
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
    answers.push(await voices('?provider=cartesia'))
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

  it('is the sentence of a failed line for a redirect, which is not followed: a second stand-in at that address is asked nothing', async () => {
    const { standIn, aloud } = await road()
    const other = await startStandInCartesia(KEY)
    standIn.next({ redirect: `${other.url}/tts/bytes` })
    expect(await said(await aloud())).toEqual(sentence('failed'))
    expect([standIn.asked.length, other.asked.length]).toEqual([1, 0])
  })

  it.each([['audio/mpeg'], ['audio/mp3'], ['audio/mpeg; charset=binary'], ['AUDIO/MPEG'], ['audio/x-made-up']])('hands a sound that the service names %s to the page as audio/mpeg', async (type) => {
    const { standIn, aloud } = await road()
    standIn.next({ type })
    const read = await aloud()
    expect([read.status, read.headers.get('content-type'), await read.text()]).toEqual([200, 'audio/mpeg', 'this is no sound'])
  })

  it.each([['text/html'], ['application/json'], ['video/mpeg'], ['audio'], ['']])('is the sentence of a failed line for an answer of the type "%s", which is no sound', async (type) => {
    const { standIn, aloud } = await road()
    standIn.next({ type })
    expect(await said(await aloud())).toEqual(sentence('failed'))
    expect(standIn.asked).toHaveLength(1)
  })

  it('is the sentence of a failed list for a page of voices of three million bytes', async () => {
    const { standIn, voices } = await road()
    standIn.next(READY_ANSWER, { bytes: 3 * 1024 * 1024 })
    expect(await said(await voices('?provider=cartesia'))).toEqual(sentence('failed'))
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

  it('is the sentence of no such voice for an id that the service does not have, and nothing is thrown', async () => {
    const { aloud } = await road()
    expect(await said(await aloud({ ...LINE, voice: 'juniper-01' }))).toEqual(sentence('no-such-voice'))
  })
})

describe('the stand-in of Cartesia', () => {
  it('answers 401 to a request that does not bear its key and 400 to one without the version of its doors', async () => {
    const standIn = await startStandInCartesia(KEY)
    const ask = (headers: Record<string, string>) => fetch(`${standIn.url}/voices?limit=1`, { headers })
    const [noKey, otherKey, noVersion, both] = [await ask({ 'Cartesia-Version': VERSION }), await ask({ Authorization: 'Bearer another-made-up-key', 'Cartesia-Version': VERSION }), await ask({ Authorization: `Bearer ${KEY}` }), await ask({ Authorization: `Bearer ${KEY}`, 'Cartesia-Version': VERSION })]
    expect([noKey.status, otherKey.status, noVersion.status, both.status]).toEqual([401, 401, 400, 200])
    expect(standIn.asked).toHaveLength(4)
  })
})

describe('the bounds of the road, with Cartesia behind it', () => {
  it('hold before a byte is sent: a line of 1,001 characters and a request that is not of the app’s own page reach the service with nothing', async () => {
    const { standIn, aloud, voices } = await road()
    expect((await aloud({ ...LINE, text: 'a'.repeat(MOST_CHARACTERS + 1) })).status).toBe(413)
    expect((await aloud(LINE, { Origin: 'http://speech.invalid' })).status).toBe(403)
    expect((await voices('', {})).status).toBe(403)
    expect((await voices('?provider=cartesia', { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403)
    expect(standIn.asked).toEqual([])
  })

  it('hold on a server that answers other computers too: it asks the service nothing', async () => {
    const { standIn, aloud, voices } = await road({ loopbackOnly: false })
    expect([(await aloud()).status, (await voices()).status, (await voices('?provider=cartesia')).status]).toEqual([403, 403, 403])
    expect(standIn.asked).toEqual([])
  })
})

describe('a line on its way to Cartesia', () => {
  // Made up, and put together from two halves: no file of the repository holds a key of a true shape.
  const STOPPED = `api_key: ${'zx98'}${'cv76'}`

  it('goes without a line that looks like a secret: the service gets the two other lines to the letter and one sentence in their middle', async () => {
    const { standIn, aloud, transcripts } = await road()
    const read = await aloud({ ...LINE, text: `First the builder.\n${STOPPED}\nThen the judge.` })
    expect(read.status).toBe(200)
    await read.arrayBuffer()
    expect(transcripts()).toEqual([`First the builder.\n${LEFT_OUT}\nThen the judge.`])
    const sent = standIn.asked.map(({ path, headers, body }) => `${path} ${JSON.stringify(headers)} ${body}`).join(' ')
    for (const word of ['zx98', 'cv76', 'api_key']) expect(sent).not.toContain(word)
    expect(sent.split(LEFT_OUT)).toHaveLength(2)
  })

  it('is handed on byte for byte where nothing in it looks like a secret, with letters of other scripts and marks of no width in it', async () => {
    const { aloud, transcripts } = await road()
    const text = `First the builder.\r\nThen ${String.fromCodePoint(0x200b, 0x4f60, 0x597d, 0x200d, 0x5d0, 0xfeff)} the judge.\n`
    await (await aloud({ ...LINE, text })).arrayBuffer()
    expect(transcripts()).toEqual([text])
  })

  it('is never longer than the longest line once the sentence stands in it', async () => {
    const { aloud, transcripts } = await road()
    const text = `${Array.from({ length: 197 }, () => 'word').join(' ')}\ntoken: ${'zx98'}${'cv76'}`
    expect([...text]).toHaveLength(MOST_CHARACTERS)
    await (await aloud({ ...LINE, text })).arrayBuffer()
    const [asked] = transcripts()
    expect([...asked].length).toBeLessThanOrEqual(MOST_CHARACTERS)
    expect(asked.endsWith(`word\n${LEFT_OUT}`)).toBe(true)
  })
})
