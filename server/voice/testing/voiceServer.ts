import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { onTestFinished } from 'vitest'
import type { SpeechProvider } from '../aloud/provider'
import type { After } from '../aloud/routes'
import { createVoiceService } from '../index'

/** What a browser writes on a line that the app's own page at this address sends. */
export const ownLine = (url: string): Record<string, string> => ({ Origin: url })
/** What a browser writes on a list that the app's own page asks for: no Origin on a GET to its own address. */
export const OWN_LIST: Record<string, string> = { 'Sec-Fetch-Site': 'same-origin' }

/** The voice service alone behind a plain server, set up by these variables and handed these speech services and clocks; it closes with its test. */
export async function service(env: NodeJS.ProcessEnv, loopbackOnly = true, speech: { providers?: SpeechProvider[]; after?: After; now?: () => number } = {}): Promise<string> {
  const voice = createVoiceService(
    {
      loopbackOnly,
      ...speech,
      send(res, status, body, headers = {}) {
        res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
        res.end(JSON.stringify(body))
      },
      fail(status, message) {
        throw Object.assign(new Error(message), { status })
      },
    },
    env,
  )
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url ?? '/', 'http://127.0.0.1')
    voice.handle(req, res, pathname.split('/').filter(Boolean).slice(2), searchParams).catch((error: { status?: number; message: string }) => {
      res.writeHead(error.status ?? 500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: error.message }))
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  onTestFinished(() => new Promise<void>((done) => (server.close(() => done()), server.closeAllConnections())))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}
