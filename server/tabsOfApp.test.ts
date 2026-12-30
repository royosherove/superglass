import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LONGEST_FOUND_ID } from '../src/api/fields'
import { MAX_TABS } from '../src/docTabs/tabs'
import { TECH } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'

/**
 * Which callers the server takes for a tab of the app: a page of the address asked, by the headers that a
 * browser writes, and each page once; and what such a page says of the diagrams in its tabs behind the one in
 * front. A server of its own on a workspace of its own; the streams and the requests are written by hand, so
 * that each case says exactly what a browser or a program would.
 */

let root: string
let running: RunningServer
let base: string
let made = 0

const CLIENT = `${TECH.header.read[0]}client`

/** What a browser writes on a stream that a page of the app opens: no Origin, and that the page asks its own site. */
const OWN_PAGE = { 'Sec-Fetch-Site': 'same-origin' }

interface Answer {
  status: number
  body: any
}

/** One request with exactly these headers; a body is sent as it is where it is a string, as JSON otherwise. */
function ask(method: string, pathname: string, headers: Record<string, string> = {}, body?: unknown): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sent = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
    const asked = request(base + pathname, { method, headers: { ...(sent === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers } }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => (text += chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: text === '' ? null : JSON.parse(text) }))
    })
    asked.on('error', reject).end(sent)
  })
}

/** Follows the stream of the workspace as `client` with exactly these headers; answers with what closes it, once the server has said hello. */
function stream(client: string, headers: Record<string, string>): Promise<() => void> {
  return new Promise((resolve, reject) => {
    const asked = request(`${base}/api/events?client=${encodeURIComponent(client)}`, { headers }, (res) => res.once('data', () => resolve(() => asked.destroy())))
    asked.on('error', reject).end()
  })
}

/** An agent makes one more diagram: how many tabs of the app its answer says were told. */
const told = async (): Promise<unknown> => (await ask('POST', '/api/diagrams', { [CLIENT]: 'mcp' }, { id: `made-${(made += 1)}`, name: 'Made' })).body.tabsTold

/** How many tabs are told while one stream stands as `client` with these headers; the stream is closed and forgotten before the answer. */
async function toldWith(client: string, headers: Record<string, string>): Promise<unknown> {
  const close = await stream(client, headers)
  const counted = await told()
  close()
  await expect.poll(told).toBe(0)
  return counted
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'tabs-of-app-'))
  const dir = path.join(root, 'diagrams')
  await mkdir(dir, { recursive: true })
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
  base = running.url
  for (const id of ['plan', 'notes']) await ask('POST', '/api/diagrams', { [CLIENT]: 'browser' }, { id, name: id })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('who is a tab of the app that was told of a new diagram', () => {
  it('a page of the app, by what its browser writes on a stream', async () => {
    expect(await toldWith('browser-abc123', OWN_PAGE)).toBe(1)
  })

  it('a page behind a development server that passes /api on: the request keeps the address of its page', async () => {
    expect(await toldWith('browser-abc123', { Host: 'localhost:5173', Origin: 'http://localhost:5173', 'Sec-Fetch-Site': 'same-origin' })).toBe(1)
  })

  it('no caller that names itself a tab and writes no header of a browser', async () => {
    expect(await toldWith('browser-abc123', {})).toBe(0)
  })

  it('no page of another port of this computer', async () => {
    expect(await toldWith('browser-abc123', { Origin: 'http://127.0.0.1:3000', 'Sec-Fetch-Site': 'same-site' })).toBe(0)
    expect(await toldWith('browser-abc123', { Origin: 'http://localhost:3000' })).toBe(0)
  })

  it('no window that a page of another site sends to the stream', async () => {
    expect(await toldWith('browser-abc123', { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'document' })).toBe(0)
  })

  it('no page under a name that is longer than a caller may name itself', async () => {
    expect(await toldWith(`browser-${'a'.repeat(10_000)}`, OWN_PAGE)).toBe(0)
  })

  it('no stream whose browser says that somebody opened its address, and the stream opens all the same', async () => {
    expect(await toldWith('browser-abc123', { 'Sec-Fetch-Site': 'none' })).toBe(0)
    expect(await toldWith('browser-abc123', { 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' })).toBe(0)
  })

  it('a request that names the address asked as its Origin and writes no Sec-Fetch-Site', async () => {
    expect(await toldWith('browser-abc123', { Origin: base })).toBe(1)
  })
})

describe('the diagrams that a page of the app says it holds in tabs behind the one in front', () => {
  const ONE = 'browser-one111'
  const TWO = 'browser-two222'
  const NO_SUCH_LIST = `Send a list of at most ${MAX_TABS} ids of diagrams of the workspace.`
  const ONLY_THE_APP = 'Only the Superglass app that this server serves says which diagrams its tabs hold.'
  const NO_SUCH_TAB = 'No tab of the app follows this server under that name.'

  /** What a browser writes on a request with a body that the page `label` sends: the address the page was served from. */
  const asPage = (label: string): Record<string, string> => ({ Origin: base, 'Sec-Fetch-Site': 'same-origin', [CLIENT]: label })
  /** The page `label` says its list. */
  const says = (label: string, list: unknown, headers = asPage(label)): Promise<Answer> => ask('PUT', '/api/tabs/behind', headers, list)
  /** How many tabs have the diagram in front, and how many hold it behind. */
  const countOf = async (id: string): Promise<unknown> => {
    const { tabs, behind } = (await ask('GET', `/api/diagrams/${id}/ui`)).body
    return { tabs, behind }
  }
  const behind = async (id: string): Promise<unknown> => (await ask('GET', `/api/diagrams/${id}/ui`)).body.behind
  /** Every stream of a case is closed, and the server has forgotten its pages. */
  async function closed(...streams: (() => void)[]): Promise<void> {
    for (const close of streams) close()
    await expect.poll(told).toBe(0)
  }

  it('is 0 for a diagram that no page holds', async () => {
    expect(await countOf('plan')).toEqual({ tabs: 0, behind: 0 })
  })

  it('counts each diagram of a list for the page that said it, while no tab has it in front; and forgets the list when the page has closed', async () => {
    const page = await stream(ONE, OWN_PAGE)
    expect(await says(ONE, ['plan', 'notes'])).toEqual({ status: 200, body: { ok: true } })
    expect([await countOf('plan'), await countOf('notes')]).toEqual([{ tabs: 0, behind: 1 }, { tabs: 0, behind: 1 }])
    await closed(page)
    expect([await behind('plan'), await behind('notes')]).toEqual([0, 0])
  })

  it('counts two pages that hold one diagram as two, and a diagram that a list names twice once', async () => {
    const pages = [await stream(ONE, OWN_PAGE), await stream(TWO, OWN_PAGE)]
    await says(ONE, ['plan', 'plan'])
    expect(await behind('plan')).toBe(1)
    await says(TWO, ['plan'])
    expect(await behind('plan')).toBe(2)
    await closed(...pages)
  })

  it('keeps the later list of a page in the place of its earlier one', async () => {
    const page = await stream(ONE, OWN_PAGE)
    await says(ONE, ['plan', 'notes'])
    await says(ONE, ['notes'])
    expect([await behind('plan'), await behind('notes')]).toEqual([0, 1])
    await says(ONE, [])
    expect(await behind('notes')).toBe(0)
    await closed(page)
  })

  it('keeps the list while one stream of the page stands, and a page that comes again under the same name begins with none', async () => {
    const [ofDiagram, ofWorkspace] = [await stream(ONE, OWN_PAGE), await stream(ONE, OWN_PAGE)]
    await says(ONE, ['plan'])
    ofDiagram()
    expect(await behind('plan')).toBe(1)
    await closed(ofWorkspace)
    const again = await stream(ONE, OWN_PAGE)
    expect(await behind('plan')).toBe(0)
    await closed(again)
  })

  it('begins a page that follows one more stream with no list: it holds nothing behind until it says a list, and that list stands', async () => {
    const first = await stream(ONE, OWN_PAGE)
    await says(ONE, ['plan'])
    const second = await stream(ONE, OWN_PAGE)
    expect(await behind('plan')).toBe(0)
    await says(ONE, ['notes'])
    expect([await behind('plan'), await behind('notes')]).toEqual([0, 1])
    await closed(first, second)
  })

  it('takes the list of a page behind a development server that passes /api on', async () => {
    const page = await stream(ONE, { Host: 'localhost:5173', Origin: 'http://localhost:5173', 'Sec-Fetch-Site': 'same-origin' })
    expect((await says(ONE, ['plan'], { Host: 'localhost:5173', Origin: 'http://localhost:5173', 'Sec-Fetch-Site': 'same-origin', [CLIENT]: ONE })).status).toBe(200)
    expect(await behind('plan')).toBe(1)
    await closed(page)
  })

  it('takes no list under a name that follows no stream as a page of the app, and says no id back', async () => {
    const program = await stream(TWO, {})
    for (const label of ['browser-nobody', TWO, `browser-${'a'.repeat(10_000)}`]) {
      expect(await says(label, ['plan'])).toEqual({ status: 409, body: expect.objectContaining({ error: NO_SUCH_TAB }) })
    }
    expect(await behind('plan')).toBe(0)
    program()
  })

  it('takes no list from a program, from a page of another port and from a page of another site, under the name of a page that is open', async () => {
    const page = await stream(ONE, OWN_PAGE)
    const ofThisComputer: Record<string, string>[] = [{}, { 'Sec-Fetch-Site': 'same-origin' }, { Origin: 'http://127.0.0.1:3000', 'Sec-Fetch-Site': 'same-site' }, { Origin: 'http://localhost:3000' }]
    for (const headers of ofThisComputer) {
      expect(await says(ONE, ['plan'], { ...headers, [CLIENT]: ONE })).toEqual({ status: 403, body: expect.objectContaining({ error: ONLY_THE_APP }) })
    }
    // A page of another site is refused before any route is looked at, as for every request.
    expect((await says(ONE, ['plan'], { Origin: 'https://elsewhere.example', 'Sec-Fetch-Site': 'cross-site', [CLIENT]: ONE })).status).toBe(403)
    expect(await behind('plan')).toBe(0)
    await closed(page)
  })

  it('takes the longest list that a page can say, every tab with the longest id that an id may have, and refuses one tab more and one byte more', async () => {
    const page = await stream(ONE, OWN_PAGE)
    // A letter of three bytes: no letter of an id takes more for each of its UTF-16 units.
    const longestId = (at: number): string => `${at}`.padStart(LONGEST_FOUND_ID, '\u4e00')
    const longest = Array.from({ length: MAX_TABS }, (_, at) => longestId(at))
    expect((await says(ONE, longest)).status).toBe(200)
    const refused = { status: 400, body: expect.objectContaining({ error: NO_SUCH_LIST }) }
    expect(await says(ONE, [...longest, longestId(MAX_TABS)])).toEqual(refused)
    const all = '\u4e00'.repeat(LONGEST_FOUND_ID)
    const most = JSON.stringify(Array.from({ length: MAX_TABS }, () => all))
    expect((await says(ONE, most)).status).toBe(200)
    expect(await says(ONE, `${most} `)).toEqual(refused)
    await closed(page)
  })

  it('refuses a list that is longer than the tabs of a page, an id that no diagram of the workspace can have and a body that is no list: what the page said before stands', async () => {
    const page = await stream(ONE, OWN_PAGE)
    await says(ONE, ['plan'])
    const oneMore = Array.from({ length: MAX_TABS + 1 }, (_, at) => `d${at}`)
    const refused = [oneMore, ['x'.repeat(LONGEST_FOUND_ID + 1)], ['a/b'], ['../notes'], ['.hidden'], [7], [''], { ids: ['notes'] }, 'notes', '[', ['y'.repeat(50_000)]]
    for (const body of refused) {
      expect(await says(ONE, body === '[' ? body : JSON.stringify(body))).toEqual({ status: 400, body: expect.objectContaining({ error: NO_SUCH_LIST }) })
    }
    expect([await behind('plan'), await behind('notes')]).toEqual([1, 0])
    expect((await says(ONE, Array.from({ length: MAX_TABS }, (_, at) => `d${at}`))).status).toBe(200)
    await closed(page)
  })

  it('takes nothing but PUT', async () => {
    expect((await ask('GET', '/api/tabs/behind', asPage(ONE))).status).toBe(405)
  })
})
