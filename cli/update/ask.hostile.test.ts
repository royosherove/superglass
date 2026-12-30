import { getEventListeners } from 'node:events'
import { readFileSync } from 'node:fs'
import { request } from 'node:http'
import type { Socket } from 'node:net'
import { Duplex } from 'node:stream'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SLOW_RUNNER } from '../../server/testing/slowRunner'
import { NPM_PACKAGE } from '../../src/name.mjs'
import { AT_MOST_MS, MOST_BYTES, REGISTRY, askLatest, boundOf, dialOptions, latestPath } from './ask'
import type { AskParts, Dial, Latest, Why } from './ask'
import { deafDial, drips, says, silent, startRegistry } from './registryStandIn'
import type { Answer, Registry } from './registryStandIn'

/**
 * What the one request does with a registry that answers badly, slowly or not at all, against stand-ins on this
 * computer (./registryStandIn.ts): no case here reaches a network, and none waits for the bound of 5 seconds.
 */

const PATH = latestPath(NPM_PACKAGE)
const JSON_TYPE = { 'content-type': 'application/json' }

/** A bound that a case hands in where it waits for the time to be up. */
const SHORT_MS = 120

let registry: Registry
let second: Registry

beforeAll(async () => {
  registry = await startRegistry()
  second = await startRegistry()
})
afterAll(() => Promise.all([registry.close(), second.close()]))
// A case begins when the connections of the case before it have closed: none leaves one behind.
beforeEach(async () => {
  await Promise.all([registry.allClosed(), second.allClosed()])
  registry.reset()
  second.reset()
})

const ask = (more: Partial<AskParts> = {}): Promise<Latest> => askLatest({ address: registry.address, dial: registry.dial, ...more })
const unknown = (why: Why): Latest => ({ state: 'unknown', why })

/** Writes these very bytes on the connection, in place of an answer of HTTP's own making. */
const raw = (bytes: string): Answer => (asked) => {
  asked.socket.write(bytes)
}

/** A body of exactly this many bytes that is one object with the version 1.2.3. */
function bodyOf(bytes: number): string {
  const around = '{"version":"1.2.3","more":""}'
  return `{"version":"1.2.3","more":"${'a'.repeat(bytes - around.length)}"}`
}

describe('askLatest: no redirect is followed', () => {
  it.each([301, 302, 303, 307, 308])('does not follow a %i to a second registry: the second is asked nothing', async (status) => {
    registry.answerWith(says(status, { location: `${second.address}${PATH}` }))
    expect(await ask()).toEqual(unknown('sends-on'))
    await Promise.all([registry.allClosed(), second.allClosed()])
    expect(registry.got).toHaveLength(1)
    expect(second.got).toHaveLength(0)
    expect(second.closed).toHaveLength(0)
  })

  it('does not follow a redirect to the same registry', async () => {
    registry.answerWith(says(302, { location: PATH }))
    expect(await ask()).toEqual(unknown('sends-on'))
    await registry.allClosed()
    expect(registry.got).toHaveLength(1)
  })

  it('does not read the body of a redirect as an answer', async () => {
    registry.answerWith(says(301, { ...JSON_TYPE, location: `${second.address}${PATH}` }, '{"version":"9.9.9"}'))
    expect(await ask()).toEqual(unknown('sends-on'))
  })

  it.each([201, 202, 203, 204, 206, 300, 304, 400, 401, 403, 404, 410, 429, 500, 502, 503])('takes no version from a status %i', async (status) => {
    registry.answerWith(says(status, JSON_TYPE, status === 204 || status === 304 ? '' : '{"version":"9.9.9"}'))
    expect(await ask()).toEqual(unknown('host-said'))
  })
})

describe('boundOf: how long one ask may take', () => {
  it('is 5 seconds', () => {
    expect(AT_MOST_MS).toBe(5_000)
  })

  it.each([
    ['no bound', undefined, AT_MOST_MS],
    ['a shorter bound', 50, 50],
    ['no time at all', 0, 0],
    ['the same bound', AT_MOST_MS, AT_MOST_MS],
    ['a bound that is a little longer', AT_MOST_MS + 1, AT_MOST_MS],
    ['a bound of a minute', 60_000, AT_MOST_MS],
    ['a bound without end', Number.POSITIVE_INFINITY, AT_MOST_MS],
    ['a bound that is no number', Number.NaN, AT_MOST_MS],
    ['a bound below zero', -1, AT_MOST_MS],
  ])('with %s', (_what, handed, bound) => {
    expect(boundOf(handed)).toBe(bound)
  })
})

describe('askLatest: whole within its bound of time', () => {
  it('ends when the time is up where the registry never answers, and the registry sees the connection closed', async () => {
    registry.answerWith(silent)
    expect(await ask({ atMostMs: SHORT_MS })).toEqual(unknown('timed-out'))
    await registry.allClosed()
    expect(registry.got).toHaveLength(1)
    expect(registry.closed).toEqual([{ sent: 0 }])
  })

  it('ends when the time is up where the headers stop half-way', async () => {
    registry.answerWith(raw('HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-'))
    expect(await ask({ atMostMs: SHORT_MS })).toEqual(unknown('timed-out'))
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it('ends when the time is up where the host says to go on and then says nothing', async () => {
    registry.answerWith(raw('HTTP/1.1 100 Continue\r\n\r\n'))
    expect(await ask({ atMostMs: SHORT_MS })).toEqual(unknown('timed-out'))
  })

  it('ends when the time is up where the body comes a byte at a time: a byte that comes does not set the clock anew', async () => {
    const body = '{"version":"1.2.3"}'
    registry.answerWith(drips(body, SHORT_MS / 4))
    expect(await ask({ atMostMs: SHORT_MS })).toEqual(unknown('timed-out'))
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it('reads a body that comes a byte at a time within the bound', async () => {
    registry.answerWith(drips('{"version":"1.2.3"}', 1))
    expect(await ask()).toEqual({ state: 'known', version: '1.2.3' })
  })

  it('ends when the time is up where the body never ends', async () => {
    registry.answerWith(drips(' ', 2, true))
    expect(await ask({ atMostMs: SHORT_MS })).toEqual(unknown('timed-out'))
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it('ends when the time is up where the body stops half-way', async () => {
    registry.answerWith((_asked, response) => {
      response.writeHead(200, { ...JSON_TYPE, 'content-length': 19 })
      response.write('{"version":"1.2')
    })
    expect(await ask({ atMostMs: SHORT_MS })).toEqual(unknown('timed-out'))
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it('hands the dial the options of the registry for its address, and ends when the time is up where nothing connects', async () => {
    const deaf = deafDial()
    expect(await askLatest({ address: REGISTRY, dial: deaf.dial, atMostMs: SHORT_MS })).toEqual(unknown('timed-out'))
    expect(deaf.dialled).toEqual([dialOptions(REGISTRY)])
    expect(registry.got).toHaveLength(0)
  })

  it('ends at once where its caller calls it off, and the registry sees the connection closed', async () => {
    registry.answerWith(silent)
    const caller = new AbortController()
    const asked = ask({ gone: caller.signal })
    await vi.waitFor(() => expect(registry.got).toHaveLength(1), SLOW_RUNNER)
    caller.abort()
    expect(await asked).toEqual(unknown('called-off'))
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
    expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0)
  })

  it('asks nothing where its caller has left before', async () => {
    expect(await ask({ gone: AbortSignal.abort() })).toEqual(unknown('called-off'))
    expect(registry.dialled).toHaveLength(0)
  })

  it('sets its one clock to the shorter bound that its caller hands in, and to 5 seconds for a longer one', async () => {
    const set = vi.spyOn(globalThis, 'setTimeout')
    try {
      await ask({ atMostMs: 4_321 })
      await ask({ atMostMs: 60_000 })
      const clocks = set.mock.calls.map(([, delay]) => delay).filter((delay) => delay === 4_321 || delay === 60_000 || delay === AT_MOST_MS)
      expect(clocks).toEqual([4_321, AT_MOST_MS])
    } finally {
      set.mockRestore()
    }
  })

  it('leaves no clock and no listener behind with its answer', async () => {
    const set = vi.spyOn(globalThis, 'setTimeout')
    const cleared = vi.spyOn(globalThis, 'clearTimeout')
    const caller = new AbortController()
    try {
      expect(await ask({ gone: caller.signal })).toEqual({ state: 'known', version: '1.0.0' })
      const clocks = set.mock.calls.flatMap(([, delay], at) => (delay === AT_MOST_MS ? [set.mock.results[at].value as unknown] : []))
      expect(clocks).toHaveLength(1)
      expect(cleared).toHaveBeenCalledWith(clocks[0])
      expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0)
    } finally {
      set.mockRestore()
      cleared.mockRestore()
    }
  })
})

describe('askLatest: 256 KB of body at the most', () => {
  it('is 262,144 bytes', () => {
    expect(MOST_BYTES).toBe(262_144)
  })

  it('ends before a byte of the body is read where the length is said larger', async () => {
    registry.answerWith((_asked, response) => {
      response.writeHead(200, { ...JSON_TYPE, 'content-length': MOST_BYTES + 1 })
      response.flushHeaders()
    })
    expect(await ask()).toEqual(unknown('too-large'))
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it('reads a body of exactly 256 KB whose length is said', async () => {
    const body = bodyOf(MOST_BYTES)
    expect(Buffer.byteLength(body)).toBe(MOST_BYTES)
    registry.answerWith(says(200, { ...JSON_TYPE, 'content-length': MOST_BYTES }, body))
    expect(await ask()).toEqual({ state: 'known', version: '1.2.3' })
  })

  it('reads a body of exactly 256 KB whose length is not said', async () => {
    registry.answerWith((_asked, response) => {
      response.writeHead(200, JSON_TYPE)
      response.end(bodyOf(MOST_BYTES))
    })
    expect(await ask()).toEqual({ state: 'known', version: '1.2.3' })
  })

  it('ends at the piece with which a body grows past 256 KB, though the body goes on', async () => {
    registry.answerWith((_asked, response) => {
      response.writeHead(200, JSON_TYPE)
      response.write(bodyOf(MOST_BYTES))
      response.write(' ')
    })
    expect(await ask()).toEqual(unknown('too-large'))
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it('takes no version from a whole body of one byte more', async () => {
    registry.answerWith((_asked, response) => {
      response.writeHead(200, JSON_TYPE)
      response.end(bodyOf(MOST_BYTES + 1))
    })
    expect(await ask()).toEqual(unknown('too-large'))
  })
})

describe('askLatest: nothing is unpacked', () => {
  it.each(['gzip', 'GZIP', 'br', 'deflate', 'zstd', 'compress', 'identity, gzip', 'x-anything'])('does not read a body that says it is packed as %s', async (encoding) => {
    registry.answerWith((_asked, response) => {
      response.writeHead(200, { ...JSON_TYPE, 'content-encoding': encoding })
      response.flushHeaders()
    })
    expect(await ask()).toEqual(unknown('packed'))
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it('reads a body that says it comes as it is', async () => {
    registry.answerWith(says(200, { ...JSON_TYPE, 'content-encoding': 'identity' }, '{"version":"1.2.3"}'))
    expect(await ask()).toEqual({ state: 'known', version: '1.2.3' })
  })

  it('reads no JSON from a body that is packed and does not say so', async () => {
    const packedBegins = Buffer.from('1f8b0800000000000003ab562a4b2d2acecccf53b25232d433d23356aa0500', 'hex')
    registry.answerWith(says(200, JSON_TYPE, packedBegins))
    expect(await ask()).toEqual(unknown('not-json'))
  })

  it.each(['ask.ts', 'version.ts', 'whatsNew.ts'])('%s imports the web, the name and the readers of a version and of what is new, and nothing that unpacks, writes or reads the environment', (file) => {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    const imported = [...source.matchAll(/from '([^']+)'/g)].map(([, from]) => from)
    for (const from of imported) expect(['node:http', 'node:https', '../../src/name.mjs', './version', './version.ts', './whatsNew']).toContain(from)
    expect(source).not.toMatch(/\b(import|require)\s*\(/)
    expect(source).not.toMatch(/\bconsole\b|\bprocess\b/)
  })
})

describe('askLatest: a registry that is not reached is no answer', () => {
  it('answers that it did not reach a port where nothing listens', async () => {
    const stopped = await startRegistry()
    await stopped.close()
    expect(await askLatest({ address: stopped.address, dial: stopped.dial })).toEqual(unknown('not-reached'))
  })

  it('answers that it did not reach a host that hangs up before it answers', async () => {
    registry.answerWith((asked) => {
      asked.socket.destroy()
    })
    expect(await ask()).toEqual(unknown('not-reached'))
  })

  it('takes no version from a body that is cut off before its said length', async () => {
    registry.answerWith((asked, response) => {
      response.writeHead(200, { ...JSON_TYPE, 'content-length': 100 })
      response.write('{"version":"1.2.3"}', () => asked.socket.destroy())
    })
    expect(await ask()).toEqual(unknown('not-reached'))
  })

  it('takes no version from a body in pieces that is cut off before its end', async () => {
    registry.answerWith((asked, response) => {
      response.writeHead(200, JSON_TYPE)
      response.write('{"version":"1.2.3"}', () => asked.socket.destroy())
    })
    expect(await ask()).toEqual(unknown('not-reached'))
  })

  it('answers that it did not reach a host that does not speak HTTP', async () => {
    registry.answerWith(raw('{"version":"1.2.3"}\r\n\r\n'))
    expect(await ask()).toEqual(unknown('not-reached'))
  })

  it('answers that it did not reach a host whose headers are of very many letters', async () => {
    registry.answerWith(raw(`HTTP/1.1 200 OK\r\nx-long: ${'a'.repeat(200_000)}\r\ncontent-length: 19\r\n\r\n{"version":"1.2.3"}`))
    expect(await ask()).toEqual(unknown('not-reached'))
  })

  it('takes no version from a host that switches to another way of speaking: it says at once that it did not reach it', async () => {
    registry.answerWith(raw('HTTP/1.1 101 Switching Protocols\r\nupgrade: other\r\nconnection: upgrade\r\n\r\n{"version":"1.2.3"}'))
    expect(await ask()).toEqual(unknown('not-reached'))
  })

  it('answers that it did not reach where the dial throws', async () => {
    const throws = (): never => {
      throw new Error('no dial today')
    }
    expect(await askLatest({ address: registry.address, dial: throws })).toEqual(unknown('not-reached'))
  })

  it('answers that it did not reach where the dial hands back a thing that is no request', async () => {
    const noRequest = (() => ({})) as unknown as Dial
    expect(await askLatest({ address: registry.address, dial: noRequest })).toEqual(unknown('not-reached'))
  })

  it('answers when the time is up where the dial hands back a thing that hears and ends and cannot be destroyed', async () => {
    const hears = { on: () => hears, once: () => hears, end: () => hears }
    const neverDestroyed = (() => hears) as unknown as Dial
    expect(await askLatest({ address: registry.address, dial: neverDestroyed, atMostMs: SHORT_MS })).toEqual(unknown('timed-out'))
  })

  it('answers that it did not reach where the connection fails', async () => {
    const fails = (): ReturnType<typeof request> =>
      request({
        createConnection: () => {
          const broken = new Duplex({ read: () => undefined, write: (_piece, _encoding, done) => done() })
          process.nextTick(() => broken.destroy(new Error('no network')))
          return broken
        },
      })
    expect(await askLatest({ address: registry.address, dial: fails })).toEqual(unknown('not-reached'))
  })
})

describe('askLatest: the first answer stands', () => {
  it('takes the first of two answers on one connection, and closes it', async () => {
    const answer = (version: string): string => {
      const body = JSON.stringify({ version })
      return `HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: ${body.length}\r\n\r\n${body}`
    }
    registry.answerWith(raw(answer('1.0.0') + answer('2.0.0')))
    expect(await ask()).toEqual({ state: 'known', version: '1.0.0' })
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it('closes the connection with its answer though the host goes on sending', async () => {
    registry.answerWith((asked, response) => {
      response.writeHead(200, { ...JSON_TYPE, 'content-length': 19 })
      response.write('{"version":"1.2.3"}')
      const more = setInterval(() => asked.socket.write('more'), 5)
      asked.socket.once('close', () => clearInterval(more))
    })
    expect(await ask()).toEqual({ state: 'known', version: '1.2.3' })
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it.each([
    ['in the same piece of bytes', true],
    ['in a later piece of bytes', false],
  ])('takes a whole answer though the host sends more %s, and closes the connection', async (_cut, together) => {
    const whole = 'HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: 19\r\n\r\n{"version":"1.2.3"}'
    let host: Socket | undefined
    registry.answerWith((asked) => {
      host = asked.socket
      host.write(together ? `${whole}more` : whole)
    })
    // The later piece is written once the asker hears the answer begin: its first piece has left the connection by then.
    const dial: Dial = (options) => registry.dial(options).once('response', () => (together ? undefined : host?.write('more')))
    expect(await ask({ dial })).toEqual({ state: 'known', version: '1.2.3' })
    await registry.allClosed()
    expect(registry.closed).toHaveLength(1)
  })

  it('answers each of many asks at once by a request of its own', async () => {
    registry.latestIs('0.4.0')
    const all = await Promise.all(Array.from({ length: 24 }, () => ask()))
    await registry.allClosed()
    expect(all).toEqual(Array.from({ length: 24 }, () => ({ state: 'known', version: '0.4.0' })))
    expect(registry.got).toHaveLength(24)
    expect(registry.closed).toHaveLength(24)
  })
})
