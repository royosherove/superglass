import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { drawingBrowserFlags } from '../src/api/drawingBrowserFlags.mjs'

/**
 * A real browser, started with the flags of the one place for a listener that stands in for the app, opens a
 * page of that listener which asks it and two strangers for a picture, by fetch and for a WebSocket. Every
 * listener is one of this row on a loopback address, and no name of it is one that a resolver is asked for:
 * the browser answers a name that ends in `.localhost` by itself.
 */

/** The host that the app's stand-in is served on. */
const APP_HOST = '127.0.0.1'
/** A second address of this computer, which Linux answers on; where a system has none, the row is skipped aloud. */
const STRANGER_HOST = '127.0.0.2'
/** A name of this computer that is no host of the app. */
const STRANGER_NAME = 'faraway-drawing.localhost'

interface Listener {
  server: http.Server
  port: number
  /** How many connections came in, whatever was asked on them. */
  connections: () => number
  /** The paths that were asked, a WebSocket's among them. */
  asked: string[]
}

function listenOn(host: string, page: () => string): Promise<Listener> {
  return new Promise((resolve, reject) => {
    let connections = 0
    const asked: string[] = []
    const server = http.createServer((request, response) => {
      if (request.url === '/') return void response.setHeader('content-type', 'text/html').end(page())
      asked.push(request.url ?? '')
      response.setHeader('access-control-allow-origin', '*').end('here')
    })
    server.on('connection', () => void connections++)
    server.on('upgrade', (request, socket) => {
      asked.push(request.url ?? '')
      socket.destroy()
    })
    server.once('error', reject)
    server.listen(0, host, () => resolve({ server, port: (server.address() as AddressInfo).port, connections: () => connections, asked }))
  })
}

async function whyNot(): Promise<string | null> {
  try {
    const { chromium } = await import('playwright-core')
    await (await chromium.launch({ headless: true })).close()
  } catch (error) {
    return `headless Chromium cannot start (${(error instanceof Error ? error.message : String(error)).split('\n')[0]})`
  }
  try {
    const { server } = await listenOn(STRANGER_HOST, () => '')
    await new Promise((closed) => server.close(closed))
    return null
  } catch {
    return `this system answers on no second loopback address (${STRANGER_HOST})`
  }
}

const problem = await whyNot()
if (problem) console.warn(`\nSKIPPED the row of the drawing browser and a stranger: ${problem}.\n`)

describe.skipIf(problem !== null)('a browser started with the flags of the one place', () => {
  let app: Listener
  let byNumbers: Listener
  let byName: Listener
  const KINDS = ['picture', 'fetch', 'socket']

  /** A page that asks every address in each way and says when each ask has ended, however it ended. */
  const page = (): string => {
    const addresses = [`${APP_HOST}:${app.port}`, `${STRANGER_HOST}:${byNumbers.port}`, `${STRANGER_NAME}:${byName.port}`]
    return `<!doctype html><title>asks</title><script>
      const ended = (ask) => new Promise((end) => ask(end))
      window.asksEnded = Promise.all(${JSON.stringify(addresses)}.flatMap((address) => [
        ended((end) => { const picture = new Image(); picture.onload = picture.onerror = end; picture.src = 'http://' + address + '/picture' }),
        ended((end) => { fetch('http://' + address + '/fetch', { mode: 'no-cors' }).then(end, end) }),
        ended((end) => { const socket = new WebSocket('ws://' + address + '/socket'); socket.onopen = socket.onerror = socket.onclose = end }),
      ])).then(() => true)
    </script>`
  }

  /** The page of the app's stand-in, opened in a browser of its own with these flags, after every ask of it has ended. */
  async function asksWith(flags: string[]): Promise<void> {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ headless: true, args: flags })
    try {
      const opened = await browser.newPage()
      await opened.goto(`http://${APP_HOST}:${app.port}/`)
      expect(await opened.evaluate('window.asksEnded')).toBe(true)
    } finally {
      await browser.close()
    }
  }

  const kindsAsked = ({ asked }: Listener): string[] => KINDS.filter((kind) => asked.includes(`/${kind}`))
  const forget = (): void => {
    for (const { asked } of [app, byNumbers, byName]) asked.length = 0
  }

  beforeAll(async () => {
    app = await listenOn(APP_HOST, page)
    byNumbers = await listenOn(STRANGER_HOST, page)
    byName = await listenOn(APP_HOST, page)
  })
  afterAll(async () => {
    for (const { server } of [app, byNumbers, byName]) await new Promise((closed) => server.close(closed))
  })

  it('reaches both strangers where the browser is started without them: the strangers answer', async () => {
    forget()
    await asksWith([])
    expect([kindsAsked(app), kindsAsked(byNumbers), kindsAsked(byName)]).toEqual([KINDS, KINDS, KINDS])
  }, 120_000)

  it('reaches the app in every way and no stranger, by numbers or by a name: not one connection', async () => {
    forget()
    const made = drawingBrowserFlags(`http://${APP_HOST}:${app.port}`)
    const [numbersBefore, nameBefore] = [byNumbers.connections(), byName.connections()]
    await asksWith('flags' in made ? made.flags : [])
    expect('flags' in made).toBe(true)
    expect(kindsAsked(app)).toEqual(KINDS)
    expect([byNumbers.asked, byName.asked]).toEqual([[], []])
    expect([byNumbers.connections() - numbersBefore, byName.connections() - nameBefore]).toEqual([0, 0])
  }, 120_000)
})
