import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { NOTICES_FILE, SCRIPT_LINE_BESIDE } from '../../src/embed/block/besideNames'
import { BLOCK_CONTRACT, VIEWER_FILE } from '../../src/embed/block/blockAddress.mjs'
import { BLOCK_BOUND } from '../../src/embed/block/blockForm'
import { HOSTILE } from '../../src/embed/block/blockTestkit'
import { SCRIPT_LINE } from '../../src/embed/block/makeBlock'
import { NOT_ON_THE_PAGE } from '../../src/embed/block/pageOfMany'
import { SHAPES_BOUND } from '../../src/embed/viewer/stillBound'
import { createDocument, createNode } from '../../src/model/defaults'
import { LIMITS, serializeDocument } from '../../src/model/validate'
import { TECH } from '../../src/name.mjs'
import type { Command } from '../command'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'
import { MOST_OF_MANY } from './embedSeveral'
import type { AppCopy } from './viewerBesidePage'

/** `superglass embed` over several diagrams of a bicycle shop: one page with each of them live, or their elements and one script line. */

const handed = vi.hoisted(() => ({ app: undefined as AppCopy | undefined }))

vi.mock('./embed', async (original) => {
  const real = await original<typeof import('./embed')>()
  const embedCommand: Command = real.embedCommandWhile(true, () => handed.app!)
  return { ...real, embedCommand }
})

let root: string
let rows = 0

const drawing = (name: string, labels: readonly string[] = ['Frame', 'Wheel']): string => {
  const doc = createDocument(name)
  labels.forEach((label, at) => (doc.nodes[`n_${at}`] = createNode({ id: `n_${at}`, layerId: doc.layers[0].id, label, x: at * 4 })))
  return serializeDocument(doc)
}

/** A drawing of about this many letters, as long labels. */
const drawingOf = (name: string, letters: number): string => drawing(name, Array.from({ length: Math.ceil(letters / LIMITS.label) }, () => 'm'.repeat(LIMITS.label)))

/** A drawing whose block is longer than a block may be. */
const HEAVY = drawingOf('Whole stock', BLOCK_BOUND)

/** A folder of a row with a workspace in it: `shop/<id>` for each drawing. */
async function desk(drawings: Record<string, string>): Promise<string> {
  const folder = path.join(root, `row${++rows}`)
  await mkdir(path.join(folder, 'shop'), { recursive: true })
  for (const [id, content] of Object.entries(drawings)) await writeFile(path.join(folder, 'shop', `${id}${TECH.drawing.written}`), content)
  return folder
}

const BIKES = { repairs: drawing('Repairs'), sales: drawing('Sales'), stock: drawing('Stock') }

interface Ran {
  code: number
  out: string
  err: string
}

async function embed(folder: string, ...args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { [variableWritten('PORT')]: '1' }, cwd: folder, home: folder }
  const code = await run(['embed', ...args, '--dir', 'shop'], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const pageIn = async (folder: string, name = 'gallery.html'): Promise<Document> => new JSDOM(await readFile(path.join(folder, name), 'utf8')).window.document
const namesOn = (page: Document): Array<string | null> => [...page.querySelectorAll('h2')].map((heading) => heading.textContent)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-embed-several-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  const folder = path.join(root, `app${rows}`)
  await mkdir(path.join(folder, BLOCK_CONTRACT), { recursive: true })
  await writeFile(path.join(folder, BLOCK_CONTRACT, VIEWER_FILE), 'void 0\n')
  await writeFile(path.join(folder, BLOCK_CONTRACT, NOTICES_FILE), 'The licences of the stand-in.\n')
  handed.app = { folder, kind: 'source', ownRoot: true }
})

describe('one page of several diagrams', () => {
  it('--all --offline writes a page with each diagram live and one viewer beside it, and says what it holds', async () => {
    const folder = await desk(BIKES)
    const { code, out, err } = await embed(folder, '--all', '--offline', '-o', 'gallery.html')
    expect([code, err]).toEqual([EXIT.ok, ''])
    expect((await readdir(folder)).sort()).toEqual(['gallery.html', 'shop', VIEWER_FILE, NOTICES_FILE].sort())
    const page = await pageIn(folder)
    expect([page.title, namesOn(page)]).toEqual(['Diagrams', ['Repairs', 'Sales', 'Stock']])
    expect(page.querySelectorAll('section > div')).toHaveLength(3)
    expect([...page.scripts].map((script) => script.outerHTML)).toEqual([SCRIPT_LINE_BESIDE.replace('async ', 'async="" ')])
    const lines = out.split('\n')
    expect(lines[0]).toMatch(/gallery\.html \(.* kB\): 3 diagrams, live: repairs, sales, stock\.$/)
    expect(lines[1]).toMatch(/viewer\.min\.js \(7 bytes\): one for every page of this folder$/)
    expect(lines.slice(3)).toEqual(['The page opens from the file with no internet: keep the two files beside it.', 'It holds the whole of each diagram, also notes, decisions, kept runs, hidden layers and the files of a factory folder it was made from: whoever has the page can read them.'])
  })

  it('named diagrams stand in the order they were named, under the title that is given; with no --offline the page says that it needs the internet', async () => {
    const folder = await desk(BIKES)
    const { out } = await embed(folder, 'stock', 'repairs', '--title', 'The bicycle shop', '-o', 'gallery.html')
    const page = await pageIn(folder)
    expect([page.title, page.querySelector('h1')!.textContent, namesOn(page)]).toEqual(['The bicycle shop', 'The bicycle shop', ['Stock', 'Repairs']])
    expect(page.documentElement.outerHTML).toContain(SCRIPT_LINE.replace('async ', 'async="" '))
    expect(out).toContain('The page needs the internet when it opens')
  })

  it('an option of a block holds for every diagram', async () => {
    const folder = await desk(BIKES)
    await embed(folder, '--all', '--view', '3d', '--height', '480', '-o', 'gallery.html')
    const text = await readFile(path.join(folder, 'gallery.html'), 'utf8')
    expect(text.match(/"view":"3d","height":480\}'/g)).toHaveLength(3)
  })

  it('names forty diagrams and counts the rest', async () => {
    const folder = await desk(Object.fromEntries(Array.from({ length: 43 }, (_, at) => [`bike-${String(at).padStart(2, '0')}`, drawing(`Bike ${at}`)])))
    const { out } = await embed(folder, '--all', '-o', 'gallery.html')
    expect(out.split('\n')[0]).toMatch(/: 43 diagrams, live: bike-00, .*, bike-39 and 3 more\.$/)
  })

  it('a workspace of one diagram is a page of one', async () => {
    const folder = await desk({ sales: BIKES.sales })
    expect((await embed(folder, '--all', '-o', 'gallery.html')).out).toContain(': 1 diagram, live: sales.')
    expect(namesOn(await pageIn(folder))).toEqual(['Sales'])
  })

  it.each(HOSTILE)('a name with %s adds no element to the page', async (_what, name) => {
    const [plain, hostile] = [await desk({ sales: BIKES.sales, stock: BIKES.stock }), await desk({ sales: drawing(name), stock: BIKES.stock })]
    const [a, b] = await Promise.all([plain, hostile].map(async (folder) => {
      await embed(folder, '--all', '-o', 'gallery.html')
      return [...(await pageIn(folder)).querySelectorAll('*')].map((element) => element.localName)
    }))
    expect(b).toEqual(a)
  })
})

describe('a diagram that is not shown', () => {
  it('one that is missing is said on standard error, the page has the others, and the exit code is its own', async () => {
    const folder = await desk(BIKES)
    const { code, out, err } = await embed(folder, 'sales', 'tandem', 'stock', '-o', 'gallery.html')
    expect(code).toBe(EXIT.notFound)
    expect(err).toMatch(/^tandem: not done: There is no diagram called "tandem"/)
    expect(out.split('\n')[0]).toMatch(/: 2 of 3 diagrams, live: sales, stock\. Not on it: tandem\.$/)
    expect(namesOn(await pageIn(folder))).toEqual(['Sales', 'Stock'])
  })

  it('one that is too large for a block has its name on the page and the reason, and the exit code is 4', async () => {
    const folder = await desk({ ...BIKES, sales: HEAVY })
    const { code, out, err } = await embed(folder, '--all', '-o', 'gallery.html')
    expect(code).toBe(EXIT.refused)
    expect(err).toMatch(/^sales: not done: This diagram makes a block of more than/)
    expect(out.split('\n')[0]).toMatch(/: 2 of 3 diagrams, live: repairs, stock\. Not on it: sales\.$/)
    const page = await pageIn(folder)
    expect(namesOn(page)).toEqual(['Repairs', 'Whole stock', 'Stock'])
    expect(page.querySelector('#d-2 p')!.textContent).toBe(NOT_ON_THE_PAGE)
  })

  it('one that is past what the viewer draws is named in a note', async () => {
    const folder = await desk({ sales: BIKES.sales, stock: drawing('Stock', Array.from({ length: SHAPES_BOUND + 1 }, (_, at) => `Bolt ${at}`)) })
    const { code, err } = await embed(folder, '--all', '-o', 'gallery.html')
    expect([code, err]).toEqual([EXIT.ok, 'Note: too large for the embedded viewer, so the page shows a sentence in the place of stock.'])
  })

  it('where none can be shown nothing is written', async () => {
    const folder = await desk({ sales: HEAVY })
    const { code, err } = await embed(folder, '--all', '--offline', '-o', 'gallery.html')
    expect(code).toBe(EXIT.refused)
    expect(err).toContain('None of the 1 can be shown, so nothing was written.')
    expect(await readdir(folder)).toEqual(['shop'])
  })

  it('all of them past the bound of a page: nothing is written, not the viewer either', async () => {
    const some = Math.ceil(MOST_OF_MANY / (BLOCK_BOUND * 0.9)) + 1
    const large = drawingOf('Parts', BLOCK_BOUND * 0.9)
    const folder = await desk(Object.fromEntries(Array.from({ length: some }, (_, at) => [`parts-${at}`, large])))
    const { code, err } = await embed(folder, '--all', '--offline', '-o', 'gallery.html')
    expect(code).toBe(EXIT.refused)
    expect(err).toMatch(/The page would be 5\d(\.\d)? MB, and it holds 50 MB at the most, so nothing was written\. Name fewer diagrams\./)
    expect(await readdir(folder)).toEqual(['shop'])
  })

  it('the page is never written over a drawing that it shows', async () => {
    const folder = await desk({ sales: BIKES.sales })
    await writeFile(path.join(folder, 'mine.html'), BIKES.stock)
    for (const asked of [['sales', './mine.html'], ['tandem', 'sales', './mine.html'], ['./mine.html', 'sales']]) {
      const { code, err } = await embed(folder, ...asked, '-o', 'mine.html')
      expect(code).toBe(asked[0] === 'tandem' ? EXIT.notFound : EXIT.usage)
      expect(err).toContain('a page is never written over its drawing')
      expect(await readFile(path.join(folder, 'mine.html'), 'utf8')).toBe(BIKES.stock)
    }
  })
})

describe('the HTML of several diagrams, printed', () => {
  it('is the element of each, as the command prints it for that one alone, then the script line once', async () => {
    const folder = await desk(BIKES)
    const alone = await Promise.all(['stock', 'sales'].map(async (id) => (await embed(folder, id, '--body')).out))
    expect((await embed(folder, 'stock', 'sales')).out).toBe([...alone, SCRIPT_LINE].join('\n'))
    expect((await embed(folder, 'stock', 'sales', '--body')).out).toBe(alone.join('\n'))
  })

  it('keeps standard output to the HTML where one is missing', async () => {
    const folder = await desk(BIKES)
    const { code, out, err } = await embed(folder, 'tandem', 'sales', '--body')
    expect([code, out]).toEqual([EXIT.notFound, (await embed(folder, 'sales', '--body')).out])
    expect(err).toMatch(/^tandem: not done: /)
  })
})

describe('several diagrams as JSON', () => {
  it('is one object that counts them, with an entry for each, the elements where no page is written', async () => {
    const folder = await desk(BIKES)
    const { code, out } = await embed(folder, 'sales', 'tandem', '--json')
    const answer = JSON.parse(out)
    expect(code).toBe(EXIT.notFound)
    expect(answer).toMatchObject({ of: 2, done: 1, failed: 1, head: SCRIPT_LINE, results: [{ id: 'sales', ok: true, name: 'Sales', shapes: 2 }, { id: 'tandem', ok: false, exit: EXIT.notFound }] })
    expect(answer.results[0].body).toBe((await embed(folder, 'sales', '--body')).out)
  })

  it('names the page and the files beside it, and leaves the elements out', async () => {
    const folder = await desk(BIKES)
    const answer = JSON.parse((await embed(folder, '--all', '--offline', '-o', 'gallery.html', '--json')).out)
    expect(answer).toMatchObject({ of: 3, done: 3, out: path.join(folder, 'gallery.html'), script: VIEWER_FILE, beside: [{ file: VIEWER_FILE, written: true }, { file: NOTICES_FILE, written: true }] })
    expect(answer.results.some((one: object) => 'body' in one)).toBe(false)
  })
})

describe('a command line that is refused before a diagram is read', () => {
  it.each([
    [['sales', '--all'], 'Give diagrams or --all, not both.'],
    [['--head', '--all'], '--head prints the script line, which is the same for every diagram'],
    [['--head', 'sales', 'stock'], '--head prints the script line, which is the same for every diagram'],
    [['--all', '--every-level'], 'The page shows every level already: a click on a shape opens the diagram inside it.'],
    [['--all', '--title', 'Shop'], '--title is the title of the page that --out writes'],
    [['--all', '--offline'], '--offline writes the viewer beside the page that --out writes'],
    [[], 'needs at least 1 argument'],
  ])('%j', async (args, said) => {
    const { code, out, err } = await embed(await desk(BIKES), ...args)
    expect([code, out]).toEqual([EXIT.usage, ''])
    expect(err).toContain(said)
  })
})

describe('one diagram', () => {
  it('takes a title for its page, and has the name of the diagram without one', async () => {
    const folder = await desk(BIKES)
    await embed(folder, 'sales', '--title', 'Spring sale', '-o', 'one.html')
    await embed(folder, 'sales', '-o', 'plain.html')
    expect([(await pageIn(folder, 'one.html')).title, (await pageIn(folder, 'plain.html')).title]).toEqual(['Spring sale', 'Sales'])
  })
})
