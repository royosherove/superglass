import { EventEmitter } from 'node:events'
import * as fs from 'node:fs'
import { request } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARCHIVE_SAYS } from '../../src/extend/packs/archive'
import { readPackAddresses } from '../../src/extend/packs/source'
import { COMMIT, repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { importsOf } from '../../src/testing/imports'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { AT_MOST } from '../linked'
import { startStandIn } from '../outsideStandIn'
import type { StandIn } from '../outsideStandIn'
import { PACKS_FOLDER } from '../packs'
import { lookAt } from './look'
import { packInstallRoute } from './planRoute'
import { HELLO, lay } from './testing/laid'
import { treeOf } from './testing/trees'

/**
 * `POST /api/pack-install`, end to end: a real server on a free port and a throwaway workspace, with a stand-in
 * for the internet in GitHub's place (../outsideStandIn.ts). No row here reaches a network. Each refusal of the
 * look itself is held with its sentence in ./lookAddress.test.ts, and the plan in ./write.test.ts.
 */

const outside = vi.hoisted(() => ({ parts: {}, handed: [] as unknown[][], fails: false }))
vi.mock('../outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../outside')>()
  return {
    ...real,
    getOutside: (...handed: Parameters<typeof real.getOutside>) => {
      if (outside.fails) throw new Error('the words of a failure nobody foresaw')
      outside.handed.push(handed)
      return real.getOutside(handed[0], handed[1], outside.parts, handed[3])
    },
  }
})

/** How often the folder of the packs was asked what an install would do there. */
const plans = vi.hoisted(() => ({ made: 0 }))
vi.mock('./write', async (importOriginal) => {
  const real = await importOriginal<typeof import('./write')>()
  return {
    ...real,
    planInstall: (...asked: Parameters<typeof real.planInstall>) => {
      plans.made += 1
      return real.planInstall(...asked)
    },
  }
})

const ROUTE = '/api/pack-install'
const HOST = 'codeload.github.com'
const UML = 'octo/shapes/uml@main'
const ZIP_PATH = '/octo/shapes/zip/main'
const ZIP = { 'content-type': 'application/zip' }
const HOUR = 60 * 60 * 1000
const BROWSER_SAFE = { 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' }

let root: string
let workspace: string
let packs: string
let home: string
let temporary: string
let server: RunningServer
let base: string
let standIn: StandIn
const logged: string[] = []

beforeAll(async () => {
  // The route counts its looks by the clock: each row begins two hours after the one before it.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation((...said: unknown[]) => void logged.push(said.join(' ')))
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-plan-'))
  const [appDir, ...own] = ['app', 'workspace', 'home', 'temporary'].map((name) => path.join(root, name))
  for (const folder of [appDir, ...own]) fs.mkdirSync(folder)
  ;[workspace, home, temporary] = own
  packs = path.join(workspace, PACKS_FOLDER)
  vi.stubEnv('HOME', home)
  vi.stubEnv('TMPDIR', temporary)
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  server = await startServer({ dir: workspace, port: 0, appDir })
  base = server.url
  standIn = await startStandIn()
})

beforeEach(async () => {
  vi.setSystemTime(Date.now() + 2 * HOUR)
  fs.rmSync(packs, { recursive: true, force: true })
  fs.mkdirSync(packs)
  standIn.reset()
  outside.parts = standIn.parts
  outside.handed.length = 0
  outside.fails = false
  plans.made = 0
  logged.length = 0
  await serveRepository({ uml: treeOf(HELLO) })
})

afterAll(async () => {
  await server.close()
  await standIn.close()
  vi.unstubAllEnvs()
  fs.rmSync(root, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function serve(status: number, headers: Record<string, string>, body: string | Buffer = ''): void {
  standIn.answerWith((_asked, response) => {
    response.writeHead(status, headers)
    response.end(body)
  })
}

const zipOf = async (holds: Held, commit?: string): Promise<Buffer> => Buffer.from(await (await repositoryZip(holds, commit)).arrayBuffer())

/** GitHub answers with the zip of a repository that holds this. */
async function serveRepository(holds: Held, commit?: string): Promise<void> {
  serve(200, ZIP, await zipOf(holds, commit))
}

interface Answered {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: Record<string, unknown>
  /** The answer as it was written, to look for a word in. */
  text: string
}

/** A request with exactly these headers, as a browser sends it. */
function send(headers: Record<string, string>, body: string | Buffer = '', method = 'POST', address = ROUTE): { answered: Promise<Answered>; leave: () => void } {
  const { hostname, port } = new URL(base)
  let leave: () => void = () => undefined
  const answered = new Promise<Answered>((resolve, reject) => {
    const sent = request({ hostname, port, path: address, method, headers, agent: false }, (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        text += chunk
      })
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: JSON.parse(text), text }))
    })
    leave = () => sent.destroy()
    sent.on('error', reject)
    sent.end(body)
  })
  return { answered, leave }
}

/** What the app's own page sends: the page was served from the very address the request goes to. */
const ownPage = (): Record<string, string> => ({ Host: new URL(base).host, Origin: base, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' })
const asking = (address: string): string => JSON.stringify({ address })
/** The page asks what an install by this address would do. */
const ask = (address = UML): Promise<Answered> => send(ownPage(), asking(address)).answered

/** What every request of a row was: each name looked up, how many were dialled, and the path of each that arrived. */
const requests = (): unknown => ({ lookedUp: standIn.lookedUp, dialled: standIn.dialled.length, got: standIn.got.map((got) => got.path) })
const ONE_REQUEST = { lookedUp: [HOST], dialled: 1, got: [ZIP_PATH] }
const NO_REQUEST = { lookedUp: [], dialled: 0, got: [] }
/** Nothing went out, and the folder of the packs was not asked about either. */
const nothingLookedAt = (): void => expect([requests(), outside.handed, plans.made, logged]).toEqual([NO_REQUEST, [], 0, []])

/** Every name under a folder, with the bytes of each file. */
function holds(folder: string): string[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => {
    const at = path.join(folder, name)
    return fs.lstatSync(at).isDirectory() ? `${name}/` : `${name} ${fs.readFileSync(at).toString('base64')}`
  })
}

/** The stand-in holds its answer to the next request until the row lets it go, and says whether that request was ended from the server's side. */
function holdAnswer(): { letGo: () => void; ended: () => boolean } {
  let held: ServerResponse | undefined
  let ended = false
  const zip = zipOf({ uml: treeOf(HELLO) })
  standIn.answerWith((asked, response) => {
    held = response
    asked.socket.once('close', () => {
      ended = true
    })
  })
  return { letGo: () => void zip.then((bytes) => held?.writeHead(200, ZIP).end(bytes)), ended: () => ended }
}

interface Routed {
  answered: [number, unknown][]
  headers: Record<string, string>
  done: Promise<void>
}

/** The route as the server calls it, with a request and a response of the row's own making: every status it answers. */
function routed(handed: { thisComputerOnly?: boolean; dir?: string; res?: EventEmitter } = {}): Routed {
  const page = { host: 'localhost:4317', origin: 'http://localhost:4317', 'content-type': 'application/json' }
  const req = Object.assign(Readable.from([Buffer.from(asking(UML))]), { method: 'POST', headers: page, socket: { remoteAddress: '127.0.0.1' } })
  const answered: [number, unknown][] = []
  const headers: Record<string, string> = {}
  const res = Object.assign(handed.res ?? new EventEmitter(), { setHeader: (name: string, value: string) => void (headers[name.toLowerCase()] = value) })
  const done = packInstallRoute({
    req: req as unknown as IncomingMessage,
    res: res as unknown as ServerResponse,
    parts: [],
    thisComputerOnly: handed.thisComputerOnly ?? true,
    dir: handed.dir ?? workspace,
    send: (_to, status, body) => void answered.push([status, body]),
    fail: (status) => {
      throw new Error(`The route failed with ${status}.`)
    },
  })
  return { answered, headers, done }
}

describe('POST /api/pack-install asks first who asks', () => {
  const NEEDS_THE_APP = 'A pack on GitHub is looked at for the Superglass app this server serves, and for nothing else: a request must say that it comes from that page.'
  const json = { 'Content-Type': 'application/json' }

  it.each<[string, () => Record<string, string>]>([
    ['a request that names no page, as the command line, the MCP server and a script send theirs', () => ({ Accept: 'application/json', ...json })],
    ['a page of another local port', () => ({ ...ownPage(), Origin: 'http://127.0.0.1:1' })],
    ['a page of another site, as the browser says it', () => ({ ...ownPage(), 'Sec-Fetch-Site': 'cross-site' })],
  ])('refuses %s before anything is read', async (_, headers) => {
    const { status, body, headers: carried } = await send(headers(), asking(UML)).answered
    expect([status, body]).toEqual([403, { error: NEEDS_THE_APP, code: 'pack-install-needs-the-app' }])
    expect(carried).toMatchObject(BROWSER_SAFE)
    nothingLookedAt()
  })

  it('refuses every request on a server that other computers can reach', async () => {
    const { answered, headers, done } = routed({ thisComputerOnly: false })
    await done
    const error = 'This server answers other computers too, or this request came from one: a pack on GitHub is looked at only on the computer the server runs on, for the app it serves there.'
    expect(answered).toEqual([[403, { error, code: 'pack-install-needs-this-computer' }]])
    expect(headers).toEqual(BROWSER_SAFE)
    nothingLookedAt()
  })

  it('refuses a page of another site whatever else is wrong with its request', async () => {
    const { status } = await send({ ...ownPage(), Origin: 'https://elsewhere.example' }, '', 'GET', `${ROUTE}/more`).answered
    expect(status).toBe(403)
  })
})

describe('POST /api/pack-install reads the request before anything else', () => {
  it('takes POST alone', async () => {
    const { status, body, headers } = await send(ownPage(), '', 'GET').answered
    expect([status, body.error, headers.allow]).toEqual([405, 'GET is not supported here. Use POST.', 'POST'])
    expect(headers).toMatchObject(BROWSER_SAFE)
    nothingLookedAt()
  })

  it('has no address under its own', async () => {
    const { status, body } = await send(ownPage(), asking(UML), 'POST', `${ROUTE}/uml`).answered
    expect([status, body.error]).toEqual([404, 'There is no POST /api/pack-install/uml. See docs/api.md for the endpoints.'])
    nothingLookedAt()
  })

  it('takes a body that says it is JSON, of 8 KB at the most', async () => {
    const plain = await send({ ...ownPage(), 'Content-Type': 'text/plain' }, asking(UML)).answered
    expect([plain.status, plain.body]).toEqual([415, { error: 'A request for a pack on GitHub is sent as JSON, with Content-Type: application/json.', code: 'needs-json' }])
    const large = await send(ownPage(), asking('a'.repeat(8 * 1024))).answered
    expect([large.status, large.body]).toEqual([413, { error: 'The request is larger than a request for a pack on GitHub can be (8 KB).', code: 'request-too-large' }])
    nothingLookedAt()
  })

  it.each([
    ['no JSON', '{"address": "octo/shapes/uml@main"'],
    ['a list', JSON.stringify([UML])],
    ['a number', '7'],
    ['an address that is no text', JSON.stringify({ address: 7 })],
    ['a second field', JSON.stringify({ address: UML, replace: true })],
    ['no address', '{}'],
  ])('says what to send where the body is %s', async (_, body) => {
    const answer = await send(ownPage(), body).answered
    expect([answer.status, answer.body]).toEqual([400, { error: 'Send { "address": "owner/repo/folder" } and nothing else.', code: 'bad-request' }])
    nothingLookedAt()
  })
})

describe('POST /api/pack-install reads the address as the command does', () => {
  it.each([
    ['a path of this computer', './packs/uml'],
    ['an address of another host', 'https://gitlab.com/octo/shapes/tree/main/uml'],
    // The sign between the password and the host is joined in, so that no line here reads as a mail address.
    ['an address with a name and a password', ['https://octo:secret', 'github.com/octo/shapes/tree/main/uml'].join('@')],
    ['a branch after /tree/ and after @', 'https://github.com/octo/shapes/tree/main/uml@v2'],
    ['a text of 301 characters', `octo/shapes/${'u'.repeat(289)}`],
  ])("refuses %s with the reader's own word and sentence, and asks nothing", async (_, typed) => {
    const read = readPackAddresses([typed])
    if (!('refused' in read)) throw new Error('the reader takes this address')
    const { status, body } = await ask(typed)
    expect([status, body]).toEqual([422, { error: read.said, code: 'refused-address', rule: read.refused }])
    nothingLookedAt()
  })

  it('answers of a long text no more than the reader shows of it', async () => {
    const typed = `octo/shapes/${'u'.repeat(289)}`
    const { text } = await ask(typed)
    expect(text).not.toContain('u'.repeat(200))
  })

  it('refuses an address that names a repository and no folder with the sentence of the command', async () => {
    const { status, body } = await ask('octo/shapes@main')
    const error = "This address names a repository and no folder in it. Add the pack's folder: octo/shapes/<folder>@main, or paste the address that GitHub shows for the folder."
    expect([status, body]).toEqual([422, { error, code: 'no-folder' }])
    nothingLookedAt()
  })

  it('says before GitHub is asked that the packs of the workspace are no folder of their own', async () => {
    const dir = path.join(root, 'no-folder-of-its-own')
    lay(dir, { [PACKS_FOLDER]: 'a file where the folder should be' })
    const { answered, done } = routed({ dir })
    await done
    expect(answered).toEqual([[409, { error: '"packs" in the workspace is a link or a file, not a real folder, so nothing is installed there.', code: 'no-plan' }]])
    expect([requests(), outside.handed, logged]).toEqual([NO_REQUEST, [], []])
  })
})

describe('POST /api/pack-install looks through the one way out, once', () => {
  it('asks the host of the zip once and hands the way out what the reader wrote', async () => {
    const { status } = await ask()
    expect(status).toBe(200)
    expect(requests()).toEqual(ONE_REQUEST)
    expect(outside.handed.map(([target, , parts, wanted]) => [target, parts, wanted])).toEqual([[{ address: `https://${HOST}${ZIP_PATH}`, host: HOST }, undefined, 'zip']])
  })

  const PAGE = '<!doctype html><title>see-this-body</title>'

  it('hands a refusal of the way out on with its word and its sentence, and of what the host sent the digits of the status alone', async () => {
    serve(503, { 'content-type': 'text/html', 'x-said': 'elsewhere' }, PAGE)
    const { status, body, text } = await ask()
    expect([status, body]).toEqual([502, { error: 'GitHub answered with status 503 and no zip file. Try again later.', code: 'host-said' }])
    for (const sent of ['see-this-body', 'elsewhere', 'html']) expect(text).not.toContain(sent)
    expect(requests()).toEqual(ONE_REQUEST)
  })

  it('hands a refusal of the zip reader on with its word and its sentence', async () => {
    serve(200, ZIP, PAGE)
    const { status, body, text } = await ask()
    expect([status, body]).toEqual([502, { error: ARCHIVE_SAYS['not-a-zip'], code: 'not-a-zip' }])
    expect(text).not.toContain('see-this-body')
    expect(requests()).toEqual(ONE_REQUEST)
  })

  it('says with the sentence of the look that the folder is not in the repository', async () => {
    const { status, body } = await ask('octo/shapes/bpmn@main')
    const error = 'The repository octo/shapes has no folder "bpmn" at main. Check the folder\'s name on GitHub. Where the name of a branch has a slash in it, write owner/repo/folder@branch.'
    expect([status, body]).toEqual([502, { error, code: 'missing' }])
    expect(requests()).toEqual(ONE_REQUEST)
  })

  it('says of another commit than the one named the digits of both and nothing else', async () => {
    const named = 'f'.repeat(40)
    const { status, body } = await ask(`octo/shapes/uml@${named}`)
    expect([status, body]).toEqual([502, { error: `GitHub sent the commit ${COMMIT}, not the commit ${named} that the address names, so nothing was installed.`, code: 'other-commit' }])
    expect(standIn.got).toHaveLength(1)
  })
})

describe('POST /api/pack-install answers the plan of the command', () => {
  const card = (): Record<string, unknown> => {
    const look = lookAt(HELLO)
    if ('refused' in look) throw new Error('the example pack is not there')
    return { ...look.packs[0].card, id: 'uml' }
  }
  const planOf = (does: Record<string, unknown>): Record<string, unknown> => ({ from: 'github.com/octo/shapes@main', folder: 'uml', commit: COMMIT, into: packs, said: [], notLookedAt: 0, packs: [{ ...card(), ...does }] })

  it('says of a pack that is new that it would be installed, with its card, where it comes from and where it would go', async () => {
    const { status, body, headers } = await ask()
    expect([status, body]).toEqual([200, planOf({ does: 'install' })])
    expect(headers).toMatchObject(BROWSER_SAFE)
    expect(Object.keys(body)).toEqual(['from', 'folder', 'commit', 'into', 'said', 'notLookedAt', 'packs'])
  })

  it('holds no path of a file of a pack, no byte of a picture and of a shape only the id and the name of a sample', async () => {
    const { text } = await ask()
    for (const kept of ['.svg', '.json', '<svg', 'viewBox', '"concept"']) expect(text).not.toContain(kept)
  })

  it('says of a pack that stands as it is that nothing would change', async () => {
    lay(path.join(packs, 'uml'), treeOf(HELLO))
    expect((await ask()).body).toEqual(planOf({ does: 'same' }))
  })

  it('says of a pack of the same name with other files which pack it would replace', async () => {
    lay(path.join(packs, 'uml'), { ...treeOf(HELLO), 'superglass-pack.json': String(treeOf(HELLO)['superglass-pack.json']).replace('Hello pack', 'Hello before') })
    expect((await ask()).body).toEqual(planOf({ does: 'replace', replaces: 'uml' }))
  })

  it('leaves a pack out that the look refuses, and says its fault as why', async () => {
    await serveRepository({ uml: { 'superglass-pack.json': String(treeOf(HELLO)['superglass-pack.json']) } })
    const { status, body } = await ask()
    const [pack] = body.packs as { id: string; faults: string[]; does: string; why: string }[]
    expect(status).toBe(200)
    expect(pack.faults.length).toBeGreaterThan(0)
    expect([pack.id, pack.does, pack.why]).toEqual(['uml', 'left-out', pack.faults.join(' ')])
  })

  it('says with the sentence of the plan that the packs of the workspace became a file while GitHub was asked', async () => {
    const zip = await zipOf({ uml: treeOf(HELLO) })
    standIn.answerWith((_asked, response) => {
      fs.rmSync(packs, { recursive: true })
      fs.writeFileSync(packs, 'a file where the folder was')
      response.writeHead(200, ZIP).end(zip)
    })
    const { status, body } = await ask()
    fs.rmSync(packs)
    expect([status, body]).toEqual([409, { error: '"packs" in the workspace is a link or a file, not a real folder, so nothing is installed there.', code: 'no-plan' }])
  })
})

describe('POST /api/pack-install writes nothing and keeps to its own limits', () => {
  it('leaves the workspace, the home and the temporary folder as they were: after a plan, a refusal and an asker who left', async () => {
    lay(path.join(packs, 'stands'), treeOf(HELLO))
    const held = [workspace, home, temporary].map(holds)
    expect((await ask()).status).toBe(200)
    expect((await ask('octo/shapes/bpmn@main')).status).toBe(502)
    const { letGo, ended } = holdAnswer()
    const leaving = send(ownPage(), asking(UML))
    leaving.answered.catch(() => undefined)
    await expect.poll(() => standIn.got.length).toBe(3)
    leaving.leave()
    await expect.poll(ended).toBe(true)
    letGo()
    expect([workspace, home, temporary].map(holds)).toEqual(held)
  })

  it('answers nobody who left while GitHub was asked, ends the request to GitHub, and is free for the next', async () => {
    const { ended } = holdAnswer()
    const leaving = send(ownPage(), asking(UML))
    leaving.answered.catch(() => undefined)
    await expect.poll(() => standIn.got.length).toBe(1)
    leaving.leave()
    await expect.poll(ended).toBe(true)
    await expect.poll(() => logged).toEqual([`Pack install: ${HOST}: whoever asked went away.`])
    await serveRepository({ uml: treeOf(HELLO) })
    expect((await ask()).status).toBe(200)
  })

  it('sends no answer after an asker who left while GitHub was asked', async () => {
    holdAnswer()
    const res = Object.assign(new EventEmitter(), { destroyed: false })
    const { answered, done } = routed({ res })
    await expect.poll(() => standIn.got.length).toBe(1)
    res.emit('close')
    await done
    expect(answered).toEqual([])
  })

  it('begins nothing for an asker who had gone before the look began: no request, no line of the log, no look counted', async () => {
    const { answered, done } = routed({ res: Object.assign(new EventEmitter(), { destroyed: true }) })
    await done
    expect(answered).toEqual([])
    expect([requests(), logged]).toEqual([NO_REQUEST, []])
  })

  it('looks at one address at a time in the whole server: a second request is told so and asks nothing', async () => {
    const { letGo } = holdAnswer()
    const first = send(ownPage(), asking(UML))
    await expect.poll(() => standIn.got.length).toBe(1)
    const second = await ask()
    expect([second.status, second.body]).toEqual([409, { error: 'Another pack on GitHub is being looked at. Try again when that has ended.', code: 'busy' }])
    expect(standIn.got).toHaveLength(1)
    letGo()
    expect((await first.answered).status).toBe(200)
    await serveRepository({ uml: treeOf(HELLO) })
    expect((await ask()).status).toBe(200)
  })

  it('begins as many looks a minute and an hour as a server downloads linked diagrams, and counts only a look that went out', async () => {
    const [minute, hour] = AT_MOST
    for (let refused = 0; refused < minute.most + 2; refused += 1) expect((await ask('octo/shapes')).status).toBe(422)
    for (let look = 0; look < minute.most; look += 1) expect((await ask()).status).toBe(200)
    const seventh = await ask()
    expect([seventh.status, seventh.body]).toEqual([429, { error: `This server looks at ${minute.most} packs on GitHub a minute at the most. Try again in a minute.`, code: 'too-many' }])
    expect(standIn.got).toHaveLength(minute.most)

    // The rest of the hour's looks: a minute later, each a sixth of a minute and a second after the one before it.
    vi.setSystemTime(Date.now() + minute.within)
    for (let look = minute.most; look < hour.most; look += 1) {
      vi.setSystemTime(Date.now() + minute.within / minute.most + 1000)
      expect((await ask()).status).toBe(200)
    }
    vi.setSystemTime(Date.now() + minute.within)
    const next = await ask()
    expect([next.status, next.body]).toEqual([429, { error: `This server looks at ${hour.most} packs on GitHub an hour at the most. Try again later.`, code: 'too-many' }])
    expect(standIn.got).toHaveLength(hour.most)
    vi.setSystemTime(Date.now() + hour.within)
    expect((await ask()).status).toBe(200)
  })

  it('answers a failure nobody foresaw with no word of it, and is free for the next one', async () => {
    outside.fails = true
    const { status, body, text } = await ask()
    expect([status, body]).toEqual([500, { error: 'Something went wrong on the server.', code: 'failed' }])
    expect(text).not.toContain('nobody foresaw')
    expect(logged).toEqual([`Pack install: ${HOST}: failed unexpectedly (Error).`])
    outside.fails = false
    expect((await ask()).status).toBe(200)
  })

  it('logs one line for a look that went out: the host and what came of it, never the address, a pack or a word of its card', async () => {
    await ask()
    await ask('octo/shapes/bpmn@main')
    expect(logged).toEqual([`Pack install: ${HOST}: a plan for 1 pack.`, `Pack install: ${HOST}: missing.`])
  })
})

describe('the file of POST /api/pack-install', () => {
  const FILE = 'server/packInstall/planRoute.ts'
  const SOURCES = /\.(ts|tsx|mjs)$/
  const sourcesOf = (folder: string): string[] =>
    (fs.readdirSync(path.resolve(__dirname, '../..', folder), { recursive: true }) as string[]).filter((name) => SOURCES.test(name) && !name.includes('.test.')).map((name) => path.join(folder, name))

  it('has no way out of its own, starts no program and writes no file: of Node it imports the joining of paths alone', () => {
    const imports = importsOf(FILE)
    expect(imports.filter(({ from }) => from.startsWith('node:') || !from.startsWith('.')).map(({ from }) => from)).toEqual(['node:path'])
    expect(imports.filter(({ from }) => /\/outside$/.test(from))).toEqual([])
    const taken = imports.map(({ takes }) => takes).join(' ')
    for (const name of ['getOutside', 'writePack', 'startInstall', 'removePack']) expect(taken).not.toContain(name)
    expect(fs.readFileSync(path.resolve(__dirname, '../..', FILE), 'utf8')).not.toMatch(/\bfetch\(/)
  })

  it('is named by no source of the command line and of the MCP server: no command and no tool of an agent asks the route', () => {
    const sources = [...sourcesOf('cli'), ...sourcesOf('mcp')]
    expect(sources.length).toBeGreaterThan(50)
    expect(sources.filter((file) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8').includes('pack-install'))).toEqual([])
  })
})
