import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { variableNames } from '../../src/api/variables.mjs'
import { TECH } from '../../src/name.mjs'
import { wavOf } from '../../src/voice/wav'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { HEAR_MODEL, HEAR_URL, programFrom, whereOf } from './hear/program'
import { MAX_STRETCH_BYTES } from './hear/stretch'
import { HELLO, startStandInRecogniser } from './testing/stand-in-recogniser.mjs'
import { STAND_IN_VOICES as CARTESIA_VOICES, startStandInCartesia } from './testing/standInCartesia'
import { startStandInElevenLabs } from './testing/standInElevenLabs'
import { service } from './testing/voiceServer'

type StandIn = Awaited<ReturnType<typeof startStandInRecogniser>>

const closing: (() => Promise<unknown>)[] = []
afterEach(async () => {
  for (const close of closing.splice(0)) await close()
})

async function standIn(): Promise<StandIn> {
  const running = await startStandInRecogniser()
  closing.push(running.close)
  return running
}

/** The app's whole server on a workspace of its own, with no agent listed but the stand-in (never a real program). */
async function wholeServer(): Promise<{ running: RunningServer; root: string }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'arch3d-voice-'))
  const dir = path.join(root, 'diagrams')
  const agentConfig = path.join(root, 'agent.json')
  await writeFile(agentConfig, JSON.stringify({ default: 'fake', harnesses: [{ id: 'fake', program: process.execPath, args: [path.resolve('server/agent/fake-harness.mjs')] }] }))
  const running = await startServer({ dir, port: 0, agentConfig, watch: false })
  closing.push(running.close)
  return { running, root }
}

/** A request to this computer as plain bytes, so that a row writes its Host itself: the status of the answer and what its JSON says. */
function plainly(port: number, head: string[], body = ''): Promise<[number, unknown]> {
  return new Promise((done, failed) => {
    const socket = connect(port, '127.0.0.1')
    const got: Buffer[] = []
    socket.on('data', (piece: Buffer) => got.push(piece))
    socket.on('error', failed)
    socket.on('close', () => {
      const answer = Buffer.concat(got).toString('utf8')
      const json = answer.slice(answer.indexOf('\r\n\r\n')).match(/\{.*\}/s)
      done([Number(answer.split(' ')[1]), json === null ? null : JSON.parse(json[0])])
    })
    socket.end([...head, 'Connection: close', `Content-Length: ${Buffer.byteLength(body)}`].join('\r\n') + '\r\n\r\n' + body)
  })
}

/** A second of quiet as the page makes it. */
const WAV = wavOf(new Float32Array(16_000))

const hear = (url: string, body: Uint8Array = WAV, headers: Record<string, string> = {}) => fetch(`${url}/api/voice/hear`, { method: 'POST', headers: { 'Content-Type': 'audio/wav', ...headers }, body: new Blob([new Uint8Array(body)]) })

describe('where the Whisper program stands', () => {
  it('is worked out from how the server listens and from the program’s address, never a fixed word', () => {
    expect(whereOf(new URL('http://127.0.0.1:8080/inference'), true)).toEqual({ where: 'this machine' })
    expect(whereOf(new URL('http://localhost:8000/v1/audio/transcriptions'), false)).toEqual({ where: 'the server' })
    // The host's name alone: no user, no path, no query.
    expect(whereOf(new URL('https://user:secret@whisper.example.com:9000/v1/audio/transcriptions?key=1'), true)).toEqual({ where: 'another machine', host: 'whisper.example.com' })
    expect(whereOf(new URL('http://10.0.0.7:8080/inference'), false)).toEqual({ where: 'another machine', host: '10.0.0.7' })
  })

  it('is whisper.cpp’s own address on a server that listens on loopback alone, and nothing behind a front, when the variable is unset', async () => {
    expect(await programFrom({}, false).about()).toEqual({ way: 'whisper', where: 'the server', answers: false })
    expect(await programFrom({}, false).hear(Buffer.from(WAV))).toBe('gone')
    const local = await programFrom({}, true).about()
    expect(local).toMatchObject({ way: 'whisper', where: 'this machine' })
  })
})

describe('GET /api/voice', () => {
  it('says what the server can do and nothing secret, through the app’s own server', async () => {
    const whisper = await standIn()
    const before = process.env[HEAR_URL]
    process.env[HEAR_URL] = `${whisper.url}/inference?token=secret`
    try {
      const { running } = await wholeServer()
      const answer = await fetch(`${running.url}/api/voice`)
      expect(answer.status).toBe(200)
      expect(await answer.json()).toEqual({ hear: { way: 'whisper', where: 'this machine', answers: true } })
    } finally {
      if (before === undefined) delete process.env[HEAR_URL]
      else process.env[HEAR_URL] = before
    }
  })

  it('says that nothing answers when the program is gone', async () => {
    const whisper = await standIn()
    const url = await service({ [HEAR_URL]: `${whisper.url}/inference` })
    await whisper.close()
    expect(await (await fetch(`${url}/api/voice`)).json()).toEqual({ hear: { way: 'whisper', where: 'this machine', answers: false } })
  })

  it('answers the app’s own page alone', async () => {
    const url = await service({})
    const answer = await fetch(`${url}/api/voice`, { headers: { Origin: 'http://127.0.0.1:9', 'Sec-Fetch-Site': 'cross-site' } })
    expect(answer.status).toBe(403)
    expect((await hear(url, WAV, { Origin: 'http://localhost:1' })).status).toBe(403)
  })
})

describe('the routes of a line that is read aloud', () => {
  it('are handed no speech service by the app’s own server: no voices and no line read for its own page, 403 for a program, and the workspace as it was', async () => {
    const { running, root } = await wholeServer()
    const was = await readdir(root, { recursive: true })
    const voices = await fetch(`${running.url}/api/voice/voices`, { headers: { 'Sec-Fetch-Site': 'same-origin' } })
    expect([voices.status, await voices.json()]).toEqual([200, { providers: [] }])
    const line = { provider: 'stand-in', voice: 'calm', text: 'Add a gate after the builder.' }
    const sent = (headers: Record<string, string>) => fetch(`${running.url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(line) })
    const aloud = await sent({ Origin: running.url })
    expect([aloud.status, await aloud.json()]).toEqual([404, { error: 'This server has no such speech service.' }])
    expect([(await fetch(`${running.url}/api/voice/voices`)).status, (await sent({})).status]).toEqual([403, 403])
    expect(await readdir(root, { recursive: true })).toEqual(was)
  })

  it('are handed ElevenLabs by a server that was started with a key, through the app’s own server: the list, a page of voices and a line for its own page, and the key in no answer, no line of the console and no file', async () => {
    // A key that no service ever gave, and the mark of this row: both plainly made up.
    const key = 'made-up-key-of-no-service-0004'
    const mark = 'mark-of-the-whole-server-row'
    const standIn = await startStandInElevenLabs(key)
    const logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map((way) => vi.spyOn(console, way))
    const set = { ELEVENLABS_API_KEY: ` ${key} `, ELEVENLABS_URL: standIn.url } as const
    const names = (['ELEVENLABS_API_KEY', 'ELEVENLABS_URL'] as const).flatMap((variable) => variableNames(variable).map((name) => [name, set[variable]] as const))
    const was = names.map(([name]) => [name, process.env[name]] as const)
    for (const [name, value] of names) process.env[name] = value
    try {
      const { running, root } = await wholeServer()
      const own = { 'Sec-Fetch-Site': 'same-origin' }
      const line = () =>
        fetch(`${running.url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: running.url }, body: JSON.stringify({ provider: 'elevenlabs', voice: 'juniper-01', text: 'Add a gate after the builder.' }) })
      const answers = [await fetch(`${running.url}/api/voice`), await fetch(`${running.url}/api/voice/voices`, { headers: own }), await fetch(`${running.url}/api/voice/voices?provider=elevenlabs`, { headers: own }), await line()]
      // The stand-in refuses the next line, bears the mark and says the key back.
      standIn.next({ status: 401, mark })
      answers.push(await line())
      expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 502])
      expect(answers[3].headers.get('content-type')).toBe('audio/mpeg')
      const said = await Promise.all(answers.map(async (answer) => `${answer.status} ${[...answer.headers].flat().join(' ')} ${Buffer.from(await answer.arrayBuffer()).toString('latin1')}`))
      expect(said[1]).toContain('"id":"elevenlabs"')
      expect(said[2]).toContain('"id":"juniper-01"')
      // One request for the list, two for the page, one for each line: each bore the key, without its blanks.
      expect(standIn.asked.map(({ headers }) => headers['xi-api-key'])).toEqual([key, key, key, key, key])
      const files = await readdir(root, { recursive: true, withFileTypes: true })
      const kept = await Promise.all(files.filter((file) => file.isFile()).map(async (file) => `${file.name} ${await readFile(path.join(file.parentPath, file.name), 'latin1')}`))
      expect(kept.length).toBeGreaterThan(0)
      const printed = logged.flatMap((spy) => spy.mock.calls.map((call) => call.map(String).join(' ')))
      for (const text of [...said, ...kept, ...printed]) for (const word of [key, mark]) expect(text.includes(word)).toBe(false)
    } finally {
      for (const [name, value] of was) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
      vi.restoreAllMocks()
    }
  })

  it('are handed Cartesia by a server that was started with its key, through the app’s own server: the list, a page of voices and a line for its own page, and the key in no answer, no line of the console and no file', async () => {
    // A key that no service ever gave, and the mark of this row: both plainly made up.
    const key = 'made-up-key-of-no-service-0007'
    const mark = 'mark-of-the-second-whole-server-row'
    const standIn = await startStandInCartesia(key)
    const [voice] = CARTESIA_VOICES
    const logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map((way) => vi.spyOn(console, way))
    const set = { CARTESIA_API_KEY: ` ${key} `, CARTESIA_URL: standIn.url } as const
    const names = (['CARTESIA_API_KEY', 'CARTESIA_URL'] as const).flatMap((variable) => variableNames(variable).map((name) => [name, set[variable]] as const))
    const was = names.map(([name]) => [name, process.env[name]] as const)
    for (const [name, value] of names) process.env[name] = value
    try {
      const { running, root } = await wholeServer()
      const own = { 'Sec-Fetch-Site': 'same-origin' }
      const line = () =>
        fetch(`${running.url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: running.url }, body: JSON.stringify({ provider: 'cartesia', voice: voice.id, text: 'Add a gate after the builder.' }) })
      const answers = [await fetch(`${running.url}/api/voice`), await fetch(`${running.url}/api/voice/voices`, { headers: own }), await fetch(`${running.url}/api/voice/voices?provider=cartesia`, { headers: own }), await line()]
      // The stand-in refuses the next line, bears the mark and says the key back.
      standIn.next({ status: 401, mark })
      answers.push(await line())
      expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 502])
      expect(answers[3].headers.get('content-type')).toBe('audio/mpeg')
      const said = await Promise.all(answers.map(async (answer) => `${answer.status} ${[...answer.headers].flat().join(' ')} ${Buffer.from(await answer.arrayBuffer()).toString('latin1')}`))
      expect(said[1]).toContain('"id":"cartesia"')
      expect(said[2]).toContain(`"id":"${voice.id}"`)
      // One request for the list, two for the page, one for each line: each bore the key, without its blanks.
      expect(standIn.asked.map(({ headers }) => headers.authorization)).toEqual(Array.from({ length: 5 }, () => `Bearer ${key}`))
      const files = await readdir(root, { recursive: true, withFileTypes: true })
      const kept = await Promise.all(files.filter((file) => file.isFile()).map(async (file) => `${file.name} ${await readFile(path.join(file.parentPath, file.name), 'latin1')}`))
      expect(kept.length).toBeGreaterThan(0)
      const printed = logged.flatMap((spy) => spy.mock.calls.map((call) => call.map(String).join(' ')))
      for (const text of [...said, ...kept, ...printed]) for (const word of [key, mark]) expect(text.includes(word)).toBe(false)
    } finally {
      for (const [name, value] of was) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
      vi.restoreAllMocks()
    }
  })

  it('answer only a request that is addressed to this computer, through the app’s own server: 403 under any other Host, whatever it says of its Origin, and the own page under 127.0.0.1 and under localhost as before', async () => {
    const { running } = await wholeServer()
    const { port } = running
    const line = JSON.stringify({ provider: 'stand-in', voice: 'calm', text: 'Add a gate after the builder.' })
    const SAME_ORIGIN = 'Sec-Fetch-Site: same-origin'
    /** Both routes under these Host lines: as a page that names the first of them as its own address, unless the row says what the request says of itself. */
    const both = async (hosts: string[], says = [`Origin: http://${hosts[0]}`, SAME_ORIGIN]) => {
      const head = [...hosts.map((host) => `Host: ${host}`), ...says]
      return [await plainly(port, ['GET /api/voice/voices HTTP/1.1', ...head]), await plainly(port, ['POST /api/voice/aloud HTTP/1.1', ...head, 'Content-Type: application/json'], line)]
    }
    const other = `quay.test:${port}`
    const notHere = [403, { error: 'This server only answers requests addressed to localhost.' }]
    const asBefore = [[200, { providers: [] }], [404, { error: 'This server has no such speech service.' }]]
    expect({
      'another name': await both([other], []),
      'another name that says same-origin': await both([other], [SAME_ORIGIN]),
      'another name that names itself as its Origin': await both([other]),
      'a name that ends in .localhost': await both([`quay.localhost:${port}`]),
      'a name that begins with 127.0.0.1 and a dot': await both([`127.0.0.1.quay.test:${port}`]),
      'two Hosts, the other name first': await both([other, `127.0.0.1:${port}`]),
      'an empty Host': await both(['']),
      '127.0.0.1': await both([`127.0.0.1:${port}`]),
      localhost: await both([`localhost:${port}`]),
    }).toEqual({
      'another name': [notHere, notHere],
      'another name that says same-origin': [notHere, notHere],
      'another name that names itself as its Origin': [notHere, notHere],
      'a name that ends in .localhost': [notHere, notHere],
      'a name that begins with 127.0.0.1 and a dot': [notHere, notHere],
      'two Hosts, the other name first': [notHere, notHere],
      'an empty Host': [notHere, notHere],
      '127.0.0.1': asBefore,
      localhost: asBefore,
    })
  })
})

describe('POST /api/voice/hear', () => {
  it('passes a stretch to whisper.cpp’s door and answers its words and the time it took', async () => {
    const whisper = await standIn()
    whisper.next({ text: ' add a gate after the builder ' })
    const url = await service({ [HEAR_URL]: `${whisper.url}/inference` })
    const answer = await hear(url)
    expect(answer.status).toBe(200)
    const { text, ms } = (await answer.json()) as { text: string; ms: number }
    expect(text).toBe('add a gate after the builder')
    expect(ms).toBeGreaterThanOrEqual(0)
    expect(whisper.asked).toEqual([{ door: '/inference', bytes: WAV.length, model: null, format: 'json' }])
    expect(((await (await hear(url)).json()) as { text: string }).text).toBe(HELLO)
  })

  it('passes a stretch to the door of a server-side Whisper with the model the server is set up with', async () => {
    const whisper = await standIn()
    const url = await service({ [HEAR_URL]: `${whisper.url}/v1/audio/transcriptions`, [HEAR_MODEL]: 'Systran/faster-whisper-large-v3' }, false)
    expect(((await (await hear(url)).json()) as { text: string }).text).toBe(HELLO)
    expect(whisper.asked).toEqual([{ door: '/v1/audio/transcriptions', bytes: WAV.length, model: 'Systran/faster-whisper-large-v3', format: null }])
  })

  it('passes a stretch to the address and with the model that the two variables name under today’s word', async () => {
    const whisper = await standIn()
    const [[todaysAddress, earlierAddress], [todaysModel, earlierModel]] = [variableNames('HEAR_URL'), variableNames('HEAR_MODEL')]
    // Under the earlier names: an address where nothing listens, and another model.
    const env = { [todaysAddress]: `${whisper.url}/v1/audio/transcriptions`, [earlierAddress]: 'http://127.0.0.1:1/v1/audio/transcriptions', [todaysModel]: 'the model of today', [earlierModel]: 'the model of before' }
    const url = await service(env, false)
    expect(((await (await hear(url)).json()) as { text: string }).text).toBe(HELLO)
    expect(whisper.asked).toEqual([{ door: '/v1/audio/transcriptions', bytes: WAV.length, model: 'the model of today', format: null }])
  })

  it('refuses what is over the bound with 413 and what is no WAV with 415, and hands neither to the program', async () => {
    const whisper = await standIn()
    const url = await service({ [HEAR_URL]: `${whisper.url}/inference` })
    expect((await hear(url, new Uint8Array(MAX_STRETCH_BYTES + 1))).status).toBe(413)
    // 31 seconds in a file that says 8 kHz and 8 bits is under a megabyte and over Whisper's window.
    const long = wavOf(new Float32Array(31 * 4000))
    new DataView(long.buffer).setUint32(28, 8000, true)
    expect((await hear(url, long)).status).toBe(413)
    expect((await hear(url, new TextEncoder().encode('not a wav at all, however long it may be made to be'))).status).toBe(415)
    expect((await fetch(`${url}/api/voice/hear`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status).toBe(415)
    expect((await hear(url, new Uint8Array(0))).status).toBe(400)
    expect(whisper.asked).toEqual([])
  })

  it('answers a second stretch of the same page at once with 429 and the wait, and another page’s in its turn', async () => {
    const whisper = await standIn()
    whisper.next({ text: 'first', slowMs: 300 })
    const url = await service({ [HEAR_URL]: `${whisper.url}/inference` })
    const page = { 'X-Superglass-Client': 'voice-one' }
    const first = hear(url, WAV, page)
    await new Promise((done) => setTimeout(done, 100))
    const second = await hear(url, WAV, page)
    expect(second.status).toBe(429)
    expect(second.headers.get('retry-after')).toBe('1')
    expect(((await second.json()) as { wait: number }).wait).toBe(1000)
    expect((await hear(url, WAV, { 'X-Superglass-Client': 'voice-two' })).status).toBe(200)
    expect(((await (await first).json()) as { text: string }).text).toBe('first')
    expect((await hear(url, WAV, page)).status).toBe(200)
  })

  it('takes another page’s stretch in its turn where the two pages name themselves under the header of today’s word', async () => {
    const whisper = await standIn()
    whisper.next({ text: 'first', slowMs: 300 })
    const url = await service({ [HEAR_URL]: `${whisper.url}/inference` })
    const [todays] = TECH.header.read
    const first = hear(url, WAV, { [`${todays}client`]: 'voice-one' })
    await new Promise((done) => setTimeout(done, 100))
    expect((await hear(url, WAV, { [`${todays}client`]: 'voice-two' })).status).toBe(200)
    expect(((await (await first).json()) as { text: string }).text).toBe('first')
  })

  it('says 503 when no program answers and 502 when the program refuses, in sentences of its own', async () => {
    const whisper = await standIn()
    const url = await service({ [HEAR_URL]: `${whisper.url}/inference` })
    whisper.next({ refuse: true })
    const refused = await hear(url)
    expect([refused.status, await refused.json()]).toEqual([502, { error: 'The Whisper program did not write this stretch down.' }])
    await whisper.close()
    const gone = await hear(url)
    expect([gone.status, await gone.json()]).toEqual([503, { error: 'No Whisper program answers this server.' }])
    expect((await hear(await service({}, false))).status).toBe(503)
  })
})

describe('the stand-in recogniser', () => {
  it('is told what to answer next, says what it was sent and goes away, through doors of its own', async () => {
    const whisper = await standIn()
    const post = (door: string, body: unknown) => fetch(`${whisper.url}${door}`, { method: 'POST', body: JSON.stringify(body) })
    await post('/stand-in/next', { text: 'fake:add' })
    const url = await service({ [HEAR_URL]: `${whisper.url}/inference` })
    expect(((await (await hear(url)).json()) as { text: string }).text).toBe('fake:add')
    expect(await (await fetch(`${whisper.url}/stand-in/asked`)).json()).toEqual([{ door: '/inference', bytes: WAV.length, model: null, format: 'json' }])
    // What is no WAV is refused as whisper.cpp's server refuses it.
    const form = new FormData()
    form.set('file', new Blob(['not a wav']), 'x.wav')
    const refused = await fetch(`${whisper.url}/inference`, { method: 'POST', body: form })
    expect([refused.status, await refused.json()]).toEqual([400, { error: 'failed to read WAV file' }])
    await post('/stand-in/gone', {})
    expect((await hear(url)).status).toBe(503)
  })
})

describe('nothing heard is kept', () => {
  it('has no way to write a file: no module of the service reads or writes the disk', async () => {
    const here = path.dirname(new URL(import.meta.url).pathname)
    const files = (await readdir(here, { recursive: true })).filter((file) => /\.ts$/.test(file) && !/\.test\.ts$/.test(file) && !file.startsWith('testing'))
    expect(files.sort()).toEqual(['aloud/ask.ts', 'aloud/cartesia.ts', 'aloud/elevenlabs.ts', 'aloud/provider.ts', 'aloud/routes.ts', 'hear/program.ts', 'hear/rate.ts', 'hear/stretch.ts', 'index.ts', 'speechServices.ts'])
    for (const file of files) expect(await readFile(path.join(here, file), 'utf8'), file).not.toMatch(/node:fs|from 'fs|console\./)
  })

  it('leaves the workspace and its folder as they were after a stretch was heard', async () => {
    const whisper = await standIn()
    const before = process.env[HEAR_URL]
    process.env[HEAR_URL] = `${whisper.url}/inference`
    try {
      const { running, root } = await wholeServer()
      const was = await readdir(root, { recursive: true })
      expect((await hear(running.url)).status).toBe(200)
      expect(await readdir(root, { recursive: true })).toEqual(was)
    } finally {
      if (before === undefined) delete process.env[HEAR_URL]
      else process.env[HEAR_URL] = before
    }
  })
})
