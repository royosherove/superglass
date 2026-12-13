import { mkdir, mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { serializeDocument } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import { DIAGRAM_FILE_BYTES, Workspace } from './workspace'

/**
 * A diagram of the workspace is read only from a plain file, and no further than a diagram's text can be long.
 * What else stands under a diagram's name is said in one sentence before a byte of it is read.
 */

/** What a case hands in: a source that stands where a file is opened; and how often one was opened, and how many bytes the source gave. */
const made = vi.hoisted(() => ({ source: undefined as (() => AsyncIterable<Buffer>) | undefined, opened: 0, given: 0 }))

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  const createReadStream = (...given: Parameters<typeof real.createReadStream>): unknown => {
    made.opened += 1
    return made.source?.() ?? real.createReadStream(...given)
  }
  return { ...real, createReadStream }
})

const WRITTEN = TECH.drawing.written
const CHUNK = Buffer.alloc(64 * 1024)
const MB = DIAGRAM_FILE_BYTES / 1024 / 1024
const said = (id: string, why: string): string => `${id}${WRITTEN} cannot be opened: ${why}`
const A_FOLDER = 'it is a folder, not a diagram file.'
const NO_FILE = 'it is a device, a pipe or a socket, not a diagram file.'
const TOO_LARGE = `it holds more than ${MB} MB, too much to be ${NAME.withArticle} diagram.`

let root: string
let dir: string
let workspace: Workspace

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'workspace-plain-file-'))
  dir = path.join(root, 'workspace')
  await mkdir(dir)
  workspace = new Workspace(dir)
  Object.assign(made, { source: undefined, opened: 0, given: 0 })
})

afterEach(async () => {
  workspace.close()
  await rm(root, { recursive: true, force: true })
})

const fileOf = (id: string): string => path.join(dir, `${id}${WRITTEN}`)
const lay = (file: string, name: string): Promise<void> => writeFile(file, serializeDocument(createDocument(name)))
const unreadable = (message: string): object => ({ code: 'unreadable', message })

describe('a diagram of the workspace is read only from a plain file', () => {
  it.skipIf(process.platform === 'win32')('lists a folder and a device under a diagram\'s name with one sentence each, opens neither, and lists the diagram beside them', { timeout: 10_000 }, async () => {
    await lay(fileOf('sound'), 'Sound')
    await mkdir(fileOf('folder'))
    await symlink('/dev/null', fileOf('device'))
    expect((await workspace.list()).map((diagram) => [diagram.id, diagram.error])).toEqual([
      ['device', said('device', NO_FILE)],
      ['folder', said('folder', A_FOLDER)],
      ['sound', undefined],
    ])
    await expect(workspace.get('folder')).rejects.toMatchObject(unreadable(said('folder', A_FOLDER)))
    await expect(workspace.get('device')).rejects.toMatchObject(unreadable(said('device', NO_FILE)))
    expect(made.opened).toBe(1)
  })

  it('refuses a file that holds more than a diagram\'s text can before it is opened', { timeout: 60_000 }, async () => {
    // A file of one byte more than the bound that takes no room on the disk: it is a hole from its first byte to its last.
    await writeFile(fileOf('heavy'), '')
    await truncate(fileOf('heavy'), DIAGRAM_FILE_BYTES + 1)
    await expect(workspace.get('heavy')).rejects.toMatchObject(unreadable(said('heavy', TOO_LARGE)))
    expect((await workspace.list()).map((diagram) => diagram.error)).toEqual([said('heavy', TOO_LARGE)])
    expect(made.opened).toBe(0)
  })

  it('reads no further than the bound and one chunk where a file says a small size and gives bytes without end', { timeout: 60_000 }, async () => {
    await lay(fileOf('endless'), 'Endless')
    made.source = async function* () {
      for (;;) {
        made.given += CHUNK.length
        yield CHUNK
      }
    }
    await expect(workspace.get('endless')).rejects.toMatchObject(unreadable(said('endless', TOO_LARGE)))
    expect([made.opened, made.given <= DIAGRAM_FILE_BYTES + CHUNK.length]).toEqual([1, true])
  })

  it.skipIf(process.platform === 'win32')('lists and opens a link to a diagram\'s file in another folder', { timeout: 10_000 }, async () => {
    await lay(path.join(root, `elsewhere${WRITTEN}`), 'Elsewhere')
    await symlink(path.join(root, `elsewhere${WRITTEN}`), fileOf('linked'))
    expect((await workspace.list()).map((diagram) => [diagram.id, diagram.name, diagram.error])).toEqual([['linked', 'Elsewhere', undefined]])
    expect((await workspace.get('linked')).document.name).toBe('Elsewhere')
  })
})
