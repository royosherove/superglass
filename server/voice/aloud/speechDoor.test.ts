import { request } from 'node:http'
import { describe, expect, it, onTestFinished } from 'vitest'
import { NAME } from '../../../src/name.mjs'
import { wavOf } from '../../../src/voice/wav'
import { HEAR_URL } from '../hear/program'
import { HELLO, startStandInRecogniser } from '../testing/stand-in-recogniser.mjs'
import { startedStandIn } from '../testing/standInService'
import { OWN_LIST, ownLine, service } from '../testing/voiceServer'

const LINE = { provider: 'stand-in', voice: 'calm', text: 'Draw a store beside the planner.' }
const NEEDS_THE_APP = `A speech service is asked for the ${NAME.display} app this server serves, and for nothing else: a request must say that it comes from that page.`
const NEEDS_THIS_COMPUTER = 'This server answers other computers too, or this request came from one: a speech service is asked only on the computer the server runs on.'

type Headers = Record<string, string>

/** One request by a plain connection, with these headers and no other, and a line where one is handed: the status and the body of the answer. */
function asked(url: string, path: string, headers: Headers, line?: unknown): Promise<[number, unknown]> {
  const { hostname, port, host } = new URL(url)
  const body = line === undefined ? undefined : JSON.stringify(line)
  const ofALine = body === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)) }
  return new Promise((done, failed) => {
    const sent = request({ host: hostname, port, path, method: body === undefined ? 'GET' : 'POST', setHost: false, headers: { Host: host, ...ofALine, ...headers } }, (answer) => {
      const pieces: Buffer[] = []
      answer.on('data', (piece: Buffer) => pieces.push(piece))
      answer.on('end', () => {
        const whole = Buffer.concat(pieces)
        done([answer.statusCode ?? 0, answer.headers['content-type'] === 'application/json' ? JSON.parse(whole.toString('utf8')) : whole.length])
      })
    })
    sent.on('error', failed)
    sent.end(body)
  })
}

/** The list of the services, a page of the voices of one, and a line, each asked with these headers. */
const allThree = async (url: string, headers: Headers) => [await asked(url, '/api/voice/voices', headers), await asked(url, '/api/voice/voices?provider=stand-in', headers), await asked(url, '/api/voice/aloud', headers, LINE)]

/** The voice service with the service of the tests handed in. */
async function road(loopbackOnly = true) {
  const { speech, provider } = await startedStandIn()
  return { speech, url: await service({}, loopbackOnly, { providers: [provider] }) }
}

describe('who a speech service is asked for', () => {
  it.each<[string, (url: string) => Headers]>([
    ['a program that names no page', () => ({})],
    ['an address that somebody opened in the bar of a browser', () => ({ 'Sec-Fetch-Site': 'none' })],
    ['a page of another site', () => ({ Origin: 'http://speech.invalid', 'Sec-Fetch-Site': 'cross-site' })],
    ['a page of another port of this computer', (url) => ({ Origin: url.replace(/\d+$/, '9'), 'Sec-Fetch-Site': 'same-site' })],
    ['a request that a browser marks as of another site, whatever its Origin', (url) => ({ Origin: url, 'Sec-Fetch-Site': 'cross-site' })],
  ])('is not %s: both lists and a line answer 403 in one sentence, and the service is asked nothing', async (_who, headersOf) => {
    const { url, speech } = await road()
    expect(await allThree(url, headersOf(url))).toEqual(Array.from({ length: 3 }, () => [403, { error: NEEDS_THE_APP }]))
    expect(speech.asked).toEqual([])
  })

  it('is nobody on a server that answers other computers too: its own page reads 403 as well', async () => {
    const { url, speech } = await road(false)
    expect(await allThree(url, { ...ownLine(url), ...OWN_LIST })).toEqual(Array.from({ length: 3 }, () => [403, { error: NEEDS_THIS_COMPUTER }]))
    expect(speech.asked).toEqual([])
  })

  it.each<[string, (url: string) => Headers]>([
    ['with an Origin that is its Host', (url) => ownLine(url)],
    ['under the name localhost', (url) => ({ Host: `localhost:${new URL(url).port}`, Origin: `http://localhost:${new URL(url).port}` })],
    ['of a development server that passes the request on under its own name', () => ({ Host: 'localhost:3000', Origin: 'http://localhost:3000' })],
  ])('is the own page of the app %s: both lists and a line are answered', async (_how, headersOf) => {
    const { url, speech } = await road()
    expect((await allThree(url, headersOf(url))).map(([status]) => status)).toEqual([200, 200, 200])
    expect(speech.asked.map(({ door }) => door)).toEqual(['/stand-in/ready', '/stand-in/ready', '/stand-in/voices', '/stand-in/speak'])
  })

  it('is a page whose browser marks a list same-origin and writes no Origin', async () => {
    const { url } = await road()
    expect([(await asked(url, '/api/voice/voices', OWN_LIST))[0], (await asked(url, '/api/voice/voices?provider=stand-in', OWN_LIST))[0]]).toEqual([200, 200])
  })

  it('is the own page on a server that was handed no service: it reads an empty list and 404', async () => {
    const url = await service({})
    expect(await asked(url, '/api/voice/voices', OWN_LIST)).toEqual([200, { providers: [] }])
    expect(await asked(url, '/api/voice/aloud', ownLine(url), LINE)).toEqual([404, { error: 'This server has no such speech service.' }])
  })
})

describe('what a program is still answered', () => {
  it('is what the server hears, and the words of a stretch of speech that it hands over', async () => {
    const whisper = await startStandInRecogniser()
    onTestFinished(whisper.close)
    const url = await service({ [HEAR_URL]: `${whisper.url}/inference` })
    expect((await fetch(`${url}/api/voice`)).status).toBe(200)
    const heard = await fetch(`${url}/api/voice/hear`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: new Blob([new Uint8Array(wavOf(new Float32Array(16_000)))]) })
    expect([heard.status, ((await heard.json()) as { text: string }).text]).toEqual([200, HELLO])
  })
})
