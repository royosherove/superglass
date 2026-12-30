import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Workspace } from '../server'
import { changedMeanwhile } from '../server/workspace'
import { TECH } from '../src/name.mjs'
import { EXIT, toCliError } from './errors'
import type { Io } from './io'
import { openDiagram } from './where'

/**
 * A drawing whose file another program writes between the reading and the write of a batch: the batch is refused,
 * the file stays as that program wrote it, and the same batch sent again works on it. In a folder, through the
 * workspace that a server has, and by the path of a file.
 */

let root: string
const io = (): Io => ({ out: () => {}, err: () => {}, outBytes: () => {}, readStdin: async () => '', env: {}, cwd: root, home: root })
const fileOf = (id: string): string => path.join(root, `${id}${TECH.drawing.written}`)

/** An operation that adds a shape, and whose reading is the moment when another program writes the file, once. */
function whileRead(file: string): Record<string, unknown> {
  let due = true
  return {
    op: 'addShape',
    kind: 'roundedBox',
    get label() {
      if (due) writeFileSync(file, readFileSync(file, 'utf8').replace('"oven"', '"cold oven"'))
      due = false
      return 'shop'
    },
  }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'changed-meanwhile-'))
  const workspace = new Workspace(root)
  for (const id of ['depot', 'mill', 'store']) await workspace.create({ id, name: id, ops: [{ op: 'addShape', kind: 'roundedBox', label: 'oven' }] })
})

afterAll(() => rm(root, { recursive: true, force: true }))

const labels = async (file: string): Promise<string[]> => Object.values(JSON.parse(await readFile(file, 'utf8')).nodes as Record<string, { label: string }>).map(({ label }) => label)

describe('a drawing that another program writes while a batch runs', () => {
  it.each([['in a folder', 'depot', { dir: '' }], ['by its path', 'mill', undefined]])('%s: the batch is refused, the file stays, and sent again it works on it', async (_, id, inFolder) => {
    const handle = await openDiagram(inFolder ? id : fileOf(id), inFolder ? { dir: root } : {}, io())
    const batch = [whileRead(fileOf(id))]
    await expect(handle.apply(batch)).rejects.toThrow(changedMeanwhile(inFolder ? `"${id}"` : path.basename(fileOf(id))))
    expect(await labels(fileOf(id))).toEqual(['cold oven'])
    // Nothing was written, so there is no step to take back.
    await expect(handle.undo()).rejects.toThrow('There is nothing to undo')
    await handle.apply(batch)
    expect(await labels(fileOf(id))).toEqual(['cold oven', 'shop'])
  })

  it('at a server it is a conflict with the revision that the file has become, and a command ends as a refusal does', async () => {
    const workspace = new Workspace(root)
    await expect(workspace.applyOps('store', [whileRead(fileOf('store'))])).rejects.toMatchObject({ code: 'conflict', status: 409, revision: 2 })
    expect((await workspace.get('store')).revision).toBe(2)
    const handle = await openDiagram('store', { dir: root }, io())
    expect(toCliError(await handle.apply([whileRead(fileOf('store'))]).catch((error: unknown) => error)).exit).toBe(EXIT.refused)
  })
})
