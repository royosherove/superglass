import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { startServer } from './app'
import type { RunningServer } from './app'
import { PAGES_AT_MOST } from './pagesAtOnce'
import { ExportError } from './render'
import type { ExportRequestOptions } from './render'
import { makeSheet, SHEET_CELLS_AT_MOST, sheetLayout, viewsSaid } from './sheet'
import type { CellAsked, CellFound, Sheet, SheetOptions, SheetPainter } from './sheet'
import { SLOW_RUNNER } from './testing/slowRunner'

/**
 * One picture of several diagrams. No Chromium is started: the picture of a cell is stood in for, and what is
 * painted in the blank page is painted here, on a canvas that writes down what it is told.
 */

/** What was painted: each text with where it stands, and how many pictures. */
interface Painted {
  texts: Array<{ text: string; x: number; y: number }>
  pictures: number
  /** What the page was asked to make. */
  elements: string[]
}
let painted: Painted

/** A canvas whose letters are ten pixels wide each. */
function canvasThatWritesDown(): unknown {
  const context = new Proxy({} as Record<string, unknown>, {
    get: (held, key: string) =>
      key === 'measureText' ? (text: string) => ({ width: Array.from(text).length * 10 })
      : key === 'fillText' ? (text: string, x: number, y: number) => void painted.texts.push({ text, x, y })
      : key === 'drawImage' ? () => void (painted.pictures += 1)
      : (held[key] ?? (() => undefined)),
    set: (held, key: string, value) => {
      held[key] = value
      return true
    },
  })
  return { getContext: () => context, toBlob: (done: (made: Blob) => void) => done(new Blob(['painted'])) }
}

const painter: SheetPainter = { inBlankPage: (work, job) => work(job) }
const PICTURE = { bytes: new Uint8Array([1, 2, 3]) }
const said = (error: unknown): { error: string; status: number } => ({ error: (error as Error).message, status: (error as ExportError).status ?? 500 })
const cell = (id: string, more: Partial<{ diagram: string; name: string; picture: (options: ExportRequestOptions) => Promise<Awaited<ReturnType<CellFound['picture']>>> }> = {}): CellAsked => ({
  id,
  find: async () => ({ diagram: null, name: `The ${id}`, document: createDocument(id), picture: async () => PICTURE, ...more }),
})
const texts = (): string[] => painted.texts.map(({ text }) => text)

beforeEach(() => {
  painted = { texts: [], pictures: 0, elements: [] }
  vi.stubGlobal('document', {
    createElement: (name: string) => {
      painted.elements.push(name)
      return canvasThatWritesDown()
    },
  })
  vi.stubGlobal('createImageBitmap', async () => ({ close: () => undefined }))
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the places of the cells', () => {
  it.each([[1, 1], [2, 2], [4, 2], [5, 3], [9, 3], [10, 4], [20, 4]])('%i cells stand %i in a row, inside the sheet and apart', (count, columns) => {
    const { width, height, cell: size, places } = sheetLayout(count)
    expect(new Set(places.map(({ x }) => x)).size).toBe(columns)
    expect(places).toHaveLength(count)
    for (const { x, y } of places) {
      expect(x + size.width).toBeLessThan(width)
      expect(y + size.height).toBeLessThan(height)
    }
    for (const [at, one] of places.entries()) {
      for (const other of places.slice(at + 1)) expect(Math.abs(one.x - other.x) >= size.width || Math.abs(one.y - other.y) >= size.height).toBe(true)
    }
  })

  it('are of one width whatever their number, and larger where they are fewer', () => {
    expect(sheetLayout(2).width).toBe(sheetLayout(20).width)
    expect(sheetLayout(2).cell.width).toBeGreaterThan(sheetLayout(20).cell.width)
  })
})

describe('one sheet', () => {
  it('has a picture for each diagram, with its name and under that its id', async () => {
    const { cells } = await makeSheet(painter, [cell('shop'), cell('shop', { diagram: 'g1', name: 'Inside the till' })], {}, { said })
    expect(texts()).toEqual(['The shop', 'shop', 'Inside the till', 'shop [g1]'])
    expect(painted.pictures).toBe(2)
    expect(cells).toEqual([
      { id: 'shop', diagram: null, name: 'The shop', ok: true },
      { id: 'shop', diagram: 'g1', name: 'Inside the till', ok: true },
    ])
  })

  it('keeps the place of one that could not be drawn, says why there, and draws the others', async () => {
    const lost = cell('mill', { picture: async () => { throw new ExportError('The stage is empty.', 500) } })
    const { cells } = await makeSheet(painter, [cell('oven'), lost, cell('shop')], {}, { said })
    expect(texts()).toEqual(['The oven', 'oven', 'Not drawn', 'The stage is empty.', 'The mill', 'mill', 'The shop', 'shop'])
    expect(painted.pictures).toBe(2)
    expect(cells[1]).toEqual({ id: 'mill', diagram: null, name: 'The mill', ok: false, error: 'The stage is empty.', status: 500 })
    const [, second] = sheetLayout(3).places
    expect(painted.texts.find(({ text }) => text === 'mill')?.x).toBe(second.x)
  })

  it('paints a name as letters, whatever it holds: one canvas is all that the page makes', async () => {
    const markup = '<img src=x onerror=alert(1)> & <b>Till</b>'
    await makeSheet(painter, [cell('shop', { name: markup })], {}, { said })
    expect(texts()).toContain(markup)
    expect(painted.elements).toEqual(['canvas'])
  })

  it('takes invisible marks and line breaks out of a name, and cuts one that is longer than its cell', async () => {
    const turned = String.fromCodePoint(0x202e)
    const nought = String.fromCodePoint(0)
    await makeSheet(painter, [cell('a', { name: `Till${turned}\n${nought}two` }), cell('b', { name: 'long '.repeat(9000) })], {}, { said })
    expect(texts()[0]).toBe('Till two')
    const long = texts()[2]
    expect(long.endsWith('…')).toBe(true)
    expect(long.length * 10).toBeLessThanOrEqual(sheetLayout(2).cell.width)
    expect(long.length * 10).toBeGreaterThan(sheetLayout(2).cell.width - 40)
  })

  it('draws four at a time at the most', async () => {
    let now = 0
    let most = 0
    const slow = async (): Promise<Awaited<ReturnType<CellFound['picture']>>> => {
      most = Math.max(most, ++now)
      await vi.waitFor(() => expect(most).toBe(4), SLOW_RUNNER)
      now -= 1
      return PICTURE
    }
    await makeSheet(painter, Array.from({ length: 9 }, (_, at) => cell(`d${at}`, { picture: slow })), {}, { said })
    expect(most).toBe(4)
  })

  it('is not made where no picture can be drawn at all, and nothing more is begun', async () => {
    let asked = 0
    const none = async (): Promise<Awaited<ReturnType<CellFound['picture']>>> => {
      asked += 1
      throw new ExportError('This export needs headless Chromium.', 503)
    }
    await expect(makeSheet(painter, Array.from({ length: 20 }, (_, at) => cell(`d${at}`, { picture: none })), {}, { said })).rejects.toMatchObject({ status: 503 })
    expect(asked).toBeLessThanOrEqual(4)
    expect(painted.elements).toEqual([])
  })

  it('is left where whoever asked has gone', async () => {
    let gone = false
    let asked = 0
    const leaves = async (): Promise<Awaited<ReturnType<CellFound['picture']>>> => {
      asked += 1
      gone = true
      throw new ExportError('The export was stopped.', 499)
    }
    await expect(makeSheet(painter, Array.from({ length: 20 }, (_, at) => cell(`d${at}`, { picture: leaves })), {}, { said, gone: () => gone })).rejects.toMatchObject({ status: 499 })
    expect(asked).toBeLessThanOrEqual(4)
  })
})

describe('from where the cells of one sheet are seen', () => {
  const oven = { label: 'oven', seenFrom: 'the usual view' }
  const shop = { label: 'shop [g1]', seenFrom: '20 degrees round, 50 up, without perspective' }

  it('is kept with each cell, as its picture was taken', async () => {
    const looked = cell('shop', { picture: async () => ({ ...PICTURE, seenFrom: shop.seenFrom }) })
    const { cells } = await makeSheet(painter, [cell('oven'), looked], { view: 'clearest' }, { said })
    expect(cells).toEqual([{ id: 'oven', diagram: null, name: 'The oven', ok: true }, { id: 'shop', diagram: null, name: 'The shop', ok: true, seenFrom: shop.seenFrom }])
  })

  it('is said of each where they are not all seen from one view, and else of none', () => {
    expect(viewsSaid([oven, { label: 'mill' }, shop])).toEqual(['Each is seen from its own clearest view: oven from the usual view; shop [g1] from 20 degrees round, 50 up, without perspective.'])
    // The words of another server are said short, on one line and in letters alone.
    const [other] = viewsSaid([oven, { label: 'mill', seenFrom: `above${String.fromCodePoint(10)}${'far '.repeat(90)}` }])
    expect([other.includes(String.fromCodePoint(10)), other.length < 200]).toEqual([false, true])
    // Of many files as many are named as a sheet has.
    expect(viewsSaid([oven, ...Array.from({ length: 24 }, () => shop)])[0]).toMatch(/; and 5 more\.$/)
    for (const alike of [[], [oven], [oven, { ...shop, seenFrom: oven.seenFrom }], [{ label: 'oven' }, { label: 'mill' }]]) expect(viewsSaid(alike)).toEqual([])
  })
})

describe('what the options of a sheet change nothing of', () => {
  const FLAT_NAMES = '"options.labelMode" changed nothing: the flat view draws every name as the drawing has it. It is for the 3D view.'
  const cellsOf = async (options: SheetOptions): Promise<unknown[]> => (await makeSheet(painter, [cell('oven')], options, { said })).cells.map((made) => ('said' in made ? made.said : undefined))

  it('is said with each cell, and of a cell where every option did something nothing is', async () => {
    expect(await cellsOf({ mode: '2d', labelMode: 'flat' })).toEqual([[FLAT_NAMES]])
    expect(await cellsOf({ mode: '3d', labelMode: 'flat' })).toEqual([undefined])
  })

  it('is not said of the names that nobody asked for, nor of the theme, which the paper of the sheet wears', async () => {
    expect(await cellsOf({ mode: '2d' })).toEqual([undefined])
    expect(await cellsOf({ theme: 'dark' })).toEqual([undefined])
  })
})

describe('the picture of a cell', () => {
  const askedFor = async (options: SheetOptions, count = 1): Promise<ExportRequestOptions> => {
    let asked: ExportRequestOptions = {}
    await makeSheet(painter, Array.from({ length: count }, () => cell('shop', { picture: async (ofCell) => ((asked = ofCell), PICTURE) })), options, { said })
    return asked
  }

  it('has its names turned to the camera in 3D, as a screenshot has them, and in the flat view as they are', async () => {
    expect(await askedFor({})).toMatchObject({ labelMode: 'billboard' })
    expect(await askedFor({ mode: '2d' })).not.toHaveProperty('labelMode')
    expect(await askedFor({ labelMode: 'document' })).toMatchObject({ labelMode: 'document' })
  })

  it('is of a stage as large as the cell, so that the app writes the names large enough for it', async () => {
    const { cell: size } = sheetLayout(20)
    expect(await askedFor({}, 20)).toMatchObject({ viewport: size, ...size })
  })
})

describe('POST /api/sheet', () => {
  let dir: string
  let running: RunningServer
  const drawn: Array<{ name: string; options: ExportRequestOptions }> = []

  const ask = (body: unknown, more: RequestInit = {}): Promise<Response> => fetch(`${running.url}/api/sheet`, { method: 'POST', body: JSON.stringify(body), ...more })

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'one-picture-of-several-'))
    running = await startServer({ dir, port: 0, watch: false, appDir: path.join(dir, 'no-app'), agents: false })
    running.exporter.export = async (document: ArchDocument, _format, options = {}) => {
      drawn.push({ name: document.name, options })
      return { ...PICTURE, mime: 'image/png', filename: 'x.png', renderer: 'browser' }
    }
    running.exporter.inBlankPage = painter.inBlankPage
    await running.workspace.create({
      id: 'shop',
      name: 'Shop',
      ops: [{ op: 'addShape', kind: 'roundedBox', label: 'Till' }, { op: 'createSubDiagram', shape: 'Till', name: 'Inside the till' }, { op: 'addShape', kind: 'roundedBox', label: 'Coins', diagram: 'g1' }],
    })
    await writeFile(path.join(dir, 'cellar.superglass.json'), '{ "name": ')
  })
  beforeEach(() => {
    drawn.length = 0
  })
  afterAll(async () => {
    await running.close()
    await rm(dir, { recursive: true, force: true })
  })

  it('names the camera in what it says of a cell by the word that was sent', async () => {
    const saidOf = async (options: object): Promise<string[]> => ((await (await ask({ of: [{ id: 'shop' }], options })).json()) as Sheet).cells.flatMap((made) => ('said' in made ? (made.said ?? []) : []))
    expect(await saidOf({ mode: '2d', view: 'front' })).toEqual([expect.stringContaining('Leave "options.view" out')])
    expect(await saidOf({ mode: '2d', camera: 'front' })).toEqual([expect.stringContaining('Leave "options.camera" out')])
  })

  it('answers one PNG and what became of each cell, a diagram inside by its id or its name', async () => {
    const answer = await ask({ of: [{ id: 'shop' }, { id: 'shop', diagram: 'g1' }, { id: 'shop', diagram: 'inside the till' }], options: { mode: '3d' } })
    const { png, width, height, cells } = await answer.json()
    expect(answer.status).toBe(200)
    expect(Buffer.from(png, 'base64').toString()).toBe('painted')
    expect([width, height]).toEqual([sheetLayout(3).width, sheetLayout(3).height])
    expect(cells).toEqual([
      { id: 'shop', diagram: null, name: 'Shop', ok: true },
      { id: 'shop', diagram: 'g1', name: 'Inside the till', ok: true },
      { id: 'shop', diagram: 'g1', name: 'Inside the till', ok: true },
    ])
    expect(drawn.map(({ options }) => options.diagram).sort()).toEqual(['g1', 'g1', undefined])
  })

  it('says a diagram that is missing, one that cannot be read and a level that is not there in their cells', async () => {
    const { cells } = await (await ask({ of: [{ id: 'mill' }, { id: 'cellar' }, { id: 'shop', diagram: 'g7' }, { id: 'shop' }] })).json()
    expect(cells.map(({ ok, status }: { ok: boolean; status?: number }) => [ok, status])).toEqual([[false, 404], [false, 422], [false, 400], [true, undefined]])
    expect(cells.map(({ diagram }: { diagram: string | null }) => diagram)).toEqual([null, null, 'g7', null])
    expect(texts()).toEqual(['mill', 'cellar', 'shop [g7]', 'Shop', 'shop'].flatMap((text, at) => (at < 3 ? ['Not drawn', cells[at].error, text] : [text])).map((text) => (text.length > 110 ? expect.stringMatching(/…$/) : text)))
    expect(cells[0].error).toBe('There is no diagram called "mill" in the workspace.')
    expect(cells[2].error).toBe('"diagram" "g7" is not a diagram inside a shape of it (it has g1 "Inside the till").')
  })

  it.each([
    [{}, 'Send { "of": ['],
    [{ of: [] }, `"of" of a sheet names 1 to ${SHEET_CELLS_AT_MOST} diagrams; got 0.`],
    [{ of: Array.from({ length: 21 }, () => ({ id: 'shop' })) }, `"of" of a sheet names 1 to ${SHEET_CELLS_AT_MOST} diagrams; got 21.`],
    [{ of: ['shop'] }, '"of[0]" must be { "id":'],
    [{ of: [{ id: 'shop', level: 'g1' }] }, '"of[0]" must be { "id":'],
    [{ of: [{ id: 'shop' }], mode: '2d' }, 'A sheet takes "of" and "options" and nothing beside them; got "mode".'],
    [{ of: [{ id: 'shop' }], options: { layer: 'Data' } }, 'A sheet shows whole diagrams, each at one size: it takes "mode", "view", "theme", "background", "labelMode" in "options" and nothing else; got "layer".'],
    [{ of: [{ id: 'shop' }], options: { mode: '4d' } }, '"options.mode" must be "2d" or "3d"; got "4d".'],
    [{ of: [{ id: 'shop' }], options: { labelMode: 'loud' } }, '"options.labelMode" must be one of flat, billboard, document; got "loud".'],
  ])('refuses %j before anything is read', async (body, says) => {
    const answer = await ask(body)
    expect(answer.status).toBe(400)
    expect((await answer.json()).error).toContain(says)
    expect(drawn).toEqual([])
  })

  it('refuses a request that is too long, and any way of asking but POST', async () => {
    expect((await ask({ of: [{ id: 'x'.repeat(300_000) }] })).status).toBe(413)
    expect((await fetch(`${running.url}/api/sheet`)).status).toBe(405)
    expect((await ask({ of: [{ id: 'shop' }] }, { headers: { Origin: 'http://bakery.example' } })).status).toBe(403)
  })

  it('makes one sheet at a time', async () => {
    let now = 0
    let most = 0
    const before = running.exporter.inBlankPage
    running.exporter.inBlankPage = async (work, job) => {
      most = Math.max(most, ++now)
      await new Promise((resolve) => setImmediate(resolve))
      now -= 1
      return work(job)
    }
    try {
      const answers = await Promise.all([1, 2, 3].map(() => ask({ of: [{ id: 'shop' }] })))
      expect(answers.map(({ status }) => status)).toEqual([200, 200, 200])
      expect(most).toBe(1)
    } finally {
      running.exporter.inBlankPage = before
    }
  })

  it('lets twenty wait while one is made and refuses the next', async () => {
    const before = running.exporter.inBlankPage
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => (letGo = resolve))
    running.exporter.inBlankPage = async (work, job) => {
      await held
      return work(job)
    }
    try {
      // The one that is refused is the only one that is answered while the first is held.
      const answers = Array.from({ length: 22 }, () => ask({ of: [{ id: 'shop' }] }))
      const refused = await Promise.race(answers)
      expect([refused.status, (await refused.json()).error]).toEqual([429, '20 sheets wait already. Ask again when some are made.'])
      letGo()
      expect((await Promise.all(answers)).filter(({ status }) => status === 200)).toHaveLength(21)
    } finally {
      letGo()
      running.exporter.inBlankPage = before
    }
  })

  it('gives the places of those who have gone to others', async () => {
    const before = running.exporter.inBlankPage
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => (letGo = resolve))
    running.exporter.inBlankPage = async (work, job) => {
      await held
      return work(job)
    }
    const callers = new AbortController()
    try {
      const first = ask({ of: [{ id: 'shop' }] })
      const waiting = Array.from({ length: 21 }, () => ask({ of: [{ id: 'shop' }] }, { signal: callers.signal }))
      const left = Promise.allSettled(waiting)
      expect((await Promise.race(waiting)).status).toBe(429)
      callers.abort()
      await left
      // The server hears of each caller by itself: asked again until it has.
      let next: Promise<Response> | undefined
      await vi.waitFor(async () => {
        const asked = ask({ of: [{ id: 'shop' }] })
        // One that is refused is answered at once, and one that waits not before the first is made.
        const answered = await Promise.race([asked, fetch(`${running.url}/api/health`).then(async (health) => (await health.text(), null))])
        expect(answered).toBeNull()
        next = asked
      }, SLOW_RUNNER)
      letGo()
      expect([(await first).status, (await next)?.status]).toEqual([200, 200])
    } finally {
      letGo()
      running.exporter.inBlankPage = before
    }
  })

  it('draws no more for a caller who has gone', async () => {
    const { export: exportBefore, inBlankPage } = running.exporter
    const caller = new AbortController()
    let begun = 0
    let together = 0
    running.exporter.export = async (_document, _format, _options, gone) => {
      if (++begun === PAGES_AT_MOST) caller.abort()
      while (!gone?.()) await new Promise((resolve) => setImmediate(resolve))
      throw new ExportError('Nobody waits for it.', 499)
    }
    running.exporter.inBlankPage = async (work, job) => {
      together += 1
      return work(job)
    }
    try {
      await expect(ask({ of: Array.from({ length: 12 }, () => ({ id: 'shop' })) }, { signal: caller.signal })).rejects.toThrow(/abort/i)
      running.exporter.export = exportBefore
      // The next sheet begins when that one is over.
      expect((await ask({ of: [{ id: 'shop' }] })).status).toBe(200)
      expect([begun, drawn.length, together]).toEqual([PAGES_AT_MOST, 1, 1])
    } finally {
      Object.assign(running.exporter, { export: exportBefore, inBlankPage })
    }
  })
})
