import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../../server'
import type { ExportRequestOptions, RunningServer } from '../../server'
import type { ArchDocument } from '../../src/model/types'
import { NAME, TECH } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { commandName } from '../host/installed'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `screenshot --sheet`: one picture of several diagrams of a bakery. What an app in a browser would draw is stood
 * in for by `draw`, and what the blank page would paint by the texts it is given; everything around it is real.
 */

let draw: (document: ArchDocument, options: ExportRequestOptions) => Promise<Uint8Array>
/** The servers that were started, by a command or by a row. */
const own: RunningServer[] = []

/** What every PNG begins with: the pictures of these rows are that and the text of their cells. */
const PNG = vi.hoisted(() => Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]))

vi.mock('../../server', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server')>()
  return {
    ...real,
    startServer: async (options: Parameters<typeof real.startServer>[0]) => {
      const running = await real.startServer(options)
      own.push(running)
      running.exporter.export = async (document, _format, asked = {}) => ({ bytes: await draw(document, asked), mime: 'image/png', filename: 'x.png', renderer: 'browser', ...(asked.view === 'clearest' ? { seenFrom: document.name === 'oven' ? 'the usual view' : '20 degrees round, 35 up' } : {}) })
      running.exporter.inBlankPage = (async (_work: unknown, job: { cells: Array<{ name: string; id: string; why: string }> }) =>
        Buffer.concat([PNG, Buffer.from(job.cells.map(({ name, id, why }) => [name, id, why].join('|')).join('\n'))]).toString('base64')) as unknown as typeof running.exporter.inBlankPage
      return running
    },
  }
})

class Refused extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ExportError'
    this.status = status
  }
}

let root: string
let dir: string
let count = 0

/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(args: string[]): Promise<{ code: number; out: string[]; err: string[]; json: () => any }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(...text.split('\n')),
    err: (text) => err.push(...text.split('\n')),
    outBytes: () => {},
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out, err, json: () => JSON.parse(out.join('\n')) }
}

const box = (label: string, more: Record<string, unknown> = {}) => ({ op: 'addShape', kind: 'roundedBox', label, ...more })

async function made(id: string, ops: unknown[], folder = dir): Promise<void> {
  const file = path.join(root, 'ops.json')
  await writeFile(file, JSON.stringify(ops))
  expect((await typed(['new', id, '--id', id, '--from-ops', file, '--dir', folder])).code).toBe(EXIT.ok)
}

/** A file for the picture of one row, in a folder of its own. */
const fileOfRow = (): string => path.join(root, `row-${count++}`, 'all.png')
const held = async (file: string): Promise<string[]> => (await readFile(file)).subarray(PNG.length).toString('utf8').split('\n')

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-one-picture-'))
  dir = path.join(root, 'bakery')
  await mkdir(dir)
  await made('oven', [box('Dough')])
  await made('shop', [box('Till'), { op: 'createSubDiagram', shape: 'Till', name: 'Inside the till' }, box('Coins', { diagram: 'g1' })])
})

afterAll(() => rm(root, { recursive: true, force: true }))

beforeEach(() => {
  own.length = 0
  draw = async () => new Uint8Array([1])
})

describe('one picture of several diagrams', () => {
  it('has a cell for each drawing and each diagram inside, and says what it holds and how to read one', async () => {
    const to = fileOfRow()
    const { code, out, err } = await typed(['screenshot', '--all', '--every-level', '--sheet', '--out', to, '--dir', dir])
    expect(await held(to)).toEqual(['oven|oven|', 'shop|shop|', 'Inside the till|shop [g1]|'])
    expect(out).toEqual([
      expect.stringMatching(/^all\.png: Wrote .*all\.png \(3 diagrams, from oven to shop \[g1\]; \d+ bytes\)$/),
      `Wrote 1 of 1 picture of 3 diagrams. To read one whole: ${commandName()} screenshot "oven" --dir "${dir}" --out one.png`,
    ])
    expect([code, err]).toEqual([EXIT.ok, []])
    expect(own).toHaveLength(1)
  })

  it('names the way to read a diagram inside a shape, in the flat view that was asked', async () => {
    draw = async (_document, { diagram }) => {
      if (diagram === undefined) throw new Refused('The stage is empty.', 500)
      return new Uint8Array([1])
    }
    const { out } = await typed(['screenshot', 'shop', '--every-level', '--sheet', '--view', '2d', '--out', fileOfRow(), '--dir', dir])
    expect(out.at(-1)).toContain('screenshot "shop" --in "g1" --view 2d ')
  })

  it('keeps the place of one that is not drawn, says why, writes the picture and exits with the number of the first', async () => {
    const to = fileOfRow()
    const { code, out } = await typed(['screenshot', 'oven', 'mill', 'shop', '--sheet', '--out', to, '--dir', dir])
    const why = 'There is no diagram called "mill" in the workspace.'
    expect(await held(to)).toEqual(['oven|oven|', `mill||${why}`, 'shop|shop|'])
    expect(out[1]).toBe(`mill: not drawn: ${why}`)
    expect(out[2]).toContain('Wrote 1 of 1 picture of 3 diagrams. Not drawn: mill. ')
    expect(code).toBe(EXIT.notFound)
  })

  it('says which flag changed nothing in the pictures, by a server or without one, and under --json with each', async () => {
    const running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    try {
      for (const place of [['--dir', dir], ['--server', running.url]]) {
        const asked = ['screenshot', 'oven', 'shop', '--sheet', '--view', '2d', '--labels', 'flat', '--out', fileOfRow(), ...place]
        const names = '--labels changed nothing: the flat view draws every name as the drawing has it. It is for the 3D view.'
        expect((await typed(asked)).out[1].trim()).toBe(names)
        expect((await typed([...asked, '--json'])).json().results[0].cells[1]).toEqual({ id: 'shop', name: 'shop', ok: true, said: [names] })
      }
    } finally {
      await running.close()
    }
  })

  it('goes on in a second picture from the twenty-first diagram on', async () => {
    const town = path.join(root, 'town')
    await mkdir(town)
    await made('a00', [box('Door')], town)
    const drawing = await readFile(path.join(town, `a00${TECH.drawing.written}`))
    for (let at = 1; at < 22; at += 1) await writeFile(path.join(town, `a${String(at).padStart(2, '0')}${TECH.drawing.written}`), drawing)
    const to = fileOfRow()
    const { code, out, json } = await typed(['screenshot', '--all', '--sheet', '--out', to, '--dir', town, '--json'])
    expect((await readdir(path.dirname(to))).sort()).toEqual(['all-2.png', 'all.png'])
    expect(await held(to)).toHaveLength(20)
    expect(await held(to.replace('all.png', 'all-2.png'))).toHaveLength(2)
    expect(json()).toMatchObject({ of: 2, done: 2, failed: 0 })
    expect(json().results[1]).toMatchObject({ sheet: 'all-2.png', ok: true, cells: [{ id: 'a20', ok: true }, { id: 'a21', ok: true }] })
    expect([code, out.length > 1]).toEqual([EXIT.ok, true])
  })

  it('is drawn by a running server for the diagrams that it has, with the same cells', async () => {
    const running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    try {
      const to = fileOfRow()
      const { code, json } = await typed(['screenshot', 'shop', 'mill', '--every-level', '--sheet', '--out', to, '--server', running.url, '--json'])
      expect(await held(to)).toEqual(['shop|shop|', 'Inside the till|shop [g1]|', 'mill||There is no diagram called "mill" in the workspace.'])
      expect(json().results[0].cells).toEqual([
        { id: 'shop', name: 'shop', ok: true },
        { id: 'shop', level: 'g1', name: 'Inside the till', ok: true },
        { id: 'mill', ok: false, error: 'There is no diagram called "mill" in the workspace.', exit: EXIT.notFound },
      ])
      expect(code).toBe(EXIT.notFound)
      expect(own).toHaveLength(1)
    } finally {
      await running.close()
    }
  })

  it('says from where each is seen where the clearest view of one is not that of another, by a server or without one', async () => {
    const running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    try {
      for (const place of [['--dir', dir], ['--server', running.url]]) {
        const asked = ['screenshot', 'oven', 'shop', '--every-level', '--sheet', '--camera', 'clearest', '--out', fileOfRow(), ...place]
        const { out } = await typed(asked)
        expect(out[1].trim()).toBe('Each is seen from its own clearest view: oven from the usual view; shop from 20 degrees round, 35 up; shop [g1] from 20 degrees round, 35 up.')
        expect(out.at(-1)).toContain('screenshot "oven" --camera "clearest" ')
        expect((await typed([...asked, '--json'])).json().results[0].cells[0]).toEqual({ id: 'oven', name: 'oven', ok: true, seenFrom: 'the usual view' })
      }
      const alike = await typed(['screenshot', 'shop', '--every-level', '--sheet', '--camera', 'clearest', '--out', fileOfRow(), '--dir', dir])
      expect(alike.out.join(' ')).not.toContain('seen from')
    } finally {
      await running.close()
    }
  })

  it('says of an older server that it is older', async () => {
    const running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    const [handle] = running.server.listeners('request') as Array<(req: { url?: string }, res: unknown) => void>
    running.server.removeAllListeners('request')
    running.server.on('request', (req, res) => {
      if (req.url === '/api/sheet') req.url = '/api/nowhere'
      handle(req, res)
    })
    try {
      const { code, out } = await typed(['screenshot', '--all', '--sheet', '--out', fileOfRow(), '--server', running.url])
      expect(out[0]).toContain('runs an older build than this command and does not know --sheet')
      expect(code).toBe(EXIT.unavailable)
    } finally {
      await running.close()
    }
  })

  it.each([
    ['no picture', { png: Buffer.from('no picture').toString('base64') }],
    ['no size', { width: null }],
    ['cells of no form', { cells: [null, null] }],
    ['a reason that is no text', { cells: [{ id: 'oven', ok: true }, { id: 'mill', ok: false, error: { why: 'none' }, status: 500 }] }],
  ])('is not written where a server answers %s: what stood is left', async (_what, turned) => {
    const running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    const [handle] = running.server.listeners('request') as Array<(req: { url?: string }, res: unknown) => void>
    running.server.removeAllListeners('request')
    running.server.on('request', (req, res) => {
      if (req.url !== '/api/sheet') return handle(req, res)
      const cells = ['oven', 'mill'].map((id) => ({ id, diagram: null, name: id, ok: true }))
      res.setHeader('Content-Type', 'application/json').end(JSON.stringify({ png: Buffer.from(PNG).toString('base64'), width: 8, height: 8, cells, ...turned }))
    })
    try {
      const to = fileOfRow()
      await mkdir(path.dirname(to))
      await writeFile(to, 'a picture of mine')
      const { code, out, err } = await typed(['screenshot', 'oven', 'mill', '--sheet', '--out', to, '--server', running.url])
      expect([...out, ...err].join(' ')).toContain('what answered there is not')
      expect(code).toBe(EXIT.unavailable)
      expect(await readFile(to, 'utf8')).toBe('a picture of mine')
    } finally {
      await running.close()
    }
  })

  it('is not made where none of the diagrams can be read, or no browser can be started', async () => {
    const to = fileOfRow()
    const none = await typed(['screenshot', 'mill', '--sheet', '--out', to, '--dir', dir])
    expect(none.err[0]).toContain(`${NAME.failure}mill: There is no diagram called "mill" in the workspace. A "new" that was refused made none.`)
    expect(none.code).toBe(EXIT.notFound)
    draw = async () => {
      throw new Refused('This export needs headless Chromium.', 503)
    }
    const { code, out } = await typed(['screenshot', '--all', '--sheet', '--out', to, '--dir', dir])
    expect(out).toEqual(['all.png: not done: This export needs headless Chromium.', 'Wrote 0 of 1 picture of 2 diagrams. Not done: all.png.'])
    expect(code).toBe(EXIT.unavailable)
    expect(await readdir(root)).not.toContain(path.basename(path.dirname(to)))
  })

  it('says of each picture whether it took the place of a file, the second one too', async () => {
    const many = path.join(root, 'many-again')
    await mkdir(many)
    const text = await readFile(path.join(dir, `oven${TECH.drawing.written}`), 'utf8')
    await Promise.all(Array.from({ length: 21 }, (_, at) => writeFile(path.join(many, `d${at + 10}${TECH.drawing.written}`), text)))
    const to = fileOfRow()
    const second = to.replace(/\.png$/, '-2.png')
    await mkdir(path.dirname(to))
    await writeFile(second, 'a picture of mine')
    const asked = ['screenshot', '--all', '--sheet', '--out', to, '--dir', many]
    const said = ', in the place of the file that was there'
    const lines = (await typed(asked)).out.filter((line) => line.includes(': Wrote '))
    expect(lines.map((line) => line.endsWith(said))).toEqual([false, true])
    expect((await typed([...asked, '--json'])).json().results.map(({ replaced }: { replaced?: boolean }) => replaced)).toEqual([true, true])
  })

  it('replaces an older picture of its name, and is not written through a link', async () => {
    const to = fileOfRow()
    await mkdir(path.dirname(to))
    await writeFile(to, 'an older one')
    expect((await typed(['screenshot', 'oven', '--sheet', '--out', to, '--dir', dir])).code).toBe(EXIT.ok)
    expect(await held(to)).toEqual(['oven|oven|'])
    const outside = path.join(root, 'outside.txt')
    await writeFile(outside, 'kept')
    const link = path.join(path.dirname(to), 'link.png')
    await symlink(outside, link)
    expect((await typed(['screenshot', 'oven', '--sheet', '--out', link, '--dir', dir])).code).toBe(EXIT.refused)
    expect(await readFile(outside, 'utf8')).toBe('kept')
  })

  const say = 'Say where the picture goes: --sheet --out <file.png>.'
  it.each([
    [['--all'], say],
    [['--all', '--out', 'pics'], `${say} Got "pics".`],
    [['--all', '--out', 'x.png', '--layer', 'Data'], '--sheet shows whole diagrams, each at one size: leave --layer out.'],
    [['oven', '--out', 'x.png', '--shapes', 'Dough'], '--sheet shows whole diagrams, each at one size: leave --shapes out.'],
    [['oven', '--out', 'x.png', '--width', '900'], '--sheet shows whole diagrams, each at one size: leave --width out.'],
    [['oven', '--out', 'x.png', '--height', 'auto'], '--sheet shows whole diagrams, each at one size: leave --height out.'],
    [['oven', '--out', 'x.png', '--movie', 'Film'], '--sheet shows whole diagrams, each at one size: leave --movie out.'],
    [['oven', '--out', 'x.png', '--option', 'quality=1'], '--sheet shows whole diagrams, each at one size: leave --option quality out.'],
    [['shop', '--out', 'x.png', '--in', 'g1'], '--sheet shows whole diagrams, each at one size: leave --in out.'],
  ])('screenshot --sheet %j is refused with exit 2 before anything is made', async (args, says) => {
    const { code, err, out } = await typed(['screenshot', '--sheet', ...args, '--dir', dir])
    expect(err[0]).toBe(`${NAME.failure}${says}`)
    expect([code, out]).toEqual([EXIT.usage, []])
    expect(own).toHaveLength(0)
  })
})
