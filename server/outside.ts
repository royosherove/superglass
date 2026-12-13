import { lookup } from 'node:dns/promises'
import type { ClientRequest, IncomingMessage } from 'node:http'
import { request } from 'node:https'
import type { RequestOptions } from 'node:https'
import { BlockList, isIP } from 'node:net'
import type { LookupFunction } from 'node:net'
import { readLinkAddress } from '../src/model/linkAddress'
import type { LinkAddress } from '../src/model/linkAddress'
import { TECH } from '../src/name.mjs'

/**
 * The server's one way out to an address that comes from outside: one GET, for a linked diagram or for a zip.
 *
 * Whatever else the server asks of a network goes to an address of its own setting. Here the address comes
 * from outside, so every step is held:
 * - the address was read by its text first (src/model/linkAddress.ts): https, its usual port, a host with a name;
 * - the name is looked up once, and only an answer that is a public address of the internet is taken (`isPublic`);
 * - the connection goes to that checked address and to no other. The request's own lookup answers it whatever
 *   name it is asked, so the name is never looked up a second time and cannot lead elsewhere by then. The
 *   request, the handshake and the certificate stay the name's;
 * - only the host that the address itself names is looked up and asked: no host is typed here;
 * - no redirect is followed. Where a host sends on, the place is answered and nothing is asked of it;
 * - the connection is destroyed with the answer, whatever came and whatever the host does next;
 * - the body comes as it is, not packed, 10 MB at the most, counted as it comes, and whole within 20 seconds for
 *   a linked diagram and 60 for a zip.
 *   It is gathered into one buffer, in 100,000 pieces at the most, so a host cannot make it weigh more by
 *   sending it in crumbs;
 * - five headers are sent, and with a check of a kept copy what the host itself said of that copy's version
 *   when it sent it (the route hands that in only of a copy that this running server downloaded itself); no
 *   other: no cookie, no referrer, nothing of the person or of their diagrams;
 * - of what the host says of the body, two things are handed on with it, each only in the shape HTTP gives it:
 *   the body's entity tag and the date it last changed. They are kept in a file beside the copy.
 *
 * The two parts that reach outside, the lookup and the dial, are arguments (`OutsideParts`), so that a test can
 * hand in stand-ins. The server passes none: it has no flag, variable or option that names another.
 */

/** The most a body may weigh as it comes, in bytes: a linked diagram and a zip alike. */
export const MOST_BYTES = 10 * 1024 * 1024

/**
 * How many pieces a body may come in. A host sends a file in pieces of a network packet or more, about 1,400
 * bytes, so 10 MB comes in under 8,000. A host that sends crumbs is ended here: reading 100,000 pieces takes the
 * server's one thread under a quarter of a second, where ten million would take it ten seconds.
 */
export const MOST_PIECES = 100_000

/**
 * How long the answer for a linked diagram may take: the lookup, the connection, the headers and the body. The
 * bound is the answer's.
 * A lookup cannot be called off: one that a name server leaves unanswered goes on behind its answer for as long
 * as the system's resolver waits (`Going.over`), and nothing is dialled when it ends.
 */
export const AT_MOST_MS = 20_000

/** How long the answer for a zip may take, counted the same way. */
export const ZIP_AT_MOST_MS = 60_000

/**
 * How long after its answer a request may still hold up the next one, where its lookup has not ended by then
 * (`Going.free`). A name server that never answers would else hold it up until the server is started again.
 */
export const LEFT_BEHIND_MS = 60_000

/** What the way out can be asked for: a linked diagram, or a zip. */
export type Wanted = 'diagram' | 'zip'

/** What differs with what is asked for. Everything else is the same for both. */
interface Kind {
  /** The accept header: the kinds that are taken first, any kind last. */
  accept: string
  /** True for a kind of body that is taken, as a host names it, in lower case and without what follows a semicolon. */
  takes: (type: string) => boolean
  /** How long the answer may take, unless a bound is handed in. */
  atMostMs: number
}

const DIAGRAM_TYPES = new Set(['application/json', 'text/plain', 'application/octet-stream', 'binary/octet-stream'])
const ZIP_TYPES = new Set(['application/zip', 'application/x-zip-compressed', 'application/octet-stream'])

/** The kinds of body each thing is served as. A host that names none is read; the type is a first sieve, never trusted. */
const KINDS: Record<Wanted, Kind> = {
  diagram: { accept: 'application/json, text/plain, */*', takes: (type) => DIAGRAM_TYPES.has(type) || type.endsWith('+json'), atMostMs: AT_MOST_MS },
  zip: { accept: 'application/zip, application/octet-stream, */*', takes: (type) => ZIP_TYPES.has(type), atMostMs: ZIP_AT_MOST_MS },
}

/** IPv4 that is not the public internet: this network, private, carrier, loopback, link-local, protocol, documentation, relay, benchmark, multicast, reserved. */
const NOT_PUBLIC_IPV4: readonly (readonly [string, number])[] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]

/** The one part of IPv6 that holds public addresses. Outside it: loopback, IPv4 written as IPv6, private, link-local, multicast. */
const PUBLIC_IPV6: readonly [string, number] = ['2000::', 3]

/** Inside that part and still not public: protocol assignments, documentation, IPv4 carried in IPv6. */
const NOT_PUBLIC_IPV6: readonly (readonly [string, number])[] = [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
]

function networks(family: 'ipv4' | 'ipv6', ranges: readonly (readonly [string, number])[]): BlockList {
  const list = new BlockList()
  for (const [network, bits] of ranges) list.addSubnet(network, bits, family)
  return list
}

const notPublicIpv4 = networks('ipv4', NOT_PUBLIC_IPV4)
const publicIpv6 = networks('ipv6', [PUBLIC_IPV6])
const notPublicIpv6 = networks('ipv6', NOT_PUBLIC_IPV6)

/**
 * True for an address of the public internet, as a lookup answers it. Anything else is not: an address of this
 * computer, of a private, link-local or carrier network, one that carries an IPv4 address inside IPv6, one with
 * a zone, and a text that is no address at all.
 */
export function isPublic(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !notPublicIpv4.check(address, 'ipv4')
  // A zone is refused by this line alone: the lists read an address with a zone as the address without it.
  return family === 6 && !address.includes('%') && publicIpv6.check(address, 'ipv6') && !notPublicIpv6.check(address, 'ipv6')
}

/** An address that a name answered and `isPublic` took. */
export interface Checked {
  address: string
  family: 4 | 6
}

/** The parts that reach outside; each has the system's own as its default. */
export interface OutsideParts {
  /** Every address a name leads to, asked of the system once. */
  resolve: (name: string) => Promise<readonly string[]>
  /** Begins the one request, to the checked address, for what is wanted. */
  dial: (target: Asked, checked: Checked, wanted: Wanted) => ClientRequest
  /** How long all of it may take. Handed in, it stands before the bound of what is wanted. */
  atMostMs: number
  /** How long after the answer the next request waits for a lookup that has not ended. */
  leftBehindMs: number
}

/** How the server names itself to a host: the product's technical word, with no version, no system and nothing of the person beside it. */
const USER_AGENT: string = TECH.word

const systemLookup: OutsideParts['resolve'] = async (name) => (await lookup(name, { all: true })).map((answer) => answer.address)

/**
 * What the one request is made with. The host is the name, so the `Host` header, the name in the handshake and
 * the name the certificate is held against are the name's; the socket is given the checked address by the
 * request's own lookup, which answers it whatever it is asked. A connection of its own, never one from a pool.
 * The certificate is checked whatever the environment says of certificates. With a check, the host is told what
 * it said of the copy's version, so that it need not send the body again: each only in the shape HTTP gives it,
 * whoever hands it in.
 */
export function dialOptions(target: Asked, checked: Checked, wanted: Wanted = 'diagram'): RequestOptions {
  const { pathname, search } = new URL(target.address)
  const { etag, lastModified } = validatorsOf(target)
  const checkedAlone: LookupFunction = (_name, options, callback) => {
    if (options.all) callback(null, [checked])
    else callback(null, checked.address, checked.family)
  }
  return {
    method: 'GET',
    host: target.host,
    servername: target.host,
    rejectUnauthorized: true,
    port: 443,
    path: pathname + search,
    headers: {
      host: target.host,
      accept: KINDS[wanted].accept,
      'accept-encoding': 'identity',
      'user-agent': USER_AGENT,
      connection: 'close',
      ...(etag === undefined ? {} : { 'if-none-match': etag }),
      ...(lastModified === undefined ? {} : { 'if-modified-since': lastModified }),
    },
    agent: false,
    lookup: checkedAlone,
  }
}

function isAt(address: string | undefined, checked: Checked): boolean {
  if (address === undefined || isIP(address) !== checked.family) return false
  const family = checked.family === 4 ? 'ipv4' : 'ipv6'
  const only = new BlockList()
  only.addAddress(checked.address, family)
  return only.check(address, family)
}

/**
 * Ends a request whose connection stands at another address than the checked one, before the request is
 * written: where something stands between the server and that address, nothing is asked through it. It looks
 * before every other listener at the connection, the one that begins the handshake of https among them, so
 * the host's name is not said there either.
 */
export function heldTo(checked: Checked, going: ClientRequest): ClientRequest {
  going.once('socket', (socket) => {
    socket.prependOnceListener('connect', () => {
      if (!isAt(socket.remoteAddress, checked)) going.destroy(new Error('The connection did not reach the checked address.'))
    })
  })
  return going
}

const systemDial: OutsideParts['dial'] = (target, checked, wanted) => heldTo(checked, request(dialOptions(target, checked, wanted)))

/** What a host says of a body so that it can be asked later whether the body has changed. */
export interface Validators {
  /** The body's entity tag, as the host wrote it. */
  etag?: string
  /** When the body last changed, as the host wrote it. */
  lastModified?: string
}

/** An entity tag in the shape HTTP gives one, weak or strong. */
const ENTITY_TAG = /^(W\/)?"[\x21\x23-\x7e]*"$/

/** The most an entity tag may weigh, in characters. */
const MOST_ENTITY_TAG = 256

/** A date in the one shape HTTP writes: `Sun, 06 Nov 1994 08:49:37 GMT`. */
const HTTP_DATE = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/

/**
 * The validators among what a host's headers or a kept file say, each only in its own shape. They are written
 * into a file, so nothing else of a host's choosing passes here.
 */
export function validatorsOf({ etag, lastModified }: { etag?: unknown; lastModified?: unknown }): Validators {
  return {
    ...(typeof etag === 'string' && etag.length <= MOST_ENTITY_TAG && ENTITY_TAG.test(etag) ? { etag } : {}),
    ...(typeof lastModified === 'string' && HTTP_DATE.test(lastModified) ? { lastModified } : {}),
  }
}

/** What is asked of a host: an address, and with a check of a kept copy what the host said of that copy's version. */
export type Asked = LinkAddress & Validators

/** What came of the one request. */
export type OutsideAnswer =
  /** The whole body, as it came, with what the host said of its version. Nothing has read it yet. */
  | ({ came: 'body'; bytes: Buffer } & Validators)
  /** The name leads somewhere, and nowhere public: nothing was dialled. */
  | { came: 'not-public' }
  /** No such name, no connection, no certificate for the name, cut off, or not whole in time. */
  | { came: 'not-reached' }
  /** The host answered with a status that hands over no body. */
  | { came: 'host-said'; status: number }
  /** The host names another place. `to` is that place where it could be linked itself; it is the one thing here that a host's header decides. */
  | { came: 'sends-on'; to?: string }
  /** The host says the body is another kind of thing: a web page, a picture. */
  | { came: 'wrong-type' }
  /** The host packed the body, though it was asked not to: its size is then not what is counted. */
  | { came: 'packed' }
  /** More than `MOST_BYTES`, by what the host says or by what came. */
  | { came: 'too-large' }
  /** More than `MOST_PIECES` pieces: the host sends crumbs. */
  | { came: 'too-many-pieces' }

const SENDS_ON = new Set([301, 302, 303, 307, 308])

function isTakenType(header: string | undefined, kind: Kind): boolean {
  return header === undefined || kind.takes(header.split(';')[0].trim().toLowerCase())
}

function isPacked(header: string | undefined): boolean {
  const encoding = header?.trim().toLowerCase() ?? ''
  return encoding !== '' && encoding !== 'identity'
}

/**
 * The place a host sends on to, where that place could be linked itself: read against the address, by the same
 * rules. A host that names nothing, or the address that was asked, names no other place.
 */
function placeOf(location: string | undefined, target: LinkAddress): { to?: string } {
  if (location === undefined || !URL.canParse(location, target.address)) return {}
  const place = readLinkAddress(new URL(location, target.address).href)
  return 'refused' in place || place.address === target.address ? {} : { to: place.address }
}

/** The room the one buffer of a body begins with: what a connection hands over at once. */
const FIRST_ROOM = 64 * 1024

/**
 * A body as it comes, gathered into one buffer that doubles until it holds `MOST_BYTES`. A host chooses how
 * small its pieces are, and a piece that is kept weighs some 200 bytes more than it holds: ten million pieces of
 * one byte would weigh 2 GB. So every piece is copied and let go, and the pieces are counted.
 */
export function gathering(): { take: (piece: Buffer) => 'too-large' | 'too-many-pieces' | null; whole: () => Buffer } {
  let held = Buffer.alloc(FIRST_ROOM)
  let size = 0
  let pieces = 0
  return {
    /** Why the body is ended here; null where the piece was taken. */
    take(piece) {
      const grown = size + piece.length
      if (grown > MOST_BYTES) return 'too-large'
      if (pieces === MOST_PIECES) return 'too-many-pieces'
      if (grown > held.length) {
        const wider = Buffer.alloc(Math.min(MOST_BYTES, Math.max(grown, held.length * 2)))
        held.copy(wider, 0, 0, size)
        held = wider
      }
      piece.copy(held, size)
      size = grown
      pieces += 1
      return null
    },
    whole: () => held.subarray(0, size),
  }
}

function read(response: IncomingMessage, target: LinkAddress, kind: Kind, end: (came: OutsideAnswer) => void): void {
  // A response that is ended before its body is whole says so as an error: one that nobody hears would end the server.
  response.on('error', () => end({ came: 'not-reached' }))
  const status = response.statusCode ?? 0
  if (SENDS_ON.has(status)) return end({ came: 'sends-on', ...placeOf(response.headers.location, target) })
  if (status !== 200) return end({ came: 'host-said', status })
  if (isPacked(response.headers['content-encoding'])) return end({ came: 'packed' })
  if (!isTakenType(response.headers['content-type'], kind)) return end({ came: 'wrong-type' })
  if (Number(response.headers['content-length'] ?? 0) > MOST_BYTES) return end({ came: 'too-large' })
  const body = gathering()
  response.on('data', (piece: Buffer) => {
    const over = body.take(piece)
    if (over) end({ came: over })
  })
  const validators = validatorsOf({ etag: response.headers.etag, lastModified: response.headers['last-modified'] })
  response.once('end', () => end(response.complete ? { came: 'body', bytes: body.whole(), ...validators } : { came: 'not-reached' }))
  response.once('close', () => end({ came: 'not-reached' }))
}

/** A request while it is under way. */
export interface Going {
  /** What came of it. It never rejects, and it comes within the bound of time. */
  answer: Promise<OutsideAnswer>
  /** Settles when nothing of it is under way any more. A lookup cannot be called off, so this may be later than the answer, or never. */
  over: Promise<void>
  /** Settles when the next request may begin: with `over`, or `leftBehindMs` after the answer, whichever comes first. */
  free: Promise<void>
}

/**
 * Asks the address for its body, a linked diagram unless a zip is wanted: one lookup, one request to the first
 * public answer, no second try. `gone` ends it early: whoever asked has left.
 */
export function getOutside(target: Asked, gone: AbortSignal, parts: Partial<OutsideParts> = {}, wanted: Wanted = 'diagram'): Going {
  const kind = KINDS[wanted]
  const { resolve = systemLookup, dial = systemDial, atMostMs = kind.atMostMs, leftBehindMs = LEFT_BEHIND_MS } = parts
  // Only the host that the address itself names is looked up and asked: a target that names another is asked nowhere.
  const looked = (async () => (new URL(target.address).hostname === target.host ? resolve(target.host) : []))()
  const answer = new Promise<OutsideAnswer>((give) => {
    let going: ClientRequest | undefined
    let ended = false
    /** The first answer stands; whatever is under way is ended with it. */
    const end = (came: OutsideAnswer): void => {
      ended = true
      clearTimeout(bound)
      gone.removeEventListener('abort', leave)
      going?.destroy()
      // After a whole answer Node ends the connection softly, and waits until its own writing has finished: a
      // host could keep that from finishing, and the connection open. So the connection is destroyed here.
      going?.socket?.destroy()
      give(came)
    }
    const leave = (): void => end({ came: 'not-reached' })
    const bound = setTimeout(leave, atMostMs)
    if (gone.aborted) leave()
    else gone.addEventListener('abort', leave)

    const ask = async (): Promise<void> => {
      const addresses = await looked
      if (ended) return
      const address = addresses.find(isPublic)
      if (address === undefined) return end({ came: addresses.length === 0 ? 'not-reached' : 'not-public' })
      going = dial(target, { address, family: isIP(address) === 4 ? 4 : 6 }, wanted)
      going.on('error', leave)
      going.once('response', (response) => read(response, target, kind, end))
      going.end()
    }
    ask().catch(leave)
  })
  const over = Promise.allSettled([looked, answer]).then(() => undefined)
  const free = new Promise<void>((give) => {
    void over.then(give)
    void answer.then(() => {
      // The bound keeps no server alive that is being stopped.
      const bound = setTimeout(give, leftBehindMs).unref()
      void over.then(() => clearTimeout(bound))
    })
  })
  return { answer, over, free }
}
