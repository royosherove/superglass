import { request as requestByHttp } from 'node:http'
import type { ClientRequest, IncomingMessage } from 'node:http'
import { request as requestByHttps } from 'node:https'
import type { RequestOptions } from 'node:https'
import { NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { readVersion, writeVersion } from './version'
import { readWhatsNew } from './whatsNew'
import type { ReleaseNews } from './whatsNew'

/**
 * Asks the registry of npm which release of the app is the latest: one GET, of the one name under which the app
 * is published.
 *
 * - The address and the dial are handed in, and neither has a default: handed no address or no dial, nothing
 *   is asked.
 * - An address is taken only where it is `REGISTRY`, or http on this computer's own loopback, written in
 *   numbers, with a port: there a test's stand-in listens. No file, no setting and no variable of the
 *   environment is read.
 * - The request is a path and five headers: no version of the app, of Node or of the system, no token, no
 *   cookie, no referrer. It has no body and no query. It is made once: there is no second try.
 * - No redirect is followed: where the host sends on, the place is not read and nothing is asked of it.
 * - All of it takes `AT_MOST_MS` at the most, counted once from the call to the last byte, and the body
 *   `MOST_BYTES` at the most, counted as it comes into one buffer. The body comes as it is: one that says it is
 *   packed is not read.
 * - Of the answer one version is taken, read strictly and written anew, and what is new in the last releases,
 *   read as strictly (./whatsNew.ts). No other text of the answer is handed on, kept, shown or logged.
 * - An answer that came whole is taken, whatever the host sends after it and however those bytes are cut.
 * - The connection is destroyed with the answer, whatever came and whatever the host does next.
 * - It never throws: whatever goes wrong is the state `unknown`, with one word of `Why`.
 */

const REGISTRY_HOST = 'registry.npmjs.org'

/** The registry of npm: https, its usual port, no path of its own. */
export const REGISTRY = `https://${REGISTRY_HOST}`

/** How long one ask may take, in milliseconds: the connection, the handshake, the headers and the body together. */
export const AT_MOST_MS = 5_000

/** The most a body may weigh as it comes, in bytes: 256 KB. */
export const MOST_BYTES = 256 * 1024

/** Why the latest release is not known: one word of this list, and none of them is made from an answer. */
export type Why =
  /** No address or no dial was handed in: nothing was asked. */
  | 'not-asked'
  /** The address is neither the registry nor a port of this computer: nothing was asked. */
  | 'address-refused'
  /** No network, no such name, no connection, no certificate for the name, or the host hung up. */
  | 'not-reached'
  /** Not whole within the bound of time. */
  | 'timed-out'
  /** The caller ended it early. */
  | 'called-off'
  /** The host names another place: it is not asked. */
  | 'sends-on'
  /** The host answered with another status than 200. */
  | 'host-said'
  /** The host says that the body is packed, though it was asked not to pack it. */
  | 'packed'
  /** More than `MOST_BYTES`, by what the host says or by what came. */
  | 'too-large'
  /** The body is no JSON. */
  | 'not-json'
  /** The body is not one object with a key `version` of its own that holds a version. */
  | 'no-version'

/** What came of the one request. `whatsNew` is there where the answer says it in the one form that is read. */
export type Latest = { state: 'known'; version: string; whatsNew?: ReleaseNews[] } | { state: 'unknown'; why: Why }

const unknown = (why: Why): Latest => ({ state: 'unknown', why })

/** Begins the request that the options say. */
export type Dial = (options: RequestOptions) => ClientRequest

/** The system's own request: by https where the options say https, else by http. A caller hands it in. */
export const dial: Dial = (options) => (options.protocol === 'https:' ? requestByHttps(options) : requestByHttp(options))

/** What the asker is handed. The address and the dial are said by every caller, and either may be none. */
export interface AskParts {
  address: string | undefined
  dial: Dial | undefined
  /** A shorter bound of time than `AT_MOST_MS`. A longer one is not taken. */
  atMostMs?: number
  /** Ends the ask early: whoever asked has left. */
  gone?: AbortSignal
}

/** How long one ask may take: what the caller hands in where that is shorter, and `AT_MOST_MS` otherwise. */
export function boundOf(atMostMs: number | undefined): number {
  return atMostMs !== undefined && atMostMs >= 0 && atMostMs < AT_MOST_MS ? atMostMs : AT_MOST_MS
}

/**
 * The path that answers the latest release of a package. The documentation of the registry gives it as the
 * name of the package and then a version number or the word latest, and writes a name with a scope with its @
 * kept and its one slash as %2F.
 */
export function latestPath(name: string): string {
  return `/${name.replace('/', '%2F')}/latest`
}

/** Http on this computer's own loopback, written in numbers, with a port. */
const LOOPBACK = /^http:\/\/(127\.0\.0\.1|\[::1\]):([1-9][0-9]{0,4})$/

/** Where a request goes, and how its `host` header names that place. */
interface Place {
  protocol: 'https:' | 'http:'
  host: string
  port: number
  named: string
}

/** The place that an address names, to the letter: the registry, or a port of this computer. Null for every other. */
function placeOf(address: unknown): Place | null {
  if (address === REGISTRY) return { protocol: 'https:', host: REGISTRY_HOST, port: 443, named: REGISTRY_HOST }
  const [, host, port] = (typeof address === 'string' ? LOOPBACK.exec(address) : null) ?? []
  if (host === undefined || Number(port) > 65_535) return null
  return { protocol: 'http:', host: host === '127.0.0.1' ? host : '::1', port: Number(port), named: `${host}:${port}` }
}

/**
 * What the one request is made with, or null where the address is not taken. A connection of its own, never
 * one from a pool. The certificate is checked against the roots that Node trusts: NODE_TLS_REJECT_UNAUTHORIZED=0
 * does not loosen the check, and a root that NODE_EXTRA_CA_CERTS adds is trusted, as for every program of Node.
 * The user agent is the product's technical word alone.
 */
export function dialOptions(address: string | undefined): RequestOptions | null {
  const place = placeOf(address)
  if (place === null) return null
  return {
    protocol: place.protocol,
    method: 'GET',
    host: place.host,
    port: place.port,
    path: latestPath(NPM_PACKAGE),
    rejectUnauthorized: true,
    agent: false,
    headers: {
      host: place.named,
      accept: 'application/json',
      'accept-encoding': 'identity',
      'user-agent': TECH.word,
      connection: 'close',
    },
  }
}

/**
 * The version that a body says: the body is one JSON object, and its own key `version` holds a version. Its own
 * key `whatsNew` says what is new; where it is missing or has another form, the version is known all the same.
 * The documentation of the registry names the path and does not describe its answer: neither key is confirmed by it.
 */
function versionIn(body: Buffer): Latest {
  let said: unknown
  try {
    said = JSON.parse(body.toString('utf8'))
  } catch {
    return unknown('not-json')
  }
  if (typeof said !== 'object' || said === null || Array.isArray(said) || !Object.hasOwn(said, 'version')) return unknown('no-version')
  const version = readVersion((said as { version: unknown }).version)
  if (version === null) return unknown('no-version')
  const whatsNew = Object.hasOwn(said, 'whatsNew') ? readWhatsNew((said as { whatsNew: unknown }).whatsNew) : []
  return { state: 'known', version: writeVersion(version), ...(whatsNew.length > 0 ? { whatsNew } : {}) }
}

const SENDS_ON = new Set([301, 302, 303, 307, 308])

function isPacked(header: string | undefined): boolean {
  const encoding = header?.trim().toLowerCase() ?? ''
  return encoding !== '' && encoding !== 'identity'
}

function read(response: IncomingMessage, end: (came: Latest) => void): void {
  // A response that is ended before its body is whole says so as an error: one that nobody hears would stop the program.
  response.on('error', () => end(unknown('not-reached')))
  if (SENDS_ON.has(response.statusCode ?? 0)) return end(unknown('sends-on'))
  if (response.statusCode !== 200) return end(unknown('host-said'))
  if (isPacked(response.headers['content-encoding'])) return end(unknown('packed'))
  if (Number(response.headers['content-length'] ?? 0) > MOST_BYTES) return end(unknown('too-large'))
  const body = Buffer.alloc(MOST_BYTES)
  let size = 0
  response.on('data', (piece: Buffer) => {
    if (size + piece.length > MOST_BYTES) return end(unknown('too-large'))
    size += piece.copy(body, size)
  })
  response.once('end', () => end(response.complete ? versionIn(body.subarray(0, size)) : unknown('not-reached')))
  response.once('close', () => end(unknown('not-reached')))
}

/** Asks the address once which release is the latest. It never rejects, and it answers within the bound of time. */
export function askLatest({ address, dial: begin, atMostMs, gone }: AskParts): Promise<Latest> {
  if (address === undefined || begin === undefined) return Promise.resolve(unknown('not-asked'))
  const options = dialOptions(address)
  if (options === null) return Promise.resolve(unknown('address-refused'))
  return new Promise<Latest>((give) => {
    let going: ClientRequest | undefined
    /** The first answer stands; whatever is under way is ended with it. */
    const end = (came: Latest): void => {
      clearTimeout(bound)
      gone?.removeEventListener('abort', callOff)
      try {
        going?.destroy()
        // After a whole answer Node ends the connection softly, and waits until its own writing has finished: a
        // host could keep that from finishing, and the connection open. So the connection is destroyed here.
        going?.socket?.destroy()
      } catch {
        // A dial that hands back a thing that is no request: there is nothing to destroy, and the answer stands.
      }
      give(came)
    }
    const callOff = (): void => end(unknown('called-off'))
    const bound = setTimeout(() => end(unknown('timed-out')), boundOf(atMostMs))
    if (gone?.aborted) return callOff()
    gone?.addEventListener('abort', callOff)
    try {
      going = begin(options)
      let heard: IncomingMessage | undefined
      // Bytes that follow a whole answer in its own piece are an error of the request, said before the answer ends.
      going.on('error', () => {
        if (!heard?.complete) end(unknown('not-reached'))
      })
      going.once('response', (response) => {
        heard = response
        read(response, end)
      })
      // A request that closes before an answer was heard: the host said what Node hands on as no answer, a switch
      // to another protocol among it.
      going.once('close', () => end(unknown('not-reached')))
      going.end()
    } catch {
      end(unknown('not-reached'))
    }
  })
}
