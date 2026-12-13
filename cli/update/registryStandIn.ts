import { createServer, request } from 'node:http'
import type { IncomingMessage, RequestOptions, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Duplex } from 'node:stream'
import { NPM_PACKAGE } from '../../src/name.mjs'
import { dial, latestPath } from './ask'
import type { Dial } from './ask'

/**
 * A stand-in for the registry of npm, for tests: a plain web server on this computer's own loopback, at a free
 * port that the system gives. It answers what a test tells it and records every request to the letter. No test
 * reaches a network.
 */

/** A request as the stand-in got it. */
export interface Asked {
  method: string
  /** The path with its query, as it was sent. */
  path: string
  /** Every header in the order it came: its name and its value, as they were sent. */
  headers: [name: string, value: string][]
  /** How many bytes of a body came with it. */
  bodyBytes: number
}

/** A connection to the stand-in that has closed. */
export interface Closed {
  /** How many bytes the stand-in had sent on it by then: the status line, the headers and the body. */
  sent: number
}

/** How the stand-in answers a request. */
export type Answer = (asked: IncomingMessage, response: ServerResponse) => void

/** Answers with a status, headers and a body. */
export function says(status: number, headers: Record<string, string | number>, body: string | Buffer = ''): Answer {
  return (_asked, response) => {
    response.writeHead(status, headers)
    response.end(body)
  }
}

/** Takes the request and never answers. */
export const silent: Answer = () => undefined

/**
 * Answers 200 and sends the body a byte at a time, one every `everyMs`, then ends. With `forEver` it begins the
 * body again where it ran out, and never ends. It stops when the asker has gone.
 */
export function drips(body: string, everyMs: number, forEver = false): Answer {
  return (_asked, response) => {
    let at = 0
    response.writeHead(200, { 'content-type': 'application/json' })
    const next = setInterval(() => {
      if (at < body.length || forEver) response.write(body[at++ % body.length])
      else response.end()
    }, everyMs)
    response.once('close', () => clearInterval(next))
  }
}

export interface Registry {
  /** The address to hand to the asker: http, 127.0.0.1 and the port. */
  address: string
  port: number
  /** The dial to hand to the asker: the system's own, which keeps the options of every request it began in `dialled`. */
  dial: Dial
  /**
   * Answers the path of the app's own package with one JSON object whose key `version` is this, and every other
   * path with 404. It is how the stand-in answers until a test says otherwise, with the version 1.0.0.
   */
  latestIs: (version: string) => void
  /** How the stand-in answers every request from here on. */
  answerWith: (answer: Answer) => void
  /** The options of every request that `dial` began, every request that arrived, and every connection that has closed. */
  dialled: RequestOptions[]
  got: Asked[]
  closed: Closed[]
  /** Settles when every connection that was opened has closed: what was recorded is whole by then. */
  allClosed: () => Promise<void>
  /** As at the start: nothing recorded, the latest version is 1.0.0. */
  reset: () => void
  close: () => Promise<void>
}

/**
 * A dial that keeps the options it is handed and connects nowhere: its request is written into a connection
 * that no host is behind, and is never answered. For a test that names an address it must not reach.
 */
export function deafDial(): { dial: Dial; dialled: RequestOptions[] } {
  const dialled: RequestOptions[] = []
  return {
    dialled,
    dial(options) {
      dialled.push(options)
      // Node asks `createConnection` for the connection only where the request names no agent.
      return request({ createConnection: () => new Duplex({ read: () => undefined, write: (_piece, _encoding, done) => done() }) })
    },
  }
}

export async function startRegistry(): Promise<Registry> {
  let answer: Answer = silent
  const dialled: RequestOptions[] = []
  const got: Asked[] = []
  const closed: Closed[] = []
  let open = 0
  const waiting: (() => void)[] = []

  const server = createServer((asked, response) => {
    const headers: Asked['headers'] = []
    for (let at = 0; at < asked.rawHeaders.length; at += 2) headers.push([asked.rawHeaders[at], asked.rawHeaders[at + 1]])
    const record: Asked = { method: asked.method ?? '', path: asked.url ?? '', headers, bodyBytes: 0 }
    got.push(record)
    asked.on('data', (piece: Buffer) => {
      record.bodyBytes += piece.length
    })
    answer(asked, response)
  })
  server.on('connection', (socket) => {
    open += 1
    socket.once('close', () => {
      open -= 1
      closed.push({ sent: socket.bytesWritten })
      if (open === 0) for (const done of waiting.splice(0)) done()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo

  const registry: Registry = {
    address: `http://127.0.0.1:${port}`,
    port,
    dial(options) {
      dialled.push(options)
      return dial(options)
    },
    latestIs(version) {
      const found = says(200, { 'content-type': 'application/json' }, JSON.stringify({ name: NPM_PACKAGE, version }))
      const notFound = says(404, { 'content-type': 'application/json' }, JSON.stringify({ error: 'Not found' }))
      answer = (asked, response) => (asked.url === latestPath(NPM_PACKAGE) ? found : notFound)(asked, response)
    },
    answerWith(next) {
      answer = next
    },
    dialled,
    got,
    closed,
    allClosed: () => (open === 0 ? Promise.resolve() : new Promise<void>((done) => waiting.push(done))),
    reset() {
      registry.latestIs('1.0.0')
      dialled.length = 0
      got.length = 0
      closed.length = 0
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
  registry.reset()
  return registry
}
