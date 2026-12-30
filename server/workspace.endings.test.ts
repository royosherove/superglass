import { cp, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { LONGEST_FOUND_ID } from '../src/api/fields'
import { serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import type { ChangeEvent } from './workspace'
import { refuseSecondFile, Workspace } from './workspace'

/**
 * A diagram's file is read under the ending of today's word and under an earlier one. A file keeps the ending
 * that it has, a new one gets the ending that the declaration writes, and an id that lies under more than one
 * ending is served under none.
 */

/** The endings of a drawing's file, today's first: they are the declaration's. */
const [TODAYS, EARLIER] = TECH.drawing.read
/** The ending that a new file gets, and the one that only a file that is there can have. */
const WRITTEN = TECH.drawing.written
const OTHER = TECH.drawing.read.find((end) => end !== WRITTEN) ?? WRITTEN
/** A change that a diagram shows in the names of its layers. */
const ADD_AGENTS = [{ op: 'addLayer', name: 'Agents' }]
/** What is said of an id that lies under both endings. */
const twice = (id: string): string => `"${id}" has 2 files in the workspace, ${id}${TODAYS} and ${id}${EARLIER}: rename all but one, and each is then a diagram of its own.`
/** What is said of a path at which a new file would be the second one of an id whose file `there` lies in the folder. */
const second = (id: string, there: string): string =>
  `"${id}" already has a file in the workspace, ${there}, and the workspace opens no diagram that has two files: export to another name or folder, or to ${there}, which replaces what that file holds.`
/** The same of a new diagram: the same words up to the colon, then the two ways on of its own door. */
const secondOfNew = (id: string, there: string): string =>
  `"${id}" already has a file in the workspace, ${there}, and the workspace opens no diagram that has two files: write the new diagram to a file of another name or in another folder, or to ${there} with --force, which replaces what that file holds.`

let dir: string
let workspace: Workspace
/** Every change that the workspace announced. */
let heard: ChangeEvent[]

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'workspace-endings-'))
  workspace = new Workspace(dir)
  heard = []
  workspace.onChange((event) => heard.push(event))
})

afterEach(async () => {
  workspace.close()
  await rm(dir, { recursive: true, force: true })
})

const fileOf = (id: string, end: string): string => path.join(dir, `${id}${end}`)

/** Lays a diagram's file as another program would: a drawing of that name under that ending. */
const lay = (id: string, end: string, name: string): Promise<void> => writeFile(fileOf(id, end), serializeDocument(createDocument(name)))

/** The names of the files that the folder shows. */
const shown = async (): Promise<string[]> => (await readdir(dir)).filter((name) => !name.startsWith('.')).sort()

/** Every file under the folder with what it holds, the kept states among them. */
async function everything(): Promise<Record<string, string>> {
  const names = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name))
  return Object.fromEntries(await Promise.all(names.sort().map(async (file) => [path.relative(dir, file), await readFile(file, 'utf8')] as const)))
}

/** What the list says of each diagram, without what the clock gives. */
const listed = async () => (await workspace.list()).map(({ id, name, file, error }) => ({ id, name, file, ...(error === undefined ? {} : { error }) }))

const layerNames = async (id: string): Promise<string[]> => (await workspace.get(id)).document.layers.map((layer) => layer.name)

/** What a door that writes at this path is refused with, the export where none is named: nothing where the path is let through. */
function refusal(file: string, door?: 'new'): unknown {
  try {
    refuseSecondFile(dir, file, door)
  } catch (error) {
    return error
  }
  return undefined
}

describe('a diagram’s file under the ending of today’s word or of an earlier one', () => {
  it('lists a diagram whose file has the earlier ending and one whose file has the new one, each under its id, each with its own file', async () => {
    await lay('yesterday', EARLIER, 'Made yesterday')
    await lay('renamed', TODAYS, 'Renamed by hand')
    expect(await listed()).toEqual([
      { id: 'renamed', name: 'Renamed by hand', file: `renamed${TODAYS}` },
      { id: 'yesterday', name: 'Made yesterday', file: `yesterday${EARLIER}` },
    ])
  })

  it('reads a diagram whose file has a name so long that the folder could hold it under no longer ending', async () => {
    const [shortest] = [...TECH.drawing.read].sort((one, other) => one.length - other.length)
    // A file's name may be 255 bytes long: this one is, with three bytes to a letter.
    const bytes = 255 - shortest.length
    const id = `${'日'.repeat(Math.floor(bytes / 3))}${'x'.repeat(bytes % 3)}`
    await lay(id, shortest, 'A long name')
    expect(await listed()).toEqual([{ id, name: 'A long name', file: `${id}${shortest}` }])
    expect((await workspace.get(id)).document.name).toBe('A long name')
  })

  it('writes a change of a diagram back to the file that it found: the folder holds one file for it', async () => {
    await lay('yesterday', EARLIER, 'Made yesterday')
    await lay('renamed', TODAYS, 'Renamed by hand')
    for (const id of ['yesterday', 'renamed']) await workspace.applyOps(id, ADD_AGENTS)
    expect(await shown()).toEqual([`renamed${TODAYS}`, `yesterday${EARLIER}`])
    // The files hold the change: a workspace that reads the folder afresh finds it in both.
    const afresh = new Workspace(dir)
    expect(await Promise.all(['yesterday', 'renamed'].map(async (id) => (await afresh.get(id)).document.layers.map((layer) => layer.name)))).toEqual([['Layer 1', 'Agents'], ['Layer 1', 'Agents']])
  })

  it('gives a new diagram the ending that the declaration writes', async () => {
    const made = await workspace.create({ name: 'Checkout' })
    await workspace.replace('by-its-id', createDocument('Laid by its id'))
    expect(made.id).toBe('checkout')
    expect(await shown()).toEqual([`by-its-id${WRITTEN}`, `checkout${WRITTEN}`])
  })

  it('a new diagram’s file has the ending of today’s word, and a diagram whose file has an earlier ending keeps that one file through a change, a whole save, an undo and its removal', async () => {
    await workspace.create({ name: 'Checkout' })
    expect(await shown()).toEqual([`checkout${TODAYS}`])
    await lay('yesterday', EARLIER, 'Made yesterday')
    const both = [`checkout${TODAYS}`, `yesterday${EARLIER}`]
    await workspace.applyOps('yesterday', ADD_AGENTS)
    expect(await shown()).toEqual(both)
    await workspace.replace('yesterday', createDocument('Saved whole'))
    expect(await shown()).toEqual(both)
    await workspace.undo('yesterday')
    expect(await shown()).toEqual(both)
    // The one file holds each step: the whole save is undone, and the change before it stands.
    expect((await new Workspace(dir).get('yesterday')).document).toMatchObject({ name: 'Made yesterday', layers: [{ name: 'Layer 1' }, { name: 'Agents' }] })
    await workspace.remove('yesterday')
    expect(await shown()).toEqual([`checkout${TODAYS}`])
  })

  it('refuses to create an id whose file is there under either ending, and makes the next free id past both', async () => {
    await lay('checkout', TODAYS, 'Checkout')
    await lay('checkout-2', EARLIER, 'Checkout')
    for (const id of ['checkout', 'checkout-2']) await expect(workspace.create({ id })).rejects.toMatchObject({ code: 'exists' })
    expect((await workspace.create({ name: 'Checkout' })).id).toBe('checkout-3')
    expect(await shown()).toEqual([`checkout-2${EARLIER}`, `checkout-3${WRITTEN}`, `checkout${TODAYS}`].sort())
  })

  it('lists an id that lies twice once, with the sentence that names both files', async () => {
    await lay('checkout', EARLIER, 'Made yesterday')
    await lay('checkout', TODAYS, 'A copy')
    await lay('alone', EARLIER, 'Alone')
    expect(await listed()).toEqual([
      { id: 'alone', name: 'Alone', file: `alone${EARLIER}` },
      { id: 'checkout', name: 'checkout', file: `checkout${TODAYS}`, error: twice('checkout') },
    ])
  })

  it('reads, changes, undoes and removes nothing of an id that lies twice: both files and the kept states are as they were', async () => {
    await workspace.create({ id: 'checkout', name: 'Checkout' })
    await workspace.applyOps('checkout', ADD_AGENTS)
    // A copy by hand, or the file that an older copy of the app made.
    await cp(fileOf('checkout', WRITTEN), fileOf('checkout', OTHER))
    const before = await everything()
    expect(Object.keys(before)).toHaveLength(3)
    heard.length = 0
    const asked = [
      () => workspace.get('checkout'),
      () => workspace.check('checkout'),
      () => workspace.replace('checkout', createDocument('Another')),
      () => workspace.undo('checkout'),
      () => workspace.remove('checkout'),
    ]
    for (const ask of asked) await expect(ask()).rejects.toMatchObject({ code: 'unreadable', status: 422, message: twice('checkout') })
    await expect(workspace.applyOps('checkout', ADD_AGENTS)).rejects.toMatchObject({ code: 'unreadable', status: 422, message: `${twice('checkout')} Nothing was changed.` })
    await expect(workspace.create({ id: 'checkout' })).rejects.toMatchObject({ code: 'exists' })
    expect(await everything()).toEqual(before)
    expect(heard).toEqual([])
  })

  it('hears a change on disk of a file of either ending', async () => {
    await workspace.watch()
    await lay('yesterday', EARLIER, 'Made yesterday')
    await lay('renamed', TODAYS, 'Renamed by hand')
    const said = (): string[] => heard.map(({ id, kind, by }) => `${id} ${kind} by ${by}`).sort()
    await vi.waitFor(() => expect(said()).toEqual(['renamed created by file', 'yesterday created by file']), { timeout: 20_000, interval: 50 })
    heard.length = 0
    for (const [id, end] of [['yesterday', EARLIER], ['renamed', TODAYS]]) await writeFile(fileOf(id, end), serializeDocument(createDocument('Changed by another program')))
    await vi.waitFor(() => expect(said()).toEqual(['renamed updated by file', 'yesterday updated by file']), { timeout: 20_000, interval: 50 })
  })

  it('undoes a diagram of either ending from its own earlier states', async () => {
    await lay('yesterday', EARLIER, 'Made yesterday')
    await lay('renamed', TODAYS, 'Renamed by hand')
    for (const id of ['yesterday', 'renamed']) await workspace.applyOps(id, ADD_AGENTS)
    await workspace.applyOps('renamed', [{ op: 'addLayer', name: 'Tools' }])
    expect((await workspace.undo('renamed')).remaining).toBe(1)
    expect((await workspace.undo('yesterday')).remaining).toBe(0)
    expect([await layerNames('yesterday'), await layerNames('renamed')]).toEqual([['Layer 1'], ['Layer 1', 'Agents']])
    expect((await workspace.get('renamed')).document.name).toBe('Renamed by hand')
    expect(await shown()).toEqual([`renamed${TODAYS}`, `yesterday${EARLIER}`])
  })

  it('a file that a person renamed to the other ending is the same diagram: its id and its earlier states', async () => {
    await workspace.create({ id: 'checkout', name: 'Checkout' })
    await workspace.applyOps('checkout', ADD_AGENTS)
    await rename(fileOf('checkout', WRITTEN), fileOf('checkout', OTHER))
    expect(await listed()).toEqual([{ id: 'checkout', name: 'Checkout', file: `checkout${OTHER}` }])
    expect(await layerNames('checkout')).toEqual(['Layer 1', 'Agents'])
    expect((await workspace.undo('checkout')).remaining).toBe(0)
    expect(await layerNames('checkout')).toEqual(['Layer 1'])
    // The earlier state went into the file that the person named, and no second file was made.
    expect(await shown()).toEqual([`checkout${OTHER}`])
  })

  it('once one of two files is renamed, each is a diagram of its own', async () => {
    await lay('checkout', EARLIER, 'Made yesterday')
    await lay('checkout', TODAYS, 'A copy')
    await expect(workspace.get('checkout')).rejects.toMatchObject({ code: 'unreadable' })
    await rename(fileOf('checkout', TODAYS), fileOf('a-copy', TODAYS))
    expect(await listed()).toEqual([
      { id: 'a-copy', name: 'A copy', file: `a-copy${TODAYS}` },
      { id: 'checkout', name: 'Made yesterday', file: `checkout${EARLIER}` },
    ])
    await workspace.applyOps('a-copy', ADD_AGENTS)
    expect([await layerNames('checkout'), await layerNames('a-copy')]).toEqual([['Layer 1'], ['Layer 1', 'Agents']])
    expect(await shown()).toEqual([`a-copy${TODAYS}`, `checkout${EARLIER}`])
  })

  it('refuses a path at which a new file would be an id\'s second one in the folder, whichever ending the file that is there has, and names that file: every file of the folder holds what it held', async () => {
    await lay('yesterday', EARLIER, 'Made yesterday')
    await lay('renamed', TODAYS, 'Renamed by hand')
    const before = await everything()
    expect(refusal(fileOf('yesterday', TODAYS))).toMatchObject({ code: 'exists', status: 409, message: second('yesterday', `yesterday${EARLIER}`) })
    expect(refusal(fileOf('renamed', EARLIER))).toMatchObject({ code: 'exists', status: 409, message: second('renamed', `renamed${TODAYS}`) })
    expect(await everything()).toEqual(before)
  })

  it('lets through a path that names a file that is there, an id that has no file, a name that is no diagram\'s, and a path in a folder beside or under the workspace\'s', async () => {
    // An id that begins with a dot, and one that is longer than an id may be, are names that the workspace does not list.
    const notListed = ['.hidden', 'n'.repeat(LONGEST_FOUND_ID + 1)]
    for (const id of ['checkout', ...notListed]) await lay(id, EARLIER, 'Checkout')
    const through = [
      fileOf('checkout', EARLIER),
      fileOf('orders', TODAYS),
      path.join(dir, 'checkout.svg'),
      ...notListed.map((id) => fileOf(id, TODAYS)),
      path.join(dir, 'exports', `checkout${TODAYS}`),
      path.join(`${dir}-beside`, `checkout${TODAYS}`),
    ]
    for (const file of through) expect(refusal(file)).toBeUndefined()
  })

  it('says the ways on of the door that asks: the export\'s where none is named, a new diagram\'s where it is', async () => {
    await lay('checkout', OTHER, 'Checkout')
    const [file, there] = [fileOf('checkout', WRITTEN), `checkout${OTHER}`]
    expect(refusal(file)).toMatchObject({ code: 'exists', status: 409, message: second('checkout', there) })
    expect(refusal(file, 'new')).toMatchObject({ code: 'exists', status: 409, message: secondOfNew('checkout', there) })
  })
})
