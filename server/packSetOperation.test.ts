import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { SHIPPED_SETS } from '../src/art/shippedSets'
import grammarSet from '../src/extend/icons/examples/blueprint-grammar.superglass-ext.json'
import type { PackListing } from '../src/extend/packs/manifest'
import { packSetId } from '../src/extend/packs/packIconSet'
import { startServer } from './app'
import type { RunningServer } from './app'

/**
 * The icon set of a pack in the server's process: a server on a free port against a throwaway workspace, asked
 * over HTTP as a tool and the command line ask it. While the pack stands in the workspace its set is a shape
 * theme under the id that `packSetId` makes: the catalogue lists it, an operation puts a drawing in it, and the
 * server draws the drawing in it. The set is given back when the pack's row no longer carries it.
 */

const PAPER = '#fdf6e3'
const INK = '#1b2a4a'
const GRAMMAR = JSON.stringify({ paper: PAPER, ink: INK })
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#2f6fde"/></svg>'
const PACK = 'harbour'
const SET = packSetId(PACK) as string
const NOT_HERE = (folder: string): string =>
  `The icon set of a pack "${folder}" would go by this id, and none stands here: the pack is not installed in this workspace, or its icon set was left out ("superglass pack list" says which).`

let root: string
let dir: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-set-operation-'))
  dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  running = await startServer({ dir, port: 0, appDir })
  await running.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'inbox', id: 'in' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(path.join(dir, 'packs'), { recursive: true, force: true })
  await rm(path.join(dir, 'extensions'), { recursive: true, force: true })
  expect((await ops({ op: 'setSettings', shapeTheme: 'classic' })).status).toBe(200)
})

/** Lays a pack that brings pictures and an icon set into the workspace; `set` is its grammar, or a text that no set takes. */
async function pack(id: string, set = GRAMMAR, name = `Pack ${id}`): Promise<string> {
  const folder = path.join(dir, 'packs', id)
  const files = {
    'superglass-pack.json': JSON.stringify({ format: 'superglass-pack', version: 1, name, about: 'Made up for a row.', brings: { icons: { contract: 1 }, iconSet: { contract: 1 } } }),
    'icons/crate.svg': PICTURE,
    'iconSet/grammar.json': set,
  }
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true })
    await writeFile(path.join(folder, file), text)
  }
  return folder
}

async function call(method: string, pathname: string, body?: unknown, label = 'mcp'): Promise<{ status: number; body: any }> {
  const response = await fetch(running.url + pathname, {
    method,
    headers: { 'X-Superglass-Client': label, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

const ops = (...list: unknown[]) => call('POST', '/api/diagrams/flow/ops', { ops: list })
const themes = async (): Promise<{ id: string; name: string; description: string }[]> => (await call('GET', '/api/catalogue')).body.themes
const themeIds = async (): Promise<string[]> => (await themes()).map((theme) => theme.id)
const shape = async (id: string) => (await call('GET', '/api/diagrams/flow')).body.document.nodes[id]
const rowOf = async (id: string) => ((await call('GET', '/api/packs')).body as PackListing).packs.find((row) => row.id === id)

describe('the icon set of a pack in the server\'s process', () => {
  it('is a shape theme while the pack stands: the catalogue names its id, an operation puts a drawing in it, and a new shape is the set\'s', async () => {
    expect(await themeIds()).not.toContain(SET)
    await pack(PACK)

    expect(await themes()).toContainEqual({ id: SET, name: `Pack ${PACK}`, description: 'Made up for a row.' })
    expect(await themeIds()).toEqual([...SHIPPED_SETS.map((set) => set.id), SET, 'classic'])

    const set = await ops({ op: 'setSettings', shapeTheme: SET }, { op: 'addShape', concept: 'queue', id: 'q1' })
    expect(set.status).toBe(200)
    expect(set.body.summary.shapeTheme).toBe(SET)
    expect(await shape('in')).toMatchObject({ kind: 'art', art: `${SET}/inbox`, style: { fill: PAPER } })
    expect(await shape('q1')).toMatchObject({ kind: 'art', art: `${SET}/queue`, style: { fill: PAPER } })
  })

  it('takes the set at the first operation after the pack was copied in, with no question before it', async () => {
    await pack('quay')
    expect((await ops({ op: 'setSettings', shapeTheme: packSetId('quay') })).status).toBe(200)
  })

  it('names the set of a pack between quotation marks that the name cannot close, in the list of a refusal', async () => {
    await pack('quay', GRAMMAR, 'Quay"), "x-pier" (Pier')
    const refused = await ops({ op: 'setSettings', shapeTheme: 'slatee' })
    expect(refused.body.error).toContain(String.raw`"x-quay" ("Quay\"), \"x-pier\" (Pier")`)
    // A set of the app's own is named as before.
    expect(refused.body.error).toContain('"classic" (Classic shapes)')
  })

  it('refuses the id of a set whose pack is not installed, in one sentence that names the pack', async () => {
    const refused = await ops({ op: 'setSettings', shapeTheme: packSetId('nowhere') })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toContain(`"shapeTheme" "x-nowhere" is not a shape theme. ${NOT_HERE('nowhere')} Themes: `)
    // An id that the set of no pack goes by is told what it was told.
    const other = await ops({ op: 'setSettings', shapeTheme: 'slatee' })
    expect(other.body.error).toContain('"shapeTheme" "slatee" is not a shape theme. Did you mean "slate"? Themes: ')
    expect(other.body.error).not.toContain('pack')
  })

  it('refuses the id of a pack whose set was left, in the same sentence', async () => {
    await pack(PACK, '{ "paper": 7 }')
    expect((await rowOf(PACK))?.iconSet).toBeUndefined()
    const refused = await ops({ op: 'setSettings', shapeTheme: SET })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toContain(NOT_HERE(PACK))
    expect(await themeIds()).not.toContain(SET)
  })

  it('gives the set back when the pack\'s folder goes between two operations: the drawing keeps the id, the catalogue and the next operation know no such theme', async () => {
    const folder = await pack(PACK)
    expect((await ops({ op: 'setSettings', shapeTheme: SET })).status).toBe(200)

    await rename(folder, path.join(root, 'taken-away'))
    expect(await themeIds()).not.toContain(SET)
    const again = await ops({ op: 'setSettings', shapeTheme: SET })
    expect(again.status).toBe(400)
    expect(again.body.error).toContain(NOT_HERE(PACK))
    // What the drawing wears is kept as written, and a shape added meanwhile is still the set's.
    expect((await call('GET', '/api/diagrams/flow')).body.document.settings.shapeTheme).toBe(SET)
    expect((await ops({ op: 'addShape', concept: 'queue', id: 'q2' })).status).toBe(200)
    expect(await shape('q2')).toMatchObject({ kind: 'art', art: `${SET}/queue`, style: { fill: PAPER } })

    // The pack comes back: so does its set.
    await rename(path.join(root, 'taken-away'), folder)
    expect(await themeIds()).toContain(SET)
  })

  it('follows the files of the set: after a grammar was written anew, a shape of the next operation is drawn by it', async () => {
    const folder = await pack(PACK)
    expect((await ops({ op: 'setSettings', shapeTheme: SET })).status).toBe(200)
    await writeFile(path.join(folder, 'iconSet/grammar.json'), JSON.stringify({ paper: '#e0f2e9', ink: INK, pen: 3 }))
    expect((await ops({ op: 'addShape', concept: 'queue', id: 'q3' })).status).toBe(200)
    expect(await shape('q3')).toMatchObject({ art: `${SET}/queue`, style: { fill: '#e0f2e9' } })
  })

  it('leaves the id to an icon set that came onto the shelf of extensions: the set of that id is the shelf\'s, whole, from the next answer', async () => {
    await pack(PACK)
    expect(await themes()).toContainEqual(expect.objectContaining({ id: SET, name: `Pack ${PACK}` }))

    // A set that a person added under another id, then laid by hand under this one: no put was asked, so nothing refused it.
    const other = 'x-elsewhere'
    expect((await call('PUT', `/api/extensions/${other}?accept=1`, { ...grammarSet, id: other, name: 'Shelf harbour' }, 'cli')).status).toBe(200)
    const shelf = path.join(dir, 'extensions')
    const [kept] = (await readdir(shelf)).filter((name) => name.startsWith(`${other}.`))
    await writeFile(path.join(shelf, kept.replace(other, SET)), (await readFile(path.join(shelf, kept), 'utf8')).replace(other, SET))
    expect((await call('GET', '/api/extensions')).body.extensions.map((row: { id: string }) => row.id)).toContain(SET)
    expect((await rowOf(PACK))?.iconSet).toBeUndefined()

    expect(await themes()).toContainEqual(expect.objectContaining({ id: SET, name: 'Shelf harbour' }))
    expect((await ops({ op: 'setSettings', shapeTheme: SET }, { op: 'addShape', concept: 'queue', id: 'q4' })).status).toBe(200)
    expect((await shape('q4')).style.fill).toBe(grammarSet.content.grammar.paper)
  })

  it('draws a drawing that wears the set in the set, where the server itself draws: an SVG file has the set\'s paper', async () => {
    await pack(PACK)
    expect((await ops({ op: 'setSettings', shapeTheme: SET })).status).toBe(200)
    const response = await fetch(`${running.url}/api/diagrams/flow/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'svg' }) })
    expect(response.status).toBe(200)
    expect((await response.text()).toLowerCase()).toContain(PAPER)
  })
})
