import type { IncomingMessage } from 'node:http'
import { describe, expect, it } from 'vitest'
import { fromOwnPage, listRefusal, pageThatLoads, pressRefusal } from './ownPage'

const request = (headers: Record<string, string>): IncomingMessage => ({ headers }) as unknown as IncomingMessage

/** A request with these headers that came from this address, as its socket says it. */
const requestFrom = (remoteAddress: string | undefined, headers: Record<string, string>): IncomingMessage => ({ headers, socket: { remoteAddress } }) as unknown as IncomingMessage

describe('fromOwnPage', () => {
  it('lets a program in: it sends neither Origin nor Sec-Fetch-Site', () => {
    expect(fromOwnPage(request({ host: '127.0.0.1:4317' }))).toBe(true)
  })

  it("lets this server's own page in", () => {
    expect(fromOwnPage(request({ host: '127.0.0.1:4317', origin: 'http://127.0.0.1:4317', 'sec-fetch-site': 'same-origin' }))).toBe(true)
    expect(fromOwnPage(request({ host: '127.0.0.1:4317', 'sec-fetch-site': 'same-origin' }))).toBe(true)
  })

  it('refuses a page of another local port', () => {
    expect(fromOwnPage(request({ host: '127.0.0.1:4317', origin: 'http://localhost:3000' }))).toBe(false)
    expect(fromOwnPage(request({ host: '127.0.0.1:4317', origin: 'http://127.0.0.1:5175' }))).toBe(false)
  })

  it('refuses a request a browser marks as coming from another site, whatever its Origin', () => {
    expect(fromOwnPage(request({ host: '127.0.0.1:4317', 'sec-fetch-site': 'cross-site' }))).toBe(false)
    expect(fromOwnPage(request({ host: '127.0.0.1:4317', 'sec-fetch-site': 'same-site' }))).toBe(false)
  })
})

describe('pressRefusal', () => {
  const ownPage = { host: '127.0.0.1:4317', origin: 'http://127.0.0.1:4317', 'sec-fetch-site': 'same-origin' }

  it.each([['127.0.0.1'], ['::1'], ['::ffff:127.0.0.1'], ['127.8.9.10']])("takes a request of the app's own page that came from this computer (%s)", (address) => {
    expect(pressRefusal(requestFrom(address, ownPage), true)).toBeNull()
  })

  it('takes the page of a dev server that passes the request on under its own name', () => {
    expect(pressRefusal(requestFrom('127.0.0.1', { host: 'localhost:5173', origin: 'http://localhost:5173' }), true)).toBeNull()
  })

  it('refuses every request on a server that answers other computers too', () => {
    expect(pressRefusal(requestFrom('127.0.0.1', ownPage), false)).toBe('needs-this-computer')
  })

  it.each([['192.168.1.20'], ['10.0.0.5'], ['::ffff:192.168.1.20'], ['fe80::1'], ['128.0.0.1'], [undefined]])('refuses a request that came from another computer (%s)', (address) => {
    expect(pressRefusal(requestFrom(address, ownPage), true)).toBe('needs-this-computer')
  })

  it('refuses a program: it names no page', () => {
    expect(pressRefusal(requestFrom('127.0.0.1', { host: '127.0.0.1:4317' }), true)).toBe('needs-the-app')
    expect(pressRefusal(requestFrom('127.0.0.1', { host: '127.0.0.1:4317', 'sec-fetch-site': 'same-origin' }), true)).toBe('needs-the-app')
  })

  it('refuses a page of another local port, and a request a browser marks as coming from another site', () => {
    expect(pressRefusal(requestFrom('127.0.0.1', { host: '127.0.0.1:4317', origin: 'http://localhost:3000' }), true)).toBe('needs-the-app')
    expect(pressRefusal(requestFrom('127.0.0.1', { host: '127.0.0.1:4317', origin: 'http://127.0.0.1:5175' }), true)).toBe('needs-the-app')
    expect(pressRefusal(requestFrom('127.0.0.1', { ...ownPage, 'sec-fetch-site': 'cross-site' }), true)).toBe('needs-the-app')
    expect(pressRefusal(requestFrom('127.0.0.1', { ...ownPage, 'sec-fetch-site': 'same-site' }), true)).toBe('needs-the-app')
  })
})

describe('pageThatLoads', () => {
  const loaded = { host: '127.0.0.1:4317', 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image' }

  it('names the page of another site that loads a picture, a script or a frame, by its Referer', () => {
    expect(pageThatLoads(request({ ...loaded, referer: 'https://example.com/a/b?c=d' }))).toBe('https://example.com')
    expect(pageThatLoads(request({ ...loaded, referer: 'http://localhost:3000/board' }))).toBe('http://localhost:3000')
  })

  it('has words for a page that keeps its address back', () => {
    expect(pageThatLoads(request(loaded))).toBe('a page of another site')
    expect(pageThatLoads(request({ ...loaded, referer: 'no address' }))).toBe('a page of another site')
  })

  it('names no page for a program, for a page of this site, and for an address that a person opened', () => {
    expect(pageThatLoads(request({ host: '127.0.0.1:4317' }))).toBeUndefined()
    expect(pageThatLoads(request({ host: '127.0.0.1:4317', 'sec-fetch-site': 'same-origin', referer: 'http://127.0.0.1:4317/' }))).toBeUndefined()
    expect(pageThatLoads(request({ host: '127.0.0.1:4317', 'sec-fetch-site': 'same-site', referer: 'http://127.0.0.1:5175/' }))).toBeUndefined()
    expect(pageThatLoads(request({ ...loaded, 'sec-fetch-dest': 'document', referer: 'https://example.com/' }))).toBeUndefined()
  })
})

describe('listRefusal', () => {
  const host = '127.0.0.1:4317'

  it.each([['127.0.0.1'], ['::1'], ['::ffff:127.0.0.1']])("takes a list that the app's own page asks for from this computer (%s): its browser writes Sec-Fetch-Site and no Origin", (address) => {
    expect(listRefusal(requestFrom(address, { host, 'sec-fetch-site': 'same-origin' }), true)).toBeNull()
  })

  it('takes a request that names the own page by its Origin, of a dev server that passes it on too', () => {
    expect(listRefusal(requestFrom('127.0.0.1', { host, origin: `http://${host}` }), true)).toBeNull()
    expect(listRefusal(requestFrom('127.0.0.1', { host: 'localhost:5173', origin: 'http://localhost:5173' }), true)).toBeNull()
  })

  it('refuses every request on a server that answers other computers too, and one that came from another computer', () => {
    expect(listRefusal(requestFrom('127.0.0.1', { host, 'sec-fetch-site': 'same-origin' }), false)).toBe('needs-this-computer')
    expect(listRefusal(requestFrom('192.168.1.20', { host, 'sec-fetch-site': 'same-origin' }), true)).toBe('needs-this-computer')
    expect(listRefusal(requestFrom(undefined, { host, 'sec-fetch-site': 'same-origin' }), true)).toBe('needs-this-computer')
  })

  it('refuses a program, an address that somebody opened, and a page of another site or port', () => {
    expect(listRefusal(requestFrom('127.0.0.1', { host }), true)).toBe('needs-the-app')
    expect(listRefusal(requestFrom('127.0.0.1', { host, 'sec-fetch-site': 'none' }), true)).toBe('needs-the-app')
    expect(listRefusal(requestFrom('127.0.0.1', { host, 'sec-fetch-site': 'cross-site' }), true)).toBe('needs-the-app')
    expect(listRefusal(requestFrom('127.0.0.1', { host, origin: 'http://127.0.0.1:5175' }), true)).toBe('needs-the-app')
    expect(listRefusal(requestFrom('127.0.0.1', { host, origin: `http://${host}`, 'sec-fetch-site': 'same-site' }), true)).toBe('needs-the-app')
  })
})
