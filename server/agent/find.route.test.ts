import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { SLOW_RUNNER } from '../testing/slowRunner'
import { MOST_PLACES_BODY } from './find'
import { homeFolders, startFolder } from './folder'

/**
 * `POST /api/agent/file-places`, end to end: a real server on a free port of this computer, a workspace and a
 * home folder that these cases make, and agents of a config file of their own. No case sends a message and
 * none starts an agent. How the search walks and what it matches is held in ./find.test.ts.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
const ADDRESS = '/api/agent/file-places'
/** The time of change every file of these cases is given, in milliseconds. */
const WHEN = 1_700_000_000_123

let root: string
let home: string
/** A folder of a project, with a word of its own in its name. */
let project: string
let diagrams: string
let server: RunningServer
let base: string
let homeBefore: string | undefined
/** Every line that anything writes to the server's log. */
const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)

async function file(under: string, text = 'four'): Promise<void> {
  const at = path.join(project, under)
  await mkdir(path.dirname(at), { recursive: true })
  await writeFile(at, text)
  await utimes(at, new Date(WHEN), new Date(WHEN))
}

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'file-places-')))
  home = path.join(root, 'home')
  project = path.join(root, 'folderword')
  diagrams = path.join(root, 'diagrams')
  const appDir = path.join(root, 'app')
  for (const folder of [path.join(home, '.ssh'), diagrams, appDir]) await mkdir(folder, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  await file('site/nameword.html')
  await file('notes.txt')
  const recipe = { program: process.execPath, args: [FAKE, '--text', '{prompt}'], output: 'text' }
  const harnesses = [
    { id: 'fake', name: 'Fake agent', ...recipe },
    { id: 'with-files', name: 'Agent with files', ...recipe, files: [{ path: 'settings.json', text: '{}' }] },
  ]
  await writeFile(path.join(diagrams, 'agent.json'), JSON.stringify({ default: 'fake', harnesses }))
  homeBefore = process.env.HOME
  process.env.HOME = home
  server = await startServer({ dir: diagrams, port: 0, appDir })
  base = server.url
})

afterEach(() => {
  log.mockClear()
})

afterAll(async () => {
  await server.close()
  if (homeBefore === undefined) delete process.env.HOME
  else process.env.HOME = homeBefore
  log.mockRestore()
  await rm(root, { recursive: true, force: true })
})

interface Answer {
  status: number
  body: { files?: unknown; error?: string; code?: string }
}

interface Sent {
  answered: Promise<Answer>
  /** Sends the rest of a body that was held back. */
  finish: () => void
}

/** A request with exactly these headers. `held`: the body is announced whole and its last byte is held back until `finish`. */
function send(method: string, headers: Record<string, string>, text = '', held = false): Sent {
  const { hostname, port } = new URL(base)
  let finish: () => void = () => undefined
  const answered = new Promise<Answer>((resolve, reject) => {
    const sent = request({ hostname, port, path: ADDRESS, method, headers: { 'Content-Type': 'application/json', ...headers } }, (response) => {
      let said = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        said += chunk
      })
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(said) }))
    })
    sent.on('error', reject)
    if (!held) return sent.end(text)
    sent.setHeader('Content-Length', Buffer.byteLength(text))
    sent.write(text.slice(0, -1))
    finish = () => sent.end(text.slice(-1))
  })
  return { answered, finish }
}

/** What the app's own page sends: the page was served from the very address the request goes to. */
const ownPage = (): Record<string, string> => ({ Host: new URL(base).host, Origin: base, 'Sec-Fetch-Site': 'same-origin' })
const asked = (name: string, size = 4, modified = WHEN) => ({ name, size, modified })
const ask = (body: unknown): Promise<Answer> => send('POST', ownPage(), JSON.stringify(body)).answered
/** The lines of the log that a search wrote: one for each search that began. */
const searches = (): string[] => log.mock.calls.map((call) => call.map(String).join(' '))

describe('POST /api/agent/file-places from the app\'s own page', () => {
  it('answers where each file lies under the folder, in the order of the request, and nothing else', async () => {
    const { status, body } = await ask({ folder: project, files: [asked('nameword.html'), asked('nowhere.png'), asked('notes.txt')] })
    expect(status).toBe(200)
    expect(body).toEqual({ files: [{ place: path.join('site', 'nameword.html') }, { place: null, look: 'whole' }, { place: 'notes.txt' }] })
  })

  it('writes one line to the log for a search: counts and the time, never a name or a path, also where a folder cannot be listed', async () => {
    const closed = path.join(project, 'closedword')
    await mkdir(closed)
    await chmod(closed, 0)
    try {
      const { body } = await ask({ folder: project, files: [asked('nameword.html'), asked('nowhere.png')] })
      expect(body).toEqual({ files: [{ place: path.join('site', 'nameword.html') }, { place: null, look: 'part' }] })
    } finally {
      await chmod(closed, 0o700)
      await rm(closed, { recursive: true })
    }
    expect(searches()).toHaveLength(1)
    expect(searches()[0]).toMatch(/^File search: 2 asked, 1 found, 4 names read, \d+ ms; passed over what it could not read\.$/)
  })

  it('answers a file of the name with another size as it answers no file', async () => {
    const other = await ask({ folder: project, files: [asked('notes.txt', 5)] })
    expect(other).toEqual(await ask({ folder: project, files: [asked('nowhere.txt')] }))
    expect(other.body).toEqual({ files: [{ place: null, look: 'whole' }] })
  })

  it('runs one search at a time: a second request is told so and reads nothing', async () => {
    const first = send('POST', ownPage(), JSON.stringify({ folder: project, files: [asked('notes.txt')] }), true)
    // Asked until the first request has the slot, with a body that begins no search wherever it is read.
    const second = await vi.waitFor(async () => {
      const answer = await ask({})
      expect(answer.status).toBe(409)
      return answer
    }, SLOW_RUNNER)
    expect(second.body).toEqual({ error: 'Another search for files is running. Ask again when it has ended.', code: 'file-places-busy' })
    expect(searches()).toEqual([])
    first.finish()
    expect((await first.answered).body).toEqual({ files: [{ place: 'notes.txt' }] })
    expect((await ask({ folder: project, files: [asked('notes.txt')] })).status).toBe(200)
  })

  it('keeps nothing: the workspace and its chats hold what they held', async () => {
    const held = async (): Promise<string[]> => {
      const names = await readdir(diagrams, { recursive: true })
      return Promise.all(names.sort().map(async (name) => `${name} ${(await stat(path.join(diagrams, name))).size}`))
    }
    const before = await held()
    await ask({ folder: project, files: [asked('nameword.html')] })
    expect(await held()).toEqual(before)
  })
})

describe('POST /api/agent/file-places refuses a folder as a message refuses it, and searches nothing', () => {
  /** What the check of the folder of a message answers for this folder and the agent "fake". */
  const ofAMessage = async (folder: unknown) => {
    const refusal = await startFolder(folder, { tutorial: false, thisComputerOnly: true, recipe: { name: 'Fake agent' }, homes: homeFolders() })
    return 'status' in refusal ? { status: refusal.status, body: { error: refusal.error, code: refusal.code } } : refusal
  }

  it.each([
    ['the home folder', (): unknown => home, 403, 'folder-too-wide'],
    ['a folder of keys in it', (): unknown => path.join(home, '.ssh'), 403, 'folder-too-wide'],
    ['a folder that is not there', (): unknown => path.join(project, 'gone'), 422, 'folder-not-found'],
    ['a file', (): unknown => path.join(project, 'notes.txt'), 422, 'folder-not-found'],
    ['a path that is not whole', (): unknown => 'code/shop', 400, 'bad-folder'],
    ['a folder that is no text', (): unknown => 7, 400, 'bad-folder'],
  ] as const)('%s', async (_what, folder, status, code) => {
    const answer = await ask({ folder: folder(), files: [asked('notes.txt')] })
    expect([answer.status, answer.body.code]).toEqual([status, code])
    expect(answer).toEqual(await ofAMessage(folder()))
    expect(searches()).toEqual([])
  })

  it('an agent that works in no folder of yours', async () => {
    const { status, body } = await ask({ folder: project, harness: 'with-files', files: [asked('notes.txt')] })
    expect([status, body.code]).toEqual([422, 'harness-no-folder'])
    expect(body.error).toMatch(/^Agent with files cannot work in a folder of yours yet/)
    expect(searches()).toEqual([])
  })

  it('an agent that is on no list', async () => {
    const { status, body } = await ask({ folder: project, harness: 'nobody', files: [asked('notes.txt')] })
    expect([status, body.code]).toEqual([400, 'unknown-harness'])
    expect(searches()).toEqual([])
  })

  it.each([[undefined], [null], ['']])('no folder (%j), in a sentence of its own', async (folder) => {
    const { status, body } = await ask({ folder, files: [asked('notes.txt')] })
    expect(status).toBe(400)
    expect(body).toEqual({ error: 'A search for files needs "folder": the whole path of the folder to look in.', code: 'file-places-need-folder' })
    expect(searches()).toEqual([])
  })
})

describe('POST /api/agent/file-places searches nothing', () => {
  const good = (): string => JSON.stringify({ folder: project, files: [asked('notes.txt')] })
  const nothingSearched = (): void => expect(searches()).toEqual([])

  it('for a request that names no page: a program is not the app', async () => {
    const { status, body } = await send('POST', { Host: new URL(base).host }, good()).answered
    expect(status).toBe(403)
    expect(body).toEqual({ error: 'A search for files is run only for the Superglass app that this server serves: a request must say that it comes from that page.', code: 'file-places-need-the-app' })
    nothingSearched()
  })

  it.each([['http://localhost:9999'], ['http://127.0.0.1:1']])('for another page served on this computer (%s)', async (origin) => {
    const { status, body } = await send('POST', { Host: new URL(base).host, Origin: origin }, good()).answered
    expect(status).toBe(403)
    expect(body.error).toMatch(/not other web pages/)
    nothingSearched()
  })

  it('for a page of another site', async () => {
    for (const origin of ['https://example.com', 'null']) expect((await send('POST', { Host: new URL(base).host, Origin: origin }, good()).answered).status, origin).toBe(403)
    expect((await send('POST', { ...ownPage(), 'Sec-Fetch-Site': 'cross-site' }, good()).answered).status).toBe(403)
    nothingSearched()
  })

  it('says its code only to a request that names no page, as docs/agent.md says: the app\'s own page is known by Origin and Sec-Fetch-Site', async () => {
    const answerOf = async (headers: Record<string, string>): Promise<[number, string | undefined]> => {
      const { status, body } = await send('POST', { Host: new URL(base).host, ...headers }, good()).answered
      return [status, body.code]
    }
    const fromThere: Record<string, string>[] = [{}, { 'Sec-Fetch-Site': 'none' }, { 'Sec-Fetch-Site': 'same-origin' }]
    // The app's own page: its Origin is the address the request goes to, and Sec-Fetch-Site is not sent, none or same-origin.
    for (const site of fromThere) expect(await answerOf({ Origin: base, ...site }), JSON.stringify(site)).toEqual([200, undefined])
    log.mockClear()
    // No page is named: the code of this address.
    for (const site of fromThere) expect(await answerOf(site), JSON.stringify(site)).toEqual([403, 'file-places-need-the-app'])
    // Another page is named, or the request is marked as coming from one: refused before this address, with no code.
    const fromElsewhere: Record<string, string>[] = [
      { Origin: base, 'Sec-Fetch-Site': 'cross-site' },
      { Origin: base, 'Sec-Fetch-Site': 'same-site' },
      { 'Sec-Fetch-Site': 'cross-site' },
      { 'Sec-Fetch-Site': 'same-site' },
      { Origin: 'http://127.0.0.1:1', 'Sec-Fetch-Site': 'same-origin' },
      { Origin: 'https://example.com' },
    ]
    for (const headers of fromElsewhere) expect(await answerOf(headers), JSON.stringify(headers)).toEqual([403, undefined])
    nothingSearched()
    const page = (await readFile(new URL('../../docs/agent.md', import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    expect(page).toContain('with `"code": "file-places-need-the-app"` for a request that names no page: it sends no `Origin`, as a program sends none.')
    expect(page).toContain('or a `Sec-Fetch-Site` other than `same-origin` or `none`, gets `403`, whatever it asks for')
  })

  it('for a request addressed to another name than this computer\'s own', async () => {
    expect((await send('POST', { Host: 'evil.example', Origin: 'http://evil.example' }, good()).answered).status).toBe(403)
    nothingSearched()
  })

  it('for anything but a POST', async () => {
    expect((await send('GET', ownPage()).answered).status).toBe(405)
    nothingSearched()
  })

  it.each([
    ['nine files', { files: Array.from({ length: 9 }, () => asked('notes.txt')) }],
    ['no files', { files: [] }],
    ['a name with a folder in it', { files: [asked('site/nameword.html')] }],
    ['a size that is no whole number', { files: [asked('notes.txt', 1.5)] }],
  ])('for a body that is not in the form: %s', async (_what, body) => {
    const answer = await ask({ folder: project, ...body })
    expect([answer.status, answer.body.code]).toEqual([400, 'bad-file-places'])
    nothingSearched()
  })

  it('for a body that is no JSON', async () => {
    expect((await send('POST', ownPage(), '{ "folder": ').answered).status).toBe(400)
    nothingSearched()
  })

  it('for a body over its bound, with or without its length said, in a sentence that names the bound', async () => {
    const large = JSON.stringify({ folder: project, files: [asked('notes.txt')], more: 'x'.repeat(MOST_PLACES_BODY) })
    const tooLarge = { status: 413, body: { error: 'The request is larger than a search for files takes (64 KB). Ask about fewer files.', code: 'file-places-too-large' } }
    expect(await send('POST', ownPage(), large).answered).toEqual(tooLarge)
    expect(await send('POST', { ...ownPage(), 'Transfer-Encoding': 'chunked' }, large).answered).toEqual(tooLarge)
    nothingSearched()
  })
})
