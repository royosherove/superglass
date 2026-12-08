#!/usr/bin/env node
/**
 * A stand-in for a Whisper program, for tests and looks: it hears nothing and answers fixed words. Never part of
 * the app or of the server's build, and never a real recogniser: no model, no sound read beyond a file's head.
 *
 * Its two doors are the real ones' (whisper.cpp's `POST /inference`, multipart `file`; speaches' and OpenAI's
 * `POST /v1/audio/transcriptions`, multipart `file` and `model`): each answers `{"text": …}`, and `/inference`
 * refuses what is no WAV as whisper.cpp's server does (400, `{"error":"failed to read WAV file"}`).
 *
 * A door of its own, `POST /stand-in/next` with `{ text?, slowMs?, refuse? }`, says what the NEXT stretch is
 * answered (in the order handed; else "Hello from the stand-in recogniser."); `GET /stand-in/asked` lists what
 * it was sent (the door, the file's bytes, the model, the format asked: never the sound); `POST /stand-in/gone`
 * ends it, as a program that was closed.
 *
 *   node server/voice/testing/stand-in-recogniser.mjs --port 8765
 */
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

export const HELLO = 'Hello from the stand-in recogniser.'

const body = async (req) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks)
}

/** The parts of a multipart form: each field's text, and the bytes of `file`. */
function formOf(contentType, bytes) {
  const boundary = /boundary=("?)([^";]+)\1/.exec(contentType ?? '')?.[2]
  const fields = {}
  if (!boundary) return fields
  for (const part of bytes.toString('latin1').split(`--${boundary}`)) {
    const cut = part.indexOf('\r\n\r\n')
    const name = /name="([^"]+)"/.exec(part.slice(0, cut))?.[1]
    if (cut < 0 || !name) continue
    const content = part.slice(cut + 4, part.endsWith('\r\n') ? -2 : undefined)
    fields[name] = name === 'file' ? Buffer.from(content, 'latin1') : content
  }
  return fields
}

const isWav = (file) => Buffer.isBuffer(file) && file.length >= 12 && file.toString('latin1', 0, 4) === 'RIFF' && file.toString('latin1', 8, 12) === 'WAVE'

/** Starts the stand-in on 127.0.0.1. `port` 0 takes a free one. */
export async function startStandInRecogniser({ port = 0 } = {}) {
  const next = []
  const asked = []
  const json = (res, status, answer) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(answer))
  }
  const server = createServer(async (req, res) => {
    const door = new URL(req.url ?? '/', 'http://localhost').pathname
    if (req.method === 'POST' && door === '/stand-in/next') {
      next.push(JSON.parse((await body(req)).toString('utf8')))
      return json(res, 200, { waiting: next.length })
    }
    if (req.method === 'GET' && door === '/stand-in/asked') return json(res, 200, asked)
    if (req.method === 'POST' && door === '/stand-in/gone') {
      json(res, 200, { gone: true })
      server.close()
      return server.closeAllConnections()
    }
    if (req.method !== 'POST' || (door !== '/inference' && door !== '/v1/audio/transcriptions')) return json(res, 200, { standIn: 'recogniser' })
    const form = formOf(req.headers['content-type'], await body(req))
    asked.push({ door, bytes: Buffer.isBuffer(form.file) ? form.file.length : 0, model: form.model ?? null, format: form.response_format ?? null })
    if (door === '/inference' && !isWav(form.file)) return json(res, 400, { error: 'failed to read WAV file' })
    const { text = HELLO, slowMs = 0, refuse = false } = next.shift() ?? {}
    if (slowMs > 0) await new Promise((done) => setTimeout(done, slowMs))
    if (refuse) return json(res, 500, { error: 'the stand-in was told to refuse' })
    json(res, 200, { text })
  })
  await new Promise((done) => server.listen(port, '127.0.0.1', done))
  const at = server.address().port
  return {
    url: `http://127.0.0.1:${at}`,
    port: at,
    asked,
    /** What the next stretch is answered: `{ text?, slowMs?, refuse? }`. */
    next: (answer) => void next.push(answer),
    close: () =>
      new Promise((done) => {
        server.close(done)
        server.closeAllConnections()
      }),
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const flag = process.argv.indexOf('--port')
  const running = await startStandInRecogniser({ port: flag < 0 ? 0 : Number(process.argv[flag + 1]) })
  console.log(`The stand-in recogniser answers on ${running.url}`)
}
