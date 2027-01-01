import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { ExportRequestOptions, RunningServer } from '../server'
import { SLOW_RUNNER } from '../server/testing/slowRunner'
import type { ArchDocument } from '../src/model/types'
import { NAME, TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `screenshot` and `export` over several diagrams of a bakery, and over every level of one. What an app in a
 * browser would draw is stood in for by `draw`; everything around it is real.
 */

let draw: (document: ArchDocument, options: ExportRequestOptions) => Promise<Uint8Array>
/** The servers that the commands of a row started for themselves. */
const own: RunningServer[] = []

vi.mock('../server', async (importOriginal) => {
  const real = await importOriginal<typeof import('../server')>()
  return {
    ...real,
    startServer: async (options: Parameters<typeof real.startServer>[0]) => {
      const running = await real.startServer(options)
      own.push(running)
      const { exporter } = running
      const byHand = exporter.export.bind(exporter)
      exporter.export = async (document, format, asked = {}) =>
        format === 'png' ? { bytes: await draw(document, asked), mime: 'image/png', filename: 'x.png', renderer: 'browser' } : byHand(document, format, asked)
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

interface Typed {
  code: number
  out: string[]
  err: string[]
  json: () => any
}

/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(args: string[], cwd = root): Promise<Typed> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(...text.split('\n')),
    err: (text) => err.push(...text.split('\n')),
    outBytes: () => {},
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out, err, json: () => JSON.parse(out.join('\n')) }
}

const box = (label: string, more: Record<string, unknown> = {}) => ({ op: 'addShape', kind: 'roundedBox', label, ...more })

const SHOP = [
  box('Till'),
  box('Counter', { position: { x: 400, z: 0 } }),
  { op: 'createSubDiagram', shape: 'Till', name: 'Inside the till' },
  box('Coins', { diagram: 'g1' }),
  { op: 'createSubDiagram', shape: 'Counter', name: 'Behind it' },
  box('Bags', { diagram: 'g2' }),
]

const fileOf = (id: string, folder = dir): string => path.join(folder, `${id}${TECH.drawing.written}`)

async function made(id: string, ops: unknown[], folder = dir): Promise<void> {
  const file = path.join(root, 'ops.json')
  await writeFile(file, JSON.stringify(ops))
  expect((await typed(['new', id, '--id', id, '--from-ops', file, '--dir', folder])).code).toBe(EXIT.ok)
}

/** A folder for the files of one row. */
const folderOfRow = (): string => path.join(root, `pics-${count++}`)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-several-output-'))
  dir = path.join(root, 'bakery')
  await mkdir(dir)
  await made('mill', [box('Stone')])
  await made('oven', [box('Dough')])
  await made('shop', SHOP)
})

afterAll(() => rm(root, { recursive: true, force: true }))

beforeEach(() => {
  own.length = 0
  draw = async (document) => new TextEncoder().encode(document.name)
})

const held = (folder: string, name: string): Promise<string> => readFile(path.join(folder, name), 'utf8')

describe('pictures of several diagrams in one command', () => {
  it('writes one for each into the folder, says each in the order they were named, and counts them', async () => {
    const to = folderOfRow()
    const { code, out, err } = await typed(['screenshot', 'shop', 'oven', '--out', to, '--dir', dir])
    expect(out).toEqual([
      `shop: Wrote ${path.join(to, 'shop.png')} (4 bytes, rendered by the app in headless Chromium)`,
      `oven: Wrote ${path.join(to, 'oven.png')} (4 bytes, rendered by the app in headless Chromium)`,
      `Wrote 2 of 2 files into ${to}.`,
    ])
    expect([code, err]).toEqual([EXIT.ok, []])
    expect([await held(to, 'shop.png'), await held(to, 'oven.png')]).toEqual(['shop', 'oven'])
  })

  it('takes every diagram of the workspace with --all, by one server that has ended when the command has', async () => {
    const to = folderOfRow()
    const { code } = await typed(['screenshot', '--all', '--out', to, '--dir', dir])
    expect(code).toBe(EXIT.ok)
    expect((await readdir(to)).sort()).toEqual(['mill.png', 'oven.png', 'shop.png'])
    expect(own).toHaveLength(1)
    await expect(fetch(own[0].url)).rejects.toThrow()
  })

  it('takes every level of a drawing with --every-level: the drawing, then each diagram inside, by its id and its name', async () => {
    const to = folderOfRow()
    const drawn: unknown[] = []
    draw = async (document, { diagram }) => {
      drawn.push(diagram)
      return new TextEncoder().encode(document.name)
    }
    const { code, out } = await typed(['screenshot', 'shop', 'oven', '--every-level', '--out', to, '--dir', dir])
    expect(code).toBe(EXIT.ok)
    expect(out.map((line) => line.split(' (')[0])).toEqual([
      `shop: Wrote ${path.join(to, 'shop.png')}`,
      `shop [g1]: Wrote ${path.join(to, 'shop--g1-inside-the-till.png')}`,
      `shop [g2]: Wrote ${path.join(to, 'shop--g2-behind-it.png')}`,
      `oven: Wrote ${path.join(to, 'oven.png')}`,
      `Wrote 4 of 4 files into ${to}.`,
    ])
    // Up to four are made at a time, so which is asked for first is not said.
    expect(drawn.map((level) => level ?? 'main').sort()).toEqual(['g1', 'g2', 'main', 'main'])
  })

  it('says one that is not there in its place, makes the others, and exits with the number of the first that was not made', async () => {
    const to = folderOfRow()
    const { code, out, err } = await typed(['screenshot', 'cellar', 'oven', '--out', to, '--dir', dir])
    expect(out).toEqual([
      expect.stringMatching(/^cellar: not done: There is no diagram called "cellar" in the workspace\. A "new" that was refused made none\. .* names those there are\.$/),
      expect.stringContaining('oven: Wrote'),
      `Wrote 1 of 2 files into ${to}. Not done: cellar.`,
    ])
    expect([code, err]).toEqual([EXIT.notFound, []])
  })

  it('goes on where a browser closes, is late or does not start for one picture, and does not exit with 5 for it', async () => {
    const to = folderOfRow()
    draw = async (document) => {
      if (document.name !== 'mill') return new TextEncoder().encode(document.name)
      // The others have been made when this one is refused.
      await vi.waitFor(async () => expect(await readdir(to)).toEqual(['oven.png', 'shop.png']), SLOW_RUNNER)
      throw new Refused('This export needs headless Chromium, which could not be started.', 503)
    }
    const { code, out } = await typed(['screenshot', '--all', '--out', to, '--dir', dir])
    expect(out[0]).toBe('mill: not done: This export needs headless Chromium, which could not be started.')
    expect(out.at(-1)).toBe(`Wrote 2 of 3 files into ${to}. Not done: mill.`)
    expect(code).toBe(EXIT.failed)
  })

  it('stops where no browser can be started at all, says the reason once and exits with 5', async () => {
    const to = folderOfRow()
    draw = async () => {
      throw new Refused('This export needs headless Chromium.', 503)
    }
    const { code, out, err } = await typed(['screenshot', '--all', '--out', to, '--dir', dir])
    expect(err).toEqual([`${NAME.failure}This export needs headless Chromium.`, 'Stopped at mill.'])
    expect(out).toEqual([`Wrote 0 of 3 files into ${to}. Not done: mill, oven, shop.`])
    expect(code).toBe(EXIT.unavailable)
  })

  it('answers one object with --json, with an entry for each file', async () => {
    const to = folderOfRow()
    const { code, json } = await typed(['screenshot', 'shop', 'cellar', '--every-level', '--out', to, '--dir', dir, '--json'])
    const answer = json()
    expect(answer).toMatchObject({ of: 4, done: 3, failed: 1 })
    expect(answer.results[1]).toMatchObject({ id: 'shop', level: 'g1', name: 'Inside the till', ok: true, format: 'png', out: path.join(to, 'shop--g1-inside-the-till.png'), bytes: 4 })
    expect(answer.results[0]).not.toHaveProperty('level')
    expect(answer.results[3]).toEqual({ id: 'cellar', ok: false, error: expect.stringMatching(/^There is no diagram called "cellar" in the workspace\. /), exit: EXIT.notFound })
    expect(code).toBe(EXIT.notFound)
  })

  it('draws up to four at a time', async () => {
    const to = folderOfRow()
    let now = 0
    let most = 0
    draw = async (document) => {
      most = Math.max(most, ++now)
      await vi.waitFor(() => expect(most).toBeGreaterThanOrEqual(4), SLOW_RUNNER)
      now -= 1
      return new TextEncoder().encode(document.name)
    }
    await typed(['screenshot', '--all', '--every-level', '--out', to, '--dir', dir])
    expect(most).toBe(4)
  })
})

describe('the names that a picture says of the diagrams it links to', () => {
  const link = (id: string) => box('Way', { concept: 'linked-diagram', linkedDiagram: `./${id}${TECH.drawing.written}` })

  it('are of the folder that its drawing lies in, and not those that a link of the disk leads to', async () => {
    const [here, there] = [path.join(root, 'here'), path.join(root, 'there')]
    await Promise.all([mkdir(here), mkdir(there)])
    await made('stock', [box('Flour')], here)
    await made('plan', [link('stock')], here)
    await made('till', [link('stock')], there)
    await made('lane', [link('shut')], there)
    await symlink(fileOf('stock', here), fileOf('shut', there))
    const known: Record<string, string[]> = {}
    draw = async (document) => {
      // Up to four are read at a time, so which of them asks first is not said.
      known[document.name] = (await own[own.length - 1].workspace.list()).map(({ name }) => name)
      return new Uint8Array(4)
    }
    expect((await typed(['screenshot', fileOf('plan', here), fileOf('till', there), fileOf('lane', there), '--out', folderOfRow()])).code).toBe(EXIT.ok)
    expect(known).toEqual({ plan: ['stock'], till: [], lane: [] })
    expect(own.length).toBeGreaterThan(1)
  })
})

describe('the files of several', () => {
  it('are written by export in the format that is named, the levels too, with no server started', async () => {
    const to = folderOfRow()
    const { code } = await typed(['export', '--all', '--every-level', '--format', 'svg', '--out', to, '--dir', dir])
    expect(code).toBe(EXIT.ok)
    expect((await readdir(to)).sort()).toEqual(['mill.svg', 'oven.svg', 'shop--g1-inside-the-till.svg', 'shop--g2-behind-it.svg', 'shop.svg'])
    expect(await held(to, 'shop--g1-inside-the-till.svg')).toContain('Coins')
    expect(own).toHaveLength(0)
  })

  it('come from a running server, or from files that are named by their path', async () => {
    const running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    try {
      const to = folderOfRow()
      const { code } = await typed(['screenshot', '--all', '--out', to, '--server', running.url])
      expect(code).toBe(EXIT.ok)
      expect((await readdir(to)).sort()).toEqual(['mill.png', 'oven.png', 'shop.png'])
      expect(own).toHaveLength(1)
    } finally {
      await running.close()
    }
    const to = folderOfRow()
    expect((await typed(['export', fileOf('oven'), fileOf('mill'), '--format', 'svg', '--out', to])).code).toBe(EXIT.ok)
    expect((await readdir(to)).sort()).toEqual(['mill.svg', 'oven.svg'])
  })

  it('are made once for a drawing that is named in two ways', async () => {
    const to = folderOfRow()
    const { out } = await typed(['export', 'oven', 'Oven', '--format', 'svg', '--out', to, '--dir', dir])
    expect(out.at(-1)).toBe(`Wrote 1 of 1 file into ${to}.`)
  })

  it('leave out one whose file another of the run has, in capitals too, and say which', async () => {
    const twice = path.join(root, 'twice')
    await mkdir(twice)
    await made('oven', [box('Dough')], twice)
    await writeFile(fileOf('OVEN', twice), await readFile(fileOf('oven')))
    // A disk that takes the two for one has one file, and nothing to leave out.
    if ((await readdir(twice)).filter((name) => name.endsWith('.json')).length < 2) return
    const to = folderOfRow()
    const { code, out } = await typed(['export', '--all', '--format', 'svg', '--out', to, '--dir', twice])
    expect(await readdir(to)).toHaveLength(1)
    expect(out.filter((line) => line.includes('not done'))).toEqual([expect.stringMatching(/not done: its file would be "oven\.svg", which is the file of "?oven"?\. Make it by itself, with --out <file>\./i)])
    expect(code).toBe(EXIT.refused)
  })

  it('replace a file that bears the name, and are not written through a link', async () => {
    const to = folderOfRow()
    await mkdir(to)
    const outside = path.join(root, 'outside.txt')
    await writeFile(outside, 'kept')
    await writeFile(path.join(to, 'oven.svg'), 'an older one')
    await symlink(outside, path.join(to, 'mill.svg'))
    const { code, out } = await typed(['export', 'mill', 'oven', '--format', 'svg', '--out', to, '--dir', dir])
    expect(await held(to, 'oven.svg')).toContain('Dough')
    expect(await readFile(outside, 'utf8')).toBe('kept')
    expect(out[0]).toContain('mill: not done: ')
    expect(code).toBe(EXIT.refused)
  })
})

describe('drawings that are exported into a folder', () => {
  const drawing = (id: string): string => `${id}${TECH.drawing.written}`
  const asJson = (to: string, ...of: string[]): Promise<Typed> => typed(['export', ...of, '--format', 'json', '--out', to, '--dir', dir])

  it('are written once: a second export into the folder leaves those that hold the same drawing and counts them', async () => {
    const to = folderOfRow()
    expect((await asJson(to, 'shop', 'oven', '--every-level')).code).toBe(EXIT.ok)
    // The same drawing in another layout of its text.
    await writeFile(fileOf('oven', to), JSON.stringify(JSON.parse(await held(to, drawing('oven')))))
    const before = await Promise.all((await readdir(to)).map((name) => held(to, name)))
    const { code, out } = await asJson(to, 'shop', 'oven', '--every-level')
    expect(out[0]).toBe(`shop: Left ${fileOf('shop', to)} as it is: it holds this drawing already.`)
    expect(out.at(-1)).toBe(`Wrote 4 of 4 files into ${to}.`)
    expect(code).toBe(EXIT.ok)
    expect(await Promise.all((await readdir(to)).map((name) => held(to, name)))).toEqual(before)
  })

  it('leave a file that holds another drawing, say so in its line, and make the others', async () => {
    const to = folderOfRow()
    await mkdir(to)
    const level = drawing('shop--g1-inside-the-till')
    await writeFile(path.join(to, level), await readFile(fileOf('mill')))
    const { code, out } = await asJson(to, 'shop', '--every-level')
    expect(out[1]).toBe(`shop [g1]: not done: "${level}" is there already and holds something else than this drawing, so it was left as it is. Give another folder with --out, or make this one by itself, with --out <file>.`)
    expect(out.at(-1)).toBe(`Wrote 2 of 3 files into ${to}. Not done: shop [g1].`)
    expect(code).toBe(EXIT.refused)
    expect(await held(to, level)).toBe(await readFile(fileOf('mill'), 'utf8'))
    // What the line names passes.
    expect((await typed(['export', 'shop', '--in', 'g1', '--out', path.join(to, level), '--dir', dir])).code).toBe(EXIT.ok)
    expect((await asJson(to, 'shop', '--every-level')).code).toBe(EXIT.ok)
  })

  it('are left where the drawing of another folder has a level of that name', async () => {
    const [mine, theirs] = [path.join(root, 'mine'), path.join(root, 'theirs')]
    await Promise.all([mkdir(mine), mkdir(theirs)])
    await made('shop', SHOP, theirs)
    await made('shop--g1-inside-the-till', [box('My own')], mine)
    const own = await readFile(fileOf('shop--g1-inside-the-till', mine), 'utf8')
    const { code } = await typed(['export', fileOf('shop', theirs), '--every-level', '--format', 'json', '--out', mine, '--dir', mine])
    expect(code).toBe(EXIT.refused)
    expect(await readFile(fileOf('shop--g1-inside-the-till', mine), 'utf8')).toBe(own)
  })

  it('leave what is no drawing, and what a link leads to', async () => {
    const to = folderOfRow()
    await mkdir(to)
    await writeFile(fileOf('oven', to), 'a list of mine')
    const outside = path.join(root, 'outside-drawing.json')
    await writeFile(outside, await readFile(fileOf('mill')))
    await symlink(outside, fileOf('mill', to))
    const { code, out } = await asJson(to, 'mill', 'oven')
    expect(out[0]).toContain('mill: not done: ')
    expect(out[1]).toContain('oven: not done: ')
    expect(code).toBe(EXIT.refused)
    expect(await held(to, drawing('oven'))).toBe('a list of mine')
  })
})

describe('the texts that a run replaced', () => {
  it.each(['md', 'svg'])('are counted in the last line, as %s', async (format) => {
    const to = folderOfRow()
    await mkdir(to)
    await writeFile(path.join(to, `oven.${format}`), 'a text of mine')
    const again = ['export', '--all', '--format', format, ...(format === 'md' ? ['--what', 'document'] : []), '--out', to, '--dir', dir]
    expect((await typed(again)).out.at(-1)).toBe(`Wrote 3 of 3 files into ${to}. 1 of them replaced a file that was there.`)
    const { json } = await typed([...again, '--json'])
    expect(json().results.map(({ replaced }: { replaced?: boolean }) => replaced)).toEqual([true, true, true])
  })

  it('are not counted where they are pictures', async () => {
    const to = folderOfRow()
    for (const last of [0, 1]) expect([last, (await typed(['screenshot', '--all', '--out', to, '--dir', dir])).out.at(-1)]).toEqual([last, `Wrote 3 of 3 files into ${to}.`])
  })
})

describe('what is asked of several and is of one', () => {
  it.each([
    [['screenshot', 'oven', 'shop'], 'Say where the files go: --out <folder>.'],
    [['screenshot', '--all', '--out', '-'], '--out - writes one file to standard output. For several name a folder: --out <folder>.'],
    [['screenshot', '--all', '--out', 'x.png'], '--out names a folder where several files are written; got "x.png". For one picture of them all add --sheet.'],
    [['screenshot', '--out', 'pics', '--all', 'oven'], 'Give diagrams or --all, not both.'],
    [['screenshot', '--out', 'pics', 'oven', 'shop', '--in', 'g1'], '--in is a diagram inside one drawing: name one drawing with it, or give --every-level for every diagram inside each.'],
    [['screenshot', '--out', 'pics', 'shop', '--every-level', '--in', 'g1'], '--every-level takes every diagram of a drawing: leave --in out.'],
    [['screenshot', '--out', 'pics', 'shop', '--every-level', '--scenario', 'A day'], 'A scenario, a story and a movie are of the main diagram: leave --every-level out.'],
    [['export', '--out', 'pics', 'shop', '--every-level', '--format', 'pdf'], 'A pdf holds every level already, each in a section of its own: leave --every-level out.'],
    [['export', '--out', 'pics', '--all'], 'Say which format the files have: --format json|svg|pptx|pdf|png|jpeg|webp|mp4|webm|gif|glb|md|yaml.'],
    [['export', '--out', 'pics', '--all', '--what', 'open-factory'], '--what open-factory writes the folder of one drawing: name one, without --all and --every-level.'],
  ])('%j is refused with exit 2 before anything is made', async (args, says) => {
    const { code, err, out } = await typed([...args, '--dir', dir])
    expect(err[0]).toBe(`${NAME.failure}${says}`)
    expect([code, out]).toEqual([EXIT.usage, []])
    expect(await readdir(root)).not.toContain('pics')
  })
})

describe('a height that is taken from the drawing', () => {
  it('is of each drawing and each level by itself, at the width of the picture', async () => {
    const to = folderOfRow()
    const sizes: Array<[unknown, unknown]> = []
    draw = async (document, { width, height }) => {
      sizes.push([width, height])
      return new TextEncoder().encode(document.name)
    }
    const { code, json } = await typed(['screenshot', '--all', '--every-level', '--view', '2d', '--height', 'auto', '--out', to, '--dir', dir, '--json'])
    expect(code).toBe(EXIT.ok)
    expect(sizes.map(([width]) => width)).toEqual(Array.from({ length: 5 }, () => 1600))
    expect(new Set(sizes.map(([, height]) => height)).size).toBeGreaterThan(1)
    expect(json().results.map(({ width, height }: { width: number; height: number }) => [width, height]).sort()).toEqual(sizes.sort())
  })

  it('has room for names that face the camera, as a screenshot turns them unless it is asked otherwise', async () => {
    const street = folderOfRow()
    await mkdir(street)
    await made('cakes', [box('The cake with the cherries of the summer'), { op: 'setSettings', showLayerPlanes: false }], street)
    const heights: unknown[] = []
    draw = async (document, { height }) => {
      heights.push(height)
      return new TextEncoder().encode(document.name)
    }
    for (const labels of [[], ['--labels', 'billboard'], ['--labels', 'flat']]) await typed(['screenshot', 'cakes', '--camera', 'top', '--height', 'auto', '--option', 'layerNames=false', ...labels, '--out', path.join(street, 'cakes.png'), '--dir', street])
    const [usual, standing, lying] = heights as number[]
    expect(usual).toBe(standing)
    expect(usual).toBeGreaterThan(lying)
  })

  it('says the size that the file has', async () => {
    const png = Buffer.alloc(33)
    png.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
    png.writeUInt32BE(4072, 16)
    png.writeUInt32BE(8145, 20)
    draw = async () => png
    const { json } = await typed(['screenshot', 'oven', 'mill', '--height', 'auto', '--out', folderOfRow(), '--dir', dir, '--json'])
    expect(json().results.map(({ width, height }: { width: number; height: number }) => [width, height])).toEqual([[4072, 8145], [4072, 8145]])
  })

  it.each([
    ['a place that is no number', (sent: ArchDocument) => Object.values(sent.nodes).forEach((node) => Object.assign(node.position, { x: 'far' })), 'the place of a shape in it is no number.'],
    ['more layers than a drawing may have', (sent: ArchDocument) => sent.layers.push(...Array.from({ length: 300 }, (_, at) => ({ ...sent.layers[0], id: `l${at}` }))), expect.stringContaining('more than the 200')],
  ])('is not taken from %s that a server sends: one sentence says so, and the others are made', async (_what, turn, why) => {
    const running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    const get = running.workspace.get.bind(running.workspace)
    running.workspace.get = async (id) => {
      const stored = await get(id)
      if (id !== 'oven') return stored
      const document = structuredClone(stored.document)
      turn(document)
      return { ...stored, document }
    }
    running.exporter.export = async () => ({ bytes: new Uint8Array(4), mime: 'image/png', filename: 'x.png', renderer: 'browser' })
    try {
      const { code, json } = await typed(['screenshot', 'oven', 'mill', '--height', 'auto', '--out', folderOfRow(), '--server', running.url, '--json'])
      const [oven, mill] = json().results
      const said = /^--height auto cannot measure what (\S+) sent: (.*) Give a height of your own with --height <px>\.$/.exec(oven.error)
      expect(said?.slice(1)).toEqual([running.url, why])
      expect([oven.exit, mill.ok, code]).toEqual([EXIT.refused, true, EXIT.refused])
    } finally {
      await running.close()
    }
  })

  it.each([
    [['export', 'oven', '--out', 'oven.svg'], '--height auto is for a picture (png, jpeg or webp), not for svg.'],
    [['screenshot', 'oven', '--out', 'oven.png', '--layer', 'Layer 1'], '--height auto fits a picture of the whole diagram: leave --layer out.'],
    [['screenshot', 'oven', '--out', 'oven.png', '--scenario', 'A day'], '--height auto fits a picture of the whole diagram: leave --scenario out.'],
  ])('%j is refused: it fits a picture of the whole diagram', async (args, says) => {
    const { code, err } = await typed([...args, '--height', 'auto', '--dir', dir])
    expect(err[0]).toBe(`${NAME.failure}${says}`)
    expect(code).toBe(EXIT.usage)
  })
})
