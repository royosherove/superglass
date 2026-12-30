import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { serializeDocument } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import { arch3d } from './host/testing'

/**
 * The command line on a folder with no server: a diagram is found by its id whichever ending its file has, and a
 * file that is given by its path keeps its earlier states under one name.
 */

/** The endings of a drawing's file, today's first: they are the declaration's. */
const [TODAYS, EARLIER] = TECH.drawing.read
/** The ending that a new file gets, and the one that only a file that is there can have. */
const WRITTEN = TECH.drawing.written
const OTHER = TECH.drawing.read.find((end) => end !== WRITTEN) ?? WRITTEN
/** What is said of a path at which a new file would be the second one of an id whose file `there` lies in the folder. */
const second = (id: string, there: string): string =>
  `"${id}" already has a file in the workspace, ${there}, and the workspace opens no diagram that has two files: export to another name or folder, or to ${there}, which replaces what that file holds.`
/** The same of a new diagram: the same words up to the colon, then the two ways on of its own door. */
const secondOfNew = (id: string, there: string): string =>
  `"${id}" already has a file in the workspace, ${there}, and the workspace opens no diagram that has two files: write the new diagram to a file of another name or in another folder, or to ${there} with --force, which replaces what that file holds.`

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-endings-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A workspace folder of a case's own, with these diagrams laid as another program would: an id, its file's ending, its name. */
async function folderWith(name: string, diagrams: [id: string, end: string, name: string][] = []): Promise<string> {
  const dir = path.join(root, name)
  await mkdir(dir)
  for (const [id, end, called] of diagrams) await writeFile(path.join(dir, `${id}${end}`), serializeDocument(createDocument(called)))
  return dir
}

/** The names of the files that a folder shows. */
const shownIn = async (dir: string): Promise<string[]> => (await readdir(dir)).filter((file) => !file.startsWith('.')).sort()

/**
 * A folder whose one diagram, "checkout", has the ending that is not written, and the two exports of `diagram` that
 * would lay its second file there: by --out, and by the name that the export gets where the command is typed in
 * the folder. Each is held to exit 4 and the one sentence, and the folder to what it held.
 */
async function refusedSecondFile(name: string, diagram: (dir: string) => string[]): Promise<void> {
  const dir = await folderWith(name, [['checkout', OTHER, 'checkout']])
  const there = `checkout${OTHER}`
  const held = async (): Promise<[string[], string]> => [await shownIn(dir), await readFile(path.join(dir, there), 'utf8')]
  const before = await held()
  const refused = [
    await arch3d(root, ['export', ...diagram(dir), '--out', path.join(dir, `checkout${WRITTEN}`)]),
    await arch3d(root, ['export', ...diagram(dir), '--format', 'json'], { cwd: dir }),
  ]
  for (const { code, err, out } of refused) expect([code, err, out]).toEqual([EXIT.refused, `${NAME.command}: ${second('checkout', there)}`, ''])
  expect(await held()).toEqual(before)
}

/** The names of the layers of the drawing that a command shows. */
const layersOf = async (diagram: string, ...place: string[]): Promise<string[]> => (await arch3d(root, ['show', diagram, ...place, '--json'])).json().document.layers.map((layer: { name: string }) => layer.name)

describe('a diagram of a folder whose file has the ending of today’s word or of an earlier one', () => {
  it('finds a diagram of a folder by its id under either ending', async () => {
    const dir = await folderWith('found', [['yesterday', EARLIER, 'Made yesterday'], ['renamed', TODAYS, 'Renamed by hand']])
    for (const [id, end] of [['yesterday', EARLIER], ['renamed', TODAYS]]) {
      const file = path.join(dir, `${id}${end}`)
      expect((await arch3d(root, ['add-layer', id, 'Agents', '--dir', dir])).code).toBe(EXIT.ok)
      expect(await layersOf(id, '--dir', dir)).toEqual(['Layer 1', 'Agents'])
      // The change went into the file that was found, and an answer names that file.
      expect(await layersOf(file)).toEqual(['Layer 1', 'Agents'])
      expect((await arch3d(root, ['undo', id, '--dir', dir, '--json'])).json()).toMatchObject({ id, file, remaining: 0 })
    }
    expect(await shownIn(dir)).toEqual([`renamed${TODAYS}`, `yesterday${EARLIER}`])
    expect((await arch3d(root, ['delete', 'renamed', '--dir', dir, '--json'])).json()).toEqual({ id: 'renamed', file: path.join(dir, `renamed${TODAYS}`), deleted: true })
    expect(await shownIn(dir)).toEqual([`yesterday${EARLIER}`])
  })

  it('keeps the earlier states of a file that is given by its path under one name, whichever ending it has', async () => {
    const dir = await folderWith('by-path', [['checkout', EARLIER, 'Checkout']])
    const [earlier, todays] = [EARLIER, TODAYS].map((end) => path.join(dir, `checkout${end}`))
    expect((await arch3d(root, ['add-layer', earlier, 'Agents'])).code).toBe(EXIT.ok)
    // The person renames the file to the new ending: the state that was kept for it is still its own.
    await rename(earlier, todays)
    expect((await arch3d(root, ['add-layer', todays, 'Tools'])).code).toBe(EXIT.ok)
    expect(await readdir(path.join(dir, '.history'))).toEqual(['checkout'])
    for (const left of [['Layer 1', 'Agents'], ['Layer 1']]) {
      expect((await arch3d(root, ['undo', todays])).code).toBe(EXIT.ok)
      expect(await layersOf(todays)).toEqual(left)
    }
    expect(await shownIn(dir)).toEqual([`checkout${TODAYS}`])
  })

  it('changes and undoes neither of two files of one id by its path, and still reads each', async () => {
    const dir = await folderWith('twice', [['checkout', EARLIER, 'Made yesterday']])
    const [earlier, todays] = [EARLIER, TODAYS].map((end) => path.join(dir, `checkout${end}`))
    expect((await arch3d(root, ['add-layer', earlier, 'Agents'])).code).toBe(EXIT.ok)
    await writeFile(todays, serializeDocument(createDocument('A copy')))
    /** Both files and the states that are kept under their one name. */
    const held = async (): Promise<string[]> => [await readFile(earlier, 'utf8'), await readFile(todays, 'utf8'), ...(await readdir(path.join(dir, '.history', 'checkout')))]
    const before = await held()
    const byItsId = await arch3d(root, ['undo', 'checkout', '--dir', dir])
    expect(byItsId.err).toContain(`"checkout" has 2 files in the workspace, checkout${TODAYS} and checkout${EARLIER}: rename all but one, and each is then a diagram of its own.`)
    for (const file of [earlier, todays]) {
      const layer = await arch3d(root, ['add-layer', file, 'Tools'])
      expect([layer.code, layer.err]).toEqual([byItsId.code, `${byItsId.err} Nothing was changed.`])
      const undone = await arch3d(root, ['undo', file])
      expect([undone.code, undone.err]).toEqual([byItsId.code, byItsId.err])
    }
    expect([await layersOf(earlier), await layersOf(todays)]).toEqual([['Layer 1', 'Agents'], ['Layer 1']])
    expect(await held()).toEqual(before)
    // Once the copy has a name of its own, the first file is undone from its own state.
    await rename(todays, path.join(dir, `a-copy${TODAYS}`))
    expect((await arch3d(root, ['undo', earlier])).code).toBe(EXIT.ok)
    expect(await layersOf(earlier)).toEqual(['Layer 1'])
  })

  it('names the file of a new diagram as it lies', async () => {
    const dir = await folderWith('new')
    const file = path.join(dir, `checkout${TECH.drawing.written}`)
    expect((await arch3d(root, ['new', 'Checkout', '--dir', dir, '--json'])).json()).toMatchObject({ id: 'checkout', file })
    expect(await shownIn(dir)).toEqual([path.basename(file)])
  })

  it('refuses an export to a path that would give a diagram of the folder a second file, by --out and by the name that the export gets where the command is typed in the folder: exit 4, the one sentence, and nothing written', async () => {
    await refusedSecondFile('second', (dir) => ['checkout', '--dir', dir])
  })

  it('refuses an export of a diagram that is given by its path a path that would be that file\'s second one in its own folder, by --out and by the name that the export gets where the command is typed in that folder: exit 4, the one sentence, and nothing written', async () => {
    await refusedSecondFile('second-by-path', (dir) => [path.join(dir, `checkout${OTHER}`)])
  })

  it('writes an export over a file that is there and into another folder', async () => {
    const dir = await folderWith('written', [['checkout', OTHER, 'checkout']])
    const outs = [path.join(dir, `checkout${OTHER}`), path.join(dir, 'elsewhere', `checkout${WRITTEN}`)]
    for (const out of outs) expect((await arch3d(root, ['export', 'checkout', '--out', out, '--dir', dir, '--json'])).json()).toMatchObject({ format: 'json', out })
    expect([await shownIn(dir), await shownIn(path.join(dir, 'elsewhere'))]).toEqual([[`checkout${OTHER}`, 'elsewhere'], [`checkout${WRITTEN}`]])
  })

  it('refuses a new diagram a path that would give a diagram of its folder a second file, with --force and without, by --file and by a path given as the name: exit 4, the one sentence, and nothing written', async () => {
    const dir = await folderWith('second-new', [['checkout', OTHER, 'checkout']])
    const [there, target] = [`checkout${OTHER}`, path.join(dir, `checkout${WRITTEN}`)]
    const held = async (): Promise<[string[], string]> => [await shownIn(dir), await readFile(path.join(dir, there), 'utf8')]
    const before = await held()
    for (const typed of [['Checkout', '--file', target], ['Checkout', '--file', target, '--force'], [target]]) {
      const { code, err, out } = await arch3d(root, ['new', ...typed])
      expect([code, err, out]).toEqual([EXIT.refused, `${NAME.command}: ${secondOfNew('checkout', there)} No diagram was made.`, ''])
    }
    expect(await held()).toEqual(before)
  })

  it('writes a new diagram beside a file of another name, and over its own file with --force', async () => {
    const dir = await folderWith('new-written', [['checkout', OTHER, 'checkout']])
    const [beside, own] = [path.join(dir, `orders${WRITTEN}`), path.join(dir, `checkout${OTHER}`)]
    expect((await arch3d(root, ['new', 'Orders', '--file', beside, '--json'])).json()).toMatchObject({ file: beside, name: 'Orders' })
    expect((await arch3d(root, ['new', 'Checkout anew', '--file', own, '--force', '--json'])).json()).toMatchObject({ file: own, name: 'Checkout anew' })
    expect((await arch3d(root, ['show', own, '--json'])).json().document.name).toBe('Checkout anew')
    expect(await shownIn(dir)).toEqual([`checkout${OTHER}`, `orders${WRITTEN}`])
  })
})
