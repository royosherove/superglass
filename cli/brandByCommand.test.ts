import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { brandFile } from '../server/brands'
import { FONT_LIMITS } from '../src/files/fontRead'
import { madeTtf } from '../src/files/testing/fontMade'
import { CRUMB, SPOKE } from '../src/look/testing/brandsMadeUp'
import { BRAND_ANSWER_MOST, BRAND_WITHIN } from './brandsAsked'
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

/** One line on the folder and on the server: its answer, which is the same on both but for the place behind a command that it names, taken off here. */
async function both(...args: string[]): Promise<Ran> {
  server ??= await startServer({ dir: served, port: 0, watch: false })
  const folder = await typed([...args, '--dir', shelf])
  const answered = await typed([...args, '--server', server.url])
  const bare = (ran: Ran, place: string): Ran => ({ ...ran, out: ran.out.replaceAll(place, ''), err: ran.err.replaceAll(place, '') })
  const same = bare(folder, ` --dir "${shelf}"`)
  expect(bare(answered, ` --server "${server.url}"`)).toEqual(same)
  return same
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

  it.each([
    ['a folder', async () => ['--dir', shelf]],
    ['a server', async () => ['--server', (server ??= await startServer({ dir: served, port: 0, watch: false })).url]],
  ])('puts the font of a brand into an SVG and into the block of a page, on %s', async (_, where) => {
    const on = await where()
    await writeFile(path.join(root, 'kettle.ttf'), madeTtf())
    await typed(['brand', 'add', path.join(root, 'crumb.json'), '--as', 'crumb', ...on])
    expect(await typed(['brand', 'font', 'crumb', path.join(root, 'kettle.ttf'), ...on])).toMatchObject({ exit: EXIT.ok })
    expect(await typed(['new', 'Bakery', '--brand', 'crumb', ...on])).toMatchObject({ exit: EXIT.ok })
    expect(await typed(['add-shape', 'bakery', '--label', 'Bread oven', ...on])).toMatchObject({ exit: EXIT.ok })
    const svg = path.join(root, 'bakery.svg')
    expect(await typed(['export', 'bakery', '--format', 'svg', '--out', svg, ...on])).toMatchObject({ exit: EXIT.ok })
    expect(await readFile(svg, 'utf8')).toContain('url(data:font/ttf;base64,')
    expect(JSON.stringify(await typed(['export', 'bakery', '--format', 'svg', '--out', `${svg}2`, '--json', ...on]))).toContain('The file holds the letters of the font')
    const block = await typed(['embed', 'bakery', ...on])
    expect([block.exit, /"fonts":\{"[0-9a-f]{64}":"AAEAAAAK[^"]{400,}"\}/.test(block.out)]).toEqual([EXIT.ok, true])
    expect(block.err).toContain("The block holds the letters of the brand's font that the diagram uses.")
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

  it('keeps neither font file where the second has no place', async () => {
    for (const [name, bytes] of Object.entries({ 'kettle.ttf': madeTtf(), 'bold.ttf': madeTtf({ width: () => 610 }) })) await writeFile(path.join(root, name), bytes)
    await both('brand', 'add', 'spoke.json')
    for (const place of [shelf, served]) await writeFile(path.join(place, 'brands', 'spoke.bold.ttf'), madeTtf({ width: () => 700 }))
    const refused = await both('brand', 'font', 'spoke', 'kettle.ttf', '--bold', 'bold.ttf')
    expect([refused.exit, refused.err]).toEqual([EXIT.refused, expect.stringMatching(/brands\/spoke\.bold\.ttf lies there already.* Neither file was kept\./s)])
    for (const place of [shelf, served]) expect((await readdir(path.join(place, 'brands'))).sort()).toEqual([path.basename(brandFile('spoke')), 'spoke.bold.ttf'].sort())
    expect((await both('brand', 'font', 'spoke', 'kettle.ttf', '--bold', 'bold.ttf', '--replace')).exit).toBe(EXIT.ok)
    // A bold file that says no name goes by the name of the regular one, which is not written yet when its place is looked at.
    await writeFile(path.join(root, 'bold.ttf'), madeTtf({ family: ' ' }))
    await both('brand', 'add', 'spoke.json', '--as', 'rye')
    expect((await both('brand', 'font', 'rye', 'kettle.ttf', '--bold', 'bold.ttf')).out).toContain('has the font "Kettle Sans", bold: brands/rye.bold.ttf')
  })

  it('says that the regular font was kept where the bold one is refused after it', async () => {
    let given = 0
    const odd = createServer((req, res) => {
      const looks = req.url?.includes('dryRun=true')
      const font = req.url?.includes('/font')
      if (font && !looks) given += 1
      const answer = !font ? { ok: true, name: 'superglass', workspace: served } : { font: 'Kettle Sans', cut: 'regular', file: 'brands/spoke.regular.ttf', letters: 95, changed: true, warnings: [], wornAsItWas: [], text: 'x', ...(looks && { dryRun: true }) }
      res.writeHead(given === 2 ? 409 : 200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(given === 2 ? { error: 'It stands.' } : answer))
    })
    await new Promise<void>((done) => odd.listen(0, '127.0.0.1', done))
    const { port } = odd.address() as { port: number }
    await writeFile(path.join(root, 'kettle.ttf'), madeTtf())
    const ran = await typed(['brand', 'font', 'spoke', 'kettle.ttf', '--bold', 'kettle.ttf', '--server', `http://127.0.0.1:${port}`])
    expect([ran.exit, ran.out, ran.err]).toEqual([EXIT.refused, '', expect.stringContaining('The regular font was kept: brands/spoke.regular.ttf. Then, for the bold one: It stands.')])
    await new Promise((done) => odd.close(done))
  })

  it('says which file was written by a server that only knows how to write', async () => {
    const earlier = createServer((req, res) => {
      const font = req.url?.includes('/font')
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(font ? { font: 'Kettle Sans', cut: 'regular', file: 'brands/spoke.regular.ttf', letters: 95, changed: true, warnings: [], wornAsItWas: [], text: 'x' } : { ok: true, name: 'superglass', workspace: served }))
    })
    await new Promise<void>((done) => earlier.listen(0, '127.0.0.1', done))
    const { port } = earlier.address() as { port: number }
    await writeFile(path.join(root, 'kettle.ttf'), madeTtf())
    const ran = await typed(['brand', 'font', 'spoke', 'kettle.ttf', '--bold', 'kettle.ttf', '--server', `http://127.0.0.1:${port}`])
    expect([ran.exit, ran.err]).toEqual([EXIT.unavailable, expect.stringMatching(/runs an older build .* It wrote brands\/spoke\.regular\.ttf\.$/s)])
    await new Promise((done) => earlier.close(done))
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
    for (const place of [shelf, served]) await writeFile(path.join(place, brandFile('crumb')), '{')
    const lost = await both('brand', 'from', 'morning-orders', '--as', 'crumb', '--replace')
    expect([lost.exit, lost.err]).toEqual([EXIT.refused, expect.stringContaining('To let them go: --force beside --replace')])
    expect((await both('brand', 'from', 'morning-orders', '--as', 'crumb', '--logo', 'logo.svg', '--replace', '--force')).exit).toBe(EXIT.ok)
    expect((await both('brand', 'add', 'crumb.json', '--force')).err).toContain('--force goes with "brand from".')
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

  describe('a server that is slow or says too much', () => {
    let odd: Server
    let place: string
    /** What the server does with a question about brands. */
    let does: (req: IncomingMessage, res: ServerResponse) => void
    let late: AbortController
    beforeEach(async () => {
      late = new AbortController()
      const real = AbortSignal.timeout.bind(AbortSignal)
      vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => (ms === BRAND_WITHIN ? late.signal : real(ms)))
      odd = createServer((req, res) => {
        if (!req.url?.startsWith('/api/health')) return does(req, res)
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, name: 'superglass', workspace: served }))
      })
      await new Promise<void>((done) => odd.listen(0, '127.0.0.1', done))
      place = `http://127.0.0.1:${(odd.address() as { port: number }).port}`
      await writeFile(path.join(root, 'kettle.ttf'), madeTtf())
    })
    afterEach(async () => {
      vi.restoreAllMocks()
      odd.closeAllConnections()
      await new Promise((done) => odd.close(done))
    })
    const LINES = [[], ['show', 'crumb'], ['add', 'crumb.json'], ['font', 'crumb', 'kettle.ttf'], ['remove', 'crumb']]
    const unknown = (line: string[]): string => (['add', 'font', 'remove'].includes(line[0]) ? ` Not known whether it was ${line[0] === 'remove' ? 'removed' : 'written'}. To see what stands there: ${commandName()} brand show crumb --server ${place}` : '')

    it('is waited for so long and no longer, also where its answer drips, and what may have been written is said', async () => {
      does = (_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.write('{', () => late.abort(new DOMException('late', 'TimeoutError')))
      }
      for (const line of LINES) {
        late = new AbortController()
        const ran = await typed(['brand', ...line, '--server', place])
        expect([ran.exit, ran.out, ran.err], line.join(' ')).toEqual([EXIT.unavailable, '', `superglass: The server at ${place} did not answer within ${BRAND_WITHIN / 1000} seconds.${unknown(line)}`])
      }
    })

    it('is read so far and no further', async () => {
      const long = JSON.stringify({ text: 'x'.repeat(BRAND_ANSWER_MOST), brands: [], brand: {}, warnings: [] })
      does = (_req, res) => void res.end(long)
      for (const line of LINES) {
        const ran = await typed(['brand', ...line, '--server', place])
        expect([ran.exit, ran.out, ran.err], line.join(' ')).toEqual([EXIT.failed, '', expect.stringMatching(/is longer than this call reads: reading stopped after \d+ bytes\./)])
        expect(ran.err.endsWith(unknown(line))).toBe(true)
      }
    })

    it.each(['[]', 'null', '{}', '"x"', ''])('and an answer that is none is said as that: %s', async (answer) => {
      does = (_req, res) => void res.end(answer)
      for (const line of LINES) expect((await typed(['brand', ...line, '--server', place])).err, line.join(' ')).toContain('what answered there is not a Superglass server')
    })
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
