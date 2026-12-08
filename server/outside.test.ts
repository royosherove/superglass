import { EventEmitter } from 'node:events'
import { Agent, request } from 'node:http'
import type { ClientRequest } from 'node:http'
import { Duplex } from 'node:stream'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MOST_BYTES, MOST_PIECES, dialOptions, gathering, getOutside, heldTo, isPublic } from './outside'
import type { OutsideAnswer, OutsideParts } from './outside'
import { PUBLIC, sendCrumbs, startStandIn } from './outsideStandIn'
import type { StandIn } from './outsideStandIn'

/**
 * The server's way out for a linked diagram, against a stand-in for the internet (./outsideStandIn.ts): no case
 * here reaches a network, and none runs the system's own lookup or dial.
 */

const FLOW = { address: 'https://diagrams.example/team/flow.superglass.json?version=3', host: 'diagrams.example' }
const PUBLIC_IPV6 = '2606:2800:220:1:248:1893:25c8:1946'

/** One row a range: addresses that are not the public internet, with both ends of a range where it has two. */
const NOT_PUBLIC: readonly (readonly [string, readonly string[]])[] = [
  ['this network, 0.0.0.0/8', ['0.0.0.0', '0.255.255.255']],
  ['private, 10.0.0.0/8', ['10.0.0.0', '10.0.0.5', '10.255.255.255']],
  ['carrier, 100.64.0.0/10', ['100.64.0.1', '100.127.255.255']],
  ['loopback, 127.0.0.0/8', ['127.0.0.1', '127.255.255.255']],
  ['link-local, 169.254.0.0/16', ['169.254.0.0', '169.254.169.254', '169.254.255.255']],
  ['private, 172.16.0.0/12', ['172.16.0.1', '172.31.255.255']],
  ['protocol assignments, 192.0.0.0/24', ['192.0.0.0', '192.0.0.255']],
  ['documentation, 192.0.2.0/24', ['192.0.2.1']],
  ['6to4 relays, 192.88.99.0/24', ['192.88.99.1']],
  ['private, 192.168.0.0/16', ['192.168.0.0', '192.168.1.1', '192.168.255.255']],
  ['benchmarking, 198.18.0.0/15', ['198.18.0.0', '198.19.255.255']],
  ['documentation, 198.51.100.0/24', ['198.51.100.7']],
  ['documentation, 203.0.113.0/24', ['203.0.113.7']],
  ['multicast, 224.0.0.0/4', ['224.0.0.1', '239.255.255.255']],
  ['reserved and broadcast, 240.0.0.0/4', ['240.0.0.1', '255.255.255.255']],
  ['IPv6 unspecified and loopback', ['::', '::1']],
  ['IPv4 written as IPv6, private or public', ['::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.5', `::ffff:${PUBLIC}`, '::127.0.0.1']],
  ['NAT64, of a private address and of a public one', ['64:ff9b::a00:5', '64:ff9b::5db8:d822', '64:ff9b:1::a00:5']],
  ['IPv6 discard', ['100::1']],
  ['IPv6 private, fc00::/7', ['fc00::1', 'fd12:3456:789a::1']],
  ['IPv6 link-local and site-local', ['fe80::1', 'fec0::1']],
  ['IPv6 multicast, ff00::/8', ['ff02::1']],
  ['IPv6 outside 2000::/3', ['1::1', '4000::1', 'e000::1']],
  ['IPv6 protocol assignments, 2001::/23', ['2001::1', '2001:0:4136:e378:8000:63bf:3fff:fdd2', '2001:1ff:ffff::1']],
  ['IPv6 documentation, 2001:db8::/32', ['2001:db8::1']],
  ['6to4, of a private address and of loopback', ['2002:a00:5::1', '2002:7f00:1::1']],
  ['IPv6 documentation, 3fff::/20', ['3fff::1', '3fff:fff:ffff::1']],
  ['an address with a zone', ['fe80::1%eth0', `${PUBLIC_IPV6}%eth0`]],
]
const everyNotPublic = NOT_PUBLIC.flatMap(([range, addresses]) => addresses.map((address) => [address, range] as const))

describe('isPublic', () => {
  it.each(everyNotPublic)('refuses %s (%s)', (address) => {
    expect(isPublic(address)).toBe(false)
  })

  it.each([
    [PUBLIC],
    ['1.1.1.1'],
    ['9.255.255.255'],
    ['11.0.0.0'],
    ['100.63.255.255'],
    ['100.128.0.0'],
    ['126.255.255.255'],
    ['128.0.0.0'],
    ['169.253.255.255'],
    ['169.255.0.0'],
    ['172.15.255.255'],
    ['172.32.0.0'],
    ['192.0.1.0'],
    ['192.0.3.0'],
    ['192.88.98.255'],
    ['192.88.100.0'],
    ['192.167.255.255'],
    ['192.169.0.0'],
    ['198.17.255.255'],
    ['198.20.0.0'],
    ['198.51.99.255'],
    ['198.51.101.0'],
    ['203.0.112.255'],
    ['203.0.114.0'],
    ['223.255.255.255'],
    [PUBLIC_IPV6],
    ['2606:4700:4700::1111'],
    ['2001:200::1'],
    ['2001:4860:4860::8888'],
    ['2001:db7:ffff::1'],
    ['2001:db9::1'],
    ['2003::1'],
    ['2a00:1450:4001:81b::200e'],
    ['3fff:1000::1'],
  ])('takes %s, beside a range that is refused or far from one', (address) => {
    expect(isPublic(address)).toBe(true)
  })

  it.each([[''], ['diagrams.example'], ['127.1'], ['0x7f.0.0.1'], ['010.0.0.1'], ['1.2.3.4 '], ['[::1]'], ['1.2.3'], ['2606:4700::1111::1']])('refuses %j, which is no address', (text) => {
    expect(isPublic(text)).toBe(false)
  })
})

describe('getOutside', () => {
  let standIn: StandIn
  const never = new AbortController().signal

  beforeAll(async () => {
    standIn = await startStandIn()
  })
  beforeEach(() => standIn.reset())
  afterAll(() => standIn.close())

  const ask = (parts: Partial<OutsideParts> = {}, gone: AbortSignal = never): Promise<OutsideAnswer> => getOutside(FLOW, gone, { ...standIn.parts, ...parts }).answer
  /** The stand-in answers with these headers and this body. */
  const serve = (status: number, headers: Record<string, string>, body: string | Buffer = ''): void => standIn.answerWith((_asked, response) => response.writeHead(status, headers).end(body))

  it('looks the name up once, asks the checked address for the path, and hands over the whole body', async () => {
    serve(200, { 'content-type': 'application/json' }, '{"format":"arch3d"}')
    const came = await ask()
    expect(came).toEqual({ came: 'body', bytes: Buffer.from('{"format":"arch3d"}') })
    expect(standIn.lookedUp).toEqual(['diagrams.example'])
    expect(standIn.dialled).toEqual([{ address: PUBLIC, family: 4 }])
    expect(standIn.got.map((got) => got.path)).toEqual(['/team/flow.superglass.json?version=3'])
  })

  it.each([
    ['a strong entity tag', { etag: '"v7"' }, { etag: '"v7"' }],
    ['a weak entity tag', { etag: 'W/"v7"' }, { etag: 'W/"v7"' }],
    ['an entity tag of 256 characters', { etag: `"${'a'.repeat(254)}"` }, { etag: `"${'a'.repeat(254)}"` }],
    ['the date the body last changed', { 'last-modified': 'Sat, 05 Dec 2026 10:00:00 GMT' }, { lastModified: 'Sat, 05 Dec 2026 10:00:00 GMT' }],
    ['both', { etag: '"v7"', 'last-modified': 'Sat, 05 Dec 2026 10:00:00 GMT' }, { etag: '"v7"', lastModified: 'Sat, 05 Dec 2026 10:00:00 GMT' }],
  ])('hands over %s with the body, as the host wrote it', async (_what, headers, validators) => {
    serve(200, headers, '{}')
    expect(await ask()).toEqual({ came: 'body', bytes: Buffer.from('{}'), ...validators })
  })

  it.each([
    ['an entity tag with no quotes', { etag: 'v7' }],
    ['an entity tag with a space in it', { etag: '"v 7"' }],
    ['an entity tag of 257 characters', { etag: `"${'a'.repeat(255)}"` }],
    ['an entity tag with a quote in it', { etag: '"v"7"' }],
    ['a date in other words', { 'last-modified': '2026-12-05T10:00:00Z' }],
    ['a date with more behind it', { 'last-modified': 'Sat, 05 Dec 2026 10:00:00 GMT; x=1' }],
  ])('hands over nothing of %s', async (_what, headers) => {
    serve(200, headers, '{}')
    const came = await ask()
    expect(came).toEqual({ came: 'body', bytes: Buffer.from('{}') })
    expect(Object.keys(came).sort()).toEqual(['bytes', 'came'])
  })

  it('sends five headers and no other', async () => {
    await ask()
    expect(standIn.got).toHaveLength(1)
    expect(standIn.got[0].headers).toEqual({
      host: 'diagrams.example',
      accept: 'application/json, text/plain, */*',
      'accept-encoding': 'identity',
      'user-agent': 'arch3d',
      connection: 'close',
    })
  })

  it('sends with a check the validators that the host gave, and no other header more', async () => {
    await getOutside({ ...FLOW, etag: 'W/"v7"', lastModified: 'Sat, 05 Dec 2026 10:00:00 GMT' }, never, standIn.parts).answer
    expect(standIn.got).toHaveLength(1)
    expect(standIn.got[0].headers).toEqual({
      host: 'diagrams.example',
      accept: 'application/json, text/plain, */*',
      'accept-encoding': 'identity',
      'user-agent': 'arch3d',
      connection: 'close',
      'if-none-match': 'W/"v7"',
      'if-modified-since': 'Sat, 05 Dec 2026 10:00:00 GMT',
    })
  })

  it.each(everyNotPublic)('dials nothing where the name leads to %s (%s)', async (address) => {
    standIn.leadsTo([address])
    expect(await ask()).toEqual({ came: 'not-public' })
    expect(standIn.dialled).toEqual([])
    expect(standIn.got).toEqual([])
  })

  it('dials nothing where every answer of the name is private', async () => {
    standIn.leadsTo(['10.0.0.5', '::1', 'fe80::1', '192.168.1.1'])
    expect(await ask()).toEqual({ came: 'not-public' })
    expect(standIn.dialled).toEqual([])
  })

  it('goes to the first public answer among private ones, and to that one alone', async () => {
    standIn.leadsTo(['10.0.0.5', '::1', PUBLIC_IPV6, PUBLIC])
    expect((await ask()).came).toBe('body')
    expect(standIn.dialled).toEqual([{ address: PUBLIC_IPV6, family: 6 }])
    expect(standIn.got).toHaveLength(1)
  })

  it('asks the name once: a name that answers public first and loopback afterwards is dialled at its first answer', async () => {
    standIn.leadsTo([PUBLIC], ['127.0.0.1'])
    expect((await ask()).came).toBe('body')
    expect(standIn.lookedUp).toEqual(['diagrams.example'])
    expect(standIn.dialled).toEqual([{ address: PUBLIC, family: 4 }])
  })

  it('says "not reached" where the name is not known, and dials nothing', async () => {
    standIn.leadsTo(Object.assign(new Error('getaddrinfo ENOTFOUND diagrams.example'), { code: 'ENOTFOUND' }))
    expect(await ask()).toEqual({ came: 'not-reached' })
    standIn.leadsTo([])
    expect(await ask()).toEqual({ came: 'not-reached' })
    expect(standIn.dialled).toEqual([])
  })

  it.each([[204], [304], [401], [403], [404], [410], [500], [503]])('answers what the host said for a status of %i, and no word of its body', async (status) => {
    serve(status, { 'content-type': 'application/json' }, status === 204 || status === 304 ? '' : '{"secret":"of the host"}')
    expect(await ask()).toEqual({ came: 'host-said', status })
  })

  describe('where the host sends on', () => {
    it.each([[301], [302], [303], [307], [308]])('follows nothing after a %i, and names the place', async (status) => {
      serve(status, { location: 'https://other.example/flow.superglass.json#part' })
      expect(await ask()).toEqual({ came: 'sends-on', to: 'https://other.example/flow.superglass.json' })
      expect(standIn.got).toHaveLength(1)
      expect(standIn.lookedUp).toEqual(['diagrams.example'])
    })

    it('reads a place that is written relative to the address', async () => {
      serve(302, { location: '/v2/flow.superglass.json' })
      expect(await ask()).toEqual({ came: 'sends-on', to: 'https://diagrams.example/v2/flow.superglass.json' })
    })

    it.each([
      ['http://other.example/flow.json'],
      ['https://127.0.0.1/flow.json'],
      ['https://localhost/flow.json'],
      ['https://someone:secret@other.example/flow.json'],
      ['https://other.example:8443/flow.json'],
      ['https://intranet/flow.json'],
      ['https://*.other.example/flow.json'],
      ['https://other..example/flow.json'],
      ['file:///etc/hosts'],
      ['https://'],
    ])('names no place where the place is %s, which could not be linked', async (location) => {
      serve(302, { location })
      expect(await ask()).toEqual({ came: 'sends-on' })
      expect(standIn.got).toHaveLength(1)
    })

    it('names no place where the host gave none', async () => {
      serve(302, {})
      expect(await ask()).toEqual({ came: 'sends-on' })
    })

    it.each([[''], ['#part'], ['?version=3'], [FLOW.address], [`${FLOW.address}#part`]])('names no place where the place is %j: the address that was asked', async (location) => {
      serve(302, { location })
      expect(await ask()).toEqual({ came: 'sends-on' })
    })
  })

  describe('the kind of body', () => {
    it.each([['application/json'], ['application/json; charset=utf-8'], ['Application/JSON'], ['text/plain; charset=utf-8'], ['application/octet-stream'], ['binary/octet-stream'], ['application/vnd.arch3d+json']])(
      'reads a body served as %s',
      async (type) => {
        serve(200, { 'content-type': type }, '{}')
        expect(await ask()).toEqual({ came: 'body', bytes: Buffer.from('{}') })
      },
    )

    it('reads a body whose host names no type', async () => {
      standIn.answerWith((_asked, response) => response.end('{}'))
      expect(await ask()).toEqual({ came: 'body', bytes: Buffer.from('{}') })
      expect(standIn.got).toHaveLength(1)
    })

    it.each([['text/html'], ['text/html; charset=utf-8'], ['image/png'], ['application/xml'], ['text/javascript'], ['']])('refuses a body served as %j, unread', async (type) => {
      serve(200, { 'content-type': type }, '<!doctype html><title>Sign in</title>')
      expect(await ask()).toEqual({ came: 'wrong-type' })
    })

    it.each([['gzip'], ['br'], ['deflate'], ['identity, gzip']])('refuses a body that is packed as %s', async (encoding) => {
      serve(200, { 'content-type': 'application/json', 'content-encoding': encoding }, '{}')
      expect(await ask()).toEqual({ came: 'packed' })
    })

    it('reads a body that is said to be as it is', async () => {
      serve(200, { 'content-type': 'application/json', 'content-encoding': 'identity' }, '{}')
      expect((await ask()).came).toBe('body')
    })
  })

  describe('the size of the body', () => {
    const megabyte = Buffer.alloc(1024 * 1024, 'a')
    /** A body of this many bytes, sent in pieces with no word of its length. */
    const stream = (bytes: number): void =>
      standIn.answerWith((_asked, response) => {
        response.writeHead(200, { 'content-type': 'application/json' })
        for (let sent = 0; sent < bytes; sent += megabyte.length) response.write(megabyte.subarray(0, Math.min(megabyte.length, bytes - sent)))
        response.end()
      })

    it('refuses a body whose host says it is larger than 10 MB, before a byte of it is read', async () => {
      let written = 0
      standIn.answerWith((_asked, response) => {
        response.writeHead(200, { 'content-type': 'application/json', 'content-length': String(MOST_BYTES + 1) })
        response.flushHeaders()
        response.socket?.on('drain', () => (written += 1))
      })
      expect(await ask()).toEqual({ came: 'too-large' })
      expect(written).toBe(0)
    })

    it('refuses a body that grows past 10 MB as it comes', async () => {
      stream(MOST_BYTES + 1)
      expect(await ask()).toEqual({ came: 'too-large' })
    })

    it('reads a body of 10 MB to its last byte', async () => {
      stream(MOST_BYTES)
      const came = await ask()
      expect(came.came).toBe('body')
      expect(came.came === 'body' && came.bytes.length).toBe(MOST_BYTES)
    })

    it(`ends a megabyte that comes in pieces of one byte, past ${MOST_PIECES} pieces`, async () => {
      const megabyte = 1024 * 1024
      const sent = { pieces: 0 }
      standIn.answerWith((asked) => sendCrumbs(asked, megabyte, sent))
      expect((await ask()).came).toBe('too-many-pieces')
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(sent.pieces).toBeGreaterThan(MOST_PIECES)
      expect(sent.pieces).toBeLessThan(megabyte)
    })

    it(`reads a body that comes in ${MOST_PIECES} pieces of one byte`, async () => {
      standIn.answerWith((asked) => sendCrumbs(asked, MOST_PIECES))
      const came = await ask()
      expect(came.came === 'body' && came.bytes.equals(Buffer.alloc(MOST_PIECES, 'a'))).toBe(true)
    })
  })

  describe('a host that does not finish', () => {
    it('gives up on a host that never answers, when the time is up', async () => {
      standIn.answerWith(() => undefined)
      const began = Date.now()
      expect(await ask({ atMostMs: 150 })).toEqual({ came: 'not-reached' })
      expect(Date.now() - began).toBeLessThan(5000)
      expect(standIn.got).toHaveLength(1)
    })

    it('gives up on a body that stalls half-way, when the time is up', async () => {
      standIn.answerWith((_asked, response) => {
        response.writeHead(200, { 'content-type': 'application/json', 'content-length': '100' })
        response.write('{"format":')
      })
      expect(await ask({ atMostMs: 150 })).toEqual({ came: 'not-reached' })
    })

    it('says "not reached" where the host cuts the body off', async () => {
      standIn.answerWith((_asked, response) => {
        response.writeHead(200, { 'content-type': 'application/json', 'content-length': '100' })
        response.write('{"format":', () => response.socket?.destroy())
      })
      expect(await ask()).toEqual({ came: 'not-reached' })
    })

    it('says "not reached" where the host hangs up with no answer', async () => {
      standIn.answerWith((asked) => asked.socket.destroy())
      expect(await ask()).toEqual({ came: 'not-reached' })
    })

    it('answers when the time is up though the lookup has not ended, is over only when it has, and dials nothing afterwards', async () => {
      let end: (addresses: readonly string[]) => void = () => undefined
      standIn.leadsTo(new Promise<readonly string[]>((resolve) => (end = resolve)))
      const going = getOutside(FLOW, never, { ...standIn.parts, atMostMs: 100 })
      let over = false
      void going.over.then(() => (over = true))
      expect(await going.answer).toEqual({ came: 'not-reached' })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(over).toBe(false)
      end([PUBLIC])
      await going.over
      expect(standIn.dialled).toEqual([])
    })

    /** What `free` has done within a fifth of a second. */
    const soon = (free: Promise<void>): Promise<string> => Promise.race([free.then(() => 'free'), new Promise<string>((resolve) => setTimeout(() => resolve('held'), 200))])

    it('is free for the next request at once where its lookup ended before its answer', async () => {
      standIn.answerWith((_asked, response) => response.end('{}'))
      const going = getOutside(FLOW, never, standIn.parts)
      await going.answer
      expect(await soon(going.free)).toBe('free')
    })

    it('holds the next request while its lookup has not ended, and no longer than its bound after the answer', async () => {
      standIn.leadsTo(new Promise<readonly string[]>(() => undefined))
      const going = getOutside(FLOW, never, { ...standIn.parts, atMostMs: 50, leftBehindMs: 500 })
      expect(await going.answer).toEqual({ came: 'not-reached' })
      expect(await soon(going.free)).toBe('held')
      await going.free
      let over = false
      void going.over.then(() => (over = true))
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(over).toBe(false)
    })

    it('keeps no server alive that is being stopped by waiting for such a lookup', async () => {
      standIn.leadsTo(new Promise<readonly string[]>(() => undefined))
      const timers = vi.spyOn(globalThis, 'setTimeout')
      const going = getOutside(FLOW, never, { ...standIn.parts, atMostMs: 50, leftBehindMs: 200 })
      await going.answer
      const waits = timers.mock.results.map((made) => made.value as NodeJS.Timeout).filter((timer) => !timer.hasRef())
      timers.mockRestore()
      expect(waits).toHaveLength(1)
      await going.free
    })
  })

  describe('after a whole body', () => {
    /**
     * A connection in memory, in the socket's place, to a host that answers once and says nothing more, and that
     * keeps the write side from ever finishing. Node's own client reads the answer from it; no socket is opened.
     */
    const heldOpen = (answer: string): Duplex => {
      let answered = false
      return new Duplex({
        read() {},
        write(_piece, _encoding, done) {
          if (!answered) this.push(answer)
          answered = true
          done()
        },
        final() {
          // Never done: the host keeps this side from finishing.
        },
      })
    }

    it.each([
      ['says its length', 'Content-Length: 2\r\n\r\n{}'],
      ['comes in chunks', 'Transfer-Encoding: chunked\r\n\r\n2\r\n{}\r\n0\r\n\r\n'],
    ])('destroys the connection though its write side never finishes: a body that %s', async (_how, rest) => {
      const connection = heldOpen(`HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n${rest}`)
      const overMemory = Object.assign(new Agent(), { createConnection: () => connection })
      expect(await ask({ dial: (target, checked) => request({ ...dialOptions(target, checked), agent: overMemory }) })).toEqual({ came: 'body', bytes: Buffer.from('{}') })
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(connection.destroyed).toBe(true)
    })

    it('leaves nothing open after a whole body from a host that finishes as usual', async () => {
      const closed = new Promise<void>((resolve) =>
        standIn.answerWith((asked, response) => {
          asked.socket.once('close', () => resolve())
          response.writeHead(200, { 'content-type': 'application/json' }).end('{}')
        }),
      )
      expect((await ask()).came).toBe('body')
      await closed
    })
  })

  describe('an asker who leaves', () => {
    it('ends the request to the host', async () => {
      const gone = new AbortController()
      const closed = new Promise<void>((resolve) => standIn.answerWith((asked) => asked.socket.once('close', () => resolve())))
      const answer = ask({}, gone.signal)
      await expect.poll(() => standIn.got.length).toBe(1)
      gone.abort()
      expect(await answer).toEqual({ came: 'not-reached' })
      await closed
    })

    it('dials nothing where the asker had left before the name was looked up', async () => {
      const gone = new AbortController()
      gone.abort()
      expect(await ask({}, gone.signal)).toEqual({ came: 'not-reached' })
      expect(standIn.dialled).toEqual([])
    })
  })

  it('says "not reached" where the dial itself fails, and lets nothing escape', async () => {
    const failing: OutsideParts['dial'] = () => {
      throw new Error('a dial that cannot begin')
    }
    expect(await ask({ dial: failing })).toEqual({ came: 'not-reached' })
  })
})

describe('gathering: a body as it comes', () => {
  it('copies every piece into one buffer that doubles: more than a megabyte in tiny pieces makes six buffers, and no piece is kept', () => {
    const pieces = MOST_PIECES
    const expected = Buffer.alloc(pieces * 11)
    const piece = Buffer.alloc(11)
    const made = vi.spyOn(Buffer, 'alloc')
    try {
      const body = gathering()
      let refused = 0
      for (let nth = 0; nth < pieces; nth += 1) {
        // The one piece is written over for every call: a reader that kept the piece would answer the last one, over and over.
        piece.fill(97 + (nth % 26))
        piece.copy(expected, nth * 11)
        if (body.take(piece) !== null) refused += 1
      }
      expect(refused).toBe(0)
      expect(made.mock.calls.map(([size]) => size)).toEqual([64, 128, 256, 512, 1024, 2048].map((kilobytes) => kilobytes * 1024))
      expect(body.whole().equals(expected)).toBe(true)
    } finally {
      made.mockRestore()
    }
  })

  it(`takes ${MOST_PIECES} pieces and refuses the next, and takes 10 MB and refuses the byte after`, () => {
    const small = gathering()
    for (let nth = 0; nth < MOST_PIECES; nth += 1) small.take(Buffer.from('a'))
    expect(small.take(Buffer.from('a'))).toBe('too-many-pieces')
    expect(small.whole()).toHaveLength(MOST_PIECES)

    const large = gathering()
    expect(large.take(Buffer.alloc(MOST_BYTES - 1))).toBeNull()
    expect(large.take(Buffer.alloc(2))).toBe('too-large')
    expect(large.take(Buffer.alloc(1))).toBeNull()
    expect(large.whole()).toHaveLength(MOST_BYTES)
  })
})

describe('dialOptions: what the system\'s own dial is made with', () => {
  const options = dialOptions(FLOW, { address: PUBLIC, family: 4 })

  it('names these options and no other: no proxy, no socket of another kind, no certificate of its own', () => {
    expect(Object.keys(options).sort()).toEqual(['agent', 'headers', 'host', 'lookup', 'method', 'path', 'port', 'rejectUnauthorized', 'servername'])
  })

  it('checks the certificate, whatever the environment says of certificates', () => {
    expect(options.rejectUnauthorized).toBe(true)
  })

  it('asks the name, on port 443, by a connection of its own', () => {
    expect(options).toMatchObject({ method: 'GET', host: 'diagrams.example', servername: 'diagrams.example', port: 443, path: '/team/flow.superglass.json?version=3', agent: false })
  })

  it('sends five headers and no other', () => {
    expect(options.headers).toEqual({ host: 'diagrams.example', accept: 'application/json, text/plain, */*', 'accept-encoding': 'identity', 'user-agent': 'arch3d', connection: 'close' })
  })

  it.each([
    ['an entity tag that goes on into a header of its own', { etag: '"v7"\r\nCookie: a=b' }],
    ['an entity tag with no quotes', { etag: 'v7' }],
    ['a date that goes on into a header of its own', { lastModified: 'Sat, 05 Dec 2026 10:00:00 GMT\r\nCookie: a=b' }],
    ['a date in other words', { lastModified: 'yesterday' }],
  ])('sends nothing of %s, whoever hands it in', (_what, validators) => {
    expect(dialOptions({ ...FLOW, ...validators }, { address: PUBLIC, family: 4 }).headers).toEqual(options.headers)
  })

  it.each([['diagrams.example'], ['evil.example'], ['localhost']])('answers the checked address to a lookup of %s, whatever is asked', (name) => {
    const one: unknown[] = []
    options.lookup?.(name, {}, (...answer) => one.push(answer))
    expect(one).toEqual([[null, PUBLIC, 4]])
    const every: unknown[] = []
    options.lookup?.(name, { all: true }, (...answer) => every.push(answer))
    expect(every).toEqual([[null, [{ address: PUBLIC, family: 4 }]]])
  })

  it('leaves the fragment and the host out of the path', () => {
    expect(dialOptions({ address: 'https://diagrams.example/', host: 'diagrams.example' }, { address: PUBLIC_IPV6, family: 6 }).path).toBe('/')
  })
})

describe('heldTo', () => {
  let standIn: StandIn

  beforeAll(async () => {
    standIn = await startStandIn()
  })
  beforeEach(() => standIn.reset())
  afterAll(() => standIn.close())

  /** A request to the stand-in on loopback, held to an address. */
  const toLoopback = (held: string): Promise<number | Error> =>
    new Promise((resolve) => {
      const going: ClientRequest = heldTo({ address: held, family: 4 }, request({ host: '127.0.0.1', port: standIn.port, agent: false }))
      going.once('response', (response) => resolve(response.statusCode ?? 0)).once('error', resolve).end()
    })

  it('lets a request go where its connection stands at the checked address', async () => {
    expect(await toLoopback('127.0.0.1')).toBe(200)
    expect(standIn.got).toHaveLength(1)
  })

  it('ends a request whose connection stands at another address, before anything is asked', async () => {
    const ended = await toLoopback(PUBLIC)
    expect(ended).toBeInstanceOf(Error)
    expect((ended as Error).message).toBe('The connection did not reach the checked address.')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(standIn.got).toEqual([])
  })

  it('looks at the far address before any listener that stood at the connection first, as the handshake of https does', () => {
    const order: string[] = []
    const socket = Object.assign(new EventEmitter(), { remoteAddress: '127.0.0.1' })
    socket.once('connect', () => order.push('the handshake begins'))
    const going = Object.assign(new EventEmitter(), { destroy: () => order.push('the request is ended') })
    heldTo({ address: PUBLIC, family: 4 }, going as unknown as ClientRequest)
    going.emit('socket', socket)
    socket.emit('connect')
    expect(order).toEqual(['the request is ended', 'the handshake begins'])
  })
})
