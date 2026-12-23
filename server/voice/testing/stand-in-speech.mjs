#!/usr/bin/env node
/**
 * A stand-in for a speech service, for tests and looks: it reads nothing aloud and answers a short quiet sound
 * that it makes in code. Never part of the app or of the server's build, and never a real service: its doors are
 * of its own invention.
 *
 * - `GET /stand-in/ready`: `{ ready: true }`.
 * - `GET /stand-in/voices`, then `?after=` with the `next` it answered: its voices in two pages.
 * - `POST /stand-in/speak` with `{ voice, text }`: a WAV in pieces with a pause between them; 404 for a voice it
 *   does not have, 413 for a text of more than 600 characters.
 *
 * Each of the three wants the sign-in `Authorization: stand-in` and answers 401 without it.
 *
 * `POST /stand-in/next` says what the NEXT of those requests does, in the order handed: `{ pieces?, pauseMs?,
 * busy?, fail?, silent?, redirect?, type?, endless?, voices?, stops?, bytes? }`. `GET /stand-in/asked` lists what it was asked:
 * the door, the voice, the text, and whether the request ended before its answer did.
 *
 *   node server/voice/testing/stand-in-speech.mjs --port 8766
 */
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

export const SIGN_IN = 'stand-in'
/** The two pages of its voices. */
export const VOICES = [
  [
    { id: 'calm', name: 'Calm', language: 'en-US' },
    { id: 'bright', name: 'Bright', language: 'en-GB' },
  ],
  [{ id: 'low', name: 'Low', language: 'de-DE' }],
]
/** The longest text that it reads. */
export const MOST_CHARACTERS = 600
const NEXT_PAGE = 'page-2'
const PIECE_BYTES = 320
const ENDLESS_PIECE_BYTES = 64 * 1024

/** The head of a WAV of 16-bit quiet at 8 kHz, one channel, that says how many bytes of sound follow. */
function wavHead(bytes) {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0, 'latin1')
  head.writeUInt32LE(36 + bytes, 4)
  head.write('WAVEfmt ', 8, 'latin1')
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(8000, 24)
  head.writeUInt32LE(16_000, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36, 'latin1')
  head.writeUInt32LE(bytes, 40)
  return head
}

const body = async (req) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

/** Resolves when the answer can take more, or when its request has ended. */
const room = (res) =>
  new Promise((done) => {
    const free = () => {
      res.off('drain', free)
      res.off('close', free)
      done()
    }
    res.on('drain', free)
    res.on('close', free)
  })

/** The sound of one line: the head with the first piece, then piece after piece with a pause between. */
async function sound(res, { pieces = 3, pauseMs = 5, type = 'audio/wav', endless = false }) {
  const piece = Buffer.alloc(endless ? ENDLESS_PIECE_BYTES : PIECE_BYTES)
  // A pause ends early where the request has ended: no timer outlasts its request.
  let timer
  let wake = () => {}
  const pause = (ms) => new Promise((done) => ((wake = done), (timer = setTimeout(done, ms))))
  res.on('close', () => (clearTimeout(timer), wake()))
  res.writeHead(200, { 'Content-Type': type })
  res.write(wavHead(endless ? 0xffff_ffff - 36 : pieces * PIECE_BYTES))
  for (let sent = 0; (endless || sent < pieces) && !res.destroyed; sent++) {
    if (sent > 0) await pause(pauseMs)
    if (!res.write(piece)) await room(res)
  }
  res.end()
}

/** The head of an answer and the first half of its body: the rest does not come. */
function half(res, answer) {
  const whole = Buffer.from(JSON.stringify(answer))
  res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': whole.length })
  res.write(whole.subarray(0, whole.length / 2))
}

/** A page of exactly so many bytes, in pieces as the answer takes them: its first voices, then a text that fills it. */
async function filled(res, bytes) {
  const head = Buffer.from(`${JSON.stringify({ voices: VOICES[0] }).slice(0, -1)},"more":"`)
  const tail = '"}'
  const piece = Buffer.alloc(ENDLESS_PIECE_BYTES, 'a')
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.write(head)
  for (let left = bytes - head.length - tail.length; left > 0 && !res.destroyed; left -= piece.length) {
    if (!res.write(piece.subarray(0, left))) await room(res)
  }
  res.end(tail)
}

/** Starts the stand-in on 127.0.0.1. `port` 0 takes a free one. */
export async function startStandInSpeech({ port = 0 } = {}) {
  const next = []
  const asked = []
  const json = (res, status, answer) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(answer))
  }
  const server = createServer(async (req, res) => {
    const { pathname: door, searchParams } = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (req.method === 'POST' && door === '/stand-in/next') {
      next.push(JSON.parse(await body(req)))
      return json(res, 200, { waiting: next.length })
    }
    if (req.method === 'GET' && door === '/stand-in/asked') return json(res, 200, asked)
    const speak = req.method === 'POST' && door === '/stand-in/speak'
    if (!speak && (req.method !== 'GET' || (door !== '/stand-in/ready' && door !== '/stand-in/voices'))) return json(res, 404, { standIn: 'speech' })
    const { voice = null, text = null } = speak ? JSON.parse(await body(req)) : {}
    const entry = { door: req.url, voice, text, ended: false }
    asked.push(entry)
    res.on('close', () => (entry.ended = !res.writableEnded))
    const told = next.shift() ?? {}
    if (req.headers.authorization !== SIGN_IN) return json(res, 401, { error: 'the stand-in wants its sign-in' })
    if (told.silent) return
    if (told.busy) return json(res, 429, { error: 'the stand-in was told to be busy' })
    if (told.fail !== undefined) return json(res, 500, { error: told.fail })
    if (told.redirect !== undefined) return res.writeHead(302, { Location: told.redirect }).end()
    if (door === '/stand-in/ready') return json(res, 200, { ready: true })
    if (told.stops) return half(res, { voices: VOICES.flat() })
    if (told.bytes !== undefined) return filled(res, told.bytes)
    if (door === '/stand-in/voices') return json(res, 200, told.voices ?? (searchParams.get('after') === NEXT_PAGE ? { voices: VOICES[1] } : { voices: VOICES[0], next: NEXT_PAGE }))
    if (!VOICES.flat().some(({ id }) => id === voice)) return json(res, 404, { error: 'the stand-in has no such voice' })
    if ([...String(text)].length > MOST_CHARACTERS) return json(res, 413, { error: 'the stand-in reads no text this long' })
    await sound(res, told)
  })
  await new Promise((done) => server.listen(port, '127.0.0.1', done))
  const at = server.address().port
  return {
    url: `http://127.0.0.1:${at}`,
    port: at,
    asked,
    /** What the next request does. */
    next: (told) => void next.push(told),
    close: () =>
      new Promise((done) => {
        server.close(done)
        server.closeAllConnections()
      }),
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const flag = process.argv.indexOf('--port')
  const running = await startStandInSpeech({ port: flag < 0 ? 0 : Number(process.argv[flag + 1]) })
  console.log(`The stand-in speech service answers on ${running.url}`)
}
