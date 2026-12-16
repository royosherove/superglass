import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LINK_ADDRESS_SAYS } from '../model/linkAddress'
import type { LinkAddressRule } from '../model/linkAddress'
import { askLinked, askLinkedCheck, askLinkedForget, askLinkedList } from './linked'
import type { LinkedAnswer } from './linked'

const ADDRESS = 'https://diagrams.example/team/payments.superglass.json'

/** An answer of the server as `fetch` hands it over. */
const answered = (status: number, body: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response

/** An answer that is no JSON at all: a page of a host that serves plain files. */
const answeredNoJson = (status: number): Response => ({ ok: false, status, json: () => Promise.reject(new SyntaxError('Unexpected token <')) }) as unknown as Response

let fetched: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>

beforeEach(() => {
  fetched = vi.fn()
  vi.stubGlobal('fetch', fetched)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function ask(response: Response): Promise<LinkedAnswer | null> {
  fetched.mockResolvedValue(response)
  return askLinked('fetch', ADDRESS, new AbortController().signal)
}

describe('the request that forgets the kept copy of a linked diagram', () => {
  const forget = (response: Response): ReturnType<typeof askLinkedForget> => {
    fetched.mockResolvedValue(response)
    return askLinkedForget(ADDRESS, new AbortController().signal)
  }

  it('is one POST with the address and the word "forget", and reads of a yes nothing but that it is one', async () => {
    expect(await forget(answered(200, { address: ADDRESS, host: 'diagrams.example', document: { nodes: {} } }))).toEqual({ forgotten: true })
    expect(fetched).toHaveBeenCalledTimes(1)
    const [url, init] = fetched.mock.calls[0]
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual(['/api/linked', 'POST', { address: ADDRESS, do: 'forget' }])
  })

  it.each([
    [404, 'no-copy'],
    [409, 'busy'],
    [507, 'not-removed'],
    [500, 'failed'],
  ])('reads a %i of the kind %s as that kind, and never a sentence of the server', async (status, code) => {
    expect(await forget(answered(status, { error: 'A sentence of the server.', code }))).toEqual({ why: code })
  })
})

describe('the request for a linked diagram', () => {
  it('is one POST to the server’s own route with the address and the one word, and nothing else', async () => {
    const stop = new AbortController()
    fetched.mockResolvedValue(answered(200, { document: {} }))
    await askLinked('fetch', ADDRESS, stop.signal)
    expect(fetched).toHaveBeenCalledTimes(1)
    const [url, init] = fetched.mock.calls[0]
    expect(url).toBe('/api/linked')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(JSON.parse(init.body as string)).toEqual({ address: ADDRESS, do: 'fetch' })
    expect(init.signal).toBe(stop.signal)
  })

  it('says the word it is given: "open" asks for the kept copy alone', async () => {
    fetched.mockResolvedValue(answered(404, { error: '…', code: 'no-copy' }))
    await askLinked('open', ADDRESS, new AbortController().signal)
    expect(JSON.parse(fetched.mock.calls[0][1].body as string)).toEqual({ address: ADDRESS, do: 'open' })
  })

  it('answers null where the asker ended it, and nothing where no server answers', async () => {
    const stop = new AbortController()
    fetched.mockImplementation(async () => {
      stop.abort()
      throw new DOMException('The request was ended.', 'AbortError')
    })
    expect(await askLinked('fetch', ADDRESS, stop.signal)).toBeNull()
    fetched.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await askLinked('fetch', ADDRESS, new AbortController().signal)).toEqual({ why: 'no-server' })
  })
})

describe('what the server answers, read field by field', () => {
  const CARD = { name: 'Payments', host: 'diagrams.example', fetched: '2026-12-05T12:02:00.000Z', bytes: 2048, fetchedHere: true }
  /** The card as the page reads it. */
  const READ = { name: 'Payments', fetched: Date.parse(CARD.fetched), fetchedHere: true, changed: false, previous: false }

  it('is the document as the server understood it, for the page to read again, and what the card says of the copy', async () => {
    const document = { format: 'superglass', name: 'Payments' }
    expect(await ask(answered(200, { address: ADDRESS, host: 'diagrams.example', card: CARD, document }))).toEqual({ document, card: READ, downloaded: false })
    // A 201 alone says that the server downloaded the diagram for this very request.
    expect(await ask(answered(201, { address: ADDRESS, host: 'diagrams.example', card: CARD, document }))).toEqual({ document, card: READ, downloaded: true })
  })

  it('takes a copy for downloaded by this server only where the card says so in so many words', async () => {
    for (const fetchedHere of [false, 'true', 1, undefined]) {
      expect(await ask(answered(200, { card: { ...CARD, fetchedHere }, document: {} }))).toEqual({ document: {}, card: { ...READ, fetchedHere: false }, downloaded: false })
    }
  })

  it('reads of a card whether a changed diagram waits and whether the copy before is kept, only where it says so in so many words', async () => {
    expect(await ask(answered(200, { card: { ...CARD, changed: true, previous: true }, document: {} }))).toEqual({ document: {}, card: { ...READ, changed: true, previous: true }, downloaded: false })
    expect(await ask(answered(200, { card: { ...CARD, changed: 'true', previous: 1 }, document: {} }))).toEqual({ document: {}, card: READ, downloaded: false })
  })

  it('takes a name from a card as text of 200 characters at the most, and none where it is no text', async () => {
    expect(await ask(answered(200, { card: { ...CARD, name: 'n'.repeat(500) }, document: {} }))).toEqual({ document: {}, card: { ...READ, name: 'n'.repeat(200) }, downloaded: false })
    expect(await ask(answered(200, { card: { ...CARD, name: { text: 'Payments' } }, document: {} }))).toEqual({ document: {}, card: { ...READ, name: '' }, downloaded: false })
  })

  it.each(['update', 'previous'] as const)('answers the copy that "%s" makes the kept one as it answers any copy, and a 404 of its own kind where there is none', async (word) => {
    fetched.mockResolvedValue(answered(200, { card: CARD, document: {} }))
    expect(await askLinked(word, ADDRESS, new AbortController().signal)).toEqual({ document: {}, card: READ, downloaded: false })
    expect(JSON.parse(fetched.mock.calls[0][1].body as string)).toEqual({ address: ADDRESS, do: word })
    expect(await ask(answered(404, { error: '…', code: 'no-next' }))).toEqual({ why: 'no-next' })
    expect(await ask(answered(404, { error: '…', code: 'no-previous' }))).toEqual({ why: 'no-previous' })
  })

  describe('a check for changes', () => {
    const check = async (response: Response) => {
      fetched.mockResolvedValue(response)
      return askLinkedCheck(ADDRESS, new AbortController().signal)
    }

    it('says "check", and answers what was found with the copy’s card', async () => {
      expect(await check(answered(200, { address: ADDRESS, host: 'diagrams.example', card: CARD, found: 'same' }))).toEqual({ found: 'same', soon: false, card: READ })
      expect(JSON.parse(fetched.mock.calls[0][1].body as string)).toEqual({ address: ADDRESS, do: 'check' })
      expect(await check(answered(200, { card: { ...CARD, changed: true }, found: 'changed', soon: true }))).toEqual({ found: 'changed', soon: true, card: { ...READ, changed: true } })
    })

    it('takes an answer for one of inside the minute only where it says so in so many words', async () => {
      for (const soon of [false, 'true', 1, undefined]) expect(await check(answered(200, { card: CARD, found: 'same', soon }))).toEqual({ found: 'same', soon: false, card: READ })
    })

    it('is a failure where a 200 names no finding of the two, or brings no card', async () => {
      expect(await check(answered(200, { card: CARD, found: 'gone' }))).toEqual({ why: 'failed' })
      expect(await check(answered(200, { card: CARD }))).toEqual({ why: 'failed' })
      expect(await check(answered(200, { found: 'same' }))).toEqual({ why: 'failed' })
      expect(await check(answered(200, 'same'))).toEqual({ why: 'failed' })
    })

    it('reads a refusal as a download’s is read, and null where the asker ended it', async () => {
      expect(await check(answered(502, { error: '…', code: 'not-reached' }))).toEqual({ why: 'not-reached' })
      expect(await check(answered(502, { error: '…', code: 'host-said', status: 304 }))).toEqual({ why: 'host-said', status: 304 })
      expect(await check(answered(404, { error: '…', code: 'no-copy' }))).toEqual({ why: 'no-copy' })
      // A refusal that the server remembers from inside the minute says so, in so many words alone.
      expect(await check(answered(502, { error: '…', code: 'not-reached', soon: true }))).toEqual({ why: 'not-reached', soon: true })
      for (const soon of [false, 'true', 1]) expect(await check(answered(502, { error: '…', code: 'not-reached', soon }))).toEqual({ why: 'not-reached' })
      const stop = new AbortController()
      fetched.mockImplementation(async () => {
        stop.abort()
        throw new DOMException('The request was ended.', 'AbortError')
      })
      expect(await askLinkedCheck(ADDRESS, stop.signal)).toBeNull()
    })
  })

  it('is a failure where a 200 brings no document, or no card that says when the copy was downloaded', async () => {
    expect(await ask(answered(200, { address: ADDRESS, card: CARD }))).toEqual({ why: 'failed' })
    expect(await ask(answered(200, 'a diagram'))).toEqual({ why: 'failed' })
    expect(await ask(answered(200, { document: {} }))).toEqual({ why: 'failed' })
    for (const fetched of ['yesterday', 1_780_000_000_000, null]) {
      expect(await ask(answered(200, { card: { ...CARD, fetched }, document: {} }))).toEqual({ why: 'failed' })
    }
  })

  it('reads a card’s time only in the one form in which the server writes it, and takes no other text for a time', async () => {
    for (const fetched of ['1', '12', 'your download 1 Jan 2020', '-002025-12-05T12:00:00Z', '2026-12-05T12:02:00Z', '2026-12-05T12:02:00.000+02:00', ' 2026-12-05T12:02:00.000Z', '2026-13-45T12:02:00.000Z']) {
      expect(await ask(answered(200, { card: { ...CARD, fetched }, document: {} }))).toEqual({ why: 'failed' })
    }
  })

  it.each<[number, string, LinkedAnswer]>([
    [403, 'linked-needs-this-computer', { why: 'needs-this-computer' }],
    [403, 'linked-needs-the-app', { why: 'needs-the-app' }],
    [404, 'no-copy', { why: 'no-copy' }],
    [507, 'full', { why: 'full' }],
    [507, 'cannot-keep', { why: 'cannot-keep' }],
    [507, 'not-put-back', { why: 'not-put-back' }],
    [409, 'busy', { why: 'busy' }],
    [429, 'too-many', { why: 'too-many' }],
    [502, 'not-reached', { why: 'not-reached' }],
    [502, 'wrong-type', { why: 'wrong-type' }],
    [502, 'packed', { why: 'packed' }],
    [502, 'too-many-pieces', { why: 'too-many-pieces' }],
    [415, 'needs-json', { why: 'failed' }],
    [502, 'too-large', { why: 'too-large' }],
    [500, 'failed', { why: 'failed' }],
    [413, 'request-too-large', { why: 'failed' }],
    [400, 'bad-request', { why: 'failed' }],
    [418, 'a-kind-from-later', { why: 'failed' }],
    [502, 'constructor', { why: 'failed' }],
  ])('%i %s', async (status, code, expected) => {
    expect(await ask(answered(status, { error: 'A sentence of the server, which the page does not show.', code }))).toEqual(expected)
  })

  it.each(Object.keys(LINK_ADDRESS_SAYS) as LinkAddressRule[])('a refused address names its rule: %s', async (rule) => {
    expect(await ask(answered(422, { error: '…', code: 'refused-address', rule }))).toEqual({ why: 'refused-address', rule })
  })

  it('a host that leads to no public place is a kind of its own, and a spelling the server does not keep is a failure', async () => {
    expect(await ask(answered(422, { error: '…', code: 'refused-address', rule: 'not-public' }))).toEqual({ why: 'not-public' })
    expect(await ask(answered(422, { error: '…', code: 'refused-address', rule: 'spelling' }))).toEqual({ why: 'failed' })
    expect(await ask(answered(422, { error: '…', code: 'refused-address', rule: 'toString' }))).toEqual({ why: 'failed' })
  })

  it('a host’s status is kept as a number of three digits, and as nothing else', async () => {
    expect(await ask(answered(502, { error: '…', code: 'host-said', status: 404 }))).toEqual({ why: 'host-said', status: 404 })
    for (const status of ['404', 40.4, 99, 600, null, undefined]) {
      expect(await ask(answered(502, { error: '…', code: 'host-said', status }))).toEqual({ why: 'failed' })
    }
  })

  it('the place a host sends on to is kept as text, where it is text', async () => {
    expect(await ask(answered(502, { error: '…', code: 'sends-on', to: 'https://raw.example/d.json' }))).toEqual({ why: 'sends-on', to: 'https://raw.example/d.json' })
    expect(await ask(answered(502, { error: '…', code: 'sends-on' }))).toEqual({ why: 'sends-on' })
    expect(await ask(answered(502, { error: '…', code: 'sends-on', to: { href: 'https://raw.example/d.json' } }))).toEqual({ why: 'sends-on' })
  })

  it('what is no diagram says so, and one made by a newer Superglass says that', async () => {
    expect(await ask(answered(502, { error: '…', code: 'not-a-diagram', kind: 'not-json' }))).toEqual({ why: 'not-a-diagram' })
    expect(await ask(answered(502, { error: '…', code: 'not-a-diagram', kind: 'newer' }))).toEqual({ why: 'newer' })
  })

  it('a 404 or a 405 with no kind of the route’s is no server that knows the route', async () => {
    expect(await ask(answered(404, { error: 'There is no POST /api/linked.' }))).toEqual({ why: 'no-server' })
    expect(await ask(answeredNoJson(405))).toEqual({ why: 'no-server' })
    expect(await ask(answeredNoJson(404))).toEqual({ why: 'no-server' })
    expect(await ask(answeredNoJson(502))).toEqual({ why: 'failed' })
  })
})

describe('the request for the list of the copies that the workspace keeps', () => {
  const HASH = 'ab'.repeat(32)
  const ROW = { hash: HASH, host: 'diagrams.example', fetched: '2026-12-05T16:12:00.000Z', bytes: 2048, fetchedHere: true }
  const READ = { hash: HASH, host: 'diagrams.example', fetched: Date.parse(ROW.fetched), bytes: 2048, fetchedHere: true }
  const list = (response: Response): ReturnType<typeof askLinkedList> => {
    fetched.mockResolvedValue(response)
    return askLinkedList(new AbortController().signal)
  }

  it('is one POST with the word "list" and no address, and reads each copy field by field', async () => {
    expect(await list(answered(200, { copies: [{ ...ROW, address: ADDRESS, name: 'Payments' }], more: false }))).toEqual({ copies: [READ], more: false })
    expect(fetched).toHaveBeenCalledTimes(1)
    const [url, init] = fetched.mock.calls[0]
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual(['/api/linked', 'POST', { do: 'list' }])
  })

  it.each([
    ['a hash that is no SHA-256', { hash: 'abc' }],
    ['a host in capital letters', { host: 'Diagrams.Example' }],
    ['this computer for its host', { host: 'localhost' }],
    ['markup for its host', { host: `${String.fromCodePoint(60)}b${String.fromCodePoint(62)}.example` }],
    ['a host with a mark that turns the direction of the text', { host: `a${String.fromCodePoint(0x202e)}b.example` }],
    ['a host of 300 letters', { host: `${'a'.repeat(300)}.example` }],
    ['a time in another form', { fetched: 'Sat, 05 Dec 2026 16:12:00 GMT' }],
    ['a time that is a number', { fetched: 1_780_000_000_000 }],
    ['a weight below nought', { bytes: -1 }],
    ['a weight that is no whole number', { bytes: 1.5 }],
    ['a weight that is a text', { bytes: '2048' }],
  ])('takes a copy with %s for no row', async (_what, wrong) => {
    expect(await list(answered(200, { copies: [{ ...ROW, ...wrong }, ROW, 'no row', null], more: false }))).toEqual({ copies: [READ], more: false })
  })

  it('takes 200 rows at the most, whatever came, and says that there are more', async () => {
    const many = Array.from({ length: 201 }, (_, n) => ({ ...ROW, hash: n.toString(16).padStart(64, '0') }))
    const read = await list(answered(200, { copies: many, more: false }))
    expect(read).toMatchObject({ more: true })
    expect((read as { copies: unknown[] }).copies).toHaveLength(200)
  })

  it('reads that the folder holds more only from a plain yes, and that a server downloaded a copy only from a plain yes', async () => {
    expect(await list(answered(200, { copies: [{ ...ROW, fetchedHere: 'yes' }], more: 'yes' }))).toEqual({ copies: [{ ...READ, fetchedHere: false }], more: false })
    expect(await list(answered(200, { copies: [], more: true }))).toEqual({ copies: [], more: true })
  })

  it.each([
    [200, { copies: 'none' }, 'failed'],
    [200, null, 'failed'],
    [403, { error: 'A sentence of the server.', code: 'linked-needs-the-app' }, 'needs-the-app'],
    [400, { error: 'A sentence of the server.', code: 'bad-request' }, 'failed'],
    [404, {}, 'no-server'],
  ])('reads a %i that brings no list as a kind, and never a sentence of the server', async (status, body, why) => {
    expect(await list(answered(status, body))).toEqual({ why })
  })
})
