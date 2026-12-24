import { existsSync, renameSync, symlinkSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lookAtPackSets } from '../src/extend/icons/packSetsHere'
import { COPIED_SHAPE_LISTS } from '../src/extend/packs/lists'
import { PACK_FILE, PACK_LIMITS } from '../src/extend/packs/manifest'
import { packSetId } from '../src/extend/packs/packIconSet'
import { readCopiedShape } from '../src/packs/copied'
import { packsHere } from '../src/packs/shapesHere'
import type { PackHanded } from '../src/packs/shapesHere'
import { startServer } from './app'
import { bytesOf, holdPackSetsOf, listPacks, packNamed, pageOf, PACKS_FOLDER } from './packs'

/**
 * The look at the packs of a workspace, once in a turn of the process: which files it opens, what it hands on of
 * the shapes that it reads, and that every answer of a server is the same with packs installed as with none, but
 * for what a pack itself answers.
 */

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#2f6fde"/></svg>'
const GRAMMAR = JSON.stringify({ paper: '#f4efe6', ink: '#1b2a4a' })
const small = (name: string, ...brings: string[]): string =>
  JSON.stringify({ format: 'superglass-pack', version: 1, name, about: 'Made up for a row.', brings: Object.fromEntries(brings.map((kind) => [kind, { contract: 1 }])) })
const shape = (name: string, more: Record<string, unknown> = {}): string => JSON.stringify({ name, hint: `Made up: ${name.toLowerCase()}`, group: 'Work and code', kind: 'box', ...more })

/** Three packs: one with shapes and pictures, one with a shape and an icon set, one whose small file is no JSON. */
const PACKS: Record<string, string> = {
  [`cracked/${PACK_FILE}`]: '{',
  'cracked/shapes/vat.json': shape('Vat'),
  [`mill/${PACK_FILE}`]: small('The mill', 'icons', 'shapes'),
  'mill/icons/sack.svg': PICTURE,
  'mill/shapes/loom.json': shape('Loom', { size: { width: 140, depth: 90, height: 30 } }),
  'mill/shapes/loom.svg': PICTURE,
  'mill/shapes/spindle.json': shape('Spindle', { like: 'inbox' }),
  [`tannery/${PACK_FILE}`]: small('The tannery', 'shapes', 'iconSet'),
  'tannery/iconSet/grammar.json': GRAMMAR,
  'tannery/shapes/hide.json': shape('Hide'),
}
const TANNERY_SET = packSetId('tannery') as string
/** The files of a pack that brings shapes and pictures: its small file, then each file by its place in the pack. */
const packOf = (id: string, files: Record<string, string>): Record<string, string> =>
  Object.fromEntries([[`${id}/${PACK_FILE}`, small(`Pack ${id}`, 'icons', 'shapes')], ...Object.entries(files).map(([file, text]) => [`${id}/${file}`, text])])

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-shapes-handed-'))
})

afterAll(async () => {
  // The look of the last row is of a folder that goes now: the next look of this process hands nothing of it.
  holdPackSetsOf(path.join(root, 'nowhere'))
  lookAtPackSets()
  await rm(root, { recursive: true, force: true })
})

/** Lays files into the folder of packs of a workspace, as a copy by hand does. */
async function lay(dir: string, files: Record<string, string>): Promise<void> {
  for (const [file, text] of Object.entries(files)) {
    const at = path.join(dir, PACKS_FOLDER, file)
    await mkdir(path.dirname(at), { recursive: true })
    await writeFile(at, text)
  }
}

/** A new workspace of a row, with these files in its folder of packs. */
async function workspaceWith(name: string, files: Record<string, string>): Promise<string> {
  const dir = path.join(root, name)
  await mkdir(path.join(dir, PACKS_FOLDER), { recursive: true })
  await lay(dir, files)
  return dir
}

/** The next turn of the process: the look reads the folder anew after it. */
const nextTurn = (): Promise<void> => new Promise((done) => setImmediate(done))

/** Names the workspace to the look and answers the files that every look opens from then on, by their paths under the folder of packs. */
function openedBy(dir: string): string[] {
  const opened: string[] = []
  holdPackSetsOf(dir, (file, most, seen) => {
    opened.push(path.relative(path.join(dir, PACKS_FOLDER), file))
    return bytesOf(file, most, seen)
  })
  return opened
}

describe('the files that a look at the packs of a workspace opens', () => {
  it('opens the small file and each shape of a pack once, the files of an icon set once while they stand, and no picture', async () => {
    const opened = openedBy(await workspaceWith('opened', PACKS))
    lookAtPackSets()
    const once = [`cracked/${PACK_FILE}`, `mill/${PACK_FILE}`, 'mill/shapes/loom.json', 'mill/shapes/spindle.json', `tannery/${PACK_FILE}`, 'tannery/shapes/hide.json']
    expect(opened).toEqual([...once, 'tannery/iconSet/grammar.json'])
    expect(opened.filter((file) => file.endsWith('.svg'))).toEqual([])

    lookAtPackSets()
    expect(opened, 'a later asker of the same turn').toHaveLength(once.length + 1)

    await nextTurn()
    lookAtPackSets()
    expect(opened.slice(once.length + 1), 'the look of the next turn').toEqual(once)
  })
})

/** What is kept of the packs of a workspace after it was named and looked at once. */
function lookedAt(dir: string): ReadonlyMap<string, PackHanded> {
  holdPackSetsOf(dir)
  return keptNow()
}

/** What is kept after a look now: of the folder as it stands where this turn has not looked yet, else of the look of this turn. */
function keptNow(): ReadonlyMap<string, PackHanded> {
  lookAtPackSets()
  const here = packsHere()
  if (here.look !== 'made') throw new Error(`no look was kept: ${here.look}`)
  return here.packs
}

/** Each pack that is kept with how it stands and the files of its shapes. */
const inShort = (packs: ReadonlyMap<string, PackHanded>): unknown[] => [...packs.values()].map(({ folder, stands, shapes }) => [folder, stands, shapes.map(({ file }) => file)])

describe('what a look at the packs of a workspace hands on', () => {
  it('hands each pack of the list with its name and how it stands, and each shape as the reader makes it of its text, with the picture word of its page', async () => {
    const dir = await workspaceWith('handed', PACKS)
    holdPackSetsOf(dir)
    expect(packsHere()).toEqual({ look: 'not-yet' })
    const packs = keptNow()
    expect(inShort(packs)).toEqual([
      ['cracked', 'unreadable', []],
      ['mill', 'read', ['loom', 'spindle']],
      ['tannery', 'read', ['hide']],
    ])
    for (const row of listPacks(dir).packs) {
      const handed = packs.get(row.id) as PackHanded
      expect(handed.name).toBe(row.name)
      expect(handed.shapes.map(({ file }) => file)).toEqual(row.shapes)
      const found = packNamed(dir, row.id)
      const page = found ? pageOf(found).shapes : []
      for (const { file, shape, picture } of handed.shapes) {
        const made = readCopiedShape(file, await readFile(path.join(dir, PACKS_FOLDER, row.id, 'shapes', `${file}.json`), 'utf8'), COPIED_SHAPE_LISTS)
        expect(made.ok && made.shape, `${row.id}/${file}`).toEqual(shape)
        expect(page.find(({ id }) => id === file)?.picture, `${row.id}/${file}`).toBe(picture)
      }
    }
    expect(packs.get('mill')?.shapes.map(({ picture }) => picture)).toEqual([true, false])
  })

  it('hands the packs that are read with their shapes, and a pack past them as unreadable with none', async () => {
    const over = PACK_LIMITS.packs + 1
    const named = Array.from({ length: over }, (_, at) => `p${String(at).padStart(2, '0')}`)
    const dir = await workspaceWith('many', Object.assign({}, ...named.map((id) => packOf(id, { 'shapes/bolt.json': shape('Bolt') }))))
    expect(inShort(lookedAt(dir))).toEqual(named.map((id, at) => (at < PACK_LIMITS.packs ? [id, 'read', ['bolt']] : [id, 'unreadable', []])))
  })

  it('hands as many shapes of a pack as a pack may bring', async () => {
    const files = Array.from({ length: PACK_LIMITS.shapes + 1 }, (_, at) => `s${String(at).padStart(3, '0')}`)
    const dir = await workspaceWith('full', packOf('depot', Object.fromEntries(files.map((file) => [`shapes/${file}.json`, shape('Shelf')]))))
    expect(lookedAt(dir).get('depot')?.shapes.map(({ file }) => file)).toEqual(files.slice(0, PACK_LIMITS.shapes))
  })

  it('hands no shape of a file that is too long or that the reader refuses, of a pack that is a link, of a folder with a capital letter, of a pack with a fault', async () => {
    const good = shape('Bolt')
    const dir = await workspaceWith('left', {
      ...packOf('store', { 'shapes/bolt.json': good, 'shapes/heavy.json': good.padEnd(PACK_LIMITS.shapeBytes + 1, ' '), 'shapes/odd.json': shape('Odd', { kind: 'no-such-kind' }) }),
      ...packOf('Capital', { 'shapes/bolt.json': good }),
      [`faulty/${PACK_FILE}`]: '{',
      'faulty/shapes/bolt.json': good,
    })
    const elsewhere = await workspaceWith('elsewhere', packOf('linked', { 'shapes/bolt.json': good }))
    symlinkSync(path.join(elsewhere, PACKS_FOLDER, 'linked'), path.join(dir, PACKS_FOLDER, 'linked'))
    expect(inShort(lookedAt(dir))).toEqual([
      ['Capital', 'unreadable', []],
      ['faulty', 'unreadable', []],
      ['linked', 'unreadable', []],
      ['store', 'read', ['bolt']],
    ])
  })

  it('keeps what the list says at each turn: a pack swapped for another, emptied, made a link; a later asker of one turn changes nothing', async () => {
    const dir = await workspaceWith('turns', packOf('mill', { 'shapes/loom.json': shape('Loom') }))
    const packs = path.join(dir, PACKS_FOLDER)
    const aside = await workspaceWith('aside', packOf('forge', { 'shapes/anvil.json': shape('Anvil'), 'icons/sack.svg': PICTURE }))
    const short = (): unknown[] => inShort(keptNow())
    const sameAsTheList = (): void => expect(short()).toEqual(listPacks(dir).packs.map(({ id, faults, shapes }) => [id, faults.length > 0 ? 'unreadable' : 'read', shapes]))
    holdPackSetsOf(dir)
    expect(short()).toEqual([['mill', 'read', ['loom']]])

    // Swapped within the turn of that look: a second asker of the turn is answered what stood.
    renameSync(path.join(packs, 'mill'), path.join(root, 'mill-away'))
    renameSync(path.join(aside, PACKS_FOLDER, 'forge'), path.join(packs, 'forge'))
    expect(short()).toEqual([['mill', 'read', ['loom']]])
    await nextTurn()
    expect(short()).toEqual([['forge', 'read', ['anvil']]])
    sameAsTheList()

    await nextTurn()
    renameSync(path.join(packs, 'forge', 'shapes'), path.join(root, 'shapes-away'))
    expect(short()).toEqual([['forge', 'read', []]])
    sameAsTheList()

    await nextTurn()
    renameSync(path.join(packs, 'forge'), path.join(root, 'forge-away'))
    symlinkSync(path.join(root, 'forge-away'), path.join(packs, 'forge'))
    expect(short()).toEqual([['forge', 'unreadable', []]])
    sameAsTheList()
  })

  it('keeps the packs of one workspace, the one that was named last: nothing of the first before and after the first look of the second', async () => {
    const first = await workspaceWith('first', packOf('mill', { 'shapes/loom.json': shape('Loom') }))
    const second = await workspaceWith('second', packOf('forge', { 'shapes/anvil.json': shape('Anvil') }))
    expect(inShort(lookedAt(first))).toEqual([['mill', 'read', ['loom']]])
    holdPackSetsOf(second)
    expect(packsHere()).toEqual({ look: 'not-yet' })
    expect(inShort(keptNow())).toEqual([['forge', 'read', ['anvil']]])
    await nextTurn()
    expect(inShort(keptNow())).toEqual([['forge', 'read', ['anvil']]])
  })
})

interface Answer {
  status: number
  body: any
}

/** The drawings of a server's row, each with one shape that says it is a shape of a pack: one that is read, one whose folder is not there, one whose pack has a fault. */
const OF_A_PACK = { read: 'x-mill.loom', away: 'x-ferry.oar', unreadable: 'x-cracked.vat' }

/**
 * What a server on a folder of its own answers, asked the same questions in the same order: `packs` are laid
 * into its folder of packs, or the folder is taken away where there are none.
 */
async function answersOf(name: string, packs: Record<string, string> | null): Promise<Record<string, Answer>> {
  const dir = path.join(root, name)
  const appDir = path.join(root, `${name}-app`)
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  const running = await startServer({ dir, port: 0, appDir, agents: false })
  const ask = async (method: string, pathname: string, body?: unknown): Promise<Answer> => {
    const response = await fetch(running.url + pathname, {
      method,
      headers: { 'X-Superglass-Client': 'mcp', ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    // The moment at which a drawing was written is the one word of an answer that two servers never share.
    return { status: response.status, body: JSON.parse(await response.text(), (key, value) => (key === 'modified' ? undefined : value)) }
  }
  const batch = (id: string, ...ops: unknown[]): Promise<Answer> => ask('POST', `/api/diagrams/${id}/ops`, { ops })
  try {
    expect(new URL(running.url).hostname).toBe('127.0.0.1')
    if (packs) await lay(dir, packs)
    else await rm(path.join(dir, PACKS_FOLDER), { recursive: true, force: true })
    await running.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'inbox', id: 'in' }] })
    const { document } = (await ask('GET', '/api/diagrams/flow')).body
    const answers: Record<string, Answer> = {}
    for (const [stands, concept] of Object.entries(OF_A_PACK)) {
      await running.workspace.create({ id: stands, name: stands, document: { ...document, id: `d_${stands}`, nodes: { in: { ...document.nodes.in, concept } } } })
      answers[`${stands}: opened`] = await ask('GET', `/api/diagrams/${stands}`)
      answers[`${stands}: outlined`] = await ask('GET', `/api/diagrams/${stands}/outline?format=json`)
      answers[`${stands}: changed`] = await batch(stands, { op: 'addShape', concept: 'queue', id: 'beside' })
    }
    answers.taken = await batch('flow', { op: 'addShape', concept: 'queue', id: 'next' })
    answers.ofPack = await batch('flow', { op: 'addShape', concept: OF_A_PACK.read })
    answers.catalogue = await ask('GET', '/api/catalogue')
    answers.list = await ask('GET', '/api/packs')
    answers.page = await ask('GET', '/api/packs/mill/page')
    answers.shapes = await ask('GET', '/api/packs/mill/shapes?name=loom&name=spindle')
    // The list as this process reads the same folder at the same moment: a mark of a row holds the times of its files.
    answers.listed = { status: 200, body: listPacks(dir) }
    return answers
  } finally {
    await running.close()
  }
}

describe('the answers of a server with packs installed and with no folder of packs', () => {
  let withPacks: Record<string, Answer>
  let without: Record<string, Answer>

  beforeAll(async () => {
    withPacks = await answersOf('with', PACKS)
    without = await answersOf('without', null)
  })

  it('places the shape of a pack that is read, and tells a workspace with no folder of packs that it has no such pack', () => {
    const error =
      '"concept" "x-mill.loom" has the form of the id of a shape from a pack in the workspace\'s "packs" folder (a pack "mill"), and the workspace has no pack "mill". ' +
      'The packs of the workspace and the ids of their shapes are listed by the catalogue command ("superglass catalogue --packs", then "--pack <folder>"), the get_catalogue tool ("packs", then "pack") and GET /api/packs.'
    expect(withPacks.ofPack.status).toBe(200)
    expect(without.ofPack.status).toBe(400)
    expect(JSON.stringify(without.ofPack.body)).toContain(JSON.stringify(error).slice(1, -1))
  })

  it('takes a batch that names a shape of the app in the same answer', () => {
    expect(withPacks.taken.status).toBe(200)
    expect(without.taken).toEqual(withPacks.taken)
  })

  it.each(Object.keys(OF_A_PACK))('opens, outlines and changes a drawing with a shape of a pack that is %s as it does with no pack', (stands) => {
    for (const asked of ['opened', 'outlined', 'changed']) {
      expect(withPacks[`${stands}: ${asked}`].status, asked).toBe(200)
      expect(without[`${stands}: ${asked}`], asked).toEqual(withPacks[`${stands}: ${asked}`])
    }
    expect(withPacks[`${stands}: opened`].body.document.nodes.in.concept).toBe(OF_A_PACK[stands as keyof typeof OF_A_PACK])
  })

  it('answers the same catalogue but for the icon set that a pack brings', () => {
    const { themes, ...rest } = withPacks.catalogue.body
    const { themes: plain, ...restPlain } = without.catalogue.body
    expect(themes.filter(({ id }: { id: string }) => id !== TANNERY_SET)).toEqual(plain)
    expect(themes.map(({ id }: { id: string }) => id)).toContain(TANNERY_SET)
    expect(rest).toEqual(restPlain)
    expect(JSON.stringify(withPacks.catalogue.body)).not.toContain('x-mill')
  })

  it('lists the packs with the marks of their files, and none where the folder is away', () => {
    expect(withPacks.list.body).toEqual(withPacks.listed.body)
    expect(withPacks.list.body.packs.map(({ id, shapes, faults }: { id: string; shapes: string[]; faults: string[] }) => [id, shapes, faults.length > 0])).toEqual([
      ['cracked', [], true],
      ['mill', ['loom', 'spindle'], false],
      ['tannery', ['hide'], false],
    ])
    expect(without.list.body.packs).toEqual([])
  })

  it('answers the page of a pack with each shape and whether it has a picture, and the text of each shape to the letter', () => {
    expect(withPacks.page.body.shapes).toEqual([
      { id: 'loom', name: 'Loom', hint: 'Made up: loom', picture: true },
      { id: 'spindle', name: 'Spindle', hint: 'Made up: spindle', picture: false },
    ])
    expect(withPacks.shapes.body).toEqual({
      shapes: [
        { id: 'loom', text: PACKS['mill/shapes/loom.json'], picture: true },
        { id: 'spindle', text: PACKS['mill/shapes/spindle.json'], picture: false, svg: null },
      ],
    })
    expect(without.page.status).toBe(404)
    expect(without.shapes.status).toBe(404)
  })
})

const FROM_REPOSITORY = (folder: string): string => fileURLToPath(new URL(`../examples/${folder}`, import.meta.url))
/**
 * The packs that come with the repository as examples, each with the count of its shapes that are taken. The
 * packs of extra shapes are published in a repository of their own: a tree that does not hold their folder
 * asks the examples that it has.
 */
const EXAMPLES = (
  [
    ['packs/hello', 2],
    ['extra-shapes/bpmn', 16],
    ['extra-shapes/er', 11],
    ['extra-shapes/garden', 12],
    ['extra-shapes/kitchen', 8],
    ['extra-shapes/starter', 2],
    ['extra-shapes/uml', 17],
  ] as [folder: string, shapes: number][]
).filter(([folder]) => existsSync(FROM_REPOSITORY(folder)))

describe('the example packs of the repository in a workspace', () => {
  let dir: string

  beforeAll(async () => {
    dir = await workspaceWith('examples', {})
    for (const [folder] of EXAMPLES) await cp(FROM_REPOSITORY(folder), path.join(dir, PACKS_FOLDER, path.basename(folder)), { recursive: true })
  })

  it.each(EXAMPLES)('%s is listed with no fault and with %i shapes', (folder, shapes) => {
    const row = listPacks(dir).packs.find(({ id }) => id === path.basename(folder))
    expect(row?.faults).toEqual([])
    expect(row?.shapes).toHaveLength(shapes)
  })

  it.each(EXAMPLES)('every shape of %s is handed on by a look, and the mark of its row is the mark that the list says', (folder) => {
    const id = path.basename(folder)
    const row = listPacks(dir).packs.find((listed) => listed.id === id)
    expect(lookedAt(dir).get(id)?.shapes.map(({ file }) => file)).toEqual(row?.shapes)
    // The mark of a row is made of the texts and the times of its files: what a look keeps of a shape is no part of it.
    expect(packNamed(dir, id)?.row.mark).toBe(row?.mark)
  })
})
