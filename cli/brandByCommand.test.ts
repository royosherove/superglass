import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { brandFile } from '../server/brands'
import { FONT_LIMITS } from '../src/files/fontRead'
import { madeTtf } from '../src/files/testing/fontMade'
import { CRUMB, SPOKE } from '../src/look/testing/brandsMadeUp'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/** `superglass brand`: the same lines on a folder and on a server, with the same words for an answer. */

let root: string
let shelf: string
let served: string
let server: RunningServer | undefined

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'brand-by-command-'))
  shelf = path.join(root, 'shelf')
  served = path.join(root, 'served')
  await mkdir(shelf)
  await mkdir(served)
  await writeFile(path.join(root, 'crumb.json'), JSON.stringify(CRUMB))
  await writeFile(path.join(root, 'spoke.json'), JSON.stringify(SPOKE))
})
afterEach(async () => {
  await server?.close()
  server = undefined
  await rm(root, { recursive: true, force: true })
})

interface Ran {
  exit: number
  out: string
  err: string
}

/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '[]', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}

/** One line on the folder and on the server: its answer, which is the same on both. */
async function both(...args: string[]): Promise<Ran> {
  server ??= await startServer({ dir: served, port: 0, watch: false })
  const folder = await typed([...args, '--dir', shelf])
  const answered = await typed([...args, '--server', server.url])
  expect(answered).toEqual(folder)
  return folder
}

const LAID = 'On a whole drawing: { "op": "setSettings", "brand": "crumb" }'

describe('superglass brand', () => {
  it('keeps a brand under the name of its file, lists it, prints it and removes it', async () => {
    expect((await both('brand')).out).toContain('This workspace has no brand yet. superglass brand from <diagram> --as <id> takes it from a diagram that looks right')
    expect(await both('brand', 'add', 'crumb.json')).toEqual({ exit: EXIT.ok, out: `Kept the brand "crumb": "Crumb & Kettle", 4 colours, 3 rules.\n${LAID}\nA new diagram in it: ${commandName()} new "<name>" --brand crumb`, err: expect.stringContaining('gets the automatic ink there') })
    expect((await both('brand')).out).toBe(`crumb  "Crumb & Kettle", 4 colours, 3 rules, font "Kettle Sans"\n\n${LAID}`)
    expect(JSON.parse((await both('brand', 'show', 'crumb')).out)).toEqual(CRUMB)
    expect(JSON.parse(await readFile(path.join(shelf, brandFile('crumb')), 'utf8'))).toEqual(CRUMB)
    expect((await both('brand', 'remove', 'crumb')).out).toContain('Removed the brand "crumb".')
    expect((await both('brand', 'show', 'crumb')).exit).toBe(EXIT.notFound)
  })

  it('leaves a brand that stands but with --replace, and takes another id with --as', async () => {
    await both('brand', 'add', 'crumb.json')
    const refused = await both('brand', 'add', 'spoke.json', '--as', 'crumb')
    expect(refused.exit).toBe(EXIT.refused)
    expect(refused.err).toContain('There is a brand "crumb" already, and it was left as it is.')
    // Another brand in its place is for good, and it is said before it happens: in the refusal and in the help.
    expect(refused.err).toContain('To put this one in its place, with no undo: --replace')
    expect((await typed(['brand', '--help'])).out.match(/There is no undo\./g)).toHaveLength(2)
    expect((await both('brand', 'add', 'spoke.json', '--as', 'crumb', '--replace')).out).toContain('Replaced the brand "crumb": "Spoke & Wheel"')
  })

  it('says every fault of a brand, and of a line', async () => {
    await writeFile(path.join(root, 'torn.json'), '{')
    await writeFile(path.join(root, 'wrong.json'), JSON.stringify({ ...CRUMB, name: '', shapes: [{ where: {}, style: { fill: 'plumm' } }] }))
    expect((await both('brand', 'add', 'torn.json')).err).toContain('is not JSON. A brand begins so:')
    expect((await both('brand', 'add', 'wrong.json')).err).toContain('The brand has 2 faults, and nothing was kept')
    expect((await both('brand', 'add', 'gone.json')).exit).toBe(EXIT.notFound)
    for (const [line, says] of [
      [['brand', 'crumb'], `To print a brand: ${commandName()} brand show <id>.`],
      [['brand', 'show'], `Give it so: ${commandName()} brand show <id>`],
      [['brand', 'show', 'crumb', '--replace'], '--replace goes with "brand add"'],
    ] as const) {
      const ran = await typed([...line, '--dir', shelf])
      expect([ran.exit, ran.err]).toEqual([EXIT.usage, expect.stringContaining(says)])
    }
  })

  it('gives a brand its font from files of this computer, and sends nothing where one of them is refused', async () => {
    const files = { 'kettle.ttf': madeTtf(), 'bold.ttf': madeTtf({ width: () => 610 }), 'closed.ttf': madeTtf({ allows: 2 }), 'photo.ttf': Uint8Array.of(0x89, 0x50, 0x4e, 0x47), 'large.ttf': new Uint8Array(FONT_LIMITS.bytes + 1) }
    for (const [name, bytes] of Object.entries(files)) await writeFile(path.join(root, name), bytes)
    await both('brand', 'add', 'spoke.json')
    const refused = await both('brand', 'font', 'spoke', 'closed.ttf', '--bold', 'photo.ttf')
    expect([refused.exit, refused.err]).toEqual([EXIT.refused, expect.stringContaining('"closed.ttf": This font says that it may not be put into files (fsType 2). Use one that may, or ask its maker for such a licence. "photo.ttf": This is no .ttf or .woff font.')])
    expect((await both('brand', 'font', 'spoke', 'large.ttf')).err).toContain('"large.ttf" holds more than a font of a brand may: 512 KB.')
    expect(JSON.parse((await both('brand', 'show', 'spoke')).out)).toEqual(SPOKE)
    const given = await both('brand', 'font', 'spoke', 'kettle.ttf', '--bold', 'bold.ttf')
    expect([given.exit, given.out.split('\n').slice(0, 2)]).toEqual([EXIT.ok, ['The brand "spoke" has the font "Kettle Sans", regular: brands/spoke.regular.ttf, 95 letters measured.', 'The brand "spoke" has the font "Kettle Sans", bold: brands/spoke.bold.ttf, 95 letters measured.']])
    expect(JSON.parse((await both('brand', 'show', 'spoke')).out).font).toEqual({ name: 'Kettle Sans', regular: 'spoke.regular.ttf', bold: 'spoke.bold.ttf' })
    expect((await both('brand', 'font', 'spoke', 'bold.ttf')).err).toContain('with no undo: --replace')
    expect((await both('brand', 'font', 'spoke', 'bold.ttf', '--name', 'Spoke Sans', '--replace')).out).toContain('has the font "Spoke Sans", regular')
    for (const line of [['font', 'spoke'], ['show', 'spoke', 'kettle.ttf']]) expect((await typed(['brand', ...line, '--dir', shelf])).exit).toBe(EXIT.usage)
  })

  it('lays a brand by its name through apply', async () => {
    await both('brand', 'add', 'crumb.json')
    await writeFile(path.join(root, 'ops.json'), JSON.stringify([{ op: 'addShape', id: 'oven', kind: 'box' }, { op: 'setSettings', brand: 'crumb' }]))
    for (const place of [['--dir', shelf], ['--server', server!.url]]) {
      await typed(['new', 'Bakery', ...place])
      expect((await typed(['apply', 'bakery', 'ops.json', ...place])).out).toContain('Brand "Crumb & Kettle"')
      expect((await typed(['show', 'bakery', ...place])).out).toContain('#4a1d3f')
    }
  }, 20_000)

  it('takes a brand out of a diagram that looks right, by its id or its name', async () => {
    const styled = [{ op: 'addShape', id: 'oven', kind: 'box', style: { fill: '#4a1d3f' } }, { op: 'addShape', id: 'rack', kind: 'box', style: { fill: '#4a1d3f' } }, { op: 'setSettings', background: '#f7f1e5' }]
    await writeFile(path.join(root, 'styled.json'), JSON.stringify(styled))
    server ??= await startServer({ dir: served, port: 0, watch: false })
    for (const place of [['--dir', shelf], ['--server', server.url]]) await typed(['new', 'Morning Orders', '--from-ops', 'styled.json', ...place])
    const kept = await both('brand', 'from', 'Morning Orders', '--as', 'crumb', '--name', 'Crumb & Kettle')
    expect(kept.out.split('\n').slice(0, 4)).toEqual(['Kept the brand "crumb": "Crumb & Kettle", 2 colours, 1 rule.', 'Taken from the diagram:', '- background #f7f1e5', '- "box": fill #4a1d3f'])
    expect((await both('brand', 'from', 'morning-orders', '--as', 'crumb')).err).toContain('There is a brand "crumb" already')
    await writeFile(path.join(root, 'logo.svg'), '<svg viewBox="0 0 40 20"><rect width="40" height="20" fill="#b5482a"/></svg>')
    expect((await both('brand', 'from', 'morning-orders', '--as', 'crumb', '--logo', 'logo.svg', '--replace')).out).toContain('- the logo that was sent')
    expect((await both('brand', 'add', 'spoke.json', '--logo', 'logo.svg')).exit).toBe(0)
    expect((await both('brand')).out.match(/, a logo/g)).toHaveLength(2)
    expect((await both('brand', 'show', 'crumb', '--logo', 'logo.svg')).err).toContain('--logo goes with "brand add" and "brand from".')
    expect((await both('brand', 'from', 'morning-orders')).err).toContain('Say the id to keep it under:')
    expect((await typed(['brand', 'from', './styled.superglass.json', '--as', 'x', '--dir', shelf])).err).toContain('is a file: name the diagram by its id')
    expect((await typed(['brand', 'from', 'evening', '--as', 'x', '--dir', shelf])).exit).toBe(EXIT.notFound)
  })

  it('makes a diagram in a brand: empty, of operations, of a folder of them, of a file of another tool, and as a file', async () => {
    await both('brand', 'add', 'crumb.json')
    await typed(['brand', 'add', 'crumb.json', '--dir', root])
    const oven = [{ op: 'addShape', id: 'oven', kind: 'box' }]
    await mkdir(path.join(root, 'ops'))
    await writeFile(path.join(root, 'oven.json'), JSON.stringify(oven))
    await writeFile(path.join(root, 'ops', 'noon.ops.json'), JSON.stringify(oven))
    await writeFile(path.join(root, 'night.mmd'), 'flowchart LR\n  oven[Oven] --> rack[Rack]\n')
    const wears = async (...line: string[]): Promise<void> => {
      const { settings, nodes } = JSON.parse((await typed(['show', ...line])).out) as { settings: { brand?: object }; nodes: Record<string, { style: { fill: string } }> }
      expect(settings.brand).toMatchObject({ id: 'crumb', name: 'Crumb & Kettle' })
      expect(new Set(Object.values(nodes).map(({ style }) => style.fill))).toEqual(new Set(Object.keys(nodes).length === 0 ? [] : ['#4a1d3f']))
    }
    for (const place of [['--dir', shelf], ['--server', server!.url]]) {
      expect((await typed(['new', 'Dawn', '--brand', 'crumb', ...place])).exit).toBe(EXIT.ok)
      expect((await typed(['new', 'Morning', '--from-ops', 'oven.json', '--brand', 'crumb', ...place])).out).toContain('Brand "Crumb & Kettle"')
      expect((await typed(['new', '--from-ops', 'ops', '--brand', 'crumb', ...place])).exit).toBe(EXIT.ok)
      expect((await typed(['new', 'Night', '--from', 'night.mmd', '--brand', 'crumb', ...place])).out).toContain('Brand "Crumb & Kettle"')
      for (const id of ['dawn', 'morning', 'noon', 'night']) await wears(id, ...place)
      const refused = await typed(['new', 'Dusk', '--brand', 'crumbs', ...place])
      expect([refused.exit, refused.err]).toEqual([EXIT.refused, expect.stringContaining('Did you mean "crumb"?')])
    }
    await typed(['new', 'evening.json', '--from-ops', 'oven.json', '--brand', 'crumb'])
    await wears('./evening.json')
    await typed(['new', 'late.json', '--from', 'night.mmd', '--brand', 'crumb'])
    await wears('./late.json')
  }, 30_000)

  it('asks a server nothing about an id that no brand can have, and says which one can', async () => {
    for (const id of ['.', '..', 'Crumb Two']) {
      for (const line of [['show', id], ['remove', id], ['add', 'crumb.json', '--as', id]]) {
        const { exit, err } = await both('brand', ...line)
        expect([exit, err], `${line.join(' ')}`).toEqual([EXIT.refused, expect.stringContaining('The id of a brand has 1 to 80 lower-case letters')])
      }
    }
  })

  it('says of an answer that is none of a brand that no server of the app is there', async () => {
    const odd = createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(req.url?.startsWith('/api/health') ? { ok: true, name: 'superglass', workspace: served } : { ok: true }))
    })
    await new Promise<void>((done) => odd.listen(0, '127.0.0.1', done))
    const { port } = odd.address() as { port: number }
    for (const line of [[], ['show', 'crumb'], ['add', 'crumb.json'], ['remove', 'crumb']]) {
      const ran = await typed(['brand', ...line, '--server', `http://127.0.0.1:${port}`])
      expect([ran.exit, ran.out, ran.err], line.join(' ')).toEqual([EXIT.unavailable, '', expect.stringContaining('what answered there is not a Superglass server')])
    }
    await new Promise((done) => odd.close(done))
  })

  it('says of a server that knows no brands that it is of an older build', async () => {
    const older = createServer((req, res) => {
      const health = req.url?.startsWith('/api/health')
      res.writeHead(health ? 200 : 404, { 'content-type': 'application/json' })
      res.end(JSON.stringify(health ? { ok: true, name: 'superglass', workspace: served } : { error: 'There is no such route: GET /api/brands.' }))
    })
    await new Promise<void>((done) => older.listen(0, '127.0.0.1', done))
    const { port } = older.address() as { port: number }
    const ran = await typed(['brand', '--server', `http://127.0.0.1:${port}`])
    await new Promise((done) => older.close(done))
    expect(ran.err).toContain('runs an older build than this command and does not know "brand"')
  })
})
