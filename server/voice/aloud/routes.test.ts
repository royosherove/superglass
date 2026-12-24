import { describe, expect, it } from 'vitest'
import { MOST_LETTERS, THE_REST } from '../../../src/voice/aloud/whatIsRead'
import { rowClock } from '../testing/plainPage'
import { startedStandIn } from '../testing/standInService'
import { MOST_CHARACTERS as STAND_IN_READS, VOICES } from '../testing/stand-in-speech.mjs'
import { OWN_LIST, ownLine, service } from '../testing/voiceServer'
import { ANSWER_MS, MOST_PAGE_BYTES } from './ask'
import { FAULTS } from './provider'
import type { SpeechProvider } from './provider'
import { LINES_AT_ONCE, LINE_MS, MOST_BODY_BYTES, MOST_CHARACTERS, MOST_SOUND_BYTES, MOST_VOICES } from './routes'
import type { After } from './routes'

const LINE = { provider: 'stand-in', voice: 'calm', text: 'Add a gate after the builder.' }
const NO_SUCH_SERVICE = 'This server has no such speech service.'
const NOT_A_LINE = 'A line to read aloud names a provider, a voice and a text, and nothing else.'
const TOO_LONG = 'A line to read aloud is at most 1,000 characters.'
const NO_SUCH_ID = 'A voice is named by its id: letters, digits, - and _.'
/** A line break, a mark that turns the direction of writing, and markup, made from their numbers. */
const HOSTILE = `${String.fromCodePoint(0x0a, 0x202e, 0x3c)}script${String.fromCodePoint(0x3e)}`

/** The voice service with the service of the tests handed in, and the stand-in behind it. */
async function road({ boundMs, signIn, after, now }: { boundMs?: number; signIn?: string; after?: After; now?: () => number } = {}) {
  const { speech, provider } = await startedStandIn(boundMs, signIn)
  return { speech, provider, url: await service({}, true, { providers: [provider], after, now }) }
}

const pageNamed = (name: string) => ({ 'X-Superglass-Client': name })

/** A line and a list as the app's own page at this address asks them, unless a row writes other headers over these. */
const aloud = (url: string, line: unknown = LINE, headers: Record<string, string> = {}, signal?: AbortSignal) =>
  fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url), ...headers }, body: typeof line === 'string' ? line : JSON.stringify(line), signal })

const voices = (url: string, query = '', headers: Record<string, string> = {}) => fetch(`${url}/api/voice/voices${query}`, { headers: { ...OWN_LIST, ...headers } })

/** The status and the sentence of an answer that is no sound. */
const said = async (answer: Response) => [answer.status, ((await answer.json()) as { error?: string }).error]

describe('who may ask for voices and for a line read aloud', () => {
  it.each<[string, (url: string) => Record<string, string>]>([
    ['a page of another site, by its Origin', () => ({ Origin: 'http://speech.invalid' })],
    ['a page of another site, by Sec-Fetch-Site', () => ({ 'Sec-Fetch-Site': 'cross-site' })],
    ['a page served under localhost that asks 127.0.0.1', (url) => ({ Origin: url.replace('127.0.0.1', 'localhost') })],
  ])('is not %s: both routes answer 403 and the service is asked nothing', async (_who, headersOf) => {
    const { url, speech } = await road()
    for (const answer of [await voices(url, '', headersOf(url)), await voices(url, '?provider=stand-in', headersOf(url)), await aloud(url, LINE, headersOf(url))]) expect(answer.status).toBe(403)
    expect(speech.asked).toEqual([])
  })

  it('is not a program that names no page: both routes answer 403 and the service is asked nothing', async () => {
    const { url, speech } = await road()
    const line = await fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(LINE) })
    expect([(await fetch(`${url}/api/voice/voices?provider=stand-in`)).status, line.status]).toEqual([403, 403])
    expect(speech.asked).toEqual([])
  })
})

describe('GET /api/voice/voices', () => {
  it('lists the services that the server was handed, in their order, each with whether it is ready', async () => {
    const { provider } = await startedStandIn()
    const notSignedIn = { ...(await startedStandIn(undefined, 'another word')).provider, id: 'second' }
    const url = await service({}, true, { providers: [provider, notSignedIn] })
    const { id, name, keeps } = provider
    expect(await (await voices(url)).json()).toEqual({
      providers: [
        { id, name, keeps, ready: true },
        { id: 'second', name, keeps, ready: false, missing: FAULTS['not-signed-in'].error },
      ],
    })
  })

  it('answers the voices of one service a page at a time, the next page by the word of the page before', async () => {
    const { url, speech } = await road()
    expect(await (await voices(url, '?provider=stand-in')).json()).toEqual({ voices: VOICES[0], next: 'page-2' })
    expect(await (await voices(url, '?provider=stand-in&after=page-2')).json()).toEqual({ voices: VOICES[1] })
    expect(speech.asked.map(({ door }) => door)).toEqual(['/stand-in/ready', '/stand-in/voices', '/stand-in/ready', '/stand-in/voices?after=page-2'])
  })

  it('tells the app at most 200 voices of a page, of each its id, name and language alone, and hands a next word back as text', async () => {
    const { url, speech } = await road()
    // A mark that turns the direction of writing, the sign that opens markup, a line break and a sign of two units.
    const odd = String.fromCodePoint(0x202e, 0x3c, 0x0a, 0x1f600).repeat(40)
    const many = Array.from({ length: MOST_VOICES + 50 }, (_, at) => ({ id: `voice-${at}`, name: odd, language: 'en-US', sample: `${speech.url}/sample`, price: 3 }))
    const dropped = [{ id: 'no-name', language: 'en' }, { id: 7, name: 'A number', language: 'en' }, { id: 'a/path', name: 'A path', language: 'en' }, null, 'calm']
    const address = `${speech.url}/stand-in/elsewhere`
    speech.next({})
    speech.next({ voices: { voices: [...dropped, ...many], next: address, more: true } })
    const page = (await (await voices(url, '?provider=stand-in')).json()) as { voices: unknown[]; next: string }
    expect(Object.keys(page)).toEqual(['voices', 'next'])
    expect(page.voices).toHaveLength(MOST_VOICES)
    expect(page.voices[0]).toEqual({ id: 'voice-0', name: [...odd].slice(0, 100).join(''), language: 'en-US' })
    expect(page.next).toBe(address)
    await voices(url, `?provider=stand-in&after=${encodeURIComponent(address)}`)
    expect(speech.asked.map(({ door }) => door)).toEqual(['/stand-in/ready', '/stand-in/voices', '/stand-in/ready', `/stand-in/voices?after=${encodeURIComponent(address)}`])
  })

  it('refuses a key it does not know, a service it was not handed and a word that is too long, with the service asked nothing', async () => {
    const { url, speech } = await road()
    expect(await said(await voices(url, '?provider=stand-in&voice=calm'))).toEqual([400, 'Voices are asked for with provider and after, and nothing else.'])
    expect(await said(await voices(url, '?provider=elsewhere'))).toEqual([404, NO_SUCH_SERVICE])
    expect(await said(await voices(url, `?provider=stand-in&after=${'a'.repeat(201)}`))).toEqual([400, 'The word after is at most 200 characters.'])
    expect(speech.asked).toEqual([])
  })

  it.each([...Object.keys(FAULTS), 'whispered'])('answers a page of voices whose body is the text %s as a service that failed, not as that word', async (word) => {
    const { url, speech } = await road()
    speech.next({})
    speech.next({ voices: word })
    expect(await said(await voices(url, '?provider=stand-in'))).toEqual([502, FAULTS.failed.error])
  })

  it('answers the fault of a service that is not ready or does not answer its voices, and leaves out a next word that is too long', async () => {
    const { url, speech } = await road()
    speech.next({ busy: true })
    const busy = await voices(url, '?provider=stand-in')
    expect([busy.status, busy.headers.get('retry-after'), await busy.json()]).toEqual([429, '1', { error: FAULTS.busy.error, wait: 1000 }])
    speech.next({})
    speech.next({ fail: HOSTILE })
    expect(await said(await voices(url, '?provider=stand-in'))).toEqual([502, FAULTS.failed.error])
    speech.next({})
    speech.next({ voices: { voices: 'none', next: 'a'.repeat(201) } })
    expect(await (await voices(url, '?provider=stand-in')).json()).toEqual({ voices: [] })
    expect(await said(await voices((await road({ signIn: 'another word' })).url, '?provider=stand-in'))).toEqual([502, FAULTS['not-signed-in'].error])
  })
})

describe('POST /api/voice/aloud', () => {
  it('reads a line: the sound as it comes, under one of its two types, never stored and never guessed at', async () => {
    const { url, speech } = await road()
    const answer = await aloud(url)
    expect([answer.status, answer.headers.get('content-type'), answer.headers.get('cache-control'), answer.headers.get('x-content-type-options')]).toEqual([200, 'audio/wav', 'no-store', 'nosniff'])
    expect((await answer.arrayBuffer()).byteLength).toBe(44 + 3 * 320)
    expect(speech.asked).toEqual([{ door: '/stand-in/speak', voice: 'calm', text: LINE.text, ended: false }])
    speech.next({ type: 'Audio/MPEG; rate=8000' })
    expect((await aloud(url)).headers.get('content-type')).toBe('audio/mpeg')
  })

  it.each<[string, unknown, number, string]>([
    ['a body over the bound', { ...LINE, text: 'a'.repeat(MOST_BODY_BYTES) }, 413, TOO_LONG],
    ['what is no JSON', '{"provider":', 400, NOT_A_LINE],
    ['a list', [LINE], 400, NOT_A_LINE],
    ['a line that lacks a key', { provider: 'stand-in', voice: 'calm' }, 400, NOT_A_LINE],
    ['a line with a key more', { ...LINE, speed: 2 }, 400, NOT_A_LINE],
    ['a line with a key named __proto__', `{"provider":"stand-in","voice":"calm","text":"A line.","__proto__":{}}`, 400, NOT_A_LINE],
    ['a text that is a number', { ...LINE, text: 7 }, 400, NOT_A_LINE],
    ['a voice that is a list', { ...LINE, voice: ['calm'] }, 400, NOT_A_LINE],
    ['a text with no letter and no digit', { ...LINE, text: ' ... !? ' }, 400, 'There is nothing to read aloud in this line.'],
    ['a text of 1,001 characters', { ...LINE, text: 'a'.repeat(MOST_CHARACTERS + 1) }, 413, TOO_LONG],
    ['a voice that is a path', { ...LINE, voice: '../calm' }, 400, NO_SUCH_ID],
    ['a voice with a percent escape', { ...LINE, voice: 'calm%2e' }, 400, NO_SUCH_ID],
    ['a voice of 101 letters', { ...LINE, voice: 'a'.repeat(101) }, 400, NO_SUCH_ID],
    ['a voice with no letter', { ...LINE, voice: '' }, 400, NO_SUCH_ID],
    ['a service that the server was not handed', { ...LINE, provider: 'elsewhere/../stand-in' }, 404, NO_SUCH_SERVICE],
  ])('refuses %s before the service is asked, and says back nothing of what was sent', async (_what, line, status, sentence) => {
    const { url, speech } = await road()
    expect(await said(await aloud(url, line))).toEqual([status, sentence])
    expect(speech.asked).toEqual([])
  })

  it('refuses what is not sent as JSON, a form of another page too, and a body whose length is not said, counted as it comes', async () => {
    const { url, speech } = await road()
    expect(await said(await aloud(url, LINE, { 'Content-Type': 'text/plain' }))).toEqual([415, 'A line to read aloud is sent as JSON (application/json).'])
    const piece = new TextEncoder().encode('a'.repeat(MOST_BODY_BYTES / 2))
    const body = new ReadableStream<Uint8Array>({
      start(to) {
        for (let at = 0; at < 3; at++) to.enqueue(piece)
        to.close()
      },
    })
    const streamed = await fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url) }, body, duplex: 'half' } as RequestInit)
    expect(await said(streamed)).toEqual([413, TOO_LONG])
    expect(speech.asked).toEqual([])
  })

  it('refuses in one order: the form of the line, its text, its voice, then its service', async () => {
    const { url } = await road()
    const wrong = { provider: 'elsewhere', voice: '../calm', text: ' ... ' }
    expect(await said(await aloud(url, { ...wrong, more: 1 }))).toEqual([400, NOT_A_LINE])
    expect(await said(await aloud(url, wrong))).toEqual([400, 'There is nothing to read aloud in this line.'])
    expect(await said(await aloud(url, { ...wrong, text: 'a'.repeat(MOST_CHARACTERS + 1) }))).toEqual([413, TOO_LONG])
    expect(await said(await aloud(url, { ...wrong, text: 'A line.' }))).toEqual([400, NO_SUCH_ID])
    expect(await said(await aloud(url, { ...wrong, text: 'A line.', voice: 'calm' }))).toEqual([404, NO_SUCH_SERVICE])
  })

  it('takes the longest line that the page makes, and 1,000 characters that are two units each', async () => {
    const { url, speech } = await road()
    const longest = `${'a'.repeat(MOST_LETTERS)} ${THE_REST}`
    expect(longest.length).toBeLessThanOrEqual(MOST_CHARACTERS)
    const read = await aloud(url, { ...LINE, text: longest })
    expect([read.status, (await read.arrayBuffer()).byteLength]).toEqual([200, 44 + 3 * 320])
    // The road hands 1,000 signs of two units on; the stand-in reads 600 at the most and says that this is too long for it.
    const twoUnits = `a${String.fromCodePoint(0x1f600).repeat(MOST_CHARACTERS - 1)}`
    expect(STAND_IN_READS).toBeLessThan(MOST_CHARACTERS)
    expect(await said(await aloud(url, { ...LINE, text: twoUnits }))).toEqual([413, FAULTS['too-long'].error])
    expect(speech.asked.map(({ text }) => text)).toEqual([longest, twoUnits])
  })

  it('answers each fault of the service before its first piece in the sentence of that fault', async () => {
    const { url, speech } = await road({ boundMs: 50 })
    speech.next({ busy: true })
    const busy = await aloud(url)
    expect([busy.status, busy.headers.get('retry-after'), await busy.json()]).toEqual([429, '1', { error: FAULTS.busy.error, wait: 1000 }])
    speech.next({ fail: HOSTILE })
    expect(await said(await aloud(url))).toEqual([502, FAULTS.failed.error])
    expect(await said(await aloud(url, { ...LINE, voice: 'nobody' }))).toEqual([404, FAULTS['no-such-voice'].error])
    expect(await said(await aloud(url, { ...LINE, text: 'a'.repeat(STAND_IN_READS + 1) }))).toEqual([413, FAULTS['too-long'].error])
    speech.next({ silent: true })
    expect(await said(await aloud(url))).toEqual([503, FAULTS['no-answer'].error])
    speech.next({ redirect: `${speech.url}/stand-in/ready` })
    expect(await said(await aloud(url))).toEqual([502, FAULTS.failed.error])
    expect(speech.asked).toHaveLength(6)
    expect(await said(await aloud((await road({ signIn: 'another word' })).url))).toEqual([502, FAULTS['not-signed-in'].error])
  })

  it('passes on no byte of what is no sound, and ends its request to the service', async () => {
    const { url, speech } = await road()
    speech.next({ type: 'text/html', pieces: 50, pauseMs: 100 })
    const answer = await aloud(url)
    expect([answer.status, answer.headers.get('content-type'), await answer.json()]).toEqual([502, 'application/json', { error: FAULTS.failed.error }])
    await expect.poll(() => speech.asked[0].ended).toBe(true)
  })

  it('says nothing of the line, of a voice as it was sent or of what the service answered', async () => {
    const { url, speech } = await road()
    const line = { ...LINE, text: `Quietly ${HOSTILE} whispered` }
    speech.next({ fail: `stand-in refused ${HOSTILE}` })
    const answers = [await aloud(url, line), await aloud(url, { ...line, voice: `calm${HOSTILE}` }), await aloud(url, { ...line, provider: `stand-in${HOSTILE}` })]
    expect(answers.map(({ status }) => status)).toEqual([502, 400, 404])
    for (const answer of answers) {
      const text = await answer.text()
      for (const word of [HOSTILE, 'script', 'Quietly', 'whispered', 'refused', 'calm', 'stand-in']) expect(text).not.toContain(word)
    }
    expect(speech.asked.map(({ text }) => text)).toEqual([line.text])
  })

  it('answers a service that throws as one that failed, and nothing of what it threw', async () => {
    const { speech, provider } = await startedStandIn()
    const thrown = () => Promise.reject(new Error(HOSTILE))
    const url = await service({}, true, { providers: [{ ...provider, ready: thrown, speak: thrown }] })
    const { id, name, keeps } = provider
    expect(await said(await aloud(url))).toEqual([502, FAULTS.failed.error])
    expect(await said(await voices(url, '?provider=stand-in'))).toEqual([502, FAULTS.failed.error])
    expect(await (await voices(url)).json()).toEqual({ providers: [{ id, name, keeps, ready: false, missing: FAULTS.failed.error }] })
    expect(speech.asked).toEqual([])
  })

  it('takes one line at a time from a page, and its next line once the page has ended its request', async () => {
    const { url, speech } = await road()
    // The line goes on until the row cuts in: it is still read when the page asks again, however slow the machine.
    speech.next({ pieces: 3_000, pauseMs: 100 })
    const cutIn = new AbortController()
    // The row holds the answer that it does not read: an answer that nothing holds may be collected, and its connection ends with it.
    const first = await aloud(url, LINE, pageNamed('voice-one'), cutIn.signal)
    expect(first.status).toBe(200)
    const second = await aloud(url, LINE, pageNamed('voice-one'))
    expect([second.status, second.headers.get('retry-after'), await second.json()]).toEqual([429, '1', { error: 'One line at a time: the last one is still being read.', wait: 1000 }])
    expect((await aloud(url, LINE, pageNamed('voice-two'))).status).toBe(200)
    expect(first.bodyUsed).toBe(false)
    cutIn.abort()
    await expect.poll(() => speech.asked[0].ended).toBe(true)
    expect((await aloud(url, LINE, pageNamed('voice-one'))).status).toBe(200)
    expect(speech.asked).toHaveLength(3)
  })

  it('reads four lines at once and no more, whatever the pages name themselves', async () => {
    const { url, speech } = await road()
    const cutIn = new AbortController()
    // The row holds the four answers that it does not read: an answer that nothing holds may be collected, and its connection ends with it.
    const held: Response[] = []
    for (let at = 0; at < LINES_AT_ONCE; at++) {
      // Each line goes on for five minutes, piece by piece, until the row cuts in: the four are still read when the fifth asks, however slow the machine.
      speech.next({ pieces: 3_000, pauseMs: 100 })
      held.push(await aloud(url, LINE, pageNamed(`page-${at}`), cutIn.signal))
      expect(held[at].status).toBe(200)
    }
    const fifth = await aloud(url, LINE, pageNamed('a-name-that-is-new'))
    expect([fifth.status, await fifth.json()]).toEqual([429, { error: 'This server is reading as many lines as it can. Try again in a moment.', wait: 1000 }])
    expect(speech.asked).toHaveLength(LINES_AT_ONCE)
    expect(held).toHaveLength(LINES_AT_ONCE)
    cutIn.abort()
    await expect.poll(() => speech.asked.every(({ ended }) => ended)).toBe(true)
    expect((await aloud(url, LINE, pageNamed('a-name-that-is-new'))).status).toBe(200)
  })

  it('cuts a sound that does not end, and ends its request to the service', async () => {
    const { url, speech } = await road()
    speech.next({ endless: true, pauseMs: 0 })
    expect((await (await aloud(url)).arrayBuffer()).byteLength).toBe(MOST_SOUND_BYTES)
    await expect.poll(() => speech.asked[0].ended).toBe(true)
  })

  it('ends a sound whose next piece does not come within the bound, tells the service off and frees the place of the page', async () => {
    const waits: { ms: number; over: () => void }[] = []
    const { url, speech } = await road({ after: (ms, over) => (waits.push({ ms, over }), () => undefined) })
    speech.next({ pieces: 2, pauseMs: 3_600_000 })
    const answer = await aloud(url, LINE, pageNamed('voice-one'))
    expect(answer.status).toBe(200)
    // The line took its place, the service answered and the first piece is here; the fourth wait that was asked of the row's clock is the wait for the next piece.
    await expect.poll(() => waits.length).toBe(4)
    expect(waits.map(({ ms }) => ms)).toEqual([LINE_MS, ANSWER_MS, ANSWER_MS, ANSWER_MS])
    waits[3].over()
    await expect(answer.arrayBuffer()).rejects.toThrow()
    await expect.poll(() => speech.asked[0].ended).toBe(true)
    expect((await aloud(url, LINE, pageNamed('voice-one'))).status).toBe(200)
  })
})

describe('a service that answers what it was not asked for', () => {
  /** The service of the tests under three more names: under each, one of its three answers is the made one. */
  async function made(answer: unknown) {
    const { provider } = await startedStandIn()
    const answers = () => Promise.resolve(answer as never)
    const others: SpeechProvider[] = [
      { ...provider, id: 'made-ready', ready: answers },
      { ...provider, id: 'made-voices', voices: answers },
      { ...provider, id: 'made-sound', speak: answers },
    ]
    return { provider, url: await service({}, true, { providers: [...others, provider] }) }
  }
  const asked = async (url: string) => [
    await voices(url, '?provider=made-ready'),
    await voices(url, '?provider=made-voices'),
    await aloud(url, { ...LINE, provider: 'made-sound' }, pageNamed('voice-one')),
  ]

  it.each(Object.entries(FAULTS))('answers the word %s in its own sentence, whichever of its three answers it was', async (word, { status, error }) => {
    const { url } = await made(word)
    for (const answer of await asked(url)) expect(await said(answer)).toEqual([status, error])
  })

  it.each<[string, unknown]>([
    ['a text that is no fault', 'whispered'],
    ['a name that every object has', 'toString'],
    ['null', null],
    ['false', false],
    ['a number', 7],
    ['a list', []],
  ])('answers %s as a service that failed, reads the next line of the page and lists every service', async (_what, answer) => {
    const { url, provider } = await made(answer)
    for (const one of await asked(url)) {
      const text = await one.text()
      expect([one.status, JSON.parse(text)]).toEqual([502, { error: FAULTS.failed.error }])
      expect(text).not.toContain('whispered')
    }
    expect((await aloud(url, LINE, pageNamed('voice-one'))).status).toBe(200)
    const { name, keeps } = provider
    expect(await (await voices(url)).json()).toEqual({
      providers: [
        { id: 'made-ready', name, keeps, ready: false, missing: FAULTS.failed.error },
        { id: 'made-voices', name, keeps, ready: true },
        { id: 'made-sound', name, keeps, ready: true },
        { id: 'stand-in', name, keeps, ready: true },
      ],
    })
  })

  it.each<[string, unknown]>([
    ['has no type that is a text', { type: 7, pieces: [] }],
    ['has no pieces', { type: 'audio/wav' }],
    ['has pieces that are no walk', { type: 'audio/wav', pieces: { [Symbol.asyncIterator]: () => 7 } }],
    ['has a piece that is no bytes', { type: 'audio/wav', pieces: { [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve({ done: false, value: 'RIFF' }) }) } }],
    ['is made by a service that throws before its promise', undefined],
  ])('answers a sound that %s as a service that failed, and reads the next line of the page', async (_what, sound) => {
    const { provider } = await startedStandIn()
    const speak = (): Promise<never> => {
      if (sound === undefined) throw new Error(HOSTILE)
      return Promise.resolve(sound as never)
    }
    const url = await service({}, true, { providers: [{ ...provider, id: 'made-sound', speak }, provider] })
    expect(await said(await aloud(url, { ...LINE, provider: 'made-sound' }, pageNamed('voice-one')))).toEqual([502, FAULTS.failed.error])
    expect((await aloud(url, LINE, pageNamed('voice-one'))).status).toBe(200)
  })
})

describe('the bound of one asking of a service', () => {
  /** Long enough that the bound of `ask` itself ends nothing in a row. */
  const AN_HOUR = 3_600_000
  /** The doors of the stand-in that were asked for voices, and whether each request ended before its answer. */
  const lists = (asked: { door: string; ended: boolean }[]) => asked.filter(({ door }) => door === '/stand-in/voices').map(({ ended }) => ended)

  it('answers 503 for voices that do not come whole in time, ends the request to the service, and calls off the wait of what came', async () => {
    const clock = rowClock()
    const { url, speech } = await road({ boundMs: AN_HOUR, after: clock.after })
    expect((await voices(url, '?provider=stand-in')).status).toBe(200)
    expect(clock.standing(ANSWER_MS)).toEqual([])
    speech.next({})
    speech.next({ stops: true })
    const answer = voices(url, '?provider=stand-in')
    await expect.poll(() => lists(speech.asked)).toEqual([false, false])
    await expect.poll(() => clock.standing(ANSWER_MS)).toHaveLength(1)
    clock.standing(ANSWER_MS)[0].over()
    expect(await said(await answer)).toEqual([503, FAULTS['no-answer'].error])
    await expect.poll(() => lists(speech.asked)).toEqual([false, true])
  })

  it('answers 503 for a service that does not say in time whether it is ready, and lists it as not ready beside the others', async () => {
    const clock = rowClock()
    const silent = await startedStandIn(AN_HOUR)
    const { provider } = await startedStandIn()
    const url = await service({}, true, { providers: [{ ...silent.provider, id: 'silent' }, provider], after: clock.after })
    for (const query of ['?provider=silent', '']) {
      silent.speech.next({ silent: true })
      const answer = voices(url, query)
      await expect.poll(() => clock.standing(ANSWER_MS)).toHaveLength(1)
      clock.standing(ANSWER_MS)[0].over()
      const { id, name, keeps } = provider
      const whole = { providers: [{ id: 'silent', name, keeps, ready: false, missing: FAULTS['no-answer'].error }, { id, name, keeps, ready: true }] }
      expect([(await answer).status, await (await answer).json()]).toEqual(query === '' ? [200, whole] : [503, { error: FAULTS['no-answer'].error }])
    }
    await expect.poll(() => silent.speech.asked.map(({ ended }) => ended)).toEqual([true, true])
  })

  it('ends its request to the service when the page that asked for voices leaves', async () => {
    // Forty lists of one server: each is asked a minute after the one before, on a clock of the row.
    let minutes = 0
    const { url, speech } = await road({ boundMs: AN_HOUR, after: rowClock().after, now: () => ++minutes * 60_000 })
    for (let at = 1; at <= 40; at++) {
      speech.next({})
      speech.next({ stops: true })
      const leaves = new AbortController()
      const answer = fetch(`${url}/api/voice/voices?provider=stand-in`, { headers: OWN_LIST, signal: leaves.signal }).catch(() => 'left')
      await expect.poll(() => lists(speech.asked)).toHaveLength(at)
      leaves.abort()
      expect(await answer).toBe('left')
    }
    await expect.poll(() => lists(speech.asked).filter((ended) => !ended)).toEqual([])
  })

  it('answers 503 in time for a service that takes no signal and does not answer, and asks one that takes none as before', async () => {
    const clock = rowClock()
    const { provider } = await startedStandIn()
    let asked = 0
    const never = () => new Promise<never>(() => void asked++)
    const plain: SpeechProvider = { ...provider, id: 'plain', ready: () => Promise.resolve(true), voices: (after?: string) => Promise.resolve({ voices: VOICES[0], next: after }) }
    const url = await service({}, true, { providers: [{ ...provider, id: 'never-ready', ready: never }, { ...provider, id: 'never-voices', voices: never }, plain], after: clock.after })
    for (const [at, id] of ['never-ready', 'never-voices'].entries()) {
      const answer = voices(url, `?provider=${id}`)
      // The one wait that stands once the made service was asked is the wait for its answer.
      await expect.poll(() => asked).toBe(at + 1)
      await expect.poll(() => clock.standing(ANSWER_MS)).toHaveLength(1)
      clock.standing(ANSWER_MS)[0].over()
      expect(await said(await answer)).toEqual([503, FAULTS['no-answer'].error])
    }
    expect(await (await voices(url, '?provider=plain&after=page-9')).json()).toEqual({ voices: VOICES[0], next: 'page-9' })
    expect(clock.standing(ANSWER_MS)).toEqual([])
  })
})

describe('the bytes of a page of voices', () => {
  it('answers whole a page of 200 voices with long extras, a million bytes in all, and a page of exactly the bound', async () => {
    const { url, speech } = await road()
    const many = Array.from({ length: MOST_VOICES }, (_, at) => ({ id: `voice-${at}`, name: `Voice ${at}`, language: 'en-US', notes: 'n'.repeat(4_900) }))
    many[0].notes += 'n'.repeat(1_000_000 - JSON.stringify({ voices: many }).length)
    expect(JSON.stringify({ voices: many })).toHaveLength(1_000_000)
    speech.next({})
    speech.next({ voices: { voices: many } })
    const page = (await (await voices(url, '?provider=stand-in')).json()) as { voices: unknown[] }
    expect([page.voices.length, page.voices[199]]).toEqual([MOST_VOICES, { id: 'voice-199', name: 'Voice 199', language: 'en-US' }])
    speech.next({})
    speech.next({ bytes: MOST_PAGE_BYTES })
    expect(await (await voices(url, '?provider=stand-in')).json()).toEqual({ voices: VOICES[0] })
  })

  it('answers a page of one byte over the bound as a service that failed, and ends the request for a page far over it', async () => {
    const { url, speech } = await road()
    speech.next({})
    speech.next({ bytes: MOST_PAGE_BYTES + 1 })
    expect(await said(await voices(url, '?provider=stand-in'))).toEqual([502, FAULTS.failed.error])
    speech.next({})
    speech.next({ bytes: 64 * MOST_PAGE_BYTES })
    expect(await said(await voices(url, '?provider=stand-in'))).toEqual([502, FAULTS.failed.error])
    await expect.poll(() => speech.asked[3].ended).toBe(true)
  })
})
