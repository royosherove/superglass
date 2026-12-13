import { createServer, request } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Duplex } from 'node:stream'
import { dialOptions } from './outside'
import type { Checked, OutsideParts } from './outside'

/**
 * A stand-in for the internet, for the cases of ./outside.ts and of the route ./linked.ts: a plain web server on
 * this computer's own loopback, a lookup that answers what a case says, and a dial that sends the very request
 * the server would make for what is wanted, a linked diagram or a zip, to that stand-in, whatever address was
 * checked. No case reaches a network.
 */

/** A public address for a name to lead to. No case connects to it. */
export const PUBLIC = '93.184.216.34'

/** A request as the stand-in got it. */
export interface Got {
  /** The path and the query it asked for. */
  path: string
  /** Each header that was sent: its name in lower case, and its value. */
  headers: Record<string, string>
}

export interface StandIn {
  /** The port it listens on, on this computer's loopback. */
  port: number
  /** How the stand-in answers a request, until a case says otherwise: with `body`, and no word of its type. */
  answerWith: (answer: (asked: IncomingMessage, response: ServerResponse) => void) => void
  /**
   * Answers every request from here on with a body of this many bytes, each a piece of its own, and counts them
   * in `sent`. Such a request is dialled and reaches no web server, so `got` does not hold it.
   */
  sendCrumbs: (bytes: number, sent?: { pieces: number }) => void
  /** What each lookup answers, in their order; the last one stands for every lookup after it. An `Error` is a lookup that fails. */
  leadsTo: (...answers: (readonly string[] | Error | Promise<readonly string[]>)[]) => void
  /** Every name that was looked up, every checked address a request was begun to, and every request that arrived. */
  lookedUp: string[]
  dialled: Checked[]
  got: Got[]
  /** The two outside parts, for `getOutside`. */
  parts: Pick<OutsideParts, 'resolve' | 'dial'>
  /** As at the start: nothing seen, every name leads to `PUBLIC`, every request is answered with an empty body. */
  reset: () => void
  close: () => Promise<void>
}

/**
 * A connection whose host answers with a body of this many bytes, each a piece of its own, and counts them in
 * `sent`. Node hands a body over in the pieces its reads of the connection hold: since 26.14 it joins the pieces
 * of one read, and how many bytes a read of loopback holds is the system's to say. So no socket carries these:
 * each read of this connection holds one piece. It reads nothing of the request, and stops when the asker has gone.
 */
function crumbConnection(bytes: number, sent: { pieces: number }): Duplex {
  let begun = false
  return new Duplex({
    write: (_piece, _encoding, done) => done(),
    read() {
      if (!begun) {
        begun = true
        this.push('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n')
      } else if (sent.pieces < bytes) {
        sent.pieces += 1
        this.push('1\r\na\r\n')
      } else {
        this.push('0\r\n\r\n')
        this.push(null)
      }
    },
  })
}

export async function startStandIn(): Promise<StandIn> {
  let answer: (asked: IncomingMessage, response: ServerResponse) => void = (_asked, response) => response.end()
  let answers: (readonly string[] | Error | Promise<readonly string[]>)[] = [[PUBLIC]]
  const lookedUp: string[] = []
  const dialled: Checked[] = []
  const got: Got[] = []
  let crumbs: (() => Duplex) | undefined

  const server = createServer((asked, response) => {
    const headers: Record<string, string> = {}
    for (let at = 0; at < asked.rawHeaders.length; at += 2) headers[asked.rawHeaders[at].toLowerCase()] = asked.rawHeaders[at + 1]
    got.push({ path: asked.url ?? '', headers })
    answer(asked, response)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo

  const standIn: StandIn = {
    port,
    answerWith(next) {
      answer = next
    },
    sendCrumbs(bytes, sent = { pieces: 0 }) {
      crumbs = () => crumbConnection(bytes, sent)
    },
    leadsTo(...next) {
      answers = next
    },
    lookedUp,
    dialled,
    got,
    parts: {
      async resolve(name) {
        lookedUp.push(name)
        const next = answers.length > 1 ? answers.shift() : answers[0]
        if (next instanceof Error) throw next
        return next ?? []
      },
      dial(target, checked, wanted) {
        dialled.push(checked)
        // Node asks `createConnection` for the connection only where the request has no agent.
        return request({ ...dialOptions(target, checked, wanted), ...(crumbs ? { agent: undefined, createConnection: crumbs } : { host: '127.0.0.1', port }) })
      },
    },
    reset() {
      answer = (_asked, response) => response.end()
      answers = [[PUBLIC]]
      crumbs = undefined
      lookedUp.length = 0
      dialled.length = 0
      got.length = 0
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
  return standIn
}
