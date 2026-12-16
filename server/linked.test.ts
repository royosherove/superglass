import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import type { LinkAddress } from '../src/model/linkAddress'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import { COPY_COMMANDS } from '../src/ui/linked/words'
import { startServer } from './app'
import type { RunningServer } from './app'
import { linkedRoute } from './linked'
import { copiesSaid } from './linkedList'
import type { ListedCopy } from './linkedCopies'
import { LINKED_FOLDER, sha256Of } from './linkedCopies'
import { MOST_BYTES, MOST_PIECES } from './outside'
import type { OutsideParts } from './outside'
import { PUBLIC, startStandIn } from './outsideStandIn'
import type { StandIn } from './outsideStandIn'
import { cutShort } from './testing/cutShort'

/**
 * `POST /api/linked`, end to end: a real server on a free port and a throwaway workspace, with a stand-in for
 * the internet in place of the system's lookup and dial (./outsideStandIn.ts). No case here reaches a network.
 * What the way out itself holds is in ./outside.test.ts, and what the folder of the copies holds in
 * ./linkedCopies.test.ts.
 */

const outside = vi.hoisted(() => ({ parts: {} as Partial<OutsideParts>, fails: false }))
vi.mock('./outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('./outside')>()
  return {
    ...real,
    getOutside: (target: LinkAddress, gone: AbortSignal) => {
      if (outside.fails) throw new Error('the words of a failure nobody foresaw')
      return real.getOutside(target, gone, outside.parts)
    },
  }
})

/** Reading a kept copy fails in a way nobody foresaw, the copy and the previous one cannot change places, or an update cannot put its files back, where a case says so; and how often the folder was listed. */
const copies = vi.hoisted(() => ({ fail: false, cannotSwap: false, notPutBack: false, listed: 0 }))
vi.mock('./linkedCopies', async (importOriginal) => {
  const real = await importOriginal<typeof import('./linkedCopies')>()
  return {
    ...real,
    keptCopy: (dir: string, target: LinkAddress) => {
      if (copies.fail) throw new Error('the words of a failure nobody foresaw')
      return real.keptCopy(dir, target)
    },
    swapPrevious: (dir: string, target: LinkAddress) => (copies.cannotSwap ? 'cannot-keep' : real.swapPrevious(dir, target)),
    takeNext: (dir: string, target: LinkAddress) => (copies.notPutBack ? 'not-put-back' : real.takeNext(dir, target)),
    listCopies: (dir: string) => {
      copies.listed += 1
      return real.listCopies(dir)
    },
  }
})

const HOUR = 60 * 60 * 1000
const FLOW = 'https://diagrams.example/team/private-plans/flow.superglass.json?token=abc'
const DIAGRAM = serializeDocument(createDocument('Linked flow'))
/** The names of the files that are kept of FLOW begin with this, and its copy reads so. */
const HASH = sha256Of(FLOW)
const COPY = serializeDocument(parseDocument(DIAGRAM).doc, { compact: true })

let root: string
/** The workspace's folder of kept copies. No case begins with one. */
let folder: string
let server: RunningServer
let base: string
let standIn: StandIn
const logged: string[] = []

beforeAll(async () => {
  // The server counts its downloads by the clock: each case begins two hours after the one before it.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation((...said: unknown[]) => void logged.push(said.join(' ')))
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-linked-'))
  const appDir = path.join(root, 'app')
  const diagrams = path.join(root, 'diagrams')
  await mkdir(appDir, { recursive: true })
  await mkdir(diagrams, { recursive: true })
  folder = path.join(diagrams, LINKED_FOLDER)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  server = await startServer({ dir: diagrams, port: 0, appDir })
  base = server.url
  standIn = await startStandIn()
})

/** The stand-in answers every request with the diagram. */
const serveDiagram = (): void => standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-type': 'application/json' }).end(DIAGRAM))

beforeEach(async () => {
  vi.setSystemTime(Date.now() + 2 * HOUR)
  await rm(folder, { recursive: true, force: true })
  standIn.reset()
  serveDiagram()
  outside.parts = standIn.parts
  outside.fails = false
  copies.fail = false
  copies.cannotSwap = false
  copies.notPutBack = false
  copies.listed = 0
  logged.length = 0
})

afterAll(async () => {
  await server.close()
  await standIn.close()
  await rm(root, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

interface Answered {
  status: number
  allow: string | undefined
  body: { address?: string; host?: string; card?: Record<string, unknown>; document?: unknown; found?: string; soon?: boolean; copies?: ListedCopy[]; more?: boolean; text?: string; error?: string; code?: string; rule?: string; kind?: string; status?: number; to?: string }
  /** The answer as it was written, to look for a word in. */
  text: string
}

interface Sent {
  answered: Promise<Answered>
  /** The asker goes away before the answer. */
  leave: () => void
}

/** A request with exactly these headers, as a browser sends it. */
function send(headers: Record<string, string>, body: string | Buffer = '', method = 'POST', address = '/api/linked'): Sent {
  const { hostname, port } = new URL(base)
  let leave: () => void = () => undefined
  const answered = new Promise<Answered>((resolve, reject) => {
    const sent = request({ hostname, port, path: address, method, headers, agent: false }, (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        text += chunk
      })
      response.on('end', () => resolve({ status: response.statusCode ?? 0, allow: response.headers.allow, body: JSON.parse(text), text }))
    })
    leave = () => sent.destroy()
    sent.on('error', reject)
    sent.end(body)
  })
  return { answered, leave }
}

/** What the app's own page sends: the page was served from the very address the request goes to. */
const ownPage = (): Record<string, string> => ({ Host: new URL(base).host, Origin: base, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' })
/** What a program sends: no page is named. */
const program = (): Record<string, string> => ({ Host: new URL(base).host, 'Content-Type': 'application/json' })
const fetchOf = (address: string): string => JSON.stringify({ address, do: 'fetch' })
let addresses = 0
/** An address that no case has asked for before: no copy of it is kept, so a fetch downloads it. */
const another = (): string => `https://diagrams.example/another/flow-${(addresses += 1)}.superglass.json`
/** The page asks for a linked diagram: for one that is not kept, unless the case names the address. */
const ask = (address = another(), word = 'fetch'): Promise<Answered> => send(ownPage(), JSON.stringify({ address, do: word })).answered
/** The names in the folder of the copies, but for the one that keeps git out. */
const keptFiles = async (): Promise<string[]> => (await readdir(folder).catch(() => [])).filter((name) => name !== '.gitignore').sort()
/** The stand-in holds its answer to the next request until the case lets it go. */
function holdAnswer(): () => void {
  let held: ServerResponse | undefined
  standIn.answerWith((_asked, response) => {
    held = response
    serveDiagram()
  })
  return () => held?.writeHead(200, { 'content-type': 'application/json' }).end(DIAGRAM)
}
const nothingAsked = (): void => {
  expect(standIn.lookedUp).toEqual([])
  expect(standIn.got).toEqual([])
}

describe("POST /api/linked from the app's own page", () => {
  it('downloads the diagram once and answers it as the server wrote it again', async () => {
    const { status, body } = await ask(FLOW)
    expect(status).toBe(201)
    const card = { name: 'Linked flow', host: 'diagrams.example', fetched: new Date().toISOString(), bytes: Buffer.byteLength(DIAGRAM), fetchedHere: true, changed: false, previous: false }
    expect(body).toEqual({ address: FLOW, host: 'diagrams.example', card, document: JSON.parse(DIAGRAM) })
    expect(standIn.lookedUp).toEqual(['diagrams.example'])
    expect(standIn.dialled).toEqual([{ address: PUBLIC, family: 4 }])
    expect(standIn.got.map((got) => got.path)).toEqual(['/team/private-plans/flow.superglass.json?token=abc'])
  })

  it('answers what the validator understood, never the bytes that came', async () => {
    const came = { ...(JSON.parse(DIAGRAM) as Record<string, unknown>), wordOfTheHost: 'a field no diagram has', name: 'Renamed by the host' }
    standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-type': 'text/plain' }).end(JSON.stringify(came, null, 8)))
    const { status, body, text } = await ask()
    expect(status).toBe(201)
    expect(body.document).toEqual(JSON.parse(serializeDocument(parseDocument(came).doc)))
    expect((body.document as { name: string }).name).toBe('Renamed by the host')
    expect(text).not.toContain('wordOfTheHost')
  })

  it('refuses a diagram that the server writes larger than 10 MB, however short it came', async () => {
    // A layer that a file writes as {} is written again with its id, its name and its colour: many times its weight.
    const diagrams = Object.fromEntries(Array.from({ length: 1000 }, (_, at) => [`g${at}`, { layers: Array.from({ length: 200 }, () => ({})) }]))
    const swollen = JSON.stringify({ ...JSON.parse(DIAGRAM), diagrams })
    expect(Buffer.byteLength(swollen)).toBeLessThan(1024 * 1024)
    expect(Buffer.byteLength(serializeDocument(parseDocument(swollen).doc, { compact: true }))).toBeGreaterThan(MOST_BYTES)
    standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-type': 'application/json' }).end(swollen))
    const answer = await ask()
    expect([answer.status, answer.body]).toEqual([502, { error: 'The diagram at this address is larger than 10 MB as Superglass writes it, the most a linked diagram may weigh.', code: 'too-large' }])
    expect(logged).toEqual([`Linked diagram: diagrams.example: 200, ${Buffer.byteLength(swollen)} bytes, a diagram that is written larger than 10 MB.`])
    expect(await keptFiles()).toEqual([])
  })

  it('says each download in one line of the log: the host and what came, never the path', async () => {
    await ask(FLOW)
    expect(logged).toEqual([`Linked diagram: diagrams.example: 200, ${Buffer.byteLength(DIAGRAM)} bytes, a diagram.`])
    standIn.answerWith((_asked, response) => response.writeHead(404).end())
    await ask(`${FLOW}&again=1`)
    expect(logged[1]).toBe('Linked diagram: diagrams.example: 404.')
    expect(logged.join('\n')).not.toMatch(/private-plans|token/)
  })

  it.each([
    ['a web page', '<!doctype html><title>the host says a secret</title>', 'not-json'],
    ['JSON that is no diagram', '{"secret":"the host says a secret"}', 'not-a-diagram'],
    ['a diagram that is cut short', '{"format":"superglass","version":1,"name":"the host says a secret', 'damaged'],
    ['a diagram of a later Superglass', '{"format":"superglass","version":987654,"name":"the host says a secret"}', 'newer'],
    ['nothing', '', 'empty'],
    ['bytes that are no text', Buffer.from([0x7b, 0xff, 0xfe, 0x73, 0x65, 0x63, 0x72, 0x65, 0x74]), 'not-json'],
  ])('answers %s by its kind alone, and no letter of it', async (_what, served, kind) => {
    standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-type': 'text/plain' }).end(served))
    const { status, body, text } = await ask()
    expect(status).toBe(502)
    expect(body).toEqual({ error: 'What is at this address is not a Superglass diagram.', code: 'not-a-diagram', kind })
    expect(text).not.toContain('secret')
    expect(logged.join('\n')).not.toContain('secret')
  })

  it('follows no redirect: it answers the place the host names, and asks nothing of it', async () => {
    standIn.answerWith((_asked, response) => response.writeHead(302, { location: 'https://other.example/flow.superglass.json' }).end())
    const { status, body } = await ask()
    expect(status).toBe(502)
    expect(body).toEqual({ error: 'The diagram is not at this address: the host names another place. Superglass asked nothing of that place.', code: 'sends-on', to: 'https://other.example/flow.superglass.json' })
    expect(standIn.lookedUp).toEqual(['diagrams.example'])
    expect(standIn.got).toHaveLength(1)
  })

  it('names no place where the host sends on to an address that could not be linked', async () => {
    standIn.answerWith((_asked, response) => response.writeHead(307, { location: 'https://169.254.169.254/latest/meta-data/' }).end())
    expect((await ask()).body).toEqual({ error: 'The diagram is not at this address: the host names another place. Superglass asked nothing of that place.', code: 'sends-on' })
  })

  it('answers each other end of a download by its kind', async () => {
    standIn.answerWith((_asked, response) => response.writeHead(404, { 'content-type': 'text/html' }).end('<p>the host says a secret</p>'))
    const gone = await ask()
    expect([gone.status, gone.body]).toEqual([502, { error: 'The host answered 404 and sent no diagram.', code: 'host-said', status: 404 }])
    expect(gone.text).not.toContain('secret')

    standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(DIAGRAM))
    expect((await ask()).body.code).toBe('wrong-type')
    standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-encoding': 'gzip' }).end(DIAGRAM))
    expect((await ask()).body.code).toBe('packed')
    standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-length': String(10 * 1024 * 1024 + 1) }).flushHeaders())
    expect((await ask()).body.code).toBe('too-large')
    standIn.sendCrumbs(MOST_PIECES + 1)
    const crumbled = await ask()
    expect([crumbled.status, crumbled.body]).toEqual([502, { error: 'The host sent the file in too many tiny pieces, and Superglass stopped reading it.', code: 'too-many-pieces' }])
    standIn.leadsTo(new Error('getaddrinfo ENOTFOUND diagrams.example'))
    const lost = await ask()
    expect([lost.status, lost.body.code]).toEqual([502, 'not-reached'])
    expect(lost.text).not.toContain('ENOTFOUND')
  })

  it.each([['127.0.0.1'], ['10.0.0.5'], ['169.254.169.254'], ['::1'], ['::ffff:127.0.0.1'], ['fd12:3456:789a::1']])('dials nothing where the name leads to %s', async (address) => {
    standIn.leadsTo([address])
    const { status, body } = await ask()
    expect(status).toBe(422)
    expect(body).toEqual({ error: 'The name of that host leads to this computer or to a private network, not to the web.', code: 'refused-address', rule: 'not-public' })
    expect(standIn.dialled).toEqual([])
    expect(standIn.got).toEqual([])
  })

  it.each([
    ['http://diagrams.example/flow.json', 'not-https'],
    ['https://127.0.0.1/flow.json', 'number'],
    ['https://[::1]/flow.json', 'number'],
    ['https://localhost/flow.json', 'local-name'],
    ['https://intranet/flow.json', 'no-dot'],
    ['https://*.diagrams.example/flow.json', 'host-letters'],
    ['https://diagrams..example/flow.json', 'host-letters'],
    ['https://diagrams.example./flow.json', 'trailing-dot'],
    ['https://diagrams.example:8443/flow.json', 'port'],
    ['https://someone:secret@diagrams.example/flow.json', 'credentials'],
    ['https://diagrams.example/my flow.json', 'unseen'],
    ['HTTPS://Diagrams.Example/flow.json', 'spelling'],
    ['https://diagrams.example:443/flow.json', 'spelling'],
    ['https://diagrams.example/flow.json#part', 'spelling'],
    ['https://diagrams.example', 'spelling'],
  ])('refuses %s by its text (%s), and looks nothing up', async (address, rule) => {
    const { status, body } = await ask(address)
    expect(status).toBe(422)
    expect(body.code).toBe('refused-address')
    expect(body.rule).toBe(rule)
    nothingAsked()
  })

  it.each([
    ['a third field', JSON.stringify({ address: FLOW, do: 'fetch', yes: true })],
    ['another word', JSON.stringify({ address: FLOW, do: 'delete' })],
    ['no word', JSON.stringify({ address: FLOW })],
    ['no address', JSON.stringify({ do: 'fetch' })],
    ['an address that is no text', JSON.stringify({ address: 7, do: 'fetch' })],
    ['a list', JSON.stringify([FLOW, 'fetch'])],
    ['text that is no JSON', `address=${FLOW}`],
    ['nothing', ''],
  ])('refuses a request with %s, and looks nothing up', async (_what, sent) => {
    const { status, body } = await send(ownPage(), sent).answered
    expect(status).toBe(400)
    expect(body).toEqual({
      error: 'Send { "address": "https://…", "do": "fetch" or "open" or "check" or "update" or "previous" or "forget" } and nothing else, or { "do": "list" } alone for the list of the copies that are kept.',
      code: 'bad-request',
    })
    nothingAsked()
  })

  it.each([
    ['no type', {}],
    ['plain text, as a form of another site can send it', { 'Content-Type': 'text/plain' }],
    ['the fields of a form', { 'Content-Type': 'application/x-www-form-urlencoded' }],
    ['a type that only begins as JSON', { 'Content-Type': 'application/json-seq' }],
  ])('refuses a request sent as %s, unread, and looks nothing up', async (_what, type) => {
    const { 'Content-Type': _json, ...untyped } = ownPage()
    const { status, body } = await send({ ...untyped, ...type }, fetchOf(FLOW)).answered
    expect([status, body]).toEqual([415, { error: 'A request for a linked diagram is sent as JSON, with Content-Type: application/json.', code: 'needs-json' }])
    nothingAsked()
  })

  it('takes a request that says JSON in capitals and names its character set', async () => {
    expect((await send({ ...ownPage(), 'Content-Type': 'Application/JSON; charset=utf-8' }, fetchOf(FLOW)).answered).status).toBe(201)
  })

  it('refuses a request of more than 8 KB, whether or not it says its length', async () => {
    const large = JSON.stringify({ address: FLOW, do: 'fetch', more: 'a'.repeat(8 * 1024) })
    const said = await send(ownPage(), large).answered
    expect([said.status, said.body.code]).toEqual([413, 'request-too-large'])
    const unsaid = await send({ ...ownPage(), 'Transfer-Encoding': 'chunked' }, large).answered
    expect([unsaid.status, unsaid.body.code]).toEqual([413, 'request-too-large'])
    nothingAsked()
  })

  it('downloads one at a time: a second request is told so and asks nothing', async () => {
    const letGo = holdAnswer()
    const first = ask()
    await expect.poll(() => standIn.got.length).toBe(1)
    const second = await ask('https://other.example/flow.json')
    expect([second.status, second.body]).toEqual([409, { error: 'Another linked diagram is being downloaded or checked. Try again when that has ended.', code: 'busy' }])
    expect(standIn.lookedUp).toEqual(['diagrams.example'])
    letGo()
    expect((await first).status).toBe(201)
    await expect.poll(async () => (await ask()).status).toBe(201)
  })

  it('stays busy while a lookup that outlasted its answer has not ended', async () => {
    let end: (addresses: readonly string[]) => void = () => undefined
    standIn.leadsTo(new Promise<readonly string[]>((resolve) => (end = resolve)), [PUBLIC])
    outside.parts = { ...standIn.parts, atMostMs: 100 }
    expect((await ask()).body.code).toBe('not-reached')
    expect((await ask()).body.code).toBe('busy')
    end([PUBLIC])
    await expect.poll(async () => (await ask()).status).toBe(201)
    expect(standIn.dialled).toHaveLength(1)
  })

  it('waits only so long for a lookup that never ends: the next download is then begun', async () => {
    let end: (addresses: readonly string[]) => void = () => undefined
    standIn.leadsTo(new Promise<readonly string[]>((resolve) => (end = resolve)), [PUBLIC])
    outside.parts = { ...standIn.parts, atMostMs: 50, leftBehindMs: 400 }
    expect((await ask()).body.code).toBe('not-reached')
    expect((await ask()).body.code).toBe('busy')
    await expect.poll(async () => (await ask()).status, { timeout: 5000 }).toBe(201)
    expect(standIn.lookedUp).toHaveLength(2)
    end([PUBLIC])
  })

  it('begins no download while two lookups have not ended, and begins one again when one of them has', async () => {
    const end: Array<(addresses: readonly string[]) => void> = []
    const unanswered = (): Promise<readonly string[]> => new Promise((resolve) => end.push(resolve))
    standIn.leadsTo(unanswered(), unanswered(), [PUBLIC])
    outside.parts = { ...standIn.parts, atMostMs: 50, leftBehindMs: 100 }
    expect((await ask()).body.code).toBe('not-reached')
    await expect.poll(async () => (await ask()).body.code, { timeout: 5000 }).toBe('not-reached')
    // Long enough for the second download to have let the next one begin: what refuses now is the two lookups.
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect((await ask()).body).toEqual({ error: 'Superglass is still waiting for the names of two hosts. Try again in a minute.', code: 'busy' })
    expect(standIn.lookedUp).toHaveLength(2)
    end[0]([PUBLIC])
    await expect.poll(async () => (await ask()).status, { timeout: 5000 }).toBe(201)
    end[1]([PUBLIC])
  })

  it('begins six downloads a minute at the most, whatever comes of them', async () => {
    standIn.answerWith((_asked, response) => response.writeHead(404).end())
    for (let nth = 1; nth <= 6; nth += 1) expect((await ask()).body.code, `download ${nth}`).toBe('host-said')
    const seventh = await ask()
    expect([seventh.status, seventh.body]).toEqual([429, { error: 'This server downloads or checks 6 linked diagrams a minute at the most. Try again in a minute.', code: 'too-many' }])
    expect(standIn.lookedUp).toHaveLength(6)
    expect(standIn.got).toHaveLength(6)
    vi.setSystemTime(Date.now() + 61_000)
    expect((await ask()).body.code).toBe('host-said')
  })

  it('counts a lookup that led nowhere public as a download', async () => {
    standIn.leadsTo(['127.0.0.1'])
    for (let nth = 1; nth <= 6; nth += 1) expect((await ask()).body.rule, `download ${nth}`).toBe('not-public')
    expect((await ask()).status).toBe(429)
    expect(standIn.lookedUp).toHaveLength(6)
  })

  it('begins sixty downloads an hour at the most', async () => {
    for (let minute = 0; minute < 10; minute += 1) {
      for (let nth = 1; nth <= 6; nth += 1) expect((await ask()).status, `minute ${minute}, download ${nth}`).toBe(201)
      vi.setSystemTime(Date.now() + 61_000)
    }
    const next = await ask()
    expect([next.status, next.body]).toEqual([429, { error: 'This server downloads or checks 60 linked diagrams an hour at the most. Try again later.', code: 'too-many' }])
    expect(standIn.got).toHaveLength(60)
    vi.setSystemTime(Date.now() + HOUR)
    expect((await ask()).status).toBe(201)
  })

  it('ends the request to the host when the asker goes away, and is free for the next one', async () => {
    const closed = new Promise<void>((resolve) => standIn.answerWith((asked) => asked.socket.once('close', () => resolve())))
    const { answered, leave } = send(ownPage(), fetchOf(FLOW))
    answered.catch(() => undefined)
    await expect.poll(() => standIn.got.length).toBe(1)
    leave()
    await closed
    await expect.poll(() => logged).toEqual(['Linked diagram: diagrams.example: whoever asked went away.'])
    serveDiagram()
    await expect.poll(async () => (await ask()).status).toBe(201)
  })

  /** The route as the server calls it for a fetch of the page's, with a response of the case's own making: every status it answers. */
  function routed(res: EventEmitter): { answered: number[]; done: Promise<void> } {
    const page = { host: 'localhost:4317', origin: 'http://localhost:4317', 'content-type': 'application/json' }
    const req = Object.assign(Readable.from([Buffer.from(fetchOf(another()))]), { method: 'POST', headers: page, socket: { remoteAddress: '127.0.0.1' } })
    const answered: number[] = []
    const done = linkedRoute({
      req: req as unknown as IncomingMessage,
      res: res as unknown as ServerResponse,
      parts: [],
      thisComputerOnly: true,
      dir: path.dirname(folder),
      send: (_to, status) => void answered.push(status),
      fail: (status) => {
        throw new Error(`The route failed with ${status}.`)
      },
    })
    return { answered, done }
  }

  it('answers nothing where a request ends before its body has come: one line of the log, nothing asked, and the next request is answered', async () => {
    const came = await cutShort(base, '/api/linked')
    await expect.poll(() => logged).toEqual(['Linked diagram: a request ended before its body had come.'])
    expect(came).not.toContain('application/json')
    nothingAsked()
    expect((await ask()).status).toBe(201)
  })

  it('begins nothing for an asker who had gone before the download began: no lookup, no request, no line of the log', async () => {
    const { answered, done } = routed(Object.assign(new EventEmitter(), { destroyed: true }))
    await done
    expect(answered).toEqual([])
    nothingAsked()
    expect(logged).toEqual([])
    expect((await ask()).status).toBe(201)
  })

  it('answers nobody who went away while the download was under way', async () => {
    const letGo = holdAnswer()
    const res = Object.assign(new EventEmitter(), { destroyed: false })
    const { answered, done } = routed(res)
    await expect.poll(() => standIn.got.length).toBe(1)
    res.emit('close')
    await done
    expect(answered).toEqual([])
    letGo()
  })

  it('answers a failure nobody foresaw with no word of it, and is free for the next one', async () => {
    outside.fails = true
    const { status, body, text } = await ask()
    expect([status, body]).toEqual([500, { error: 'Something went wrong on the server.', code: 'failed' }])
    expect(text).not.toContain('nobody foresaw')
    expect(logged).toEqual(['Linked diagram: diagrams.example: failed unexpectedly (Error).'])
    outside.fails = false
    expect((await ask()).status).toBe(201)
  })
})

describe('POST /api/linked keeps what it downloads', () => {
  /** A workspace that came from somebody else with a copy of the address in it. */
  async function plant(copy: string): Promise<void> {
    await mkdir(folder)
    await writeFile(path.join(folder, `${HASH}.json`), copy)
    await writeFile(path.join(folder, `${HASH}.meta.json`), JSON.stringify({ version: 1, host: 'diagrams.example', fetched: '2026-12-01T08:00:00.000Z', bytes: 5, sha256: 'a'.repeat(64), written: sha256Of(copy) }))
  }

  it('keeps the diagram as the server wrote it, and a small file that holds nothing of the address but its host', async () => {
    standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-type': 'application/json', etag: '"v7"', 'last-modified': 'Sat, 05 Dec 2026 10:00:00 GMT' }).end(DIAGRAM))
    expect((await ask(FLOW)).status).toBe(201)
    expect(await keptFiles()).toEqual([`${HASH}.json`, `${HASH}.meta.json`])
    expect(await readFile(path.join(folder, `${HASH}.json`), 'utf8')).toBe(COPY)
    const small = await readFile(path.join(folder, `${HASH}.meta.json`), 'utf8')
    expect(JSON.parse(small)).toEqual({ version: 1, host: 'diagrams.example', fetched: new Date().toISOString(), bytes: Buffer.byteLength(DIAGRAM), sha256: sha256Of(DIAGRAM), etag: '"v7"', lastModified: 'Sat, 05 Dec 2026 10:00:00 GMT', written: sha256Of(COPY) })
    expect(small).not.toMatch(/private-plans|token/)
  })

  it('answers the kept copy to the next fetch, and asks nobody', async () => {
    const first = await ask(FLOW)
    standIn.reset()
    logged.length = 0
    const second = await ask(FLOW)
    expect([second.status, second.body]).toEqual([200, first.body])
    nothingAsked()
    expect(logged).toEqual([])
  })

  it('counts no fetch that a kept copy answers', async () => {
    await ask(FLOW)
    for (let nth = 1; nth <= 10; nth += 1) expect((await ask(FLOW)).status, `fetch ${nth}`).toBe(200)
  })

  it('opens the kept copy, and asks nothing of any network', async () => {
    const fetched = await ask(FLOW)
    standIn.reset()
    const opened = await ask(FLOW, 'open')
    expect([opened.status, opened.body]).toEqual([200, fetched.body])
    nothingAsked()
  })

  it('opens nothing where no copy is kept, and neither asks nor keeps anything', async () => {
    const { status, body } = await ask(FLOW, 'open')
    expect([status, body]).toEqual([404, { error: 'No copy of this linked diagram is kept in the workspace.', code: 'no-copy' }])
    nothingAsked()
    expect(await readdir(path.dirname(folder))).not.toContain(LINKED_FOLDER)
  })

  it('keeps nothing of a download that is no diagram', async () => {
    standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-type': 'text/plain' }).end('{"other":"thing"}'))
    expect((await ask(FLOW)).body.code).toBe('not-a-diagram')
    expect(await keptFiles()).toEqual([])
    expect((await ask(FLOW, 'open')).status).toBe(404)
  })

  it('says of a copy that came with the folder that this server did not download it', async () => {
    await plant(serializeDocument(createDocument('Came with the folder'), { compact: true }))
    const { status, body } = await ask(FLOW)
    expect(status).toBe(200)
    expect(body.card).toEqual({ name: 'Came with the folder', host: 'diagrams.example', fetched: '2026-12-01T08:00:00.000Z', bytes: 5, fetchedHere: false, changed: false, previous: false })
    nothingAsked()
  })

  it('answers nothing of a kept file that is no diagram: it is no copy, and a fetch downloads one', async () => {
    await plant('{"secret":"the folder says a secret"}')
    const opened = await ask(FLOW, 'open')
    expect([opened.status, opened.body.code]).toEqual([404, 'no-copy'])
    expect(opened.text).not.toContain('secret')
    const fetched = await ask(FLOW)
    expect([fetched.status, fetched.body.card?.fetchedHere]).toEqual([201, true])
    expect(await readFile(path.join(folder, `${HASH}.json`), 'utf8')).toBe(COPY)
  })

  it('answers no address that a kept file names for a picture: a kept file goes through the validator again', async () => {
    const laid = JSON.parse(COPY) as { nodes: unknown }
    laid.nodes = [{ id: 'n1', kind: 'image', label: 'Pixel', imageSrc: 'https://tracker.example/pixel.png' }]
    await plant(JSON.stringify(laid))
    const opened = await ask(FLOW, 'open')
    expect(opened.status).toBe(200)
    expect(opened.text).toContain('Pixel')
    expect(opened.text).not.toContain('tracker.example')
  })

  it('answers a failure of reading the kept copy that nobody foresaw with no word of it', async () => {
    copies.fail = true
    const { status, body, text } = await ask(FLOW, 'open')
    expect([status, body]).toEqual([500, { error: 'Something went wrong on the server.', code: 'failed' }])
    expect(text).not.toContain('nobody foresaw')
    expect(logged).toEqual(['Linked diagram: diagrams.example: the kept copy failed unexpectedly (Error).'])
  })

  it('says of a download that the linked diagram is not kept where it cannot be laid once it has come', async () => {
    standIn.answerWith((_asked, response) => void mkdir(path.join(folder, `${HASH}.json`)).then(() => response.writeHead(200, { 'content-type': 'application/json' }).end(DIAGRAM)))
    const { status, body } = await ask(FLOW)
    expect([status, body]).toEqual([507, { error: 'The folder “.linked” of the workspace could not be written, so the linked diagram is not kept.', code: 'cannot-keep' }])
  })

  it('downloads nothing where a folder stands in the place of the copy, and asks nobody', async () => {
    await mkdir(path.join(folder, `${HASH}.json`), { recursive: true })
    expect((await ask(FLOW)).body.code).toBe('cannot-keep')
    nothingAsked()
  })

  it('downloads nothing where the folder keeps 200 addresses already, and says which folder to empty', async () => {
    await mkdir(folder)
    for (let nth = 1; nth <= 200; nth += 1) await writeFile(path.join(folder, `${sha256Of(`address ${nth}`)}.meta.json`), '')
    const { status, body } = await ask(FLOW)
    expect([status, body]).toEqual([507, { error: `The folder “.linked” of the workspace keeps 200 linked diagrams and 500 MB at the most, and it is full. To make room, forget copies that you no longer need: in the app, choose “${COPY_COMMANDS.list}” in the list of commands. Or delete files from that folder.`, code: 'full' }])
    nothingAsked()
  })

  it('downloads nothing where 10 MB more would take the folder past 500 MB', async () => {
    await mkdir(folder)
    await writeFile(path.join(folder, 'something else'), '')
    await truncate(path.join(folder, 'something else'), 490 * 1024 * 1024 + 1)
    expect((await ask(FLOW)).body.code).toBe('full')
    nothingAsked()
  })

  it('downloads nothing where a link stands in the place of the folder, and writes nothing through it', async () => {
    const elsewhere = path.join(root, 'elsewhere')
    await mkdir(elsewhere, { recursive: true })
    await symlink(elsewhere, folder)
    const { status, body } = await ask(FLOW)
    expect([status, body]).toEqual([507, { error: 'The folder “.linked” of the workspace could not be written, so the linked diagram is not kept.', code: 'cannot-keep' }])
    nothingAsked()
    expect(await readdir(elsewhere)).toEqual([])
  })

  it('is no diagram of the workspace: nothing lists it, and no id names it', async () => {
    await ask(FLOW)
    const get = (address: string): Promise<Response> => fetch(`${base}${address}`)
    expect(await (await get('/api/diagrams')).text()).not.toMatch(/Linked flow|linked/)
    expect(((await (await get('/api/health')).json()) as { diagrams: number }).diagrams).toBe(0)
    for (const id of [HASH, `${HASH}.json`, `.linked%2F${HASH}`, `.linked%2F${HASH}.json`, '.linked']) expect((await get(`/api/diagrams/${id}`)).status, id).toBe(404)
  })
})

describe('POST /api/linked checks a kept copy for changes when the page asks', () => {
  const CHANGED = serializeDocument(createDocument('Changed online'))
  const WHEN = 'Sat, 05 Dec 2026 10:00:00 GMT'
  const FIVE = { host: 'diagrams.example', accept: 'application/json, text/plain, */*', 'accept-encoding': 'identity', 'user-agent': TECH.word, connection: 'close' }
  const fileOf = (ending: string): string => path.join(folder, `${HASH}.${ending}`)
  /** The stand-in answers every request so. */
  const serve = (status: number, headers: Record<string, string> = {}, body = ''): void => standIn.answerWith((_asked, response) => response.writeHead(status, headers).end(body))
  const json = { 'content-type': 'application/json' }

  /** The copy of FLOW is kept, as a host that says the version of its file served it. */
  async function keepFlow(version: Record<string, string> = { etag: '"v7"', 'last-modified': WHEN }): Promise<Answered> {
    serve(200, { ...json, ...version }, DIAGRAM)
    const kept = await ask(FLOW)
    standIn.reset()
    logged.length = 0
    return kept
  }
  const check = (): Promise<Answered> => ask(FLOW, 'check')
  /** A check found the changed file, and it waits beside the copy. */
  async function keepChanged(): Promise<void> {
    serve(200, { ...json, etag: '"v8"' }, CHANGED)
    expect((await check()).body.found).toBe('changed')
    standIn.reset()
    logged.length = 0
  }
  const CAME_WITH_THE_FOLDER = serializeDocument(createDocument('Came with the folder'), { compact: true })
  /** The small file of FLOW as another hand lays it: what this server wrote there, with other words for some of it. */
  async function smallSays(other: Record<string, unknown>): Promise<void> {
    const small = JSON.parse(await readFile(fileOf('meta.json'), 'utf8')) as Record<string, unknown>
    await writeFile(fileOf('meta.json'), JSON.stringify({ ...small, ...other }))
  }
  /** A file as it comes with a workspace from somebody else, beside the copy that is kept, with a small file that tells of it. */
  async function plantBeside(what: 'next' | 'previous'): Promise<void> {
    await smallSays({ [what]: { fetched: '2026-12-01T08:00:00.000Z', bytes: 5, sha256: 'b'.repeat(64), written: sha256Of(CAME_WITH_THE_FOLDER) } })
    await writeFile(fileOf(`${what}.json`), CAME_WITH_THE_FOLDER)
  }
  /** Another diagram in the copy's place, as another hand lays it there, with a small file that tells of it. */
  async function plantCopy(text: string, sha256: string): Promise<void> {
    await writeFile(fileOf('json'), text)
    await smallSays({ sha256, written: sha256Of(text) })
  }

  /** The stand-in answers once a hand has changed the folder: what happens there while the host is being asked. */
  const serveAfter = (hand: () => Promise<unknown>, status: number, headers: Record<string, string> = {}, body = ''): void =>
    standIn.answerWith((_asked, response) => void hand().then(() => response.writeHead(status, headers).end(body)))
  /** The host has a changed file, and by the time it comes a folder stands in the place where it would wait. */
  const serveWhatCannotBeLaid = (): void => serveAfter(() => mkdir(fileOf('next.json')), 200, json, CHANGED)

  it('asks the address with the five headers and what the host said of the copy when it sent it, and nothing else', async () => {
    await keepFlow()
    serve(304)
    await check()
    expect(standIn.got).toEqual([{ path: '/team/private-plans/flow.superglass.json?token=abc', headers: { ...FIVE, 'if-none-match': '"v7"', 'if-modified-since': WHEN } }])
    expect(standIn.lookedUp).toEqual(['diagrams.example'])
  })

  it("takes the host's 304 for no change, and says the check in one line of the log", async () => {
    const kept = await keepFlow()
    serve(304)
    const { status, body } = await check()
    expect([status, body]).toEqual([200, { address: FLOW, host: 'diagrams.example', card: kept.body.card, found: 'same' }])
    expect(logged).toEqual(['Linked diagram: diagrams.example: check: 304, no change.'])
  })

  it('takes a 304 for no change only of a body that the request named', async () => {
    await keepFlow({})
    serve(304)
    const { status, body } = await check()
    expect([status, body.code, body.status]).toEqual([502, 'host-said', 304])
    expect(standIn.got[0].headers).toEqual(FIVE)
  })

  it('finds no change where the body that comes has the SHA-256 of the body the copy was made of', async () => {
    await keepFlow()
    serve(200, { ...json, etag: '"v8"' }, DIAGRAM)
    expect((await check()).body.found).toBe('same')
    expect(await keptFiles()).toEqual([`${HASH}.json`, `${HASH}.meta.json`])
    expect(logged).toEqual([`Linked diagram: diagrams.example: check: 200, ${Buffer.byteLength(DIAGRAM)} bytes, no change.`])
  })

  it('keeps another body beside the copy and offers it: the copy stays as it is', async () => {
    const kept = await keepFlow()
    serve(200, { ...json, etag: '"v8"' }, CHANGED)
    const { status, body } = await check()
    const card = { ...kept.body.card, changed: true }
    expect([status, body]).toEqual([200, { address: FLOW, host: 'diagrams.example', card, found: 'changed' }])
    expect(await keptFiles()).toEqual([`${HASH}.json`, `${HASH}.meta.json`, `${HASH}.next.json`])
    expect(await readFile(fileOf('next.json'), 'utf8')).toBe(serializeDocument(parseDocument(CHANGED).doc, { compact: true }))
    expect((await ask(FLOW, 'open')).body).toEqual({ ...kept.body, card })
    expect(logged).toEqual([`Linked diagram: diagrams.example: check: 200, ${Buffer.byteLength(CHANGED)} bytes, changed.`])
  })

  it('keeps nothing of another body that is no diagram, and says no letter of it', async () => {
    const kept = await keepFlow()
    serve(200, { 'content-type': 'text/plain' }, '{"secret":"the host says a secret"}')
    const { status, body, text } = await check()
    expect([status, body.code, body.kind]).toEqual([502, 'not-a-diagram', 'not-a-diagram'])
    expect(text).not.toContain('secret')
    expect(await keptFiles()).toEqual([`${HASH}.json`, `${HASH}.meta.json`])
    expect((await ask(FLOW, 'open')).body).toEqual(kept.body)
  })

  it('asks an address once a minute at the most: sooner it answers what the last check found, and says so', async () => {
    await keepFlow()
    serve(304)
    const first = await check()
    const second = await check()
    expect([second.status, second.body]).toEqual([200, { ...first.body, soon: true }])
    expect(standIn.got).toHaveLength(1)
    vi.setSystemTime(Date.now() + 61_000)
    expect((await check()).body).toEqual(first.body)
    expect(standIn.got).toHaveLength(2)
  })

  it('answers a refusal of the last check again within the minute, and says so', async () => {
    await keepFlow()
    serve(404)
    const first = await check()
    expect([first.status, first.body.code]).toEqual([502, 'host-said'])
    const second = await check()
    expect([second.status, second.body]).toEqual([502, { ...first.body, soon: true }])
    expect(standIn.got).toHaveLength(1)
  })

  it('says of a check that is answered from the last one how the copy is kept now', async () => {
    await keepFlow()
    await keepChanged()
    await rm(fileOf('next.json'))
    const { body } = await check()
    expect([body.found, body.soon, body.card?.changed]).toEqual(['changed', true, false])
    nothingAsked()
  })

  it('asks the host again within the minute once the copy has changed places and back: the last check found what waits no more', async () => {
    await keepFlow()
    await keepChanged()
    await ask(FLOW, 'update')
    await ask(FLOW, 'previous')
    serve(200, { ...json, etag: '"v8"' }, CHANGED)
    const { body } = await check()
    expect([body.found, body.soon, body.card?.name, body.card?.changed]).toEqual(['changed', undefined, 'Linked flow', true])
    expect(standIn.got).toHaveLength(1)
  })

  it('asks the host again within the minute where another copy is kept than the one that was checked', async () => {
    await keepFlow()
    serve(304)
    await check()
    await rm(fileOf('json'))
    serve(200, { ...json, etag: '"v8"' }, CHANGED)
    expect((await ask(FLOW)).status).toBe(201)
    standIn.reset()
    serve(304)
    const { body } = await check()
    expect([body.found, body.soon, body.card?.name]).toEqual(['same', undefined, 'Changed online'])
    expect(standIn.got).toHaveLength(1)
  })

  it("asks the host again within the minute where another diagram lies in the copy's place under the SHA-256 of the body that was checked", async () => {
    await keepFlow()
    serve(304)
    await check()
    await plantCopy(CAME_WITH_THE_FOLDER, sha256Of(DIAGRAM))
    serve(200, json, CAME_WITH_THE_FOLDER)
    const { body } = await check()
    expect([body.found, body.soon, body.card?.name]).toEqual(['same', undefined, 'Came with the folder'])
    expect(standIn.got).toHaveLength(2)
  })

  it('answers a check that went out with the card of the copy as it lies once the host has answered', async () => {
    await keepFlow()
    serveAfter(() => plantCopy(CAME_WITH_THE_FOLDER, 'b'.repeat(64)), 304)
    const { body } = await check()
    expect([body.found, body.card?.name, body.card?.fetchedHere]).toEqual(['same', 'Came with the folder', false])
  })

  it('says that no copy is kept where the copy was taken away while the host was asked', async () => {
    await keepFlow()
    serveAfter(() => rm(fileOf('json')), 304)
    const { status, body } = await check()
    expect([status, body]).toEqual([404, { error: 'No copy of this linked diagram is kept in the workspace.', code: 'no-copy' }])
  })

  it('says that no copy is kept, not that the copy is as it was, where the small file was taken away while the host sent a changed file', async () => {
    await keepFlow()
    serveAfter(() => rm(fileOf('meta.json')), 200, json, CHANGED)
    const { status, body } = await check()
    expect([status, body]).toEqual([404, { error: 'No copy of this linked diagram is kept in the workspace.', code: 'no-copy' }])
  })

  it('asks the host again within the minute where the copy was made of another body, also where it is written the same', async () => {
    await keepFlow()
    serve(304)
    await check()
    await rm(fileOf('json'))
    serve(200, json, COPY)
    expect((await ask(FLOW)).status).toBe(201)
    serve(304)
    expect((await check()).body.soon).toBeUndefined()
  })

  /** A check that ends in trouble of the server's own, and what mends it. */
  const OWN_TROUBLES: readonly (readonly [what: string, status: number, trouble: () => void, mend: () => Promise<void>])[] = [
    ['the changed file could not be laid', 507, () => serveWhatCannotBeLaid(), () => rm(fileOf('next.json'), { recursive: true })],
    ['something failed that nobody foresaw', 500, () => void (outside.fails = true), async () => void (outside.fails = false)],
    ['the copy was away when the host had answered', 404, () => serveAfter(() => rename(fileOf('json'), fileOf('away')), 304), () => rename(fileOf('away'), fileOf('json'))],
  ]

  it.each(OWN_TROUBLES)("remembers no check in which %s: the trouble was the server's own, and the next check asks the host", async (_what, status, trouble, mend) => {
    await keepFlow()
    trouble()
    expect((await check()).status).toBe(status)
    await mend()
    serve(304)
    const { body } = await check()
    expect([body.found, body.soon]).toEqual(['same', undefined])
  })

  it('remembers no check whose asker went away: the next check asks the host', async () => {
    await keepFlow()
    const closed = new Promise<void>((resolve) => standIn.answerWith((asked) => asked.socket.once('close', () => resolve())))
    const { answered, leave } = send(ownPage(), JSON.stringify({ address: FLOW, do: 'check' }))
    answered.catch(() => undefined)
    await expect.poll(() => standIn.got.length).toBe(1)
    leave()
    await closed
    await expect.poll(() => logged).toEqual(['Linked diagram: diagrams.example: check: whoever asked went away.'])
    serve(304)
    await expect.poll(async () => (await check()).body.found).toBe('same')
    expect(standIn.got).toHaveLength(2)
  })

  it('counts no check that is answered from the last one', async () => {
    await keepFlow()
    serve(304)
    await check()
    for (let nth = 1; nth <= 10; nth += 1) expect((await check()).body.soon, `check ${nth}`).toBe(true)
  })

  it('counts a check that goes out as a download: six requests to hosts a minute', async () => {
    await keepFlow()
    serveDiagram()
    for (let nth = 2; nth <= 5; nth += 1) expect((await ask()).status, `request ${nth}`).toBe(201)
    serve(304)
    expect((await check()).status).toBe(200)
    serveDiagram()
    standIn.reset()
    expect((await ask()).status).toBe(429)
    nothingAsked()
  })

  it('begins no check past the rate', async () => {
    await keepFlow()
    serveDiagram()
    for (let nth = 2; nth <= 6; nth += 1) expect((await ask()).status, `request ${nth}`).toBe(201)
    standIn.reset()
    expect((await check()).status).toBe(429)
    nothingAsked()
  })

  it('checks while no other request to a host is under way, and changes no place of that copy meanwhile', async () => {
    await keepFlow()
    const letGo = holdAnswer()
    const checking = check()
    await expect.poll(() => standIn.got.length).toBe(1)
    expect((await ask()).body.code).toBe('busy')
    for (const word of ['update', 'previous']) {
      const { status, body } = await ask(FLOW, word)
      expect([status, body], word).toEqual([409, { error: 'This address is being checked for changes right now. Try again when the check has ended.', code: 'busy' }])
    }
    letGo()
    expect((await checking).body.found).toBe('same')
    expect((await ask(FLOW, 'update')).body.code).toBe('no-next')
  })

  it('checks nothing where no copy is kept, and asks nobody', async () => {
    const { status, body } = await check()
    expect([status, body.code]).toEqual([404, 'no-copy'])
    nothingAsked()
  })

  it('checks nothing where a folder stands in the place of the previous copy, and asks nobody', async () => {
    await keepFlow()
    await mkdir(fileOf('previous.json'))
    const { status, body } = await check()
    expect([status, body]).toEqual([507, { error: 'The folder “.linked” of the workspace could not be written, so the address was not checked for changes. Your copy is as it was.', code: 'cannot-keep' }])
    nothingAsked()
  })

  it('says at a check that the changed file could not be kept where it cannot be laid once it has come: the copy is as it was', async () => {
    const kept = await keepFlow()
    serveWhatCannotBeLaid()
    const { status, body } = await check()
    expect([status, body]).toEqual([507, { error: 'The folder “.linked” of the workspace could not be written, so the changed file could not be kept. Your copy is as it was.', code: 'cannot-keep' }])
    expect((await ask(FLOW, 'open')).body).toEqual(kept.body)
  })

  it('checks nothing where 10 MB more would take the folder past 500 MB, and asks nobody', async () => {
    await keepFlow()
    await writeFile(path.join(folder, 'something else'), '')
    await truncate(path.join(folder, 'something else'), 490 * 1024 * 1024 + 1)
    const { status, body } = await check()
    expect([status, body.code]).toEqual([507, 'full'])
    expect(body.error).toContain('it is full')
    nothingAsked()
  })

  it('tells the host nothing of the version of a copy that this server did not download: what a small file from elsewhere says is not sent', async () => {
    await keepFlow()
    await smallSays({ etag: '"laid-there-since"' })
    await check()
    expect(standIn.got[0].headers).toEqual(FIVE)
  })

  it('takes a 304 for no change of no copy that this server did not download: nothing was named to the host', async () => {
    await keepFlow()
    await smallSays({ etag: '"laid-there-since"' })
    serve(304)
    const { status, body } = await check()
    expect([status, body.code, body.status]).toEqual([502, 'host-said', 304])
  })

  it.each([
    ["another diagram under the SHA-256 of the host's file", CAME_WITH_THE_FOLDER, sha256Of(DIAGRAM), 'changed'],
    ["the host's diagram under another SHA-256", COPY, 'a'.repeat(64), 'same'],
  ])('finds no change of a copy that this server did not download only where the host has the very diagram that is kept: %s', async (_what, text, sha256, found) => {
    await keepFlow()
    await plantCopy(text, sha256)
    serve(200, json, DIAGRAM)
    expect((await check()).body.found).toBe(found)
  })

  it('offers a body of other bytes to a copy that this server downloaded, also where it writes the same diagram: taking it renews what the host said', async () => {
    await keepFlow()
    serve(200, { ...json, etag: '"v8"' }, `${DIAGRAM}\n`)
    expect((await check()).body.found).toBe('changed')
  })

  it('takes a changed file away when the host has the body of the copy again', async () => {
    await keepFlow()
    await keepChanged()
    vi.setSystemTime(Date.now() + 61_000)
    serve(304)
    const again = await check()
    expect([again.body.found, again.body.card?.changed]).toEqual(['same', false])
    expect(await keptFiles()).toEqual([`${HASH}.json`, `${HASH}.meta.json`])
  })

  it('makes the changed file the copy at `update`, keeps the copy as the previous one, and asks nobody', async () => {
    await keepFlow()
    await keepChanged()
    const { status, body } = await ask(FLOW, 'update')
    const card = { name: 'Changed online', host: 'diagrams.example', fetched: new Date().toISOString(), bytes: Buffer.byteLength(CHANGED), fetchedHere: true, changed: false, previous: true }
    expect([status, body]).toEqual([200, { address: FLOW, host: 'diagrams.example', card, document: JSON.parse(CHANGED) }])
    expect(await keptFiles()).toEqual([`${HASH}.json`, `${HASH}.meta.json`, `${HASH}.previous.json`])
    expect(await readFile(fileOf('previous.json'), 'utf8')).toBe(COPY)
    nothingAsked()
    expect(logged).toEqual([])
  })

  it('names at the next check the body that is the copy since the update', async () => {
    await keepFlow()
    await keepChanged()
    await ask(FLOW, 'update')
    vi.setSystemTime(Date.now() + 61_000)
    serve(304)
    expect((await check()).body.found).toBe('same')
    expect(standIn.got[0].headers).toEqual({ ...FIVE, 'if-none-match': '"v8"' })
  })

  it('gives the previous copy back at `previous`, the newer one at the same word again, and asks nobody', async () => {
    const kept = await keepFlow()
    await keepChanged()
    await ask(FLOW, 'update')
    const back = await ask(FLOW, 'previous')
    expect([back.status, back.body]).toEqual([200, { ...kept.body, card: { ...kept.body.card, previous: true } }])
    const forth = await ask(FLOW, 'previous')
    expect([forth.status, (forth.body.document as { name: string }).name]).toEqual([200, 'Changed online'])
    nothingAsked()
  })

  it.each([
    ['update', 'no-next', 'No changed copy of this linked diagram waits to be taken. Check the address for changes first.'],
    ['previous', 'no-previous', 'No earlier copy of this linked diagram is kept.'],
  ])('answers `%s` with %s where no such file is kept, and with no-copy where no copy is', async (word, code, error) => {
    expect((await ask(FLOW, word)).body.code).toBe('no-copy')
    await keepFlow()
    const { status, body } = await ask(FLOW, word)
    expect([status, body]).toEqual([404, { error, code }])
    nothingAsked()
  })

  it.each([
    ['update', 'next', 'changed', 'no-next'],
    ['previous', 'previous', 'previous', 'no-previous'],
  ] as const)('answers `%s` as if no file lay there where one came with the folder: this server did not put it there', async (word, file, offered, code) => {
    await keepFlow()
    await plantBeside(file)
    expect((await ask(FLOW, 'open')).body.card?.[offered]).toBe(false)
    const { status, body, text } = await ask(FLOW, word)
    expect([status, body.code]).toEqual([404, code])
    expect(text).not.toContain('Came with the folder')
    expect(await readFile(fileOf('json'), 'utf8')).toBe(COPY)
    nothingAsked()
  })

  it('offers and takes the changed file that a check of its own lays where another came with the folder', async () => {
    await keepFlow()
    await plantBeside('next')
    await keepChanged()
    const { status, body } = await ask(FLOW, 'update')
    expect([status, body.card?.name, body.card?.fetchedHere]).toEqual([200, 'Changed online', true])
  })

  it('says at `update` that the changed file was not taken where the previous copy cannot be laid, and leaves the copy as it was', async () => {
    const kept = await keepFlow()
    await keepChanged()
    await mkdir(fileOf('previous.json'))
    const { status, body } = await ask(FLOW, 'update')
    expect([status, body]).toEqual([507, { error: 'The folder “.linked” of the workspace could not be written, so the changed file was not taken. Your copy is as it was.', code: 'cannot-keep' }])
    expect((await ask(FLOW, 'open')).body).toEqual({ ...kept.body, card: { ...kept.body.card, changed: true } })
  })

  it('says at `update` that not every file could be put back where a step failed and a file could not be moved back: nothing was removed', async () => {
    await keepFlow()
    await keepChanged()
    copies.notPutBack = true
    const { status, body } = await ask(FLOW, 'update')
    expect([status, body]).toEqual([
      507,
      {
        error:
          'The folder “.linked” of the workspace could not be written, and not every file could be put back where it was. Nothing was removed: your copy is in that folder, whole, but it may lie under another name. docs/running.md says how to bring it back.',
        code: 'not-put-back',
      },
    ])
  })

  it('asks the host again within the minute once an update could not put its files back: the last check found the files as they lay before', async () => {
    await keepFlow()
    await keepChanged()
    copies.notPutBack = true
    await ask(FLOW, 'update')
    serve(200, { ...json, etag: '"v8"' }, CHANGED)
    const { body } = await check()
    expect([body.found, body.soon]).toEqual(['changed', undefined])
    expect(standIn.got).toHaveLength(1)
  })

  it('says at `previous` that the earlier copy was not brought back where the two cannot change places', async () => {
    await keepFlow()
    copies.cannotSwap = true
    const { status, body } = await ask(FLOW, 'previous')
    expect([status, body]).toEqual([507, { error: 'The folder “.linked” of the workspace could not be written, so the earlier copy was not brought back. Your copy is as it was.', code: 'cannot-keep' }])
  })
})

describe('POST /api/linked asks nothing of any host', () => {
  it.each([['open'], ['check'], ['update'], ['previous']])('for the word `%s` from a program, as for a download', async (word) => {
    const { status, body } = await send({ Host: new URL(base).host, 'Content-Type': 'application/json' }, JSON.stringify({ address: FLOW, do: word })).answered
    expect([status, body.code]).toEqual([403, 'linked-needs-the-app'])
    nothingAsked()
  })

  it('for a request that names no page: a program is not the app', async () => {
    const { status, body } = await send({ Host: new URL(base).host, 'Content-Type': 'application/json' }, fetchOf(FLOW)).answered
    expect(status).toBe(403)
    expect(body.code).toBe('linked-needs-the-app')
    nothingAsked()
  })

  it.each([['http://localhost:9999'], ['http://127.0.0.1:1']])('for another page served on this computer (%s)', async (origin) => {
    const { status, body } = await send({ ...ownPage(), Origin: origin }, fetchOf(FLOW)).answered
    expect(status).toBe(403)
    expect(body.code).toBe('linked-needs-the-app')
    nothingAsked()
  })

  it('for a page of another site', async () => {
    for (const origin of ['https://example.com', 'null']) expect((await send({ ...ownPage(), Origin: origin }, fetchOf(FLOW)).answered).status, origin).toBe(403)
    const marked = await send({ ...ownPage(), 'Sec-Fetch-Site': 'cross-site' }, fetchOf(FLOW)).answered
    expect([marked.status, marked.body.code]).toEqual([403, 'linked-needs-the-app'])
    nothingAsked()
  })

  it("for a request addressed to another name than this computer's own", async () => {
    expect((await send({ ...ownPage(), Host: 'evil.example', Origin: 'http://evil.example' }, fetchOf(FLOW)).answered).status).toBe(403)
    nothingAsked()
  })

  it.each([['PUT'], ['DELETE']])('for a %s', async (method) => {
    const { status, allow, body } = await send(ownPage(), method === 'PUT' ? fetchOf(FLOW) : '', method).answered
    expect([status, allow, body.error]).toEqual([405, 'GET, POST', `${method} is not supported here. Use GET or POST.`])
    nothingAsked()
  })

  it('for a longer address', async () => {
    expect((await send(ownPage(), fetchOf(FLOW), 'POST', '/api/linked/open').answered).status).toBe(404)
    nothingAsked()
  })
})

describe('POST /api/linked forgets what is kept of an address when the page asks', () => {
  const forget = (address = FLOW): Promise<Answered> => ask(address, 'forget')
  const filesOf = (hash: string, names: string[]): string[] => names.filter((name) => name.startsWith(hash))
  /** The copy of FLOW is kept, and nothing is noted of how it came. */
  async function keepFlow(): Promise<void> {
    await ask(FLOW)
    standIn.reset()
    logged.length = 0
  }

  it('removes the files of that address and answers its address and host: no other address is touched, nobody is asked and no line is logged', async () => {
    const other = another()
    await ask(other)
    await keepFlow()
    const before = await keptFiles()
    const { status, body } = await forget()
    expect([status, body]).toEqual([200, { address: FLOW, host: 'diagrams.example' }])
    expect(filesOf(HASH, await keptFiles())).toEqual([])
    expect(await keptFiles()).toEqual(before.filter((name) => !name.startsWith(HASH)))
    expect((await ask(other, 'open')).status).toBe(200)
    expect((await ask(FLOW, 'open')).body.code).toBe('no-copy')
    nothingAsked()
    expect(logged).toEqual([])
  })

  it('says that no copy is kept where none is, and makes no folder', async () => {
    const { status, body } = await forget()
    expect([status, body]).toEqual([404, { error: 'No copy of this linked diagram is kept in the workspace.', code: 'no-copy' }])
    nothingAsked()
    expect(await readdir(path.dirname(folder))).not.toContain(LINKED_FOLDER)
  })

  it('forgets what the last check found: after a new download a check within the minute asks the host', async () => {
    // The host says the version of its file, so its 304 to a check is taken for no change.
    const serveVersion = (): void => standIn.answerWith((_asked, response) => response.writeHead(200, { 'content-type': 'application/json', etag: '"v7"' }).end(DIAGRAM))
    serveVersion()
    await ask(FLOW)
    standIn.answerWith((_asked, response) => response.writeHead(304).end())
    expect((await ask(FLOW, 'check')).body.found).toBe('same')
    expect((await forget()).status).toBe(200)
    serveVersion()
    expect((await ask(FLOW)).status).toBe(201)
    standIn.reset()
    standIn.answerWith((_asked, response) => response.writeHead(304).end())
    const again = await ask(FLOW, 'check')
    expect([again.body.found, again.body.soon]).toEqual(['same', undefined])
    expect(standIn.got).toHaveLength(1)
  })

  it('removes nothing while that very address is being asked of its host, and says to try again', async () => {
    await keepFlow()
    const before = await keptFiles()
    const letGo = holdAnswer()
    const checking = ask(FLOW, 'check')
    await expect.poll(() => standIn.got.length).toBe(1)
    const { status, body } = await forget()
    expect([status, body]).toEqual([409, { error: 'This address is being downloaded or checked right now. Try again when that has ended.', code: 'busy' }])
    expect(await keptFiles()).toEqual(before)
    letGo()
    expect((await checking).body.found).toBe('same')
  })

  it('waits for no request that is under way to another address, and is counted in no rate', async () => {
    await keepFlow()
    const letGo = holdAnswer()
    const downloading = ask()
    await expect.poll(() => standIn.got.length).toBe(1)
    expect((await forget()).status).toBe(200)
    letGo()
    expect((await downloading).status).toBe(201)
    for (let asked = 0; asked < 8; asked += 1) expect((await forget(another())).status).toBe(404)
    expect((await ask()).status).toBe(201)
  })

  it.each([
    ['from a page of another site', (): Promise<Answered> => send({ ...ownPage(), Origin: 'https://example.com' }, JSON.stringify({ address: FLOW, do: 'forget' })).answered, 403],
    ['with a third field', (): Promise<Answered> => send(ownPage(), JSON.stringify({ address: FLOW, do: 'forget', file: `${HASH}.json` })).answered, 400],
    ['with no address', (): Promise<Answered> => send(ownPage(), JSON.stringify({ do: 'forget' })).answered, 400],
    ['for the address in another spelling', (): Promise<Answered> => forget(FLOW.replace('https://diagrams.example', 'HTTPS://Diagrams.Example')), 422],
    ['sent by a GET, which lists', (): Promise<Answered> => send(ownPage(), '', 'GET').answered, 200],
    ['sent by a GET with the word after a question mark', (): Promise<Answered> => send(ownPage(), '', 'GET', `/api/linked?do=forget&address=${encodeURIComponent(FLOW)}`).answered, 200],
    ['from a program', (): Promise<Answered> => send(program(), JSON.stringify({ address: FLOW, do: 'forget' })).answered, 403],
  ])('removes nothing %s', async (_what, asked, refused) => {
    await keepFlow()
    const before = await keptFiles()
    expect((await asked()).status).toBe(refused)
    expect(await keptFiles()).toEqual(before)
    expect(before).toHaveLength(2)
  })

  it('says that not every file could be removed where a folder stands under one of the names: no copy is told of, and a fetch of the address downloads nothing', async () => {
    await keepFlow()
    await mkdir(path.join(folder, `${HASH}.previous.json`))
    const { status, body } = await forget()
    expect([status, body]).toEqual([507, { error: 'Not every file of this copy could be removed from the folder “.linked” of the workspace. Remove what is left there by hand.', code: 'not-removed' }])
    expect(filesOf(HASH, await keptFiles())).toEqual([`${HASH}.previous.json`])
    expect((await ask(FLOW, 'open')).body.code).toBe('no-copy')
    expect((await ask(FLOW)).body.code).toBe('cannot-keep')
    nothingAsked()
  })
})

describe('POST /api/linked lists the copies that the workspace keeps when the page asks', () => {
  const LIST = JSON.stringify({ do: 'list' })
  const list = (): Promise<Answered> => send(ownPage(), LIST).answered
  /** Every name of the folder with what lies under it weighs. */
  const asItLies = async (): Promise<Array<[string, number]>> => Promise.all((await readdir(folder)).sort().map(async (name) => [name, (await readFile(path.join(folder, name))).length] as [string, number]))

  it('answers of each copy its hash, its host, when it was downloaded, what its files weigh and that this server downloaded it: no address, no name, nobody asked, no line logged and the folder as it lay', async () => {
    await ask(FLOW)
    standIn.reset()
    logged.length = 0
    const before = await asItLies()
    const { status, body, text } = await list()
    const weight = before.filter(([name]) => name.startsWith(HASH)).reduce((sum, [, bytes]) => sum + bytes, 0)
    expect(status).toBe(200)
    expect(body).toEqual({ copies: [{ hash: HASH, host: 'diagrams.example', fetched: new Date().toISOString(), bytes: weight, fetchedHere: true }], more: false })
    expect(text).not.toMatch(/private-plans|token|Linked flow/)
    nothingAsked()
    expect(logged).toEqual([])
    expect(await asItLies()).toEqual(before)
  })

  it('answers an empty list where the workspace keeps none, and makes no folder', async () => {
    const { status, body } = await list()
    expect([status, body]).toEqual([200, { copies: [], more: false }])
    expect(await readdir(path.dirname(folder))).not.toContain(LINKED_FOLDER)
  })

  it('waits for no request that is under way to a host, and is counted in no rate', async () => {
    const letGo = holdAnswer()
    const downloading = ask()
    await expect.poll(() => standIn.got.length).toBe(1)
    for (let asked = 0; asked < 8; asked += 1) expect((await list()).status).toBe(200)
    letGo()
    expect((await downloading).status).toBe(201)
    expect((await ask()).status).toBe(201)
  })

  it.each([
    ['from a page of another site', (): Promise<Answered> => send({ ...ownPage(), Origin: 'https://example.com' }, LIST).answered, 403],
    ['under another host name', (): Promise<Answered> => send({ ...ownPage(), Host: 'elsewhere.example' }, LIST).answered, 403],
    ['from a program', (): Promise<Answered> => send(program(), LIST).answered, 403],
    ['sent as plain text', (): Promise<Answered> => send({ ...ownPage(), 'Content-Type': 'text/plain' }, LIST).answered, 415],
    ['with an address beside the word', (): Promise<Answered> => send(ownPage(), JSON.stringify({ address: FLOW, do: 'list' })).answered, 400],
    ['with a third field', (): Promise<Answered> => send(ownPage(), JSON.stringify({ do: 'list', all: true })).answered, 400],
  ])('lists nothing %s', async (_what, asked, refused) => {
    await ask(FLOW)
    const { status, body, text } = await asked()
    expect(status).toBe(refused)
    expect(body).not.toHaveProperty('copies')
    expect(text).not.toContain('diagrams.example')
  })
})

describe('GET /api/linked lists the copies that the workspace keeps for a program on this computer', () => {
  const read = (headers: Record<string, string> = program(), address = '/api/linked'): Promise<Answered> => send(headers, '', 'GET', address).answered
  /** Every name of the folder with what lies under it weighs. */
  const asItLies = async (): Promise<Array<[string, number]>> => Promise.all((await readdir(folder)).sort().map(async (name) => [name, (await readFile(path.join(folder, name))).length] as [string, number]))

  it('answers a program what the page is answered and the same as lines: no address, no name, nobody asked, no line logged and the folder as it lay', async () => {
    await ask(FLOW)
    standIn.reset()
    logged.length = 0
    const before = await asItLies()
    const page = await send(ownPage(), JSON.stringify({ do: 'list' })).answered
    const { status, body, text } = await read()
    expect(status).toBe(200)
    expect({ copies: body.copies, more: body.more }).toEqual(page.body)
    expect(body.text).toBe(copiesSaid({ copies: body.copies ?? [], more: false }))
    expect(body.text?.split('\n')[1]).toMatch(/^- "diagrams\.example", downloaded \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z, [\d.]+ (bytes|kB): this running server downloaded it\.$/)
    expect(Object.keys(body).sort()).toEqual(['copies', 'more', 'text'])
    expect(text).not.toMatch(/private-plans|token|Linked flow/)
    expect(text).not.toContain(path.dirname(folder))
    nothingAsked()
    expect(logged).toEqual([])
    expect(await asItLies()).toEqual(before)
  })

  it('answers the one line of an empty list where the workspace keeps none, and makes no folder', async () => {
    const { status, body } = await read()
    expect([status, body]).toEqual([200, { copies: [], more: false, text: copiesSaid({ copies: [], more: false }) }])
    expect(await readdir(path.dirname(folder))).not.toContain(LINKED_FOLDER)
  })

  it("answers the app's own page too, and reads nothing after a question mark", async () => {
    await ask(FLOW)
    expect((await read(ownPage())).body.copies).toHaveLength(1)
    expect((await read(program(), '/api/linked?linked=no&do=forget')).body.copies).toHaveLength(1)
    expect(await keptFiles()).toHaveLength(2)
  })

  it.each([
    ['a page of another site', { Origin: 'https://example.com' }],
    ['a page of another port of this computer', { Origin: 'http://127.0.0.1:1' }],
    ['a page that names no site of its own', { Origin: 'null' }],
    ['a page of another site that names itself by no Origin', { 'Sec-Fetch-Site': 'cross-site' }],
    ['a page of the same site and another origin', { 'Sec-Fetch-Site': 'same-site' }],
    ['a request that is addressed to another name and names no page', { Host: 'elsewhere.example' }],
  ])('lists nothing for %s, and does not look at the folder', async (_who, headers) => {
    await ask(FLOW)
    const { status, body, text } = await read({ ...program(), ...headers })
    expect(status).toBe(403)
    expect(body).not.toHaveProperty('copies')
    expect(body).not.toHaveProperty('text')
    expect(text).not.toContain('diagrams.example')
    expect(copies.listed).toBe(0)
  })

  it('says to another page of this computer that the list is not for it', async () => {
    const { body } = await read({ ...program(), Origin: 'http://127.0.0.1:1' })
    expect([body.code, body.error]).toEqual(['linked-needs-the-app', `The kept copies of linked diagrams are listed for a program on this computer and for the ${NAME.display} app this server serves, and for no other page.`])
  })

  it.each([
    ['a server that answers other computers too', false, '127.0.0.1'],
    ['a request that came from another computer', true, '192.0.2.7'],
  ])('lists nothing on %s, and does not look at the folder', async (_where, thisComputerOnly, remoteAddress) => {
    const answered: Array<[number, unknown]> = []
    const req = Object.assign(Readable.from([]), { method: 'GET', headers: { host: 'localhost:4317' }, socket: { remoteAddress } })
    await linkedRoute({
      req: req as unknown as IncomingMessage,
      res: new EventEmitter() as unknown as ServerResponse,
      parts: [],
      thisComputerOnly,
      dir: path.dirname(folder),
      send: (_to, status, body) => void answered.push([status, body]),
      fail: (status) => {
        throw new Error(`The route failed with ${status}.`)
      },
    })
    expect(answered).toEqual([[403, { code: 'linked-needs-this-computer', error: 'This server answers other computers too, or this request came from one: the kept copies of linked diagrams are listed only on the computer the server runs on.' }]])
    expect(copies.listed).toBe(0)
  })

  it('is no address with anything after it', async () => {
    expect((await read(program(), '/api/linked/list')).status).toBe(404)
    expect(copies.listed).toBe(0)
  })
})
