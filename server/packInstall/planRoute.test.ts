import { EventEmitter } from 'node:events'
import * as fs from 'node:fs'
import { request } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARCHIVE_SAYS } from '../../src/extend/packs/archive'
import { CARD_SAYS } from '../../src/extend/packs/card'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import { SAMPLE_LIMITS } from '../../src/extend/packs/sampleFiles'
import { readPackAddresses } from '../../src/extend/packs/source'
import { fileEndWritten } from '../../src/model/fileEnds'
import { COMMIT, repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { NAME } from '../../src/name.mjs'
import { importsOf } from '../../src/testing/imports'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { AT_MOST } from '../linked'
import { startStandIn } from '../outsideStandIn'
import type { StandIn } from '../outsideStandIn'
import { PACKS_FOLDER } from '../packs'
import { cutShort } from '../testing/cutShort'
import { lookAt } from './look'
import { packInstallRoute } from './planRoute'
import { HELLO, SVG, lay, smallFile } from './testing/laid'
import { holdsWritten, treeOf, withoutPage } from './testing/trees'

/**
 * `POST /api/pack-install`, end to end: a real server on a free port and a throwaway workspace, with a stand-in
 * for the internet in GitHub's place (../outsideStandIn.ts). No row here reaches a network. Each refusal of the
 * look itself is held with its sentence in ./lookAddress.test.ts, the plan and the writer in ./write.test.ts
 * and ./writeZip.test.ts, and what is kept for a word in ./installShown.test.ts.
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
/** The writer as a row wants it: how many packs it began, a promise that it waits for, the pack at which it stops with its sentence, and whether it throws. */
const writer = vi.hoisted(() => ({ began: 0, held: null as Promise<void> | null, stopsAt: null as string | null, said: 'This pack could not be written.', fails: false }))
vi.mock('./write', async (importOriginal) => {
  const real = await importOriginal<typeof import('./write')>()
  return {
    ...real,
    planInstall: (...asked: Parameters<typeof real.planInstall>) => {
      plans.made += 1
      return real.planInstall(...asked)
    },
    writePack: async (...handed: Parameters<typeof real.writePack>) => {
      writer.began += 1
      await writer.held
      if (writer.fails) throw new Error('the words of a failure nobody foresaw')
      return handed[1].row.id === writer.stopsAt ? { ok: false, said: writer.said } : real.writePack(...handed)
    },
  }
})

const ROUTE = '/api/pack-install'
const HOST = 'codeload.github.com'
const UML = 'octo/shapes/uml@main'
const ZIP_PATH = '/octo/shapes/zip/main'
const ZIP = { 'content-type': 'application/zip' }
const HOUR = 60 * 60 * 1000
const WHAT_TO_SEND = 'Send { "address": "owner/repo/folder" } and nothing else to see what an install would do. To install, send { "word", "write": [{ "id", "does" }] } and nothing else: the word of that answer and 1 to 12 of its packs, each once, with "does" as the answer said it, install or replace. A pack of the answer that has "extensionsToAdd" may also say "extensions": true: those views and rules are then added too. One that is installed already, "same", is named only with that.'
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
  Object.assign(writer, { began: 0, held: null, stopsAt: null, fails: false })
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

/** The name of the host is never answered, until the row lets every lookup that it hung end. The bounds are handed to the way out. */
function hangLookups(bounds: { atMostMs?: number; leftBehindMs?: number }): { begun: () => number; end: () => void } {
  const ends: (() => void)[] = []
  outside.parts = { ...standIn.parts, ...bounds, resolve: () => new Promise<string[]>((give) => void ends.push(() => give([]))) }
  return { begun: () => ends.length, end: () => ends.forEach((end) => end()) }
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
    label: 'api',
    extensions: { shelf: server.extensions, tell: () => undefined },
    send: (_to, status, body) => void answered.push([status, body]),
    fail: (status) => {
      throw new Error(`The route failed with ${status}.`)
    },
  })
  return { answered, headers, done }
}

const SETS = 'octo/shapes/sets@main'
const AT_COMMIT = `/octo/shapes/zip/${COMMIT}`
const TREE = treeOf(HELLO)
const HELLO_SHAPES = TREE.shapes as Held
/** The example pack under another name of its own: an install of the example would replace it. */
const BEFORE = { ...TREE, 'superglass-pack.json': String(TREE['superglass-pack.json']).replace('Hello pack', 'Hello before') }
/** A folder of a repository that holds three packs. */
const THREE = { sets: { a: TREE, b: TREE, c: TREE } }
const NOT_SHOWN = { error: 'This server holds no answer for that word: it was used, is older than 10 minutes, or was never given. Nothing was installed. Look at the address again.', code: 'not-shown' }
const NOT_AS_SHOWN = { error: 'What an install would do here has changed since it was shown, so nothing was installed. Look at the address again.', code: 'not-as-shown' }

interface Tick {
  id: string
  does: string
}

/** A plan as the page keeps it for an install: its word, and each pack that it says an install would write. */
async function shown(address = UML): Promise<{ word: string; ticks: Tick[] }> {
  const { body } = await ask(address)
  const ticks = (body.packs as Tick[]).filter(({ does }) => does === 'install' || does === 'replace').map(({ id, does }) => ({ id, does }))
  return { word: String(body.word), ticks }
}

const installing = (word: string, ticks: readonly Tick[]): string => JSON.stringify({ word, write: ticks })
/** The page asks for the install of these packs of the plan that the word names. */
const write = (word: string, ticks: readonly Tick[]): Promise<Answered> => send(ownPage(), installing(word, ticks)).answered

/** Where the packs of an answer come from and go, as the plan of that address answered it. */
const where = (folder = 'uml'): Record<string, unknown> => ({ from: 'github.com/octo/shapes@main', folder, commit: COMMIT, into: packs })
/** The packs that stand in the workspace. */
const standing = (): string[] => fs.readdirSync(packs).filter((name) => !name.startsWith('.')).sort()
/** A new place outside the workspace to move a folder to. */
const aside = (): string => fs.mkdtempSync(path.join(root, 'aside-')) + path.sep + 'moved'

/** The writer waits before each pack until the row lets it go. */
function holdWriter(): () => void {
  let letGo: () => void = () => undefined
  writer.held = new Promise<void>((give) => {
    letGo = give
  })
  return letGo
}

/** Holds that the workspace, the home and the temporary folder hold after these asks the names and the bytes that they held before. */
async function writesNothing(asks: () => Promise<void>): Promise<void> {
  const held = [workspace, home, temporary].map(holds)
  await asks()
  expect([workspace, home, temporary].map(holds)).toEqual(held)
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
    expect([answer.status, answer.body]).toEqual([400, { error: WHAT_TO_SEND, code: 'bad-request' }])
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

  it('answers of an address that names a repository and no folder the packs of the whole repository, by name, with the empty text as its folder, and writes nothing', async () => {
    await serveRepository({ 'README.md': 'a page', docs: { 'a.txt': 'a page' }, uml: TREE, cloud: TREE, packs: { bpmn: TREE } })
    await writesNothing(async () => {
      const { status, body } = await ask('octo/shapes@main')
      expect([status, Object.keys(body)]).toEqual([200, ['from', 'folder', 'commit', 'into', 'said', 'notLookedAt', 'packs', 'word']])
      expect(body).toMatchObject({ ...where(''), said: [], notLookedAt: 0 })
      // A pack under an id that a pack of the app has is left out here, as for a folder.
      expect((body.packs as Tick[]).map(({ id, does }) => [id, does])).toEqual([['bpmn', 'install'], ['cloud', 'left-out'], ['uml', 'install']])
    })
    expect(requests()).toEqual(ONE_REQUEST)
  })

  it('installs of a whole repository only what was shown and ticked, from the zip of the commit that was shown, and keeps that no folder was named', async () => {
    await serveRepository({ uml: TREE, er: TREE, packs: { bpmn: TREE } })
    const { word, ticks } = await shown('octo/shapes@main')
    expect(ticks.map(({ id }) => id)).toEqual(['bpmn', 'er', 'uml'])
    const { status, body } = await write(word, [ticks[2], ticks[0]])
    expect([status, body]).toEqual([200, { ...where(''), installed: ['bpmn', 'uml'], replaced: [], notInstalled: [], originNotKept: [] }])
    expect([standing(), standIn.got.map((got) => got.path)]).toEqual([['bpmn', 'uml'], [ZIP_PATH, AT_COMMIT]])
    expect(JSON.parse(fs.readFileSync(path.join(packs, '.origin', 'uml.json'), 'utf8'))).toMatchObject({ owner: 'octo', repo: 'shapes', folder: '', commit: COMMIT })
  })

  it('writes nothing where the repository of the second zip is one pack, or no longer holds a pack that was ticked', async () => {
    await serveRepository({ uml: TREE, er: TREE })
    for (const second of [{ ...TREE, uml: TREE, er: TREE }, { er: TREE }]) {
      const { word, ticks } = await shown('octo/shapes@main')
      await serveRepository(second)
      await writesNothing(async () => expect(await write(word, ticks)).toMatchObject({ status: 409, body: NOT_AS_SHOWN }))
      await serveRepository({ uml: TREE, er: TREE })
    }
  })

  it.each<[string, Held, string, string, string]>([
    ['holds no pack where one is looked for', { 'README.md': 'a page', src: { deep: TREE } }, 'octo/shapes@main', 'no-pack', 'The repository octo/shapes holds no pack at its top, in a folder there or in a folder of its folder "packs": write the pack\'s folder, octo/shapes/<folder>@main.'],
    ['holds files of extensions at its top and no pack', { 'README.md': 'a page', [`tolls${fileEndWritten('extension')}`]: '{}', [`queues${fileEndWritten('extension')}`]: '{}' }, 'octo/shapes@main', 'no-pack', `The repository octo/shapes holds 2 extension files at its top and no pack: a person downloads each from GitHub and adds it with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>. For a pack in a deeper folder, write owner/repo/<folder>.`],
    ['is one pack and has a name that gives no id', TREE, 'octo/_x', 'no-id', 'The repository octo/_x is one pack and would be installed under its own name, but the id of a pack begins with a letter or a digit, so nothing was installed.'],
  ])('says in the sentence of the command that a repository %s', async (_, repository, address, code, error) => {
    await serveRepository(repository)
    await writesNothing(async () => expect(await ask(address)).toMatchObject({ status: 502, body: { error, code } }))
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
  /** The files of the samples of the example pack, in the order of its card. */
  const sampleFiles = [{ id: 'router', shape: HELLO_SHAPES['router.json'], picture: HELLO_SHAPES['router.svg'] }, { id: 'crate', shape: HELLO_SHAPES['crate.json'] }]
  /** An answer for the example pack: a pack that would be written comes with the files of its samples. */
  const planOf = (does: Record<string, unknown>): Record<string, unknown> => ({ from: 'github.com/octo/shapes@main', folder: 'uml', commit: COMMIT, into: packs, said: [], notLookedAt: 0, packs: [{ ...card(), ...does, ...(does.does !== 'same' && { sampleFiles }) }], word: expect.stringMatching(/^[\w-]{22}$/) })

  it('says of a pack that is new that it would be installed, with its card, where it comes from and where it would go', async () => {
    const { status, body, headers } = await ask()
    expect([status, body]).toEqual([200, planOf({ does: 'install' })])
    expect(headers).toMatchObject(BROWSER_SAFE)
    expect(Object.keys(body)).toEqual(['from', 'folder', 'commit', 'into', 'said', 'notLookedAt', 'packs', 'word'])
  })

  it('holds no path of a file of a pack, and the text of a file only among the files of the samples of a pack that would be written', async () => {
    const { text, body } = await ask()
    for (const name of ['.svg', '.json']) expect(text).not.toContain(name)
    const beside = JSON.stringify({ ...body, packs: (body.packs as Record<string, unknown>[]).map((pack) => ({ ...pack, sampleFiles: [] })) })
    for (const kept of ['<svg', 'viewBox', '"concept"', 'hexagon']) expect(beside).not.toContain(kept)
    expect(text).toContain('hexagon')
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

  it('leaves a folder out that holds the files of extensions and no pack, and says where they go as why', async () => {
    const end = fileEndWritten('extension')
    await serveRepository({ uml: { [`costs${end}`]: '{ "never": "read" }', [`reviews${end}`]: '{ "never": "read" }' } })
    const { status, body } = await ask()
    const [pack] = body.packs as { id: string; faults: string[]; left: string[]; does: string; why: string }[]
    expect(status).toBe(200)
    expect([pack.id, pack.does, pack.why, pack.faults, pack.left]).toEqual(['uml', 'left-out', CARD_SAYS.extensionFiles(2), [CARD_SAYS.extensionFiles(2)], []])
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

describe('POST /api/pack-install hands the files of the samples of a pack that would be written', () => {
  interface Sample {
    id: string
    shape?: string
    picture?: string
  }
  const SHAPE = String(HELLO_SHAPES['crate.json'])
  /** A picture of exactly so many bytes. */
  const pictureOf = (bytes: number): string => SVG.replace('</svg>', `${' '.repeat(bytes - SVG.length)}</svg>`)
  /** The file of a shape, of exactly so many bytes. */
  const shapeOf = (bytes: number): string => SHAPE + ' '.repeat(bytes - SHAPE.length)
  /** A pack of shapes that names no samples: each file of its folder of shapes by its name. */
  const shaped = (shapes: Record<string, string>): Held => ({ [PACK_FILE]: smallFile('Shaped', 'shapes'), shapes })
  /** A pack of pictures and no shape. */
  const drawn = (icons: Record<string, string>): Held => ({ [PACK_FILE]: smallFile('Drawn', 'icons'), icons })
  /** The files of the samples of each pack of an answer, in its order. */
  const samplesIn = (body: Record<string, unknown>): (Sample[] | undefined)[] => (body.packs as { sampleFiles?: Sample[] }[]).map((pack) => pack.sampleFiles)
  /** The bytes that a text takes in an answer; none where it is not there. */
  const inAnswer = (text?: string): number => (text === undefined ? 0 : Buffer.byteLength(JSON.stringify(text)))

  it('hands for each sample that the card names the file of its shape and the picture of that shape, in the order of the card', async () => {
    const { body } = await ask()
    expect((body.packs as { samples: { id: string }[] }[])[0].samples.map(({ id }) => id)).toEqual(['router', 'crate'])
    expect(samplesIn(body)).toEqual([[{ id: 'router', shape: HELLO_SHAPES['router.json'], picture: HELLO_SHAPES['router.svg'] }, { id: 'crate', shape: HELLO_SHAPES['crate.json'] }]])
  })

  it('hands as the picture of a shape the picture of that shape, never a picture that the pack holds under the same name', async () => {
    await serveRepository({ uml: { ...TREE, icons: { 'router.svg': SVG, 'crate.svg': SVG } } })
    const [samples] = samplesIn((await ask()).body)
    expect(samples?.map(({ id, picture }) => [id, picture])).toEqual([['router', HELLO_SHAPES['router.svg']], ['crate', undefined]])
  })

  it('hands none for a pack that is installed as it is, that is left out or that the look refuses: such an answer holds no text of a file', async () => {
    lay(path.join(packs, 'mine'), TREE)
    await serveRepository({ sets: { bare: { [PACK_FILE]: String(TREE[PACK_FILE]) }, c4: TREE, mine: TREE } })
    const { body, text } = await ask(SETS)
    expect((body.packs as { id: string; does: string }[]).map(({ id, does }) => [id, does])).toEqual([['bare', 'left-out'], ['c4', 'left-out'], ['mine', 'same']])
    expect(samplesIn(body)).toEqual([undefined, undefined, undefined])
    for (const kept of ['<svg', 'viewBox', 'hexagon']) expect(text).not.toContain(kept)
  })

  it('hands of the icon set of a pack that an install would write its grammar as the check of a set wrote it out, as `iconSetFiles`, and no such field of a pack that brings no set', async () => {
    await serveRepository({ sets: { looks: { [PACK_FILE]: smallFile('Looks', 'icons', 'iconSet'), icons: { 'crate.svg': SVG }, iconSet: { 'grammar.json': '{"ink":"#1b2a4a","paper":"#ffffff"}' } }, plain: drawn({ 'crate.svg': SVG }) } })
    const [pack, plain] = (await ask(SETS)).body.packs as { does: string; iconSet?: string; iconSetFiles?: { grammar: string; pictures: unknown[] } }[]
    expect([pack.does, typeof pack.iconSet, pack.iconSetFiles?.pictures, JSON.parse(pack.iconSetFiles?.grammar ?? '{}').ink]).toEqual(['install', 'string', [], '#1b2a4a'])
    // The answer of a pack that brings no set has no such field.
    expect([plain.does, Object.keys(plain).filter((key) => /set/i.test(key))]).toEqual(['install', []])
  })

  it('hands six samples of a pack at the most: its first shapes where it names none, and of a pack with no shape its first pictures by name', async () => {
    const names = Array.from({ length: PACK_LIMITS.samples + 2 }, (_, at) => `n${at + 1}`)
    await serveRepository({ sets: { drawn: drawn(Object.fromEntries(names.map((name, at) => [`${name}.svg`, pictureOf(SVG.length + at)]))), shaped: shaped(Object.fromEntries(names.map((name) => [`${name}.json`, SHAPE]))) } })
    const first = names.slice(0, PACK_LIMITS.samples)
    expect(samplesIn((await ask(SETS)).body)).toEqual([first.map((id, at) => ({ id, picture: pictureOf(SVG.length + at) })), first.map((id) => ({ id, shape: SHAPE }))])
  })

  it('hands the pictures of a folder of pictures that has no small file', async () => {
    await serveRepository({ uml: { 'b.svg': pictureOf(SVG.length + 1), 'a.svg': SVG } })
    expect(samplesIn((await ask()).body)).toEqual([[{ id: 'a', picture: SVG }, { id: 'b', picture: pictureOf(SVG.length + 1) }]])
  })

  it('hands the file of a shape at the most bytes that a shape may have, and no sample of a shape of one byte more', async () => {
    const full = shapeOf(PACK_LIMITS.shapeBytes)
    await serveRepository({ uml: shaped({ 'full.json': full, 'over.json': shapeOf(PACK_LIMITS.shapeBytes + 1) }) })
    expect(samplesIn((await ask()).body)).toEqual([[{ id: 'full', shape: full }]])
  })

  it('hands a picture at the most bytes of a picture and leaves out one of a byte more: its sample comes without it', async () => {
    const [most, over] = [pictureOf(SAMPLE_LIMITS.pictureBytes), pictureOf(SAMPLE_LIMITS.pictureBytes + 1)]
    await serveRepository({ sets: { drawn: drawn({ 'a.svg': most, 'b.svg': over }), shaped: shaped({ 'a.json': SHAPE, 'a.svg': most, 'b.json': SHAPE, 'b.svg': over }) } })
    expect(samplesIn((await ask(SETS)).body)).toEqual([[{ id: 'a', picture: most }, { id: 'b' }], [{ id: 'a', shape: SHAPE, picture: most }, { id: 'b', shape: SHAPE }]])
  })

  describe('within the bytes that the samples of one answer take in it', () => {
    const [PACKS, SHAPES] = [6, PACK_LIMITS.samples]
    const whole = pictureOf(SAMPLE_LIMITS.pictureBytes)
    const each = inAnswer(SHAPE) + inAnswer(whole)
    /** So many samples fit whole; the next is the one that the bound falls in. */
    const fit = Math.floor(SAMPLE_LIMITS.answerBytes / each)
    /** The picture that fills the answer to its bound beside the file of its shape, and so many bytes more. */
    const filling = (more: number): string => pictureOf(SAMPLE_LIMITS.answerBytes - fit * each - inAnswer(SHAPE) - (inAnswer(SVG) - SVG.length) + more)
    /** The samples of an answer for six packs of six shapes: whole pictures, then `falls`, then small pictures. */
    async function answered(falls: string): Promise<Sample[]> {
      const pictureAt = (at: number): string => (at < fit ? whole : at === fit ? falls : SVG)
      const pack = (first: number): Held => shaped(Object.fromEntries(Array.from({ length: SHAPES }, (_, at) => [[`s${at + 1}.json`, SHAPE], [`s${at + 1}.svg`, pictureAt(first + at)]]).flat()))
      await serveRepository({ sets: Object.fromEntries(Array.from({ length: PACKS }, (_, at) => [`p${at + 1}`, pack(at * SHAPES)])) })
      return samplesIn((await ask(SETS)).body).flatMap((samples) => samples ?? [])
    }
    const taken = (samples: readonly Sample[]): number => samples.reduce((sum, { shape, picture }) => sum + inAnswer(shape) + inAnswer(picture), 0)

    it('hands a picture that fills them to the byte, and of the samples after it the ids alone', async () => {
      const samples = await answered(filling(0))
      expect([samples.length, fit < PACKS * SHAPES - 2, taken(samples)]).toEqual([PACKS * SHAPES, true, SAMPLE_LIMITS.answerBytes])
      expect(samples[fit]).toMatchObject({ shape: SHAPE, picture: filling(0) })
      expect(samples.slice(fit + 1).map((sample) => Object.keys(sample))).toEqual([['id'], ['id']])
    })

    it('leaves out a picture of one byte more and every picture after it, however small, and hands the files of the shapes that still fit', async () => {
      const samples = await answered(filling(1))
      expect(samples.slice(0, fit).every(({ picture }) => picture === whole)).toBe(true)
      expect(samples.slice(fit).map((sample) => Object.keys(sample))).toEqual([['id', 'shape'], ['id', 'shape'], ['id', 'shape']])
      expect(taken(samples)).toBeLessThan(SAMPLE_LIMITS.answerBytes)
    })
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
    for (let refused = 0; refused < minute.most + 2; refused += 1) expect((await ask('https://gitlab.com/octo/shapes/tree/main/uml')).status).toBe(422)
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

  it('begins one lookup, not one for each asker, where the name of the host is never answered and askers come and leave', async () => {
    const hung = hangLookups({ atMostMs: 100 })
    const leaving = send(ownPage(), asking(UML))
    leaving.answered.catch(() => undefined)
    await expect.poll(hung.begun).toBe(1)
    leaving.leave()
    await expect.poll(() => logged).toEqual([`Pack install: ${HOST}: whoever asked went away.`])
    for (let asker = 0; asker < 7; asker += 1) expect((await ask()).status).toBe(409)
    expect(hung.begun()).toBe(1)
    hung.end()
    outside.parts = standIn.parts
    await expect.poll(async () => (await ask()).status).toBe(200)
  })

  it('answers an asker who stays behind a lookup that never ends at the bound of a download, and takes the next look only when that lookup has been waited for long enough', async () => {
    const hung = hangLookups({ atMostMs: 50, leftBehindMs: 2000 })
    const stayed = await ask()
    expect([stayed.status, stayed.body.code]).toEqual([502, 'not-reached'])
    expect((await ask()).status).toBe(409)
    expect(hung.begun()).toBe(1)
    outside.parts = standIn.parts
    await expect.poll(async () => (await ask()).status, { timeout: 10_000, interval: 200 }).toBe(200)
    hung.end()
  })

  it('answers nothing where a request ends before its body has come: one line of the log, nothing looked up, and the next request is answered', async () => {
    const came = await cutShort(base, ROUTE)
    await expect.poll(() => logged).toEqual(['Pack install: a request ended before its body had come.'])
    expect(came).not.toContain('application/json')
    expect(requests()).toEqual(NO_REQUEST)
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

describe('POST /api/pack-install installs what its own answer showed', () => {
  it('writes a new pack with the files that the look listed, asks GitHub once more for the commit that was shown, and says what it installed', async () => {
    const { word, ticks } = await shown()
    const { status, body, headers } = await write(word, ticks)
    expect([status, body]).toEqual([200, { ...where(), installed: ['uml'], replaced: [], notInstalled: [], originNotKept: [] }])
    expect(headers).toMatchObject(BROWSER_SAFE)
    expect(requests()).toEqual({ lookedUp: [HOST, HOST], dialled: 2, got: [ZIP_PATH, AT_COMMIT] })
    expect(holds(path.join(packs, 'uml'))).toEqual(withoutPage(holdsWritten(HELLO)))
    expect(logged).toEqual([`Pack install: ${HOST}: a plan for 1 pack.`, `Pack install: ${HOST}: wrote 1 of 1 pack.`])
  })

  it.each<[string, string, Held?]>([
    ['with no branch', 'octo/shapes/uml'],
    ['as GitHub shows it for the folder', 'https://github.com/octo/shapes/tree/main/uml'],
    ['with a branch whose name has a slash', 'octo/shapes/uml@feature/x'],
    ['with the commit itself, in capitals', `octo/shapes/uml@${COMMIT.toUpperCase()}`],
    ['for a folder inside a folder', 'octo/shapes/sets/uml@main', { sets: { uml: TREE } }],
  ])('asks for the commit that was shown however the address of the plan was written: %s', async (_, address, repository = { uml: TREE }) => {
    await serveRepository(repository)
    const { word, ticks } = await shown(address)
    const { status, body } = await write(word, ticks)
    expect([status, body.installed, standIn.got.at(-1)?.path, standIn.got.length]).toEqual([200, ['uml'], AT_COMMIT, 2])
  })

  it('keeps where the pack came from as the command keeps it: one note beside the packs, and the list of packs then answers the repository, the folder and the commit that was shown', async () => {
    const { word, ticks } = await shown()
    await write(word, ticks)
    expect(fs.readdirSync(path.join(packs, '.origin'))).toEqual(['uml.json'])
    const { body } = await send({ Host: new URL(base).host }, '', 'GET', '/api/packs').answered
    // The install asked for the commit that the plan showed, so that commit is what was asked.
    const from = { host: 'github.com', owner: 'octo', repo: 'shapes', folder: 'uml', asked: COMMIT, commit: COMMIT, at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) }
    expect(body.packs).toEqual([expect.objectContaining({ id: 'uml', from })])
  })

  it('lists the pack afterwards as the list of packs lists one that the command wrote: under its id, with what the look showed of it and no fault', async () => {
    const { word, ticks } = await shown()
    await write(word, ticks)
    const look = lookAt(HELLO)
    if ('refused' in look) throw new Error('the example pack is not there')
    const { name, about, release, icons, shapes } = look.packs[0].row
    const { body } = await send({ Host: new URL(base).host }, '', 'GET', '/api/packs').answered
    expect(body.packs).toEqual([expect.objectContaining({ id: 'uml', name, about, release, icons, shapes, faults: [] })])
  })

  it('writes the packs that the request names and no other pack of the folder, in the order of the look', async () => {
    await serveRepository(THREE)
    const { word, ticks } = await shown(SETS)
    expect(ticks.map(({ id }) => id)).toEqual(['a', 'b', 'c'])
    const { status, body } = await write(word, [ticks[2], ticks[0]])
    expect([status, body.installed]).toEqual([200, ['a', 'c']])
    expect(standing()).toEqual(['a', 'c'])
  })

  it('replaces a pack where the answer said replace: the pack that stood lies whole under packs/.removed, and the answer says where', async () => {
    lay(path.join(packs, 'uml'), BEFORE)
    const stood = holds(path.join(packs, 'uml'))
    const { word, ticks } = await shown()
    expect(ticks).toEqual([{ id: 'uml', does: 'replace' }])
    const { status, body } = await write(word, ticks)
    const [{ id, to }] = body.replaced as { id: string; to: string }[]
    expect([status, body.installed, id, path.dirname(path.dirname(to)), path.basename(to)]).toEqual([200, ['uml'], 'uml', path.join(packs, '.removed'), 'uml'])
    expect([holds(to), holds(path.join(packs, 'uml'))]).toEqual([stood, withoutPage(holdsWritten(HELLO))])
  })

  it('stops at the pack that the writer refuses: what was written stays, the packs after it are not tried, and the answer says which', async () => {
    await serveRepository(THREE)
    const { word, ticks } = await shown(SETS)
    writer.stopsAt = 'b'
    const { status, body } = await write(word, ticks)
    const notInstalled = [{ id: 'b', why: writer.said }, { id: 'c', why: 'Not tried: the pack before it was not installed.' }]
    expect([status, body]).toEqual([409, { error: writer.said, code: 'not-written', ...where('sets'), installed: ['a'], replaced: [], notInstalled, originNotKept: [] }])
    expect(standing()).toEqual(['a'])
    expect(logged.at(-1)).toBe(`Pack install: ${HOST}: wrote 1 of 3 packs.`)
  })

  it('runs to its end once its first pack is being written, whether or not its asker is still there, and logs what was done', async () => {
    const { word, ticks } = await shown()
    const letGo = holdWriter()
    const leaving = send(ownPage(), installing(word, ticks))
    leaving.answered.catch(() => undefined)
    await expect.poll(() => writer.began).toBe(1)
    leaving.leave()
    letGo()
    await expect.poll(() => logged.at(-1)).toBe(`Pack install: ${HOST}: wrote 1 of 1 pack.`)
    expect(standing()).toEqual(['uml'])
  })

  it('holds the route from before its look until its last pack is written: no plan is made and no second install begins meanwhile', async () => {
    const first = await shown()
    const second = await shown()
    const letGo = holdWriter()
    const writing = write(first.word, first.ticks)
    await expect.poll(() => writer.began).toBe(1)
    for (const asked of [await ask(), await write(second.word, second.ticks)]) expect([asked.status, asked.body.code]).toEqual([409, 'busy'])
    expect(standIn.got).toHaveLength(3)
    letGo()
    expect((await writing).status).toBe(200)
  })

  it('lists under originNotKept the pack that it wrote while packs/.origin was no folder of its own: its id and nothing else', async () => {
    fs.mkdirSync(packs, { recursive: true })
    fs.writeFileSync(path.join(packs, '.origin'), 'a file')
    const { word, ticks } = await shown()
    const { status, body } = await write(word, ticks)
    expect([status, body]).toEqual([200, { ...where(), installed: ['uml'], replaced: [], notInstalled: [], originNotKept: ['uml'] }])
    expect(standing()).toEqual(['uml'])
    expect(fs.readFileSync(path.join(packs, '.origin'), 'utf8')).toBe('a file')
  })
})

describe('POST /api/pack-install installs nothing', () => {
  const TICK = { id: 'uml', does: 'install' }

  it.each<[string, unknown]>([
    ['a word and no list', { word: 'w' }],
    ['a list and no word', { write: [TICK] }],
    ['an empty list', { word: 'w', write: [] }],
    ['thirteen packs', { word: 'w', write: Array.from({ length: 13 }, (_, at) => ({ id: `pack-${at}`, does: 'install' })) }],
    ['a pack that the answer left as it is', { word: 'w', write: [{ id: 'uml', does: 'same' }] }],
    ['a pack that the answer left out', { word: 'w', write: [{ id: 'uml', does: 'left-out' }] }],
    ['a pack twice', { word: 'w', write: [TICK, TICK] }],
    ['a third field', { word: 'w', write: [TICK], commit: COMMIT }],
    ['a third field of a pack', { word: 'w', write: [{ ...TICK, replaces: 'uml' }] }],
    ['an address beside the word', { address: UML, word: 'w', write: [TICK] }],
    ['a word that is no text', { word: 7, write: [TICK] }],
    ['packs that are no list', { word: 'w', write: TICK }],
  ])('for a request that is neither form: %s', async (_, body) => {
    await writesNothing(async () => {
      const answer = await send(ownPage(), JSON.stringify(body)).answered
      expect([answer.status, answer.body]).toEqual([400, { error: WHAT_TO_SEND, code: 'bad-request' }])
    })
    nothingLookedAt()
  })

  it("for anybody but the app's own page, before the word is read", async () => {
    const { word, ticks } = await shown()
    await writesNothing(async () => {
      const program = await send({ Host: new URL(base).host, 'Content-Type': 'application/json' }, installing(word, ticks)).answered
      const elsewhere = await send({ ...ownPage(), Origin: 'http://127.0.0.1:1' }, installing(word, ticks)).answered
      expect([program.status, program.body.code, elsewhere.status, elsewhere.body.code]).toEqual([403, 'pack-install-needs-the-app', 403, 'pack-install-needs-the-app'])
    })
    expect(standIn.got).toHaveLength(1)
  })

  it('for a word that this server never gave, gave more than ten minutes ago, or took for an install already: nothing is asked', async () => {
    const { word, ticks } = await shown()
    await writesNothing(async () => {
      expect([(await write('a-word-that-nobody-gave', ticks)).body, standIn.got.length]).toEqual([NOT_SHOWN, 1])
      vi.setSystemTime(Date.now() + 10 * 60 * 1000)
      expect([(await write(word, ticks)).body, standIn.got.length]).toEqual([NOT_SHOWN, 1])
    })
    const fresh = await shown()
    expect((await write(fresh.word, fresh.ticks)).status).toBe(200)
    const again = await write(fresh.word, fresh.ticks)
    expect([again.status, again.body, standIn.got.length]).toEqual([409, NOT_SHOWN, 3])
  })

  it('for a pack that the answer did not offer, or not with that word for what an install does: nothing is asked, and the word stays good', async () => {
    const { word, ticks } = await shown()
    await writesNothing(async () => {
      for (const tick of [{ id: 'bpmn', does: 'install' }, { id: 'uml', does: 'replace' }]) {
        const { status, body } = await write(word, [tick])
        expect([status, body]).toEqual([409, NOT_AS_SHOWN])
      }
    })
    expect(standIn.got).toHaveLength(1)
    expect((await write(word, ticks)).status).toBe(200)
  })

  it.each<[string, { address?: string; before?: () => unknown; meanwhile: () => unknown }]>([
    ['a pack that was installed meanwhile', { meanwhile: () => lay(path.join(packs, 'uml'), TREE) }],
    ['a pack under whose name another one was laid meanwhile', { meanwhile: () => lay(path.join(packs, 'uml'), BEFORE) }],
    ['a replace where nothing stands any more', { before: () => lay(path.join(packs, 'uml'), BEFORE), meanwhile: () => fs.renameSync(path.join(packs, 'uml'), aside()) }],
    ['a replace of a pack that stands under another name by now', { before: () => lay(path.join(packs, 'UML'), BEFORE), meanwhile: () => fs.renameSync(path.join(packs, 'UML'), path.join(packs, 'Uml')) }],
    ['a pack that the folder does not hold any more', { address: SETS, before: () => serveRepository(THREE), meanwhile: () => serveRepository({ sets: { a: TREE, b: TREE } }) }],
    ['a pack that the look leaves out by now', { meanwhile: () => serveRepository({ uml: { 'superglass-pack.json': String(TREE['superglass-pack.json']) } }) }],
    ['three packs of which the second is not as shown: none is written', { address: SETS, before: () => serveRepository(THREE), meanwhile: () => lay(path.join(packs, 'b'), TREE) }],
  ])('where what an install would do has changed since it was shown: %s', async (_, { address, before, meanwhile }) => {
    await before?.()
    const { word, ticks } = await shown(address)
    await meanwhile()
    await writesNothing(async () => {
      const { status, body } = await write(word, ticks)
      expect([status, body]).toEqual([409, NOT_AS_SHOWN])
    })
    expect([standIn.got.at(-1)?.path, standIn.got.length]).toEqual([AT_COMMIT, 2])
    expect(logged.at(-1)).toBe(`Pack install: ${HOST}: nothing written: not-as-shown.`)
  })

  it.each<[string, () => unknown, string]>([
    ['GitHub no longer has that commit', () => serve(404, {}), 'not-found'],
    ['the zip is of another commit than the one that was shown', () => serveRepository({ uml: TREE }, 'f'.repeat(40)), 'other-commit'],
    ['the repository has no such folder at that commit', () => serveRepository({ bpmn: TREE }), 'missing'],
  ])('where %s', async (_, served, code) => {
    const { word, ticks } = await shown()
    await served()
    await writesNothing(async () => {
      const { status, body } = await write(word, ticks)
      expect([status, body.code]).toEqual([502, code])
    })
    expect(standIn.got.map((got) => got.path)).toEqual([ZIP_PATH, AT_COMMIT])
  })

  it('where the packs of the workspace are no folder of their own by then: said before GitHub is asked again', async () => {
    const { word, ticks } = await shown()
    fs.renameSync(packs, aside())
    fs.writeFileSync(packs, 'a file')
    const { status, body } = await write(word, ticks)
    expect([status, body.code, standIn.got.length, fs.readFileSync(packs, 'utf8')]).toEqual([409, 'no-plan', 1, 'a file'])
  })

  it('counts an install as a look: the seventh look of a minute, an install, is refused, asks nothing and writes nothing', async () => {
    const [minute] = AT_MOST
    const first = await shown()
    const second = await shown()
    expect((await write(first.word, first.ticks)).status).toBe(200)
    for (let look = 3; look < minute.most; look += 1) expect((await ask()).status).toBe(200)
    await writesNothing(async () => {
      const seventh = await write(second.word, second.ticks)
      expect([seventh.status, seventh.body.code]).toEqual([429, 'too-many'])
    })
    expect(standIn.got).toHaveLength(minute.most)
  })

  it('for an asker who left while GitHub was asked again, and answers nothing', async () => {
    const { word, ticks } = await shown()
    const { ended, letGo } = holdAnswer()
    const leaving = send(ownPage(), installing(word, ticks))
    leaving.answered.catch(() => undefined)
    await expect.poll(() => standIn.got.length).toBe(2)
    leaving.leave()
    await expect.poll(ended).toBe(true)
    await expect.poll(() => logged.at(-1)).toBe(`Pack install: ${HOST}: whoever asked went away.`)
    letGo()
    expect([standing(), writer.began]).toEqual([[], 0])
  })

  it('that stays where the writer fails in a way nobody foresaw: no word of it is answered, and the route is free for the next request', async () => {
    const { word, ticks } = await shown()
    writer.fails = true
    const { status, body, text } = await write(word, ticks)
    expect([status, body]).toEqual([500, { error: 'Something went wrong on the server.', code: 'failed' }])
    expect(text).not.toContain('nobody foresaw')
    expect([logged.at(-1), standing()]).toEqual([`Pack install: ${HOST}: failed unexpectedly (Error).`, []])
    expect((await ask()).status).toBe(200)
  })
})

describe('POST /api/pack-install installs a pack only with the card and the files that its answer was made from', () => {
  /** The example pack with what one of its two folders holds turned. */
  const turned = (folder: 'icons' | 'shapes', turn: (holds: Held) => Held): Held => ({ ...TREE, [folder]: turn(TREE[folder] as Held) })
  const without = (name: string) => (holds: Held): Held => Object.fromEntries(Object.entries(holds).filter(([held]) => held !== name))

  it.each<[string, Held]>([
    ['another name', BEFORE],
    ['other bytes in an icon', turned('icons', (icons) => ({ ...icons, 'crate.svg': `${String(icons['crate.svg'])}\n` }))],
    ['a file more', turned('icons', (icons) => ({ ...icons, 'more.svg': SVG }))],
    ['a file less', turned('icons', without('lighthouse.svg'))],
    ['a shape less, which the look now leaves out', turned('shapes', (shapes) => ({ ...shapes, 'crate.json': '{' }))],
  ])('writes nothing where GitHub then answers, for the commit that was shown, a pack with %s', async (_, other) => {
    const { word, ticks } = await shown()
    await serveRepository({ uml: other })
    await writesNothing(async () => {
      const { status, body } = await write(word, ticks)
      expect([status, body, standIn.got.at(-1)?.path, standIn.got.length]).toEqual([409, NOT_AS_SHOWN, AT_COMMIT, 2])
    })
    expect(writer.began).toBe(0)
  })

  it('writes no pack of the request where one of them is another than was shown', async () => {
    await serveRepository(THREE)
    const { word, ticks } = await shown(SETS)
    await serveRepository({ sets: { ...THREE.sets, b: BEFORE } })
    await writesNothing(async () => {
      expect((await write(word, ticks)).body).toEqual(NOT_AS_SHOWN)
    })
    expect(writer.began).toBe(0)
  })

  it('says in no answer and in no line of the log what it holds a pack to: neither has the 64 digits of a SHA-256', async () => {
    const plan = await ask()
    const { word, ticks } = await shown()
    const installed = await write(word, ticks)
    expect(installed.status).toBe(200)
    expect([plan.text, installed.text, ...logged].filter((said) => /[0-9a-f]{64}/i.test(said))).toEqual([])
  })
})

describe('POST /api/pack-install takes a word at the workspace of its plan alone', () => {
  /** Another server of this process on a new workspace of its own: the requests of `asks` go to it, and then it is closed. */
  async function elsewhere<T>(asks: (packsThere: string) => Promise<T>): Promise<T> {
    const dir = fs.mkdtempSync(path.join(root, 'elsewhere-'))
    const packsThere = path.join(dir, PACKS_FOLDER)
    fs.mkdirSync(packsThere)
    const [other, own] = [await startServer({ dir, port: 0, appDir: path.join(root, 'app') }), base]
    base = other.url
    try {
      return await asks(packsThere)
    } finally {
      base = own
      await other.close()
    }
  }
  /** The word of another workspace is answered as a word that nobody gave: nothing is asked and nothing is written there. */
  const notShownAt = async (packsThere: string, { word, ticks }: Awaited<ReturnType<typeof shown>>): Promise<void> => {
    const asked = standIn.got.length
    const { status, body } = await write(word, ticks)
    expect([status, body, fs.readdirSync(packsThere), standIn.got.length - asked]).toEqual([409, NOT_SHOWN, [], 0])
  }

  it('answers a second server of the same process that it holds no answer for the word, and the word then installs where its plan was made', async () => {
    const plan = await shown()
    await elsewhere((packsThere) => notShownAt(packsThere, plan))
    expect([(await write(plan.word, plan.ticks)).status, standing()]).toEqual([200, ['uml']])
  })

  it('answers the same on a server that begins on another workspace after the server of the plan has closed', async () => {
    const plan = await elsewhere(() => shown())
    await elsewhere((packsThere) => notShownAt(packsThere, plan))
    expect(standing()).toEqual([])
  })
})

describe('POST /api/pack-install leaves out a pack whose id a pack of the app has', () => {
  const OWN = `${NAME.display} comes with a pack "c4" of its own, so this one is left out here. The command ${NAME.command} pack install installs it beside that one.`
  /** What the plan says of each pack: its id, what an install would do, and why not. */
  const said = (body: Record<string, unknown>): unknown[] => (body.packs as { id: string; does: string; why?: string }[]).map(({ id, does, why }) => [id, does, why])

  it('says so in one sentence that names the command, and offers the pack beside it', async () => {
    await serveRepository({ sets: { c4: TREE, mine: TREE } })
    const { status, body } = await ask(SETS)
    expect([status, said(body)]).toEqual([200, [['c4', 'left-out', OWN], ['mine', 'install', undefined]]])
  })

  it('takes an id for that of the app as a disk holds the two under one name: capitals', async () => {
    await serveRepository({ sets: { C4: TREE } })
    expect(said((await ask(SETS)).body)).toEqual([['C4', 'left-out', OWN]])
  })

  it('installs nothing for a request that names it: nothing is asked, the word stays good, and the pack beside it then installs', async () => {
    await serveRepository({ sets: { c4: TREE, mine: TREE } })
    const { word, ticks } = await shown(SETS)
    expect(ticks).toEqual([{ id: 'mine', does: 'install' }])
    await writesNothing(async () => {
      const { status, body } = await write(word, [{ id: 'c4', does: 'install' }, ...ticks])
      expect([status, body, standIn.got.length]).toEqual([409, NOT_AS_SHOWN, 1])
    })
    expect([(await write(word, ticks)).body.installed, standing()]).toEqual([['mine'], ['mine']])
  })

  it('takes the id of an icon set of the app as it takes that of a pack of shapes', async () => {
    await serveRepository({ sets: { slate: TREE, mine: TREE } })
    expect(said((await ask(SETS)).body)).toEqual([['mine', 'install', undefined], ['slate', 'left-out', OWN.replace('"c4"', '"slate"')]])
  })

  it('takes a name that only looks like an id of the app for it: a blank before it, a wide letter, a letter of another script, a mark over a letter', async () => {
    const [wide, cyrillic, mark] = [0xff43, 0x0441, 0x0301].map((point) => String.fromCodePoint(point))
    const alike = [' c4', `${wide}4`, `${cyrillic}4`, `c4${mark}`]
    await serveRepository({ sets: Object.fromEntries([...alike, 'mine'].map((name) => [name, TREE])) })
    const plan = said((await ask(SETS)).body) as [string, string, string | undefined][]
    expect(plan).toContainEqual(['mine', 'install', undefined])
    expect(plan.filter(([id]) => id !== 'mine').map(([, does, why]) => [does, why])).toEqual(alike.map(() => ['left-out', OWN]))
  })

  it('takes a name that reads as an id of the app but for a mark no eye sees for that id: a soft hyphen, a mark of no width, a filler, the braille pattern of no dots, a blank that is not the plain one', async () => {
    const unseen = [0x200d, 0x00ad, 0x2060, 0x00a0, 0x200c, 0x2064].map((point) => `c${String.fromCodePoint(point)}4`)
    const after = [0xe0020, 0x3164, 0x180e, 0x2800].map((point) => `c4${String.fromCodePoint(point)}`)
    for (const alike of [unseen, after]) {
      await serveRepository({ sets: Object.fromEntries([...alike, 'mine'].map((name) => [name, TREE])) })
      const plan = said((await ask(SETS)).body) as [string, string, string | undefined][]
      expect(plan).toContainEqual(['mine', 'install', undefined])
      expect(plan.filter(([id]) => id !== 'mine').map(([, does, why]) => [does, why])).toEqual(alike.map(() => ['left-out', OWN]))
    }
  })

  it.each<[string, Held, unknown[]]>([
    ['with other files is not replaced', BEFORE, ['c4', 'left-out', OWN]],
    ['with the same files stays as it is', TREE, ['c4', 'same', undefined]],
  ])('where the workspace holds a pack under that id: one %s', async (_, stands, plan) => {
    lay(path.join(packs, 'c4'), stands)
    await serveRepository({ sets: { c4: TREE } })
    expect(said((await ask(SETS)).body)).toEqual([plan])
  })
})

describe('the file of POST /api/pack-install', () => {
  const FILE = 'server/packInstall/planRoute.ts'
  const SOURCES = /\.(ts|tsx|mjs)$/
  const sourcesOf = (folder: string): string[] =>
    (fs.readdirSync(path.resolve(__dirname, '../..', folder), { recursive: true }) as string[]).filter((name) => SOURCES.test(name) && !name.includes('.test.')).map((name) => path.join(folder, name))

  /** What a file imports of Node and of packages, whether it imports the way out, and every name that it takes. */
  const reaches = (file: string): { node: string[]; outside: number; taken: string } => {
    const imports = importsOf(file)
    expect(fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8')).not.toMatch(/\bfetch\(/)
    return { node: imports.filter(({ from }) => from.startsWith('node:') || !from.startsWith('.')).map(({ from }) => from), outside: imports.filter(({ from }) => /\/outside$/.test(from)).length, taken: imports.map(({ takes }) => takes).join(' ') }
  }

  it('has no way out of its own and starts no program: of Node it imports the joining of paths alone, and it reaches a disk only through the file that installs what was shown', () => {
    const { node, outside: wayOut, taken } = reaches(FILE)
    expect([node, wayOut]).toEqual([['node:path'], 0])
    for (const name of ['getOutside', 'writePack', 'startInstall', 'removePack']) expect(taken).not.toContain(name)
  })

  it('writes through the writer of the command and no other way: the file that installs what was shown imports of Node random bytes alone, no way out, and of the writer one function; the file of that function imports nothing of Node, no way out, and two functions of the writer of one pack', () => {
    const takes = (file: string, of: string): string => importsOf(file).filter(({ from }) => from === of).map(({ takes: names }) => names).join(' ')
    const [SHOWN, WRITER] = ['server/packInstall/installShown.ts', 'server/packInstall/writePacks.ts']
    const [shownFile, writerFile] = [SHOWN, WRITER].map(reaches)
    expect([shownFile.node, shownFile.outside]).toEqual([['node:crypto'], 0])
    expect(takes(SHOWN, './write')).toMatch(/^\W*CameFrom\W+Planned\W*$/)
    expect(takes(SHOWN, './writePacks')).toMatch(/^\W*writePacks\W+Installed\W*$/)
    expect([writerFile.node, writerFile.outside]).toEqual([[], 0])
    expect(takes(WRITER, './write')).toMatch(/^\W*startInstall\W+writePack\W+CameFrom\W+ShownPack\W*$/)
    for (const { taken } of [shownFile, writerFile]) for (const name of ['getOutside', 'removePack', 'planInstall']) expect(taken).not.toContain(name)
  })

  it('makes the files of the samples from what the look holds in memory: that file imports nothing of Node, no way out and no writer', () => {
    const { node, outside: wayOut, taken } = reaches('server/packInstall/sampleFiles.ts')
    expect([node, wayOut]).toEqual([[], 0])
    for (const name of ['getOutside', 'writePack', 'startInstall', 'removePack', 'planInstall']) expect(taken).not.toContain(name)
  })

  it('is named by no source of the command line and of the MCP server: no command and no tool of an agent asks the route', () => {
    const sources = [...sourcesOf('cli'), ...sourcesOf('mcp')]
    expect(sources.length).toBeGreaterThan(50)
    expect(sources.filter((file) => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8').includes('pack-install'))).toEqual([])
  })
})
