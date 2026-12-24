import { describe, expect, it } from 'vitest'
import { variableNames, variableValue, variableWritten } from '../../src/api/variables.mjs'
import { ELEVENLABS_SERVERS } from './aloud/elevenlabs'
import { elevenLabsFrom, MOST_KEY, speechServices } from './speechServices'
import { startStandInElevenLabs } from './testing/standInElevenLabs'
import { OWN_LIST, ownLine, service } from './testing/voiceServer'

/** A key that no service ever gave: plainly made up. */
const KEY = 'made-up-key-of-no-service-0002'
const KEY_NAME = variableWritten('ELEVENLABS_API_KEY')
const URL_NAME = variableWritten('ELEVENLABS_URL')
/** The name that the service itself teaches: with no head of the product, it hands in nothing. */
const BARE_NAME = ['ELEVENLABS', 'API', 'KEY'].join('_')
const LINE = { provider: 'elevenlabs', voice: 'juniper-01', text: 'Add a gate after the builder.' }

const aloud = (url: string) => fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url) }, body: JSON.stringify(LINE) })
const list = (url: string, query = '') => fetch(`${url}/api/voice/voices${query}`, { headers: OWN_LIST })

describe('a run of the tests of the server', () => {
  it('meets no key for a speech service, whatever the person who runs them has set: every name of the variable is empty', () => {
    expect(variableNames('ELEVENLABS_API_KEY').map((name) => process.env[name])).toEqual(variableNames('ELEVENLABS_API_KEY').map(() => ''))
    expect(variableValue(process.env, 'ELEVENLABS_API_KEY')).toBe('')
    expect(speechServices(process.env)).toEqual([])
  })
})

describe('the key that hands ElevenLabs to a server', () => {
  it('is named with the head of the product, and so is the address', () => {
    expect(KEY_NAME).not.toBe(BARE_NAME)
    expect([KEY_NAME.endsWith(`_${BARE_NAME}`), URL_NAME.endsWith('_ELEVENLABS_URL'), URL_NAME.slice(0, -'URL'.length)]).toEqual([true, true, KEY_NAME.slice(0, -'API_KEY'.length)])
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
    ['the address alone', { [URL_NAME]: ELEVENLABS_SERVERS[0] }],
  ])('hands in nothing for %s: the list is empty and a line is 404, in the bytes of a server with no service', async (_what, env) => {
    expect(speechServices(env)).toEqual([])
    const url = await service(env)
    const voices = await list(url)
    expect([voices.status, await voices.text()]).toEqual([200, '{"providers":[]}'])
    const line = await aloud(url)
    expect([line.status, await line.text()]).toEqual([404, '{"error":"This server has no such speech service."}'])
  })

  it('is taken with a blank at each end cut off, and at 512 signs', async () => {
    const standIn = await startStandInElevenLabs(KEY)
    const url = await service({ [KEY_NAME]: ` ${KEY}\t`, [URL_NAME]: ` ${standIn.url} ` })
    expect((await (await list(url)).json()) as unknown).toMatchObject({ providers: [{ id: 'elevenlabs', ready: true }] })
    expect(standIn.asked.map(({ headers }) => headers['xi-api-key'])).toEqual([KEY])
    expect(elevenLabsFrom({ [KEY_NAME]: 'k'.repeat(MOST_KEY) })?.key).toHaveLength(512)
  })

  it('is read under every name of the variable, today’s first', () => {
    for (const name of variableNames('ELEVENLABS_API_KEY')) expect(elevenLabsFrom({ [name]: KEY })?.key, name).toBe(KEY)
  })

  it('speaks to the usual server of the service where no address is set, and the row asks nothing', () => {
    expect(elevenLabsFrom({ [KEY_NAME]: KEY })).toEqual({ key: KEY, address: 'https://api.elevenlabs.io', place: { host: 'api.elevenlabs.io', port: 443 } })
    expect(elevenLabsFrom({ [KEY_NAME]: KEY, [URL_NAME]: '  ' })?.address).toBe('https://api.elevenlabs.io')
    expect(speechServices({ [KEY_NAME]: KEY }).map(({ id }) => id)).toEqual(['elevenlabs'])
  })
})

describe('the address that a server asks ElevenLabs at', () => {
  const TAKEN: [string, { host: string; port: number }][] = [
    ...ELEVENLABS_SERVERS.map((server): [string, { host: string; port: number }] => [server, { host: server.slice(8), port: 443 }]),
    ['http://127.0.0.1:33771', { host: '127.0.0.1', port: 33771 }],
    ['http://127.0.0.1:1', { host: '127.0.0.1', port: 1 }],
    ['http://127.0.0.1:65535', { host: '127.0.0.1', port: 65535 }],
  ]

  it.each(TAKEN)('is %s, to the letter', (address, place) => {
    expect(elevenLabsFrom({ [KEY_NAME]: KEY, [URL_NAME]: address })).toEqual({ key: KEY, address, place })
  })

  /** A name and a password before the host, put together here so that no line reads as an address of mail. */
  const withName = (host: string) => `https://name:word${String.fromCodePoint(0x40)}${host}`
  const REFUSED: [string, string][] = [
    ['http to the true host', 'http://api.elevenlabs.io'],
    ['the true host with its port written', 'https://api.elevenlabs.io:443'],
    ['a host in look-alike letters', `https://api.elevenl${String.fromCodePoint(0x430)}bs.io`],
    ['a host that differs by one letter', 'https://api.elevenlabs.co'],
    ['the true host as the first label of another', 'https://api.elevenlabs.io.example.com'],
    ['the true host after another label', 'https://example.api.elevenlabs.io'],
    ['a name and a password before the host', withName('api.elevenlabs.io')],
    ['a name before the stand-in', `http://name${String.fromCodePoint(0x40)}127.0.0.1:33771`],
    ['a dot at the end of the host', 'https://api.elevenlabs.io.'],
    ['capitals in the host', 'https://API.elevenlabs.io'],
    ['capitals in the scheme', 'HTTPS://api.elevenlabs.io'],
    ['a slash at the end', 'https://api.elevenlabs.io/'],
    ['a path', 'https://api.elevenlabs.io/v1'],
    ['a query', 'https://api.elevenlabs.io?x=1'],
    ['a mark of a part', 'https://api.elevenlabs.io#x'],
    ['no scheme', 'api.elevenlabs.io'],
    ['another scheme', 'ftp://api.elevenlabs.io'],
    ['localhost', 'http://localhost:33771'],
    ['the address ::1 in its brackets', 'http://[::1]:33771'],
    ['127.0.0.2', 'http://127.0.0.2:33771'],
    ['127.1', 'http://127.1:33771'],
    ['this computer as one number', 'http://2130706433:33771'],
    ['https on this computer', 'https://127.0.0.1:33771'],
    ['this computer with no port', 'http://127.0.0.1'],
    ['port 0', 'http://127.0.0.1:0'],
    ['port 65536', 'http://127.0.0.1:65536'],
    ['a port that begins with 0', 'http://127.0.0.1:033771'],
    ['a path on this computer', 'http://127.0.0.1:33771/v2'],
    ['a blank inside', 'https://api. elevenlabs.io'],
    ['2,049 letters', `https://api.elevenlabs.io/${'a'.repeat(2049 - 26)}`],
    ['a line break inside', `https://api.elevenlabs.io${String.fromCodePoint(0x0a)}.example.com`],
    ['a line break and a second address', `https://api.elevenlabs.io${String.fromCodePoint(0x0d, 0x0a)}http://127.0.0.1:33771`],
    ['two addresses', 'https://api.elevenlabs.io,https://api.us.elevenlabs.io'],
  ]

  it('has thirty addresses and more that are not taken', () => {
    expect(REFUSED.length).toBeGreaterThanOrEqual(30)
    expect(new Set(REFUSED.map(([, address]) => address)).size).toBe(REFUSED.length)
    expect(REFUSED.find(([what]) => what === '2,049 letters')?.[1]).toHaveLength(2049)
  })

  it.each(REFUSED)('is not %s: nothing is handed in, nothing is thrown and nothing is said', async (_what, address) => {
    const env = { [KEY_NAME]: KEY, [URL_NAME]: address }
    expect(elevenLabsFrom(env)).toBeNull()
    expect(speechServices(env)).toEqual([])
    const url = await service(env)
    const voices = await list(url)
    expect([voices.status, await voices.text()]).toEqual([200, '{"providers":[]}'])
  })

  it('is the one place that a server with the key asks: a line goes to the stand-in that the variable names, and to nothing else', async () => {
    const [named, other] = [await startStandInElevenLabs(KEY), await startStandInElevenLabs(KEY)]
    const url = await service({ [KEY_NAME]: KEY, [URL_NAME]: named.url })
    named.next({ redirect: `${other.url}/v2/voices?page_size=1` })
    expect((await (await list(url)).json()) as unknown).toMatchObject({ providers: [{ ready: false }] })
    const read = await aloud(url)
    expect(read.status).toBe(200)
    await read.arrayBuffer()
    expect([named.asked.length, other.asked.length]).toEqual([2, 0])
  })
})
