import { describe, expect, it } from 'vitest'
import { variableNames, variableValue, variableWritten } from '../../src/api/variables.mjs'
import { CARTESIA_SERVER } from './aloud/cartesia'
import { ELEVENLABS_SERVERS } from './aloud/elevenlabs'
import { FAULTS } from './aloud/provider'
import { LINES_A_MINUTE, LINES_AT_ONCE, LISTS_A_MINUTE, MOST_CHARACTERS } from './aloud/routes'
import { cartesiaFrom, elevenLabsFrom, MOST_KEY, speechServices } from './speechServices'
import { rowClock } from './testing/plainPage'
import { STAND_IN_VOICES, startStandInCartesia } from './testing/standInCartesia'
import { startStandInElevenLabs } from './testing/standInElevenLabs'
import { OWN_LIST, ownLine, service } from './testing/voiceServer'

/** Two keys that no service ever gave, one for each service: plainly made up. */
const KEY = 'made-up-key-of-no-service-0008'
const FIRST_KEY = 'made-up-key-of-no-service-0009'
const KEY_NAME = variableWritten('CARTESIA_API_KEY')
const URL_NAME = variableWritten('CARTESIA_URL')
const FIRST_KEY_NAME = variableWritten('ELEVENLABS_API_KEY')
const FIRST_URL_NAME = variableWritten('ELEVENLABS_URL')
/** The names that the two services themselves teach: with no head of the product, they hand in nothing. */
const BARE_NAME = ['CARTESIA', 'API', 'KEY'].join('_')
const FIRST_BARE_NAME = ['ELEVENLABS', 'API', 'KEY'].join('_')
const LINE = { provider: 'cartesia', voice: STAND_IN_VOICES[0].id, text: 'Add a gate after the builder.' }
const FIRST_LINE = { provider: 'elevenlabs', voice: 'juniper-01', text: 'Add a judge after the gate.' }
const NO_SERVICE = '{"error":"This server has no such speech service."}'

const aloud = (url: string, line: unknown = LINE, headers: Record<string, string> = {}, signal?: AbortSignal) =>
  fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url), ...headers }, body: JSON.stringify(line), signal })
const list = (url: string, query = '', headers: Record<string, string> = OWN_LIST) => fetch(`${url}/api/voice/voices${query}`, { headers })
/** The line is read to its end: the sound is taken whole. */
const spoken = async (url: string, line: unknown): Promise<number> => {
  const read = await aloud(url, line)
  await read.arrayBuffer()
  return read.status
}

/** A server with both keys, each service at a stand-in of its own. */
async function both(speech: Parameters<typeof service>[2] = {}, loopbackOnly = true) {
  const [first, second] = [await startStandInElevenLabs(FIRST_KEY), await startStandInCartesia(KEY)]
  const url = await service({ [FIRST_KEY_NAME]: FIRST_KEY, [FIRST_URL_NAME]: first.url, [KEY_NAME]: KEY, [URL_NAME]: second.url }, loopbackOnly, speech)
  return { first, second, url, asked: () => [first.asked.length, second.asked.length] }
}

describe('a run of the tests of the server', () => {
  it('meets no key for either speech service, whatever the person who runs them has set: every name of both variables is empty', () => {
    for (const key of ['ELEVENLABS_API_KEY', 'CARTESIA_API_KEY'] as const) {
      expect(variableNames(key).map((name) => process.env[name])).toEqual(variableNames(key).map(() => ''))
      expect(variableValue(process.env, key)).toBe('')
    }
    expect(speechServices(process.env)).toEqual([])
  })
})

describe('the key that hands Cartesia to a server', () => {
  it('is named with the head of the product, and so is the address', () => {
    expect(KEY_NAME).not.toBe(BARE_NAME)
    expect([KEY_NAME.endsWith(`_${BARE_NAME}`), URL_NAME.endsWith('_CARTESIA_URL'), URL_NAME.slice(0, -'URL'.length)]).toEqual([true, true, KEY_NAME.slice(0, -'API_KEY'.length)])
  })

  it.each<[string, NodeJS.ProcessEnv]>([
    ['no key', {}],
    ['an empty key', { [KEY_NAME]: '' }],
    ['spaces alone', { [KEY_NAME]: '   \t ' }],
    ['a key of 513 signs', { [KEY_NAME]: 'k'.repeat(MOST_KEY + 1) }],
    ['a key with a line break inside', { [KEY_NAME]: `made-up${String.fromCodePoint(0x0a)}key` }],
    ['a key with a blank inside', { [KEY_NAME]: 'made-up key' }],
    ['a key with a sign past ASCII', { [KEY_NAME]: `made-up-k${String.fromCodePoint(0xe9)}y` }],
    ['the bare name of the service alone', { [BARE_NAME]: KEY }],
    ['the bare names of both services', { [BARE_NAME]: KEY, [FIRST_BARE_NAME]: FIRST_KEY }],
    ['the address alone', { [URL_NAME]: CARTESIA_SERVER }],
    ['the key of the service under the variable of the first address', { [FIRST_URL_NAME]: KEY }],
  ])('hands in nothing for %s: the list is empty and a line is 404, in the bytes of a server with no service', async (_what, env) => {
    expect(speechServices(env)).toEqual([])
    const url = await service(env)
    const voices = await list(url)
    expect([voices.status, await voices.text()]).toEqual([200, '{"providers":[]}'])
    const line = await aloud(url)
    expect([line.status, await line.text()]).toEqual([404, NO_SERVICE])
  })

  it('is taken with a blank at each end cut off, and at 512 signs', async () => {
    const standIn = await startStandInCartesia(KEY)
    const url = await service({ [KEY_NAME]: ` ${KEY}\t`, [URL_NAME]: ` ${standIn.url} ` })
    expect((await (await list(url)).json()) as unknown).toMatchObject({ providers: [{ id: 'cartesia', ready: true }] })
    expect(standIn.asked.map(({ headers }) => headers.authorization)).toEqual([`Bearer ${KEY}`])
    expect(cartesiaFrom({ [KEY_NAME]: 'k'.repeat(MOST_KEY) })?.key).toHaveLength(512)
  })

  it('is read under every name of the variable, today’s first', () => {
    for (const name of variableNames('CARTESIA_API_KEY')) expect(cartesiaFrom({ [name]: KEY })?.key, name).toBe(KEY)
  })

  it('speaks to the one server of the service where no address is set, and the row asks nothing', () => {
    expect(cartesiaFrom({ [KEY_NAME]: KEY })).toEqual({ key: KEY, address: 'https://api.cartesia.ai', place: { host: 'api.cartesia.ai', port: 443 } })
    expect(cartesiaFrom({ [KEY_NAME]: KEY, [URL_NAME]: '  ' })?.address).toBe(CARTESIA_SERVER)
    expect(speechServices({ [KEY_NAME]: KEY }).map(({ id }) => id)).toEqual(['cartesia'])
  })
})

describe('the address that a server asks Cartesia at', () => {
  const TAKEN: [string, { host: string; port: number }][] = [
    [CARTESIA_SERVER, { host: 'api.cartesia.ai', port: 443 }],
    ['http://127.0.0.1:34531', { host: '127.0.0.1', port: 34531 }],
    ['http://127.0.0.1:1', { host: '127.0.0.1', port: 1 }],
    ['http://127.0.0.1:65535', { host: '127.0.0.1', port: 65535 }],
  ]

  it.each(TAKEN)('is %s, to the letter', (address, place) => {
    expect(cartesiaFrom({ [KEY_NAME]: KEY, [URL_NAME]: address })).toEqual({ key: KEY, address, place })
  })

  /** A name and a password before the host, put together here so that no line reads as an address of mail. */
  const withName = (host: string) => `https://name:word${String.fromCodePoint(0x40)}${host}`
  const REFUSED: [string, string][] = [
    ['http to the true host', 'http://api.cartesia.ai'],
    ['the true host with its port written', 'https://api.cartesia.ai:443'],
    ['a host in look-alike letters', `https://api.c${String.fromCodePoint(0x430)}rtesia.ai`],
    ['a host that differs by one letter', 'https://api.cartesia.ia'],
    ['the true host as the first label of another', 'https://api.cartesia.ai.example.com'],
    ['the true host after another label', 'https://example.api.cartesia.ai'],
    ['the host without its first label', 'https://cartesia.ai'],
    ['a name and a password before the host', withName('api.cartesia.ai')],
    ['a name before the stand-in', `http://name${String.fromCodePoint(0x40)}127.0.0.1:34531`],
    ['a dot at the end of the host', 'https://api.cartesia.ai.'],
    ['capitals in the host', 'https://API.cartesia.ai'],
    ['capitals in the scheme', 'HTTPS://api.cartesia.ai'],
    ['a slash at the end', 'https://api.cartesia.ai/'],
    ['a path', 'https://api.cartesia.ai/tts'],
    ['a query', 'https://api.cartesia.ai?x=1'],
    ['a mark of a part', 'https://api.cartesia.ai#x'],
    ['no scheme', 'api.cartesia.ai'],
    ['another scheme', 'wss://api.cartesia.ai'],
    ['localhost', 'http://localhost:34531'],
    ['the address ::1 in its brackets', 'http://[::1]:34531'],
    ['127.0.0.2', 'http://127.0.0.2:34531'],
    ['127.1', 'http://127.1:34531'],
    ['https on this computer', 'https://127.0.0.1:34531'],
    ['this computer with no port', 'http://127.0.0.1'],
    ['port 0', 'http://127.0.0.1:0'],
    ['port 65536', 'http://127.0.0.1:65536'],
    ['a port that begins with 0', 'http://127.0.0.1:034531'],
    ['a path on this computer', 'http://127.0.0.1:34531/voices'],
    ['a blank inside', 'https://api. cartesia.ai'],
    ['2,049 letters', `https://api.cartesia.ai/${'a'.repeat(2049 - 24)}`],
    ['a line break inside', `https://api.cartesia.ai${String.fromCodePoint(0x0a)}.example.com`],
    ['a line break and a second address', `https://api.cartesia.ai${String.fromCodePoint(0x0d, 0x0a)}http://127.0.0.1:34531`],
    ['two addresses', 'https://api.cartesia.ai,http://127.0.0.1:34531'],
    ...ELEVENLABS_SERVERS.map((server, at): [string, string] => [`server ${at + 1} of the first service`, server]),
  ]

  it('has thirty addresses and more that are not taken, every server of the first service among them', () => {
    expect(REFUSED.length).toBeGreaterThanOrEqual(30 + ELEVENLABS_SERVERS.length)
    expect(new Set(REFUSED.map(([, address]) => address)).size).toBe(REFUSED.length)
    expect(REFUSED.find(([what]) => what === '2,049 letters')?.[1]).toHaveLength(2049)
  })

  it.each(REFUSED)('is not %s: nothing of this service is handed in, nothing is thrown and nothing is said', async (_what, address) => {
    const env = { [KEY_NAME]: KEY, [URL_NAME]: address }
    expect(cartesiaFrom(env)).toBeNull()
    expect(speechServices(env)).toEqual([])
    const url = await service(env)
    const voices = await list(url)
    expect([voices.status, await voices.text()]).toEqual([200, '{"providers":[]}'])
  })

  it('is judged by the list of its own service alone: the server of one service under the variable of the other is not taken, and takes nothing from the other', () => {
    expect(elevenLabsFrom({ [FIRST_KEY_NAME]: FIRST_KEY, [FIRST_URL_NAME]: CARTESIA_SERVER })).toBeNull()
    const keys = { [FIRST_KEY_NAME]: FIRST_KEY, [KEY_NAME]: KEY }
    expect(speechServices({ ...keys, [FIRST_URL_NAME]: CARTESIA_SERVER }).map(({ id }) => id)).toEqual(['cartesia'])
    expect(speechServices({ ...keys, [URL_NAME]: ELEVENLABS_SERVERS[0] }).map(({ id }) => id)).toEqual(['elevenlabs'])
    expect(speechServices(keys).map(({ id }) => id)).toEqual(['elevenlabs', 'cartesia'])
  })

  it('is the one place that a server with the key asks: a line goes to the stand-in that the variable names, and to nothing else', async () => {
    const [named, other] = [await startStandInCartesia(KEY), await startStandInCartesia(KEY)]
    const url = await service({ [KEY_NAME]: KEY, [URL_NAME]: named.url })
    named.next({ redirect: `${other.url}/voices?limit=1` })
    expect((await (await list(url)).json()) as unknown).toMatchObject({ providers: [{ ready: false }] })
    expect(await spoken(url, LINE)).toBe(200)
    expect([named.asked.length, other.asked.length]).toEqual([2, 0])
  })
})

describe('a server with the key of the first service alone', () => {
  it('lists that one service and speaks through it, and a line for the second is 404', async () => {
    const first = await startStandInElevenLabs(FIRST_KEY)
    const url = await service({ [FIRST_KEY_NAME]: FIRST_KEY, [FIRST_URL_NAME]: first.url, [BARE_NAME]: KEY })
    expect(((await (await list(url)).json()) as { providers: { id: string }[] }).providers.map(({ id }) => id)).toEqual(['elevenlabs'])
    expect(await spoken(url, FIRST_LINE)).toBe(200)
    const line = await aloud(url)
    expect([line.status, await line.text()]).toEqual([404, NO_SERVICE])
    expect(first.asked).toHaveLength(2)
  })
})

describe('a server with the keys of both services', () => {
  it('lists both, ElevenLabs first, after one request to each', async () => {
    const { url, asked } = await both()
    const { providers } = (await (await list(url)).json()) as { providers: { id: string; ready: boolean }[] }
    expect(providers.map(({ id, ready }) => [id, ready])).toEqual([
      ['elevenlabs', true],
      ['cartesia', true],
    ])
    expect(asked()).toEqual([1, 1])
  })

  it('sends a line to the service that it names alone, and each service its own key and never the key of the other', async () => {
    const { first, second, url, asked } = await both()
    expect(await spoken(url, LINE)).toBe(200)
    expect(asked()).toEqual([0, 1])
    expect(await spoken(url, FIRST_LINE)).toBe(200)
    expect(asked()).toEqual([1, 1])
    expect((await list(url, '?provider=cartesia')).status).toBe(200)
    expect((await list(url)).status).toBe(200)
    expect(asked()).toEqual([2, 4])
    const sent = (standIn: { asked: { path: string; headers: object; body: string }[] }) => standIn.asked.map(({ path, headers, body }) => `${path} ${JSON.stringify(headers)} ${body}`).join(' ')
    expect([sent(first).includes(FIRST_KEY), sent(first).includes(KEY), sent(second).includes(KEY), sent(second).includes(FIRST_KEY)]).toEqual([true, false, true, false])
  })

  it('answers an id of a voice of the first service that is asked of the second with the sentence of no such voice', async () => {
    const { url } = await both()
    const read = await aloud(url, { ...LINE, voice: FIRST_LINE.voice })
    expect([read.status, await read.json()]).toEqual([FAULTS['no-such-voice'].status, { error: FAULTS['no-such-voice'].error }])
  })

  it('sends thirty lines in a minute over both services and not a thirty-first to either', async () => {
    const { url, asked } = await both({ now: () => 5_000 })
    for (let at = 0; at < LINES_A_MINUTE; at++) expect(await spoken(url, at % 2 === 0 ? LINE : FIRST_LINE)).toBe(200)
    expect([(await aloud(url, LINE)).status, (await aloud(url, FIRST_LINE)).status]).toEqual([429, 429])
    expect(asked()).toEqual([LINES_A_MINUTE / 2, LINES_A_MINUTE / 2])
  })

  it('asks for six lists in a minute over both services and not for a seventh: a list of the services asks each service once', async () => {
    const { url, asked } = await both({ now: () => 5_000 })
    expect((await list(url)).status).toBe(200)
    expect(asked()).toEqual([1, 1])
    for (let at = 1; at < LISTS_A_MINUTE; at++) expect((await list(url, `?provider=${at % 2 === 0 ? 'cartesia' : 'elevenlabs'}`)).status).toBe(200)
    const before = asked()
    expect(before[0] + before[1]).toBe(2 + 2 * (LISTS_A_MINUTE - 1))
    expect([(await list(url)).status, (await list(url, '?provider=cartesia')).status, (await list(url, '?provider=elevenlabs')).status]).toEqual([429, 429, 429])
    expect(asked()).toEqual(before)
  })

  it('has four lines with the services at once and not a fifth at either', async () => {
    // No wait of the road ends by itself in this row: the four lines stay with the stand-ins until the row cuts in.
    const { first, second, url, asked } = await both({ after: rowClock().after })
    const pageNamed = (name: string) => ({ 'X-Superglass-Client': name })
    const cutIn = new AbortController()
    const held: Promise<unknown>[] = []
    for (let at = 0; at < LINES_AT_ONCE; at++) {
      const standIn = at % 2 === 0 ? second : first
      standIn.next({ silent: true })
      held.push(aloud(url, at % 2 === 0 ? LINE : FIRST_LINE, pageNamed(`page-${at}`), cutIn.signal).catch(() => 'cut'))
      await expect.poll(() => first.held() + second.held()).toBe(at + 1)
    }
    expect([(await aloud(url, LINE, pageNamed('a-fifth-page'))).status, (await aloud(url, FIRST_LINE, pageNamed('a-sixth-page'))).status]).toEqual([429, 429])
    expect(asked()).toEqual([LINES_AT_ONCE / 2, LINES_AT_ONCE / 2])
    cutIn.abort()
    expect(await Promise.all(held)).toEqual(['cut', 'cut', 'cut', 'cut'])
  })

  it('holds the bounds before a byte is sent: a line of 1,001 characters and a request that is not of the app’s own page reach neither service', async () => {
    const { url, asked } = await both()
    expect((await aloud(url, { ...LINE, text: 'a'.repeat(MOST_CHARACTERS + 1) })).status).toBe(413)
    expect((await aloud(url, LINE, { Origin: 'http://speech.invalid' })).status).toBe(403)
    expect([(await list(url, '', {})).status, (await list(url, '?provider=cartesia', { 'Sec-Fetch-Site': 'cross-site' })).status]).toEqual([403, 403])
    expect(asked()).toEqual([0, 0])
  })

  it('asks neither service on a server that answers other computers too', async () => {
    const { url, asked } = await both({}, false)
    expect([(await aloud(url)).status, (await aloud(url, FIRST_LINE)).status, (await list(url)).status, (await list(url, '?provider=cartesia')).status]).toEqual([403, 403, 403, 403])
    expect(asked()).toEqual([0, 0])
  })
})
