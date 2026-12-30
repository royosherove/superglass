import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer, Workspace } from '../server'
import type { RunningServer } from '../server'
import { TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/** `new --from-ops <folder>` at a server that stands elsewhere, or is of an earlier version, or whose answer does not come: what is said is what is so. */

let root: string
let shelf: string
let server: RunningServer
let front: Server

/** How the server is changed on the way: words of a request that it does not know, a folder that is not on this computer, and answers that do not come. */
let passedOver: string[]
let far: boolean
let unanswered: (sent: Record<string, unknown>) => boolean

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'folder-elsewhere-'))
  shelf = path.join(root, 'shelf')
  await mkdir(shelf)
  await mkdir(path.join(root, 'ops'))
  passedOver = []
  far = true
  unanswered = () => false
  server = await startServer({ dir: shelf, port: 0, appDir: path.join(root, 'no-app'), watch: false })
  front = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      void (async () => {
        const sent = chunks.length === 0 ? undefined : (JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>)
        const known = sent && Object.fromEntries(Object.entries(sent).filter(([word]) => !passedOver.includes(word)))
        const answer = await fetch(server.url + req.url, { method: req.method, ...(known && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(known) }) })
        const said = (await answer.json()) as Record<string, unknown>
        if (sent && unanswered(sent)) return void req.socket.destroy()
        res.writeHead(answer.status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(req.url === '/api/health' && far ? { ...said, workspace: '/srv/far' } : said))
      })()
    })
  })
  await new Promise<void>((done) => front.listen(0, '127.0.0.1', done))
})
afterEach(async () => {
  front.closeAllConnections()
  await new Promise((done) => front.close(done))
  await server.close()
  await rm(root, { recursive: true, force: true })
})

const at = (): string => `http://127.0.0.1:${(front.address() as AddressInfo).port}`
/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(...args: string[]) {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '[]', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), last: out.join('\n').split('\n').at(-1), err: err.join('\n') }
}
const make = (...more: string[]) => typed('new', '--from-ops', 'ops', '--server', at(), ...more)
const box = (id: string) => ({ op: 'addShape', kind: 'box', id, label: id })
async function lay(files: Record<string, unknown[]>): Promise<void> {
  for (const [id, ops] of Object.entries(files)) await writeFile(path.join(root, 'ops', `${id}.ops.json`), JSON.stringify(ops))
}
const standing = async (): Promise<string[]> => (await readdir(shelf)).filter((name) => !name.startsWith('.')).sort().map((name) => name.replace(TECH.drawing.written, ''))
const bytes = (id: string): Promise<string> => readFile(path.join(shelf, `${id}${TECH.drawing.written}`), 'utf8')

const THREE = { bread: [box('oven')], cakes: [box('icing')], rye: [box('sour')] }

describe('at a server of an earlier version', () => {
  it('a dry run that was none ends with what the server wrote', async () => {
    passedOver = ['dryRun']
    await lay(THREE)
    const { exit, last, err, out } = await make('--dry-run')
    expect([exit, last]).toEqual([EXIT.unavailable, 'This was no dry run: the server wrote bread. 2 not tried.'])
    expect(out).not.toContain('nothing was made')
    expect(err).toContain('It made the diagram: "bread".')
    expect(await standing()).toEqual(['bread'])
  })

  it('and --json says so too', async () => {
    passedOver = ['dryRun']
    await lay(THREE)
    expect(JSON.parse((await make('--dry-run', '--json')).out)).toMatchObject({ made: true, dryRun: true, done: 0, notTried: 2 })
  })

  it('"strict" that was passed over ends with what the server wrote', async () => {
    passedOver = ['strict']
    await lay(THREE)
    const { exit, last } = await make('--strict')
    expect([exit, last]).toEqual([EXIT.unavailable, 'Made 0 of 3. Written, but not held to --strict: bread. 2 not tried.'])
    expect(await standing()).toEqual(['bread'])
  })

  it('a question about a diagram that stands, taken as an order, says which was replaced and what takes it back', async () => {
    await lay(THREE)
    await make()
    const before = await bytes('bread')
    await lay({ bread: [box('proof')] })
    passedOver = ['dryRun']
    const { exit, err } = await make('--replace')
    const undo = `${commandName()} undo "bread" --server ${at()}`
    expect(exit).toBe(EXIT.unavailable)
    expect(err).toContain(`It replaced the diagram "bread". ${undo} takes it back.`)
    expect(await bytes('bread')).not.toBe(before)
    await typed('undo', 'bread', '--server', at())
    expect(await bytes('bread')).toBe(before)
  })
})

describe('at a server on another computer', () => {
  it('--strict says why a link to a later diagram of the folder was refused, and the line that then makes it', async () => {
    const plan = [{ op: 'addShape', id: 'plan', concept: 'linked-diagram', label: 'Plan', linkedDiagram: 'zest' }]
    await lay({ plan, zest: [box('lemon')] })
    const tried = await make('--strict', '--dry-run')
    expect(tried.out).toContain('there a link to a diagram of this folder is a warning until that diagram is made.\nDry run: nothing was made.')
    const first = await make('--strict')
    expect([first.exit, first.last]).toEqual([EXIT.refused, 'Made 1 of 2. Not made: plan. A command on it finds no diagram.'])
    expect(first.out).toContain('Where that was all, run the same command again with --replace.')
    const second = await make('--strict', '--replace')
    expect([second.exit, second.last]).toEqual([EXIT.ok, 'Made 1 of 2, 1 already there.'])
    expect(await standing()).toEqual(['plan', 'zest'])
  })

  it('makes an original before the diagram that holds its copy, and a dry run says that a copy waits for it', async () => {
    await lay({ box: [box('shelf'), { op: 'insertDiagram', from: 'zest', shape: 'shelf' }], zest: [box('lemon')] })
    const tried = await make('--dry-run')
    expect(tried.exit).toBe(EXIT.refused)
    expect(tried.out).toContain('there a copy of a diagram of this folder is tried once that diagram is made.\nDry run: nothing was made. 1 of 2 files can be made. Refused: box.')
    const { exit, last } = await make()
    expect([exit, last]).toEqual([EXIT.ok, 'Made 2 of 2.'])
  })
})

describe('where the answer to a write does not come', () => {
  it('says that it is not known whether the diagram was written, and what shows it', async () => {
    await lay(THREE)
    far = false
    await make()
    const before = await bytes('cakes')
    await lay({ bread: [box('proof')], cakes: [box('cream')], rye: [box('seed')] })
    unanswered = ({ id, dryRun }) => id === 'cakes' && dryRun !== true
    const { exit, last, out } = await make('--replace')
    expect([exit, last]).toEqual([EXIT.unavailable, 'Made 1 of 3. Not known: cakes. 1 not tried.'])
    expect(out).toContain(`Not known whether it was written: cakes. To see what stands there: ${commandName()} outline "cakes" --server "${at()}"`)
    expect(await bytes('cakes')).not.toBe(before)
  })

  it('says so too in a folder, where the disk fails after the drawing was laid', async () => {
    await lay(THREE)
    const { create } = Workspace.prototype
    const failing = vi.spyOn(Workspace.prototype, 'create').mockImplementation(async function (this: Workspace, ...sent) {
      const made = await create.apply(this, sent)
      if (made.id === 'cakes') throw Object.assign(new Error('EIO: i/o error, stat'), { code: 'EIO' })
      return made
    })
    const { exit, last, out } = await typed('new', '--from-ops', 'ops', '--dir', shelf)
    failing.mockRestore()
    expect([exit, last]).toEqual([EXIT.failed, 'Made 2 of 3. Not known: cakes.'])
    expect(out).not.toContain('finds no diagram')
    expect(await standing()).toEqual(['bread', 'cakes', 'rye'])
  })

  it('and says of a new one no more than that', async () => {
    await lay(THREE)
    unanswered = ({ id }) => id === 'cakes'
    const { last, out } = await make()
    expect(last).toBe('Made 1 of 3. Not known: cakes. 1 not tried.')
    expect(out).not.toContain('finds no diagram')
    expect(await standing()).toEqual(['bread', 'cakes'])
    unanswered = () => true
    expect((await make('--dry-run', '--skip-refused')).last).toBe('Dry run: nothing was made. 0 of 3 files can be made. Refused: bread, cakes. No answer for: rye.')
  })
})

