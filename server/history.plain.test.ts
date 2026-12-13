import { execFileSync } from 'node:child_process'
import { constants } from 'node:fs'
import { lstat, mkdir, mkdtemp, open, readdir, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EXIT } from '../cli/errors'
import { arch3d } from '../cli/host/testing'
import { createDocument } from '../src/model/defaults'
import { serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { DIAGRAM_FILE_BYTES, Workspace } from './workspace'

/**
 * An earlier state of a diagram is a plain file, no larger than a diagram's file may be, in the folder of the
 * diagram's states. Anything else under a name there is no earlier state: undo does not count it, read it, wait
 * for it or remove it.
 */

const ADD_AGENTS = [{ op: 'addLayer', name: 'Agents' }]
/** A name that sorts after every state that is kept today. */
const NEWER = '999999999999999-0000.json'
const THEIRS = 'A text of somebody else, with the word marigold in it.\n'
const NO_ANSWER = 'no answer within two seconds'

let root: string
let dir: string
/** The diagram `notes` of the workspace, and the folder of its earlier states. */
let file: string
let states: string
let workspace: Workspace

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'history-plain-'))
  dir = path.join(root, 'workspace')
  file = path.join(dir, `notes${TECH.drawing.written}`)
  states = path.join(dir, '.history', 'notes')
  await mkdir(dir)
  await writeFile(file, serializeDocument(createDocument('Notes')))
  workspace = new Workspace(dir)
})

afterEach(async () => {
  workspace.close()
  await rm(root, { recursive: true, force: true })
})

/** What stands under a name, the name itself and not what a link leads to. */
async function standing(at: string): Promise<string> {
  const found = await lstat(at)
  return found.isSymbolicLink() ? 'a link' : found.isFIFO() ? 'a pipe' : found.isDirectory() ? 'a folder' : `a file of ${found.size} bytes`
}

/** An answer, or the word that none came within two seconds. Whoever still waits at a pipe is let go by a writer that comes and leaves. */
async function within<T>(answer: Promise<T>, at: string): Promise<T | string> {
  const settled = answer.then(
    (value) => value,
    (error: unknown) => `refused: ${(error as Error).message}`,
  )
  const first = await Promise.race([settled, new Promise<string>((resolve) => setTimeout(() => resolve(NO_ANSWER), 2000))])
  if ((await standing(at).catch(() => 'nothing')) === 'a pipe') {
    await open(at, constants.O_WRONLY | constants.O_NONBLOCK).then(
      (writer) => writer.close(),
      () => undefined,
    )
  }
  return first
}

/** What the files of somebody else hold, those that a link of a case leads to; null for one that is not laid. */
const theirs = (): Promise<(string | null)[]> => Promise.all(['theirs.txt', 'other/theirs.json'].map((name) => readFile(path.join(root, name), 'utf8').catch(() => null)))

async function linkToAText(at: string): Promise<void> {
  await writeFile(path.join(root, 'theirs.txt'), THEIRS)
  await symlink(path.join(root, 'theirs.txt'), at)
}

/** What can stand under a name of a state and is none, each laid at a name that sorts as the newest. */
const NO_STATES: [said: string, stands: string, lay: (at: string) => Promise<void>][] = [
  ['a link to a text file', 'a link', linkToAText],
  [
    'a link to a diagram of another folder',
    'a link',
    async (at) => {
      await mkdir(path.join(root, 'other'))
      await writeFile(path.join(root, 'other', 'theirs.json'), serializeDocument(createDocument('Another')))
      await symlink(path.join(root, 'other', 'theirs.json'), at)
    },
  ],
  ['a pipe', 'a pipe', async (at) => void execFileSync('mkfifo', [at])],
  ['a folder', 'a folder', (at) => mkdir(at)],
  [
    'a file of one byte more than a diagram holds',
    `a file of ${DIAGRAM_FILE_BYTES + 1} bytes`,
    async (at) => {
      // It takes no room on the disk: a hole from its first byte to its last.
      await writeFile(at, '')
      await truncate(at, DIAGRAM_FILE_BYTES + 1)
    },
  ],
]

describe.skipIf(process.platform === 'win32')('undo, where something that is no earlier state has the newest name among the states of a diagram', () => {
  it.each(NO_STATES)('goes back to the state that was kept, then finds nothing to undo, and leaves %s as it is', { timeout: 30_000 }, async (_said, stands, lay) => {
    await workspace.applyOps('notes', ADD_AGENTS)
    const other = path.join(states, NEWER)
    await lay(other)
    const before = await theirs()
    const undone = await within(workspace.undo('notes'), other)
    const again = await within(workspace.undo('notes'), other)
    expect(undone).toMatchObject({ remaining: 0 })
    expect(JSON.stringify(undone)).not.toContain('marigold')
    expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ name: 'Notes', layers: [{}] })
    expect(again).toContain('refused: There is nothing to undo for "notes"')
    expect([await readdir(states), await standing(other), await theirs()]).toEqual([[NEWER], stands, before])
  })

  it('goes back to the state that was kept through the command line on a file by its path, and leaves a link to a text file as it is', { timeout: 30_000 }, async () => {
    expect((await arch3d(root, ['add-layer', file, 'Agents'])).code).toBe(EXIT.ok)
    const other = path.join(states, NEWER)
    await linkToAText(other)
    const undone = await arch3d(root, ['undo', file])
    expect([undone.code, `${undone.out}${undone.err}`.includes('marigold')]).toEqual([EXIT.ok, false])
    expect(JSON.parse(await readFile(file, 'utf8')).layers).toHaveLength(1)
    const again = await arch3d(root, ['undo', file])
    expect([again.code, again.err]).toEqual([EXIT.refused, expect.stringContaining('There is nothing to undo')])
    expect([await readdir(states), await standing(other), await theirs()]).toEqual([[NEWER], 'a link', [THEIRS, null]])
  })
})
