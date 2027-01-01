// The parser of HTML brings no types, and the type check of the command line does not read the folder that declares it.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../../src/testing/jsdom.d.ts" />
import { link, lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { BLOCK_CONTRACT, VIEWER_ADDRESS, VIEWER_IS_PUBLISHED } from '../../src/embed/block/blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_BOUND, BLOCK_CLASS } from '../../src/embed/block/blockForm'
import { BLOCK_OPTIONS } from '../../src/embed/block/blockOptions'
import type { BlockOptions } from '../../src/embed/block/blockOptions'
import { BLOCK_SAID } from '../../src/embed/block/blockSaid'
import { blockOf, bodyOf, HOSTILE } from '../../src/embed/block/blockTestkit'
import { makeBlock, SCRIPT_LINE } from '../../src/embed/block/makeBlock'
import { readBlock } from '../../src/embed/block/readBlock'
import { entry } from '../../src/files/table'
import type { DocFile } from '../../src/files/table'
import { createDocument, createNode } from '../../src/model/defaults'
import { newSubDiagram } from '../../src/model/diagrams'
import type { ArchDocument, NodeItem } from '../../src/model/types'
import { LIMITS, parseDocument, serializeDocument } from '../../src/model/validate'
import { NAME, TECH } from '../../src/name.mjs'
import { LEGO_PERSON } from '../../src/solid/testing/figures'
import { partsOf } from '../../src/solid/testing/partsOf'
import { importsOf } from '../../src/testing/imports'
import type { Command } from '../command'
import { EXIT } from '../errors'
import { bytes, keptAnswered } from '../format'
import type { Io } from '../io'
import { commandHelp, COMMANDS, run } from '../run'
import type { DiagramHandle } from '../where'
import { embedCommandWhile } from './embed'

/** `superglass embed`: the block that shows a diagram in a page of a person's own, printed from a drawing file alone. */

/** What a server answers for a diagram, and for its warnings, where a row stands in for one: every other row opens its diagram as the command line does. */
const server = vi.hoisted(() => ({ answers: undefined as unknown, warnings: [] as unknown }))

vi.mock('../where', async (original) => {
  const real = await original<typeof import('../where')>()
  const answering = (): Partial<DiagramHandle> => ({
    kind: 'server',
    id: () => 'orchard',
    file: () => null,
    server: () => 'http://127.0.0.1:1',
    describe: () => '"orchard" on http://127.0.0.1:1',
    read: async () => ({ document: server.answers as ArchDocument, revision: 7, warnings: server.warnings as string[], kept: keptAnswered(undefined) }),
  })
  const openDiagram: typeof real.openDiagram = (...args) => (server.answers === undefined ? real.openDiagram(...args) : Promise.resolve(answering() as DiagramHandle))
  return { ...real, openDiagram }
})

/**
 * Whether the viewer is published, as a row says it: the command of the list is then the command of that state.
 * Every row but those of the state holds the command of a published viewer. Left unsaid, it is the command as
 * the list holds it, which reads the fact where it is typed.
 */
const viewer = vi.hoisted(() => ({ published: true as boolean | undefined }))

vi.mock('./embed', async (original) => {
  const real = await original<typeof import('./embed')>()
  const ofTheRow = (): Command => (viewer.published === undefined ? real.embedCommand : real.embedCommandWhile(viewer.published))
  const embedCommand: Command = { ...real.embedCommandWhile(true), run: (ctx, args) => ofTheRow().run(ctx, args) }
  return { ...real, embedCommand }
})

/** The maker as it is, with its calls counted: a row can hold that no block was made. */
vi.mock('../../src/embed/block/makeBlock', async (original) => {
  const real = await original<typeof import('../../src/embed/block/makeBlock')>()
  return { ...real, makeBlock: vi.fn(real.makeBlock) }
})

/** The folder that holds a folder for each row. */
let root: string
let folders = 0

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-embed-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A new empty folder: the one a row's command lines run in, and their home. */
async function ownFolder(): Promise<string> {
  const folder = path.join(root, `row${++folders}`)
  await mkdir(folder)
  return folder
}

interface Ran {
  code: number
  out: string
  err: string
}

/** One command line in a folder, where the address of a server is one that nothing answers at. */
async function line(folder: string, ...args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { [variableWritten('PORT')]: '1' }, cwd: folder, home: folder }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const FILE = `orchard${TECH.drawing.written}`

/** An empty drawing whose ids are the same each time it is made, so that two of a name make the same block. */
function empty(name: string): ArchDocument {
  const doc = createDocument(name)
  doc.id = 'd_made_up'
  doc.layers[0].id = 'l_ground'
  doc.groundLayerId = 'l_ground'
  return doc
}

/** A made-up drawing of three shapes, one of them a note, with the texts that a row gives it. */
function orchard({ name = 'Orchard plan', label = 'Press', note = 'Pick before the frost' } = {}): ArchDocument {
  const doc = empty(name)
  const layerId = doc.layers[0].id
  doc.nodes.n_press = createNode({ id: 'n_press', layerId, label })
  doc.nodes.n_cellar = createNode({ id: 'n_cellar', layerId, label: 'Cellar', x: 4 })
  doc.nodes.n_note = createNode({ id: 'n_note', kind: 'note', layerId, label: note, x: 8 })
  return doc
}

/** A drawing laid as a file in a new folder: the folder and the file's path. */
async function laid(doc: ArchDocument, name = FILE): Promise<{ folder: string; file: string }> {
  const folder = await ownFolder()
  const file = path.join(folder, name)
  await writeFile(file, serializeDocument(doc))
  return { folder, file }
}

/** The drawing as the validator takes its file and as its file is written anew: what a block holds. */
const anew = (doc: ArchDocument): object => JSON.parse(serializeDocument(parseDocument(serializeDocument(doc)).doc)) as object

/** The block that the maker gives for a drawing written anew. */
const made = (doc: ArchDocument, options?: BlockOptions) => blockOf(anew(doc), options)

/** What the one element of the block's class in a text holds, read back as a block is read. */
function held(html: string) {
  const elements = bodyOf(html).querySelectorAll(`.${BLOCK_CLASS.written}`)
  expect(elements).toHaveLength(1)
  return readBlock(elements[0].getAttribute(BLOCK_ATTRIBUTE.written))
}

/** The length of the attribute that a drawing makes, whether a block holds it or not. */
const attributeLength = (doc: ArchDocument): number => makeBlock(anew(doc)).length

/** The length of a drawing as the validator takes it and as it is written with no blank: what the command holds against the bound before a block is made. */
const writtenLength = (doc: ArchDocument): number => serializeDocument(parseDocument(serializeDocument(doc)).doc, { compact: true }).length

/** A made-up drawing whose attribute is of a length to the unit: shapes whose labels are as long as the length asks. */
function drawingOfLength(units: number): ArchDocument {
  const doc = empty('Ledger')
  const layerId = doc.layers[0].id
  const shapes = Array.from({ length: Math.ceil(units / 8000) }, (_, index) => `n_${index}`)
  for (const [index, id] of shapes.entries()) doc.nodes[id] = createNode({ id, layerId, label: '', x: index })
  let owed = units - attributeLength(doc)
  for (const id of shapes) {
    const letters = Math.min(owed, LIMITS.label)
    doc.nodes[id].label = 'm'.repeat(letters)
    owed -= letters
  }
  expect([owed, attributeLength(doc)]).toEqual([0, units])
  return doc
}

const embed = COMMANDS.find((command) => command.name === 'embed')

describe('embed with a diagram file and no option', () => {
  it('prints the block that the maker gives for the drawing written anew, on two lines, and nothing else', async () => {
    const { folder, file } = await laid(orchard())
    const ran = await line(folder, 'embed', file)
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    expect(ran.out).toBe(made(orchard()).block)
    expect(ran.out.split('\n')).toHaveLength(2)
    expect(held(ran.out)).toEqual({ diagram: anew(orchard()) })
  })

  it('prints the same block for the diagram of a folder, by its id', async () => {
    const { folder } = await laid(orchard())
    const ran = await line(folder, 'embed', 'orchard', '--dir', folder)
    expect([ran.code, ran.out]).toEqual([EXIT.ok, made(orchard()).block])
  })
})

describe('embed --head and --body', () => {
  it('--head prints the script line alone, with no diagram and with one', async () => {
    const { folder, file } = await laid(orchard())
    for (const args of [['embed', '--head'], ['embed', file, '--head']]) {
      expect(await line(folder, ...args)).toEqual({ code: EXIT.ok, out: SCRIPT_LINE, err: '' })
    }
  })

  it('--body prints the element alone', async () => {
    const { folder, file } = await laid(orchard())
    expect(await line(folder, 'embed', file, '--body')).toEqual({ code: EXIT.ok, out: made(orchard()).div, err: '' })
  })

  it('refuses both together and says what neither gives', async () => {
    const { folder, file } = await laid(orchard())
    const ran = await line(folder, 'embed', file, '--head', '--body')
    expect([ran.code, ran.out]).toEqual([EXIT.usage, ''])
    expect(ran.err).toContain('Give --head or --body, not both: with neither, the whole block is printed.')
  })

  it('refuses an option of the block with --head, whose line holds none', async () => {
    const { folder } = await laid(orchard())
    const ran = await line(folder, 'embed', '--head', '--view', '3d')
    expect([ran.code, ran.out]).toEqual([EXIT.usage, ''])
    expect(ran.err).toContain('--view')
  })
})

describe('embed --json', () => {
  it('prints one value with its keys in their order: the parts, the whole, the sizes and what every reading command says', async () => {
    const { folder, file } = await laid(orchard())
    const ran = await line(folder, 'embed', file, '--json')
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    const answer = JSON.parse(ran.out) as Record<string, unknown>
    expect(Object.keys(answer)).toEqual(['contract', 'script', 'head', 'body', 'block', 'bytes', 'most', 'shapes', 'options', 'file', 'warnings', 'keptProperties', 'keptPropertiesCount'])
    const { block, div, length } = made(orchard())
    expect(answer).toMatchObject({ contract: BLOCK_CONTRACT, script: VIEWER_ADDRESS, head: SCRIPT_LINE, body: div, block, bytes: length, most: BLOCK_BOUND, shapes: 3, options: {}, file })
    expect(answer.block).toBe((await line(folder, 'embed', file)).out)
    expect(answer.block).toBe(`${String(answer.body)}\n${String(answer.head)}`)
  })

  it('holds in options what was set, and nothing else', async () => {
    const { folder, file } = await laid(orchard())
    const answer = JSON.parse((await line(folder, 'embed', file, '--json', '--height', '480')).out) as { options: unknown }
    expect(answer.options).toEqual({ height: 480 })
  })

  it('with --head holds what the script line is made of, and reads no diagram', async () => {
    const ran = await line(await ownFolder(), 'embed', '--head', '--json')
    expect([ran.code, JSON.parse(ran.out)]).toEqual([EXIT.ok, { contract: BLOCK_CONTRACT, script: VIEWER_ADDRESS, head: SCRIPT_LINE }])
  })
})

describe('the options of a block, as flags of embed', () => {
  it('--view and --height stand in the block and are read back; with neither the block holds the diagram alone', async () => {
    const { folder, file } = await laid(orchard())
    const set = await line(folder, 'embed', file, '--view', '3d', '--height', '480')
    expect(set.out).toBe(made(orchard(), { view: '3d', height: 480 }).block)
    expect(held(set.out)).toEqual({ diagram: anew(orchard()), view: '3d', height: 480 })
    expect(Object.keys(held((await line(folder, 'embed', file)).out))).toEqual(['diagram'])
  })

  it.each([
    ['--view', 'flat'],
    ['--view', '3D'],
    ['--view', ''],
    ['--height', '99'],
    ['--height', '4001'],
    ['--height', '1.5'],
    ['--height', 'tall'],
    ['--height', ''],
  ])('%s %j is refused in the words of the table, and nothing is printed', async (option, typed) => {
    const { folder, file } = await laid(orchard())
    const row = BLOCK_OPTIONS.find(({ name }) => `--${name}` === option)
    for (const more of [[], ['--body'], ['--json']]) {
      const ran = await line(folder, 'embed', file, option, typed, ...more)
      expect([ran.code, ran.out]).toEqual([EXIT.usage, ''])
      expect(ran.err).toContain(`${option} takes ${row?.takes}`)
    }
  })

  it('every row of the table is a flag that the help names with what it takes and what it does', () => {
    expect(BLOCK_OPTIONS.map(({ name }) => name).filter((name) => embed?.options[name] === undefined)).toEqual([])
    const help = commandHelp(embed!)
    for (const { name, takes, says } of BLOCK_OPTIONS) {
      expect(help).toContain(`--${name} `)
      expect(help).toContain(takes)
      expect(help).toContain(says)
    }
  })
})

/** The elements of a page, by their names in the order of the page. */
const elementsOf = (page: string): string[] => Array.from(new JSDOM(page).window.document.querySelectorAll('*'), (element) => element.localName)

/** The elements of a page that -o writes, whatever the drawing holds. */
const PAGE_ELEMENTS = ['html', 'head', 'meta', 'meta', 'title', 'body', 'div', 'script']

describe('embed -o', () => {
  it('writes one small page in plain ASCII: the name as its title, the block, and one script, which is the viewer', async () => {
    const name = 'Orchard <plan> & "cellar"'
    const { folder, file } = await laid(orchard({ name }))
    const ran = await line(folder, 'embed', file, '-o', 'look.html')
    const page = await readFile(path.join(folder, 'look.html'), 'utf8')
    expect(ran).toEqual({ code: EXIT.ok, out: `Wrote ${path.join(folder, 'look.html')} (${bytes(page.length)})`, err: '' })
    expect(/^[\n\x20-\x7e]*$/.test(page)).toBe(true)
    expect(page.startsWith('<!doctype html>\n')).toBe(true)
    const { document } = new JSDOM(page).window
    expect(elementsOf(page)).toEqual(PAGE_ELEMENTS)
    expect(document.querySelector('meta')?.getAttribute('charset')).toBe('utf-8')
    expect(document.querySelector('title')?.textContent).toBe(name)
    expect(document.querySelector('script')?.getAttribute('src')).toBe(VIEWER_ADDRESS)
    expect(held(page)).toEqual({ diagram: anew(orchard({ name })) })
    expect(page).toContain(made(orchard({ name })).block)
  })

  it('writes a page as wide as the screen that shows it, whatever screen it is made for', async () => {
    const { folder, file } = await laid(orchard())
    for (const asked of [[], ['--screen', 'phone']]) {
      await line(folder, 'embed', file, '-o', 'look.html', ...asked)
      const page = await readFile(path.join(folder, 'look.html'), 'utf8')
      expect(new JSDOM(page).window.document.querySelector('meta[name="viewport"]')?.getAttribute('content'), asked.join(' ')).toBe('width=device-width, initial-scale=1')
    }
  })

  it('gives a page a plain title where the drawing has no name', async () => {
    const { folder, file } = await laid(orchard({ name: '' }))
    const nameRead = parseDocument(serializeDocument(orchard({ name: '' }))).doc.name
    await line(folder, 'embed', file, '--out', 'look.htm')
    const title = new JSDOM(await readFile(path.join(folder, 'look.htm'), 'utf8')).window.document.title
    expect(title).toBe(nameRead === '' ? 'A diagram' : nameRead)
  })

  it('says with --json where the page was written, after the parts', async () => {
    const { folder, file } = await laid(orchard())
    const answer = JSON.parse((await line(folder, 'embed', file, '-o', 'look.html', '--json')).out) as Record<string, unknown>
    expect(Object.keys(answer).slice(8, 11)).toEqual(['options', 'out', 'file'])
    expect(answer.out).toBe(path.join(folder, 'look.html'))
  })

  it('replaces a file that is there', async () => {
    const { folder, file } = await laid(orchard())
    await writeFile(path.join(folder, 'look.html'), 'an older look')
    expect((await line(folder, 'embed', file, '-o', 'look.html')).code).toBe(EXIT.ok)
    expect(await readFile(path.join(folder, 'look.html'), 'utf8')).toContain(SCRIPT_LINE)
  })

  it('writes nothing through a name that is a link', async () => {
    const { folder, file } = await laid(orchard())
    await writeFile(path.join(folder, 'kept.html'), 'kept')
    await symlink(path.join(folder, 'kept.html'), path.join(folder, 'look.html'))
    const ran = await line(folder, 'embed', file, '-o', 'look.html')
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(await readFile(path.join(folder, 'kept.html'), 'utf8')).toBe('kept')
    expect((await lstat(path.join(folder, 'look.html'))).isSymbolicLink()).toBe(true)
  })

  it.each([
    ['a name that ends as a drawing does', ['-o', FILE]],
    ['a name with no ending', ['-o', 'look']],
    ['a dash', ['-o', '-']],
    ['--head', ['-o', 'look.html', '--head']],
    ['--body', ['-o', 'look.html', '--body']],
  ])('refuses %s, and writes no file', async (_, more) => {
    const { folder, file } = await laid(orchard())
    const before = await readFile(file, 'utf8')
    const ran = await line(folder, 'embed', file, ...more)
    expect([ran.code, ran.out]).toEqual([EXIT.usage, ''])
    expect(await readdir(folder)).toEqual([FILE])
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  describe('with the name of the drawing that is read', () => {
    /** A drawing whose file ends as a page does: the reader takes it, and --out takes its name. */
    const DRAWING = 'orchard.html'
    const nothing = async (): Promise<void> => undefined

    it.each<[string, string, (folder: string) => Promise<void>]>([
      ['the same spelling', DRAWING, nothing],
      ['another spelling of its path', `./aside/../${DRAWING}`, nothing],
      ['a link to it', 'look.html', (folder) => symlink(path.join(folder, DRAWING), path.join(folder, 'look.html'))],
      // The disk of a test folds no case: a second name of one file is what a name in other capitals is on a disk that does.
      ['a second name of the same file', 'ORCHARD.HTML', (folder) => link(path.join(folder, DRAWING), path.join(folder, 'ORCHARD.HTML'))],
    ])('by %s: refuses in a sentence that names both, and the drawing stays as it was', async (_, out, prepare) => {
      const { folder, file } = await laid(orchard(), DRAWING)
      await prepare(folder)
      const before = await readFile(file, 'utf8')
      const inFolder = await readdir(folder)
      const ran = await line(folder, 'embed', `./${DRAWING}`, '-o', out)
      expect([ran.code, ran.out]).toEqual([EXIT.usage, ''])
      expect(ran.err).toContain(`--out ${JSON.stringify(out)} names the drawing that is read, ${DRAWING}: a page is never written over its drawing, so nothing was written. Give the page a name of its own.`)
      expect(await readFile(file, 'utf8')).toBe(before)
      expect(await readdir(folder)).toEqual(inFolder)
    })

    it('a drawing of a folder that is found at the second try of its id, with a second name of its file as the page: refuses, and the drawing stays as it was', async () => {
      // The id is asked first as its slug, orchard, and found as it is written only by the read: the look before the read knows the first name alone.
      const { folder, file } = await laid(orchard(), `Orchard${TECH.drawing.written}`)
      await link(file, path.join(folder, 'page.html'))
      const before = await readFile(file, 'utf8')
      const ran = await line(folder, 'embed', 'Orchard', '--dir', folder, '-o', 'page.html')
      expect([ran.code, ran.out]).toEqual([EXIT.usage, ''])
      expect(ran.err).toContain('names the drawing that is read')
      expect(await readFile(file, 'utf8')).toBe(before)
      expect(await readFile(path.join(folder, 'page.html'), 'utf8')).toBe(before)
    })

    it('a page beside the drawing, under a name of its own, is written', async () => {
      const { folder, file } = await laid(orchard(), DRAWING)
      const before = await readFile(file, 'utf8')
      const ran = await line(folder, 'embed', `./${DRAWING}`, '-o', 'look.html')
      expect(ran.code).toBe(EXIT.ok)
      expect(await readFile(file, 'utf8')).toBe(before)
      expect(held(await readFile(path.join(folder, 'look.html'), 'utf8'))).toEqual(held(made(orchard()).block))
    })
  })
})

describe('the most that a block holds', () => {
  it('a drawing whose attribute is as long as the bound is printed whole', async () => {
    const { folder, file } = await laid(drawingOfLength(BLOCK_BOUND))
    const ran = await line(folder, 'embed', file)
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).toBe(made(drawingOfLength(BLOCK_BOUND)).block)
  })

  it('a drawing one unit past it is refused: nothing printed, no page, both sizes and the lighter way in one sentence', async () => {
    const { folder } = await laid(drawingOfLength(BLOCK_BOUND + 1), `ledger${TECH.drawing.written}`)
    const ran = await line(folder, 'embed', `./ledger${TECH.drawing.written}`, '-o', 'look.html')
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toBe(`${NAME.failure}"Ledger" makes a block of 2.1 MB, and a block holds 2.1 MB at the most, so nothing was made. A picture is lighter: ${NAME.command} export ./ledger${TECH.drawing.written} --out picture.svg`)
    expect(await readdir(folder)).toEqual([`ledger${TECH.drawing.written}`])
  })

  it('the refusal as JSON carries the two numbers', async () => {
    const { folder, file } = await laid(drawingOfLength(BLOCK_BOUND + 1))
    const ran = await line(folder, 'embed', file, '--json')
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(JSON.parse(ran.err)).toMatchObject({ exit: EXIT.refused, bytes: BLOCK_BOUND + 1, most: BLOCK_BOUND })
  })

  describe('held against the drawing as it is written, before a block is made', () => {
    /** The units that the attribute of a block adds around the drawing where no text of it is escaped. */
    const AROUND = attributeLength(empty('Ledger')) - writtenLength(empty('Ledger'))

    /** A made-up drawing that is of a length to the unit as it is written, with no text that is escaped. */
    function drawingWritten(units: number): ArchDocument {
      const doc = drawingOfLength(units + AROUND)
      expect(writtenLength(doc)).toBe(units)
      return doc
    }

    it('a drawing that is one unit past the bound as it is written is refused by that length, and no block is made of it', async () => {
      const { folder } = await laid(drawingWritten(BLOCK_BOUND + 1), `ledger${TECH.drawing.written}`)
      vi.mocked(makeBlock).mockClear()
      const ran = await line(folder, 'embed', `./ledger${TECH.drawing.written}`, '-o', 'look.html')
      expect(makeBlock).not.toHaveBeenCalled()
      expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
      expect(ran.err).toBe(`${NAME.failure}"Ledger" makes a block of more than ${bytes(BLOCK_BOUND + 1)}, and a block holds ${bytes(BLOCK_BOUND)} at the most, so nothing was made. A picture is lighter: ${NAME.command} export ./ledger${TECH.drawing.written} --out picture.svg`)
      expect(await readdir(folder)).toEqual([`ledger${TECH.drawing.written}`])
    })

    it('that refusal as JSON carries the length of the drawing as the least that the block would be', async () => {
      const { folder, file } = await laid(drawingWritten(BLOCK_BOUND + 1))
      const ran = await line(folder, 'embed', file, '--json')
      expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
      const said = JSON.parse(ran.err) as object
      expect(said).toMatchObject({ exit: EXIT.refused, atLeast: BLOCK_BOUND + 1, most: BLOCK_BOUND })
      expect(said).not.toHaveProperty('bytes')
    })

    it('a drawing that is as long as the bound as it is written goes to the maker, which refuses it by the length of its block', async () => {
      const { folder, file } = await laid(drawingWritten(BLOCK_BOUND))
      vi.mocked(makeBlock).mockClear()
      const ran = await line(folder, 'embed', file, '--json')
      expect(makeBlock).toHaveBeenCalledTimes(1)
      expect(JSON.parse(ran.err)).toMatchObject({ exit: EXIT.refused, bytes: BLOCK_BOUND + AROUND, most: BLOCK_BOUND })
    })
  })
})

describe('the note of a heavy block', () => {
  /** The length from which a page with the block opens slower: 256 KB. */
  const HEAVY = 262_144

  it('from 256 KB one line on standard error says the size, and standard output is still the block alone', async () => {
    const { folder, file } = await laid(drawingOfLength(HEAVY))
    const ran = await line(folder, 'embed', file)
    expect(ran.out).toBe(made(drawingOfLength(HEAVY)).block)
    expect(ran.err).toBe('Note: this block is 262.1 kB: a page with it opens slower.')
  })

  it('one unit under, no line', async () => {
    const { folder, file } = await laid(drawingOfLength(HEAVY - 1))
    expect((await line(folder, 'embed', file)).err).toBe('')
  })

  it('with --json it is the key note and no line', async () => {
    const { folder, file } = await laid(drawingOfLength(HEAVY))
    const ran = await line(folder, 'embed', file, '--json')
    const answer = JSON.parse(ran.out) as Record<string, unknown>
    expect(ran.err).toBe('')
    expect(Object.keys(answer).slice(8, 10)).toEqual(['options', 'note'])
    expect(answer.note).toBe('this block is 262.1 kB: a page with it opens slower.')
    expect('note' in JSON.parse((await line(folder, 'embed', file, '--json', '--head')).out)).toBe(false)
  })
})

describe('while the viewer is not published', () => {
  const NOTE = `Note: ${BLOCK_SAID.notYet}`

  /** One command line as the command of a state answers it; the rows after it hold a published viewer again. */
  async function lineWhile(published: boolean | undefined, folder: string, ...args: string[]): Promise<Ran> {
    viewer.published = published
    try {
      return await line(folder, ...args)
    } finally {
      viewer.published = true
    }
  }

  it.each([
    ['the block', []],
    ['the element alone', ['--body']],
  ] as const)('one note on standard error says so, and standard output is %s, to the byte as of a published viewer', async (_what, flags) => {
    const { folder, file } = await laid(orchard())
    const published = await line(folder, 'embed', file, ...flags)
    expect(await lineWhile(false, folder, 'embed', file, ...flags)).toEqual({ ...published, err: NOTE })
    expect(published.err).toBe('')
  })

  it('the note is the last one: the notes of a published viewer stand before it as they are', async () => {
    const { folder, file } = await laid(drawingOfLength(262_144))
    const published = await line(folder, 'embed', file)
    expect(published.err).toMatch(/^Note: this block is /)
    expect((await lineWhile(false, folder, 'embed', file)).err).toBe(`${published.err}\n${NOTE}`)
  })

  it('a page of -o is written to the byte as of a published viewer, and the note stands beside the line that says where', async () => {
    const { folder, file } = await laid(orchard())
    const published = await line(folder, 'embed', file, '-o', 'before.html')
    const ran = await lineWhile(false, folder, 'embed', file, '-o', 'after.html')
    expect(ran).toEqual({ code: EXIT.ok, out: published.out.replace('before.html', 'after.html'), err: NOTE })
    expect(await readFile(path.join(folder, 'after.html'))).toEqual(await readFile(path.join(folder, 'before.html')))
  })

  it('with --json it is the key notPublished, which holds the sentence, and no line: every other key is as of a published viewer', async () => {
    const { folder, file } = await laid(orchard())
    const ran = await lineWhile(false, folder, 'embed', file, '--json')
    const answer = JSON.parse(ran.out) as Record<string, unknown>
    expect(ran.err).toBe('')
    expect(Object.keys(answer).slice(8, 11)).toEqual(['options', 'notPublished', 'file'])
    expect(answer).toEqual({ ...(JSON.parse((await line(folder, 'embed', file, '--json')).out) as object), notPublished: BLOCK_SAID.notYet })
  })

  it('--head says nothing of it: it prints no block', async () => {
    const folder = await ownFolder()
    expect(await lineWhile(false, folder, 'embed', '--head')).toEqual({ code: EXIT.ok, out: SCRIPT_LINE, err: '' })
    expect(JSON.parse((await lineWhile(false, folder, 'embed', '--head', '--json')).out)).toEqual({ contract: BLOCK_CONTRACT, script: VIEWER_ADDRESS, head: SCRIPT_LINE })
  })

  it('the help says the note for as long as the viewer is not published, and names the key in both states', () => {
    const [notYet, published] = [false, true].map((state) => commandHelp(embedCommandWhile(state)).replace(/\s+/g, ' '))
    const SAID = 'The viewer is not published yet, and a note on standard error says so. Until it is, a page with the block shows one line of text in place of the diagram.'
    expect(notYet.split(` ${SAID}`).join('')).toBe(published)
    expect(published).not.toContain('not published yet,')
    expect(published).toMatch(/modelsOutside, out, beside, notPublished, id, .*; notPublished is the sentence of a viewer that is not published yet; note, picturesOutside, modelsOutside, out and notPublished only where there is one/)
  })

  it('the command of the list reads the fact where it is typed', async () => {
    const { folder, file } = await laid(orchard())
    expect((await lineWhile(undefined, folder, 'embed', file)).err).toBe(VIEWER_IS_PUBLISHED ? '' : NOTE)
  })
})

describe('a picture whose bytes the workspace stores outside the drawing', () => {
  /** A picture of one dot, as a drawing keeps the bytes of a picture inside itself. */
  const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

  /** An entry of the table whose bytes are not in the drawing: its facts alone, under a made-up hash. */
  const stored = (name: string, type: DocFile['type'], digit: string): DocFile => entry(name, { type, bytes: 4096, hash: digit.repeat(64) })

  /** An entry whose bytes stand in the drawing. The validator reckons its facts from them. */
  const inside = (name: string): DocFile => entry(name, { type: 'image/png', bytes: 1, hash: '0'.repeat(64) }, { data: DOT })

  /** A made-up drawing with a table of files and a picture shape for each entry that is named: a row gives the table and which entries the shapes name. */
  function gallery(files: Record<string, DocFile>, shown: readonly string[] = Object.keys(files)): ArchDocument {
    const doc = empty('Gallery')
    doc.files = files
    for (const [index, id] of shown.entries()) doc.nodes[`n_${id}`] = { ...createNode({ id: `n_${id}`, kind: 'image', layerId: doc.layers[0].id, x: index * 4 }), file: id }
    return doc
  }

  const ONE = 'Note: 1 picture that this diagram shows is stored outside the diagram and is not in the block: the embedded diagram shows its place without the picture.'

  it('one stored and one inside: a line on standard error says one, and standard output is the block alone, which holds the entry without its bytes', async () => {
    const doc = gallery({ f1: stored('cellar.png', 'image/png', 'a'), f2: inside('press.png') })
    const { folder, file } = await laid(doc)
    const ran = await line(folder, 'embed', file)
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ONE])
    expect(ran.out).toBe(made(doc).block)
    const { files } = anew(doc) as { files: Record<string, DocFile> }
    expect([files.f1.data, files.f2.data]).toEqual([undefined, DOT])
  })

  it('two stored: the line says two', async () => {
    const { folder, file } = await laid(gallery({ f1: stored('cellar.png', 'image/png', 'a'), f2: stored('loft.jpg', 'image/jpeg', 'b') }))
    const ran = await line(folder, 'embed', file, '--body')
    expect([ran.code, ran.err]).toEqual([EXIT.ok, 'Note: 2 pictures that this diagram shows are stored outside the diagram and are not in the block: the embedded diagram shows their places without the pictures.'])
  })

  it('with --json the count is the key picturesOutside, after the options, and no line', async () => {
    const { folder, file } = await laid(gallery({ f1: stored('cellar.png', 'image/png', 'a'), f2: inside('press.png') }))
    const ran = await line(folder, 'embed', file, '--json')
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    const said = JSON.parse(ran.out) as Record<string, unknown>
    expect(said.picturesOutside).toBe(1)
    const keys = Object.keys(said)
    expect(keys[keys.indexOf('options') + 1]).toBe('picturesOutside')
  })

  it('a page of -o is written all the same, and the line is said', async () => {
    const { folder, file } = await laid(gallery({ f1: stored('cellar.png', 'image/png', 'a') }))
    const ran = await line(folder, 'embed', file, '-o', 'look.html')
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ONE])
    expect(await readdir(folder)).toEqual(['look.html', FILE])
  })

  it.each<[string, () => ArchDocument]>([
    ['every picture has its bytes in the drawing', () => gallery({ f1: inside('press.png') })],
    ['what is stored is no picture', () => gallery({ f1: stored('ledger.pdf', 'application/pdf', 'c') })],
    ['no shape names the stored picture', () => gallery({ f1: stored('cellar.png', 'image/png', 'a'), f2: inside('press.png') }, ['f2'])],
  ])('where %s: no line and no key', async (_, drawing) => {
    const { folder, file } = await laid(drawing())
    expect((await line(folder, 'embed', file)).err).toBe('')
    const said = JSON.parse((await line(folder, 'embed', file, '--json')).out) as object
    expect(said).not.toHaveProperty('picturesOutside')
  })

  describe('and a 3D model that a shape stands by', () => {
    /** A few made-up bytes of a model, as a drawing keeps a model inside itself: the validator reads the kind from the first four. */
    const CRATE = `data:model/gltf-binary;base64,${Buffer.from('glTF of a made-up crate').toString('base64')}`

    /** What an entry says of its 3D model without the bytes. */
    const SOLID: DocFile['solid'] = { triangles: 12, box: [2, 3, 4] }

    /** The entry of a model whose bytes are not in the drawing. */
    const storedModel = (name: string, digit: string, solid = SOLID): DocFile => entry(name, { type: 'model/gltf-binary', bytes: 2048, hash: digit.repeat(64) }, { solid })

    /** The entry of a model whose bytes stand in the drawing. */
    const insideModel = (name: string): DocFile => entry(name, { type: 'model/gltf-binary', bytes: 1, hash: '0'.repeat(64) }, { data: CRATE, solid: SOLID })

    /** An artwork shape that names an entry. */
    const standing = (id: string, file: string, more: Partial<NodeItem> = {}): NodeItem => ({ ...createNode({ id, kind: 'art', layerId: 'l_ground', label: 'Crate' }), file, ...more })

    /** A made-up drawing with a table of files and the shapes that a row gives it, beside a picture shape for each entry that `shown` names. */
    function yard(files: Record<string, DocFile>, shapes: readonly NodeItem[], shown: readonly string[] = []): ArchDocument {
      const doc = gallery(files, shown)
      for (const shape of shapes) doc.nodes[shape.id] = shape
      return doc
    }

    /** The lines of standard error that say what is stored outside. */
    const outsideLines = (ran: Ran): string[] => ran.err.split('\n').filter((said) => said.includes('stored outside'))

    const STORED = 'stored outside the diagram and'
    const ONE_MODEL = `Note: 1 3D model that this diagram shows is ${STORED} is not in the block: the embedded diagram shows its shape without the model.`

    it('one stored and one inside: a line on standard error says one 3D model, and standard output is the block alone, which holds the entry without its bytes', async () => {
      const doc = yard({ m1: storedModel('crate.glb', 'd'), m2: insideModel('barrel.glb') }, [standing('n_crate', 'm1'), standing('n_barrel', 'm2')])
      const { folder, file } = await laid(doc)
      const ran = await line(folder, 'embed', file)
      expect([ran.code, ran.err]).toEqual([EXIT.ok, ONE_MODEL])
      expect(ran.out).toBe(made(doc).block)
      const { files } = anew(doc) as { files: Record<string, DocFile> }
      expect([files.m1.data, files.m2.data]).toEqual([undefined, CRATE])
    })

    it('two stored: the line says two', async () => {
      const { folder, file } = await laid(yard({ m1: storedModel('crate.glb', 'd'), m2: storedModel('barrel.glb', 'e') }, [standing('n_crate', 'm1'), standing('n_barrel', 'm2')]))
      const ran = await line(folder, 'embed', file, '--body')
      expect([ran.code, ran.err]).toEqual([EXIT.ok, `Note: 2 3D models that this diagram shows are ${STORED} are not in the block: the embedded diagram shows their shapes without the models.`])
    })

    it.each<[string, string[], string[], string]>([
      ['one picture and one model', ['f1'], ['m1'], '1 picture and 1 3D model that this diagram shows are stored outside the diagram and are not in the block: the embedded diagram shows its place without the picture, and its shape without the model.'],
      ['one picture and two models', ['f1'], ['m1', 'm2'], '1 picture and 2 3D models that this diagram shows are stored outside the diagram and are not in the block: the embedded diagram shows its place without the picture, and their shapes without the models.'],
      ['two pictures and one model', ['f1', 'f2'], ['m1'], '2 pictures and 1 3D model that this diagram shows are stored outside the diagram and are not in the block: the embedded diagram shows their places without the pictures, and its shape without the model.'],
    ])('%s stored: one line says both, each count with its own word', async (_, pictures, models, said) => {
      const table = { f1: stored('cellar.png', 'image/png', 'a'), f2: stored('loft.jpg', 'image/jpeg', 'b'), m1: storedModel('crate.glb', 'd'), m2: storedModel('barrel.glb', 'e') }
      const { folder, file } = await laid(yard(table, models.map((id) => standing(`n_on_${id}`, id)), pictures))
      const ran = await line(folder, 'embed', file)
      expect([ran.code, ran.err]).toEqual([EXIT.ok, `Note: ${said}`])
    })

    it('with --json the count is the key modelsOutside, right after picturesOutside, and no line', async () => {
      const table = { f1: stored('cellar.png', 'image/png', 'a'), m1: storedModel('crate.glb', 'd'), m2: storedModel('barrel.glb', 'e') }
      const { folder, file } = await laid(yard(table, [standing('n_crate', 'm1'), standing('n_barrel', 'm2')], ['f1']))
      const ran = await line(folder, 'embed', file, '--json')
      expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
      const said = JSON.parse(ran.out) as Record<string, unknown>
      expect([said.picturesOutside, said.modelsOutside]).toEqual([1, 2])
      const keys = Object.keys(said)
      expect(keys.slice(keys.indexOf('options') + 1, keys.indexOf('options') + 3)).toEqual(['picturesOutside', 'modelsOutside'])
    })

    it('with --json and no picture stored outside the key stands right after the options', async () => {
      const { folder, file } = await laid(yard({ m1: storedModel('crate.glb', 'd') }, [standing('n_crate', 'm1')]))
      const said = JSON.parse((await line(folder, 'embed', file, '--json')).out) as Record<string, unknown>
      const keys = Object.keys(said)
      expect([said.modelsOutside, keys[keys.indexOf('options') + 1]]).toEqual([1, 'modelsOutside'])
      expect(said).not.toHaveProperty('picturesOutside')
    })

    it('a page of -o is written all the same, and the line is said', async () => {
      const { folder, file } = await laid(yard({ m1: storedModel('crate.glb', 'd') }, [standing('n_crate', 'm1')]))
      const ran = await line(folder, 'embed', file, '-o', 'look.html')
      expect([ran.code, ran.err]).toEqual([EXIT.ok, ONE_MODEL])
      expect(await readdir(folder)).toEqual(['look.html', FILE])
    })

    it.each<[string, () => ArchDocument]>([
      ['every model has its bytes in the drawing', () => yard({ m2: insideModel('barrel.glb') }, [standing('n_barrel', 'm2')])],
      ['no shape stands by the stored model', () => yard({ m1: storedModel('crate.glb', 'd') }, [])],
      ['only a file card names the stored model', () => yard({ m1: storedModel('crate.glb', 'd') }, [], ['m1'])],
      ['an artwork shape with parts also carries the id of the stored model', () => yard({ m1: storedModel('crate.glb', 'd') }, [standing('n_figure', 'm1', { parts: partsOf(LEGO_PERSON) })])],
      ['the stored file that a shape names is neither a picture nor a model', () => yard({ f1: stored('ledger.pdf', 'application/pdf', 'c') }, [standing('n_crate', 'f1')], ['f1'])],
      ['what the entry says of its model is left out by the validator', () => yard({ m1: storedModel('crate.glb', 'd', { triangles: 0, box: [2, 3, 4] }) }, [standing('n_crate', 'm1')])],
      ['shapes name the ids __proto__ and constructor, which the table does not hold', () => yard({ m2: insideModel('barrel.glb') }, [standing('n_first', '__proto__'), standing('n_second', 'constructor')])],
    ])('where %s: no line and no key', async (_, drawing) => {
      const { folder, file } = await laid(drawing())
      expect(outsideLines(await line(folder, 'embed', file))).toEqual([])
      const said = JSON.parse((await line(folder, 'embed', file, '--json')).out) as object
      expect(said).not.toHaveProperty('modelsOutside')
      expect(said).not.toHaveProperty('picturesOutside')
    })

    it.each<[string, () => ArchDocument]>([
      ['two shapes stand by one entry', () => yard({ m1: storedModel('crate.glb', 'd') }, [standing('n_crate', 'm1'), standing('n_twin', 'm1')])],
      ['a thousand shapes stand by one entry', () => yard({ m1: storedModel('crate.glb', 'd') }, Array.from({ length: 1000 }, (_unused, index) => standing(`n_${index}`, 'm1')))],
      ['the shape stands in a diagram inside a shape', () => {
        const doc = yard({ m1: storedModel('crate.glb', 'd') }, [])
        const shed = newSubDiagram('Shed', 'g_shed')
        shed.nodes.n_crate = standing('n_crate', 'm1', { layerId: shed.groundLayerId })
        doc.diagrams = { [shed.id]: shed }
        return doc
      }],
    ])('where %s: the model is counted once', async (_, drawing) => {
      const { folder, file } = await laid(drawing())
      const ran = await line(folder, 'embed', file)
      expect([ran.code, outsideLines(ran)]).toEqual([EXIT.ok, [ONE_MODEL]])
      expect(JSON.parse((await line(folder, 'embed', file, '--json')).out)).toMatchObject({ modelsOutside: 1 })
    })

    it('a drawing that the validator mends gets its warnings and the line among them', async () => {
      const { folder, file } = await laid(yard({ m1: storedModel('crate.glb', 'd') }, [standing('n_crate', 'm1'), standing('n_lost', 'constructor')]))
      const lines = (await line(folder, 'embed', file)).err.split('\n')
      expect(lines.filter((said) => !said.startsWith('Warning: '))).toEqual([ONE_MODEL])
      expect(lines.length).toBeGreaterThan(1)
    })

    it.each(HOSTILE)('%s, as the name of the file and of its shape: the line holds counts alone', async (_, text) => {
      const { folder, file } = await laid(yard({ m1: storedModel(text, 'd') }, [standing('n_crate', 'm1', { label: text })]))
      expect(outsideLines(await line(folder, 'embed', file))).toEqual([ONE_MODEL])
    })
  })
})

describe('a drawing of a stranger', () => {
  it.each(HOSTILE)('%s, as the name, a label and a note: the block is the maker\'s to the letter, and the page holds no element that the text made', async (_, text) => {
    // The name as long as a name may be, so that a sentence that said it whole would say more than sixty units of it.
    const texts = { name: text.repeat(Math.floor(LIMITS.name / text.length)), label: text, note: text }
    const { folder, file } = await laid(orchard(texts))
    const ran = await line(folder, 'embed', file)
    expect([ran.code, ran.out]).toEqual([EXIT.ok, made(orchard(texts)).block])
    const page = await line(folder, 'embed', file, '-o', 'look.html')
    expect(page.code).toBe(EXIT.ok)
    expect(elementsOf(await readFile(path.join(folder, 'look.html'), 'utf8'))).toEqual(PAGE_ELEMENTS)
    const refused = await line(folder, 'embed', file, '--view', text)
    const said = [ran.err, page.err, refused.err].join('\n')
    const windows = Array.from({ length: Math.max(texts.name.length - 60, 0) }, (_unused, from) => texts.name.slice(from, from + 61))
    expect(windows.filter((window) => said.includes(window))).toEqual([])
  })
})

describe('what every reading command refuses', () => {
  it.each([
    ['no file', async (): Promise<string> => path.join(await ownFolder(), FILE), EXIT.notFound],
    ['a file that is no drawing', async (): Promise<string> => {
      const file = path.join(await ownFolder(), FILE)
      await writeFile(file, 'an orchard, in words')
      return file
    }, EXIT.refused],
    ['a file longer than a drawing can be, of which no byte is written', async (): Promise<string> => {
      const file = path.join(await ownFolder(), FILE)
      await writeFile(file, '')
      await truncate(file, LIMITS.text * 3 + 1)
      return file
    }, EXIT.refused],
  ] as const)('%s: nothing is printed and nothing is written', async (_, lay, exit) => {
    const file = await lay()
    const folder = path.dirname(file)
    const before = await readdir(folder)
    for (const more of [[], ['--body'], ['-o', 'look.html']]) {
      const ran = await line(folder, 'embed', file, ...more)
      expect([ran.code, ran.out]).toEqual([exit, ''])
    }
    expect(await readdir(folder)).toEqual(before)
  })
})

describe('what a server answered', () => {
  /** One command line for the diagram of a server that answers a drawing as an object. */
  async function asked(answers: unknown, ...more: string[]): Promise<Ran> {
    server.answers = answers
    try {
      return await line(await ownFolder(), 'embed', 'orchard', ...more)
    } finally {
      server.answers = undefined
    }
  }

  it('passes the validator before a block is made of it: the block holds what the validator took, and the repair is said', async () => {
    const sent = JSON.parse(serializeDocument(orchard({ label: 'm'.repeat(LIMITS.label + 50) }))) as object
    const taken = parseDocument(sent)
    expect(taken.warnings).toHaveLength(1)
    const ran = await asked(sent)
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).toBe(blockOf(JSON.parse(serializeDocument(taken.doc)) as object).block)
    expect(ran.out).not.toBe(blockOf(sent).block)
    expect(ran.err).toBe(`Warning: ${taken.warnings[0]}`)
  })

  it('that is no drawing makes no block: nothing is printed and no page is written', async () => {
    const folderBefore = folders
    const ran = await asked({ settings: {}, layers: [], views: [], nodes: {}, edges: {} }, '-o', 'look.html')
    expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
    expect(ran.err).toContain('What the server answered for "orchard" on http://127.0.0.1:1 cannot be opened as a drawing: ')
    expect(await readdir(path.join(root, `row${folderBefore + 1}`))).toEqual([])
  })

  it.each<[string, unknown]>([
    ['no list of warnings', undefined],
    ['a text where the list of warnings stands', 'none'],
    ['a list of warnings that holds what is no text', ['Cut a label.', { cut: 'a label' }]],
  ])('with %s is said in plain words to be no drawing: nothing is printed and no page is written', async (_, warnings) => {
    const folderBefore = folders
    server.warnings = warnings
    try {
      const ran = await asked(JSON.parse(serializeDocument(orchard())) as object, '-o', 'look.html')
      expect([ran.code, ran.out]).toEqual([EXIT.refused, ''])
      expect(ran.err).toBe(`${NAME.failure}What the server answered for "orchard" on http://127.0.0.1:1 cannot be opened as a drawing: its warnings are not a list of sentences.`)
      expect(await readdir(path.join(root, `row${folderBefore + 1}`))).toEqual([])
    } finally {
      server.warnings = []
    }
  })
})

describe('the help of embed', () => {
  const help = (): string => commandHelp(embed!).replace(/\s+/g, ' ')

  it('stands in the group Output, after screenshot', () => {
    const output = COMMANDS.filter((command) => command.group === 'Output').map((command) => command.name)
    expect(output.indexOf('embed')).toBe(output.indexOf('screenshot') + 1)
  })

  it('says that the block holds the whole diagram, also what a page does not show at first', () => {
    expect(help()).toContain('The block holds the whole diagram, also what the page does not show at first (hidden layers, notes, decisions, kept runs and the files of a factory folder it was made from): whoever can read the page can read all of it.')
  })

  /** The one sentence of the network: a page of -o and a page that a printed block was pasted into load the viewer alike. */
  const NETWORK = 'A page with the block loads the viewer over the network when it is opened, a page that the command wrote and a page of your own alike, unless the browser has kept the viewer.'

  it('says that it writes nothing unless -o is given and asks no network, and that a page with the block loads the viewer over the network', () => {
    expect(help()).toContain('writes nothing unless -o is given, and asks no network')
    expect(help()).toContain(NETWORK)
    expect(help()).not.toContain('needs the network')
  })

  it('the page of the commands says the same sentence of the network, and neither it nor the help types where the viewer is served', async () => {
    const page = (await readFile(path.join(import.meta.dirname, '../../docs/cli.md'), 'utf8')).replace(/\s+/g, ' ')
    expect(page).toContain(NETWORK)
    expect(page).not.toContain('needs the network')
    const { host } = new URL(VIEWER_ADDRESS)
    expect([page, help()].filter((said) => said.includes(host))).toEqual([])
  })

  it('says that a stored picture and a stored 3D model are not in the block, and names the key of each', () => {
    expect(help()).toContain('A picture whose bytes a workspace stores outside the diagram is not in the block, and neither is a 3D model that a shape stands by.')
    expect(help()).toMatch(/picturesOutside, modelsOutside, out, .*picturesOutside and modelsOutside are how many pictures and 3D models are not in the block/)
  })

  it('says that --head takes no diagram', () => {
    expect(help()).toMatch(/--head .*takes no diagram/)
  })
})

describe('the file of embed', () => {
  it('names no client, no server and no browser, and of the embed only the folder of the block', () => {
    const imports = importsOf('cli/commands/embed.ts').map(({ from }) => from)
    expect(imports.filter((from) => /(^|\/)(client|render|browser|playwright[^/]*)$|\/server(\/|$)|^node:(http|https|net|child_process)$/.test(from))).toEqual([])
    expect(imports.filter((from) => from.includes('/embed/') && !from.startsWith('../../src/embed/block/'))).toEqual([])
    expect(imports).toContain('../../src/embed/block/makeBlock')
  })
})
