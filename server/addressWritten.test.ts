import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { leadsNowhereSaid, noRouteSaid, whereAddressLeads } from './addressWritten'
import { startServer } from './app'
import type { RunningServer } from './app'

/*
 * An address with a part of dots, sent as it is written (a browser and the app's own client fold such a part
 * away before they send): the server reads the part as the name that it stands for, and answers as for a
 * diagram or a route that is not there. No other route answers in its place, and the folder stays as it was.
 */

let root: string
let dir: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'address-written-'))
  dir = path.join(root, 'diagrams')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  running = await startServer({ dir, port: 0, appDir, agents: false, watch: false })
  // Each but the first bears the word of a route.
  for (const id of ['harbour', 'outline', 'ops', 'undo', 'export']) await running.workspace.create({ id, name: id })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** Sends one request whose address leaves as it is written, and reads the status and what was answered. */
function ask(method: string, address: string, body?: unknown): Promise<{ status: number; error?: unknown }> {
  return new Promise((resolve, reject) => {
    const sent = body === undefined ? '' : JSON.stringify(body)
    const socket = connect(running.port, '127.0.0.1', () => {
      socket.write(`${method} ${address} HTTP/1.0\r\nHost: 127.0.0.1:${running.port}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(sent)}\r\n\r\n${sent}`)
    })
    const chunks: Buffer[] = []
    socket.on('data', (chunk) => chunks.push(chunk))
    socket.on('error', reject)
    socket.on('close', () => {
      const answer = Buffer.concat(chunks).toString('utf8')
      const said = answer.slice(answer.indexOf('\r\n\r\n') + 4)
      resolve({ status: Number(/^HTTP\/1\.[01] (\d{3})/.exec(answer)?.[1]), error: said.startsWith('{') ? (JSON.parse(said) as { error?: unknown }).error : undefined })
    })
  })
}

/** Every file of the workspace's folder with a hash of what it holds. */
async function folderAsItLies(): Promise<string[]> {
  const names = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name))
  return Promise.all(names.sort().map(async (name) => `${path.relative(dir, name)} ${createHash('sha1').update(await readFile(name)).digest('hex')}`))
}

/** A part of dots as it can be written into an address, with the name that it stands for. */
const DOTS: Array<[written: string, name: string]> = [
  ['.', '.'],
  ['..', '..'],
  ['%2e', '.'],
  ['%2E%2e', '..'],
  ['.%2e', '..'],
  ['...', '...'],
]

/** The routes of one diagram, each with what a request that it takes sends. */
const ROUTES: Array<[method: string, rest: string, body?: unknown]> = [
  ['GET', ''],
  ['DELETE', ''],
  ['GET', '/outline'],
  ['POST', '/ops', { ops: [{ op: 'addShape', label: 'Till' }] }],
  ['GET', '/check'],
  ['GET', '/factory'],
  ['GET', '/scenarios'],
  ['GET', '/threat-model'],
  ['POST', '/runs', {}],
  ['POST', '/undo'],
  ['POST', '/export', { format: 'json' }],
  ['GET', '/events'],
  ['GET', '/ui'],
  ['POST', '/ui', { actions: [{ action: 'showAll' }] }],
  ['POST', '/live', [{ from: 'till', to: 'bank' }]],
]

describe('an address with a part of dots where the id of a diagram stands', () => {
  for (const [written, name] of DOTS) {
    it.each(ROUTES)(`${written}: %s of the route %s answers that no diagram is called so`, async (method, rest, body) => {
      const before = await folderAsItLies()
      expect(await ask(method, `/api/diagrams/${written}${rest}`, body)).toEqual({ status: 404, error: `There is no diagram called "${name}" in the workspace.` })
      expect(await folderAsItLies()).toEqual(before)
    })

    it(`${written}: a drawing that is sent there is not kept`, async () => {
      const { document } = await running.workspace.get('harbour')
      const before = await folderAsItLies()
      expect((await ask('PUT', `/api/diagrams/${written}`, { document })).status).toBe(400)
      expect(await folderAsItLies()).toEqual(before)
    })
  }

  it('a backslash parts the address as a slash does, and the dots between two are read the same way', async () => {
    expect(await ask('GET', '/api/diagrams\\..\\health')).toMatchObject({ status: 404 })
  })
})

describe('an address with a part of dots elsewhere', () => {
  it.each([['/api/./health'], ['/api/diagrams/../health'], ['/api/harbour/../health'], ['/api/extensions/.'], ['/api/extensions/x/..'], ['/api/%2e/diagrams']])('%s finds no route', async (address) => {
    expect((await ask('GET', address)).status).toBe(404)
  })

  it('an address without one is answered as before', async () => {
    expect((await ask('GET', '/api/health')).status).toBe(200)
    expect((await ask('GET', '/api/diagrams/harbour')).status).toBe(200)
    expect((await ask('GET', '/api/diagrams/harbour/outline?format=json')).status).toBe(200)
  })
})

/** What a request that writes sends with each method. */
const SENT: Array<[method: string, body?: unknown]> = [['GET'], ['DELETE'], ['POST', { ops: [{ op: 'addShape', label: 'Till' }] }], ['PUT', { name: 'Quay' }]]

const noRoute = (method: string, named: string): string => `There is no ${method} ${named}. See docs/api.md for the endpoints.`

describe('an address with a part of dots that is under /api only once it is folded', () => {
  /** Each as it is written, with how the answer names it. */
  const NOWHERE: Array<[written: string, named: string]> = [
    ['/./api/diagrams', '"/./api/diagrams"'],
    ['/harbour/../api/diagrams/harbour', '"/harbour/../api/diagrams/harbour"'],
    ['/diagrams/%2e%2e/api/health', '"/diagrams/%2e%2e/api/health"'],
    ['http://diagrams/x/%2e%2E/api/.', '"http://diagrams/x/%2e%2E/api/."'],
    ['http://harbour.test/diagrams/../api/health', '"http://harbour.test/diagrams/../api/health"'],
    ['//harbour.test/diagrams/../api', '"//harbour.test/diagrams/../api"'],
    ['/x/../api/diagrams?as=list', '"/x/../api/diagrams?as=list"'],
  ]

  for (const [written, named] of NOWHERE) {
    it.each(SENT)(`${written}: %s is answered that no such address is there, and nothing is written`, async (method, body) => {
      const before = await folderAsItLies()
      expect(await ask(method, written, body)).toEqual({ status: 404, error: noRoute(method, named) })
      expect(await folderAsItLies()).toEqual(before)
    })
  }

  it('names sixty letters of a long address and no more', async () => {
    const { status, error } = await ask('GET', `/${'quay'.repeat(100)}/../api/health`)
    expect([status, error]).toEqual([404, noRoute('GET', `"/${'quay'.repeat(100).slice(0, 59)}…"`)])
  })

  // The bytes that begin a command for a terminal, and the one that takes a letter back.
  it.each([[0x1b], [0x9b], [0x7f]])('hands back no byte %i that a terminal obeys', async (byte) => {
    const mark = String.fromCodePoint(byte)
    const answer = await new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = []
      const socket = connect(running.port, '127.0.0.1', () => socket.write(Buffer.from(`GET /${mark}31m/../api/health HTTP/1.0\r\nHost: 127.0.0.1:${running.port}\r\n\r\n`, 'latin1')))
      socket.on('data', (chunk) => chunks.push(chunk))
      socket.on('error', reject)
      socket.on('close', () => resolve(Buffer.concat(chunks).toString('latin1')))
    })
    expect(answer).toMatch(/^HTTP\/1\.[01] 40[04] /)
    expect(answer).not.toContain(mark)
  })

  it('writes such a mark out where it names the address', () => {
    expect(leadsNowhereSaid('GET', `/${String.fromCodePoint(0x9b)}31m/../api/${String.fromCodePoint(0x202e)}`)).toBe(noRoute('GET', String.raw`"/\u009b31m/../api/\u202e"`))
  })
})

describe('an address in absolute form that begins under /api', () => {
  it.each([
    ['/api/diagrams/.', 404, 'There is no diagram called "." in the workspace.'],
    ['/api/.', 404, noRoute('GET', '"/api/."')],
    ['/api/diagrams/harbour/%2e%2e', 404, noRoute('GET', '"/api/diagrams/harbour/.."')],
    ['/api/./health', 404, noRoute('GET', '/api/./health')],
    ['/api/health', 200, undefined],
    ['/api/diagrams/harbour/outline', 200, undefined],
  ])('%s is read as it is without its scheme and host', async (address, status, error) => {
    expect(await ask('GET', address)).toEqual({ status, error })
    expect(await ask('GET', `http://127.0.0.1:${running.port}${address}`)).toEqual({ status, error })
    expect(await ask('GET', `//127.0.0.1:${running.port}${address}`)).toEqual({ status, error })
  })
})

describe('an address with three slashes or more before its host', () => {
  /** Each as it is written, with how the answer names it. */
  const NOWHERE: Array<[written: string, named: string]> = [
    ['///api/diagrams/../api', '"///api/diagrams/../api"'],
    ['http:///api/diagrams/../api', '"http:///api/diagrams/../api"'],
    ['////api/diagrams/../api', '"////api/diagrams/../api"'],
    ['///api/diagrams/harbour/../../api', '"///api/diagrams/harbour/../../api"'],
    ['///api/extensions/../api', '"///api/extensions/../api"'],
    ['///api/health/../api', '"///api/health/../api"'],
    ['///api/diagrams/../api/harbour', '"///api/diagrams/../api/harbour"'],
    ['///api/diagrams/../api/../api', '"///api/diagrams/../api/../api"'],
    ['///api/x/../api/diagrams/harbour', '"///api/x/../api/diagrams/harbour"'],
    ['file:///../api/diagrams/harbour', '"file:///../api/diagrams/harbour"'],
    ['file:///./api/diagrams', '"file:///./api/diagrams"'],
    ['quay:///../api/diagrams/harbour', '"quay:///../api/diagrams/harbour"'],
    ['quay:///x/../api/diagrams', '"quay:///x/../api/diagrams"'],
    ['///../api/diagrams/harbour', '"///../api/diagrams/harbour"'],
    ['http:///./api/diagrams', '"http:///./api/diagrams"'],
  ]

  for (const [written, named] of NOWHERE) {
    it.each(SENT)(`${written}: %s is answered that no such address is there, and nothing is written`, async (method, body) => {
      const before = await folderAsItLies()
      expect(await ask(method, written, body)).toEqual({ status: 404, error: noRoute(method, named) })
      expect(await folderAsItLies()).toEqual(before)
    })
  }

  it.each([
    ['////api/api/diagrams/./ops', '/api/diagrams/./ops'],
    ['/\\/api/api/./diagrams', '/api/./diagrams'],
    ['https:///api/api/./diagrams', '/api/./diagrams'],
    ['///harbour.test/api/diagrams/.', '/api/diagrams/.'],
    ['http:////harbour.test/api/diagrams/harbour/%2e%2e', '/api/diagrams/harbour/%2e%2e'],
    ['file:///api/diagrams/.', '/api/diagrams/.'],
    ['quay:///api/diagrams/./ops', '/api/diagrams/./ops'],
  ])('%s is read as %s is: what follows the host', async (written, twin) => {
    for (const [method, body] of SENT) {
      const before = await folderAsItLies()
      const answer = await ask(method, written, body)
      expect([method, answer]).toEqual([method, await ask(method, twin, body)])
      expect([Math.floor(answer.status / 100), await folderAsItLies()]).toEqual([4, before])
    }
  })

  it.each([['///api/api/diagrams'], ['////harbour.test/api/health'], ['http:///harbour.test/api/diagrams/harbour']])('%s, with no part of dots, is answered as before', async (written) => {
    expect((await ask('GET', written)).status).toBe(200)
  })
})

describe('an address that is not under /api once it is folded', () => {
  it.each([['/api/../index.html'], ['/./index.html'], ['/api/..'], ['http://harbour.test/api/../']])('%s is answered by the page', async (address) => {
    expect(await ask('GET', address)).toEqual({ status: 200, error: undefined })
  })
})

describe('the 404 of a route', () => {
  it.each([
    ['/api/harbour/..', '"/api/harbour/.."'],
    ['/api/diagrams/harbour/..', '"/api/diagrams/harbour/.."'],
    ['/api/harbour/v1.', '"/api/harbour/v1."'],
    ['/api/harbour/...', '"/api/harbour/..."'],
  ])('%s: an address that ends in a dot stands in quotation marks, apart from the full stop', async (address, named) => {
    expect(await ask('GET', address)).toEqual({ status: 404, error: noRoute('GET', named) })
  })

  it.each([['/api/harbour'], ['/api/diagrams/harbour/quay'], ['/api/harbour/../health']])('%s: any other address is named bare', async (address) => {
    expect(await ask('GET', address)).toEqual({ status: 404, error: noRoute('GET', address) })
  })
})

describe('the 404 of a route names the address short and in letters alone', () => {
  const ESCAPE = String.fromCodePoint(0x1b)

  it('says an address that needs neither bare, as it always was', () => {
    expect(noRouteSaid('GET', '/api/harbour/quay')).toBe('There is no GET /api/harbour/quay. See docs/api.md for the endpoints.')
    expect(noRouteSaid('POST', `/api/harbour/${'q'.repeat(47)}`)).toBe(noRoute('POST', `/api/harbour/${'q'.repeat(47)}`))
    expect(noRouteSaid('GET', '/api/harbour/..')).toBe(noRoute('GET', '"/api/harbour/.."'))
  })

  it('names sixty letters of a long address and no more', async () => {
    expect(noRouteSaid('GET', `/api/harbour/${'q'.repeat(48)}`)).toBe(noRoute('GET', `"/api/harbour/${'q'.repeat(47)}…"`))
    const { status, error } = await ask('GET', `/api/harbour/${'quay'.repeat(2000)}`)
    expect([status, error]).toEqual([404, noRoute('GET', `"/api/harbour/${'quay'.repeat(12).slice(0, 47)}…"`)])
  })

  it.each([
    ['%1b%5b31m', String.raw`\u001b[31m`],
    ['%c2%9b31m', String.raw`\u009b31m`],
    ['%7f', String.raw`\u007f`],
    ['%e2%80%ae', String.raw`\u202e`],
    ['%0a%0d', String.raw`\n\r`],
    ['%22', String.raw`\"`],
    ['%5c', String.raw`\\`],
  ])('writes out what %s stands for', async (sent, named) => {
    expect(await ask('GET', `/api/harbour/${sent}`)).toEqual({ status: 404, error: noRoute('GET', `"/api/harbour/${named}"`) })
    expect(await ask('GET', `/api/diagrams/harbour/quay/${sent}`)).toEqual({ status: 404, error: noRoute('GET', `"/api/diagrams/harbour/quay/${named}"`) })
  })

  it('hands back no mark that a terminal obeys, whatever the bytes of the answer are read as', async () => {
    const answer = await new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = []
      const socket = connect(running.port, '127.0.0.1', () => socket.write(`GET /api/harbour/%1b%5b31m%c2%9b HTTP/1.0\r\nHost: 127.0.0.1:${running.port}\r\n\r\n`))
      socket.on('data', (chunk) => chunks.push(chunk))
      socket.on('error', reject)
      socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')))
    })
    const said = (JSON.parse(answer.slice(answer.indexOf('\r\n\r\n') + 4)) as { error: string }).error
    expect(said).not.toContain(ESCAPE)
    expect(said).not.toContain(String.fromCodePoint(0x9b))
    expect(said).toBe(noRoute('GET', String.raw`"/api/harbour/\u001b[31m\u009b"`))
  })

  it('writes out a quotation mark inside the quotation marks of an address that ends in a dot', async () => {
    expect(await ask('GET', '/api/diagrams/%22/.')).toEqual({ status: 404, error: noRoute('GET', String.raw`"/api/diagrams/\"/."`) })
  })
})

describe('where an address leads', () => {
  const leads = (written: string): unknown => whereAddressLeads(written, new URL(written, 'http://localhost').pathname)

  it.each([
    ['/api', []],
    ['/api/diagrams/harbour', ['diagrams', 'harbour']],
    ['/api//diagrams/', ['diagrams']],
    ['http://harbour.test/api/diagrams?as=list', ['diagrams']],
    ['/api/diagrams/./ops', ['diagrams', '.', 'ops']],
    ['/api/diagrams/%2E%2e#quay', ['diagrams', '%2E%2e']],
    ['/api\\diagrams\\..\\health', ['diagrams', '..', 'health']],
    ['http://harbour.test:8080/api/./health', ['.', 'health']],
    ['https://harbour.test/api/x/.', ['x', '.']],
    ['http://diagrams/api/.', ['.']],
    ['//harbour.test/api/x/..', ['x', '..']],
    ['\\\\harbour.test\\api\\x\\..', ['x', '..']],
    ['///harbour.test/api/x/..', ['x', '..']],
    ['////api/api/diagrams/./ops', ['diagrams', '.', 'ops']],
    ['/\\/api/api/./diagrams', ['.', 'diagrams']],
    ['http:///harbour.test/api/./health', ['.', 'health']],
    ['https:////harbour.test/api/x/.', ['x', '.']],
    ['WSS:///harbour.test/api/x/.', ['x', '.']],
    ['ftp:\\\\\\harbour.test/api/x/.', ['x', '.']],
    ['file:///api/x/..', ['x', '..']],
    ['quay:///api/x/.', ['x', '.']],
  ])('%s leads to a route by the parts after api, as they were written', (written, parts) => {
    expect(leads(written)).toEqual({ to: 'route', parts })
  })

  it.each([['/'], ['/index.html'], ['/apis/x'], ['/api/..'], ['/api/../index.html'], ['/%61pi/x'], ['//api/x/./y'], ['http://api/./x'], ['///api/x/./y'], ['///api/api/../diagrams'], ['file:////api/x/.']])('%s leads to the page', (written) => {
    expect(leads(written)).toEqual({ to: 'page' })
  })

  it.each([
    ['/./api/x'],
    ['/x/../api'],
    ['/x/%2e%2E/api/diagrams'],
    ['http://harbour.test/x/../api/diagrams'],
    ['//x/diagrams/../api'],
    ['http:x/../api/diagrams'],
    ['http:/x/../api/diagrams'],
    ['http:api/./diagrams'],
    ['quay:/api/./diagrams'],
    ['\\x\\..\\api\\health'],
    [`${String.fromCodePoint(1)}/api/./health`],
  ])('%s leads nowhere: written, it does not begin under /api', (written) => {
    expect(leads(written)).toEqual({ to: 'nowhere' })
  })

  // After the slashes that a parser of addresses skips stands the host: its name is no part of the path.
  it.each([
    ['///api/diagrams/../api'],
    ['////api/diagrams/../api'],
    ['http:///api/diagrams/../api'],
    ['https:///api/health/../api'],
    ['/\\/api/x/../api/diagrams'],
    ['///api/diagrams/harbour/../../api'],
  ])('%s leads nowhere: the first name after many slashes is the host', (written) => {
    expect(leads(written)).toEqual({ to: 'nowhere' })
  })

  // A scheme that is not of the web has its host after exactly two slashes: a third one begins the path.
  it.each([['file:///../api/diagrams'], ['file:///./api/diagrams'], ['file:///x/%2e%2e/api/diagrams'], ['quay:///../api/diagrams'], ['quay:///x/../api/diagrams']])('%s leads nowhere: its path begins with a part of dots or a name', (written) => {
    expect(leads(written)).toEqual({ to: 'nowhere' })
  })

  it.each([['///../api/diagrams'], ['http:///./api/diagrams'], ['////%2e/api/diagrams'], ['///%2E%2e/api/diagrams']])('%s leads nowhere: a part of dots after three slashes or more is not taken for a host', (written) => {
    expect(leads(written)).toEqual({ to: 'nowhere' })
  })
})

describe('the sentence of a route that is not there', () => {
  it('ends with a nearer place to look where a route has one, and names the address the same way', async () => {
    const skill = 'GET /api/skill lists the files of the skill.'
    expect(await ask('GET', '/api/connect/quay')).toEqual({ status: 404, error: `There is no GET /api/connect/quay. ${skill}` })
    expect(await ask('GET', '/api/connect/.')).toEqual({ status: 404, error: `There is no GET "/api/connect/.". ${skill}` })
    expect(await ask('GET', '/api/skill/%1b%5b31m/%22')).toEqual({ status: 404, error: String.raw`There is no GET "/api/skill/\u001b[31m/\"". ${skill}` })
    expect(await ask('GET', `/api/skill/${'quay'.repeat(2000)}`)).toEqual({ status: 404, error: `There is no GET "/api/skill/${'quay'.repeat(12)}q…". ${skill}` })
    expect(noRouteSaid('POST', '/api/agent/quay', 'See docs/agent.md for the endpoints.')).toBe('There is no POST /api/agent/quay. See docs/agent.md for the endpoints.')
    expect(noRouteSaid('POST', '/api/agent/chats/..', 'See docs/agent.md for the endpoints.')).toBe('There is no POST "/api/agent/chats/..". See docs/agent.md for the endpoints.')
  })

  it('is made in one place for every route of the server: none types it', async () => {
    const server = path.dirname(fileURLToPath(import.meta.url))
    const sources = (await readdir(server, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile() && /\.(?:ts|mjs|js)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name))
    const typed: string[] = []
    const asked: string[] = []
    for (const entry of sources) {
      const name = path.join(entry.parentPath, entry.name)
      const text = await readFile(name, 'utf8')
      const relative = path.relative(server, name).split(path.sep).join('/')
      if (/There is no (?:\$\{[^}]*method\}|GET|POST|PUT|DELETE|PATCH|OPTIONS|HEAD) /.test(text) || text.includes('docs/api.md for the endpoints')) typed.push(relative)
      for (let at = text.indexOf('noRouteSaid('); at >= 0 && relative !== 'addressWritten.ts'; at = text.indexOf('noRouteSaid(', at + 1)) asked.push(relative)
    }
    expect(typed).toEqual(['addressWritten.ts'])
    // The twelve places where a route says that it is not there.
    expect(asked.sort()).toEqual(['agent/index.ts', 'app.ts', 'app.ts', 'brandDoor.ts', 'brandDoor.ts', 'connect.ts', 'extensions.ts', 'linked.ts', 'packInstall/planRoute.ts', 'packs.ts', 'patternRoutes.ts', 'voice/index.ts'])
  })
})
