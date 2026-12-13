import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EXIT } from '../cli/errors'
import { arch3d } from '../cli/host/testing'
import { createDocument } from '../src/model/defaults'
import { serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { Workspace } from './workspace'

/**
 * The earlier states of a diagram are kept, read and removed only in a real `.history` folder beside it. Where
 * `.history`, or the folder of the diagram in it, is a link, the folder that the link leads to stays as it is.
 */

const WRITTEN = TECH.drawing.written
const ADD_AGENTS = [{ op: 'addLayer', name: 'Agents' }]
/** As many states as a folder holds before one more save lets the oldest go. */
const SIXTY = Array.from({ length: 60 }, (_, at) => `${String(at + 1).padStart(15, '0')}-0000.json`)

let root: string
/** The workspace, with the diagram `notes` in it. */
let dir: string
/** A folder beside the workspace, and its folder `notes` with sixty states of a diagram and a file of its owner. */
let other: string
let workspace: Workspace

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'history-link-'))
  dir = path.join(root, 'workspace')
  other = path.join(root, 'other')
  await mkdir(dir)
  await mkdir(path.join(other, 'notes'), { recursive: true })
  await writeFile(path.join(other, 'notes', 'keep.txt'), 'kept')
  for (const name of SIXTY) await writeFile(path.join(other, 'notes', name), serializeDocument(createDocument('Earlier')))
  await writeFile(path.join(dir, `notes${WRITTEN}`), serializeDocument(createDocument('Notes')))
  workspace = new Workspace(dir)
})

afterEach(async () => {
  workspace.close()
  await rm(root, { recursive: true, force: true })
})

/** What the other folder holds, by the names of its files. */
const held = async (): Promise<string[]> => (await readdir(other, { recursive: true })).sort()
const WHOLE = ['notes', 'notes/keep.txt', ...SIXTY.map((name) => `notes/${name}`)].sort()

/** The two places where a link can stand on the way to the states of `notes`. */
const LINKS: [said: string, lay: () => Promise<void>][] = [
  ['.history is a link to another folder', () => symlink(other, path.join(dir, '.history'))],
  [
    'the folder of a diagram in .history is a link to another folder',
    async () => {
      await mkdir(path.join(dir, '.history'))
      await symlink(path.join(other, 'notes'), path.join(dir, '.history', 'notes'))
    },
  ],
]

describe.skipIf(process.platform === 'win32')('the earlier states of a diagram, where a link stands for their folder', () => {
  for (const [said, lay] of LINKS) {
    it(`a save keeps no earlier state, undo finds none and a delete removes the diagram alone, where ${said}`, async () => {
      await lay()
      await workspace.applyOps('notes', ADD_AGENTS)
      expect(await held()).toEqual(WHOLE)
      await expect(workspace.undo('notes')).rejects.toMatchObject({ code: 'invalid', message: expect.stringContaining('There is nothing to undo for "notes"') })
      expect(await held()).toEqual(WHOLE)
      await workspace.remove('notes')
      expect(await readdir(dir)).toEqual(['.history'])
      expect(await held()).toEqual(WHOLE)
    })

    it(`the command line on a file by its path keeps no earlier state and undoes nothing, where ${said}`, async () => {
      await lay()
      const file = path.join(dir, `notes${WRITTEN}`)
      expect((await arch3d(root, ['add-layer', file, 'Agents'])).code).toBe(EXIT.ok)
      expect(await held()).toEqual(WHOLE)
      const undone = await arch3d(root, ['undo', file])
      expect([undone.code, undone.err]).toEqual([EXIT.refused, expect.stringContaining('There is nothing to undo')])
      expect(await held()).toEqual(WHOLE)
      expect(JSON.parse(await readFile(file, 'utf8')).layers).toHaveLength(2)
    })
  }

  it('keeps and removes nothing for a file whose name without its ending is no name of a folder', async () => {
    // Two dots are what is left of this file's name without its ending: the folder above `.history`, not one in it.
    const file = path.join(other, 'notes', `..${WRITTEN}`)
    await writeFile(file, serializeDocument(createDocument('Dots')))
    const before = await held()
    expect((await arch3d(root, ['add-layer', file, 'Agents'])).code).toBe(EXIT.ok)
    expect(await held()).toEqual(before)
    expect((await arch3d(root, ['undo', file])).code).toBe(EXIT.refused)
    expect(await held()).toEqual(before)
  })
})
