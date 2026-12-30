import { existsSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Backend } from './backend'
import { KINDS, listed, toolOn } from './testing/breadRound'
import type { Answer, Asks } from './testing/breadRound'

/**
 * export_diagram where the writing of the file is refused: the folders that this writing made on the way are
 * gone afterwards, and no other folder is. The workspace is a bakery's, a folder of this file's own.
 */

/** What a row does at a step of the tool: right after a folder was made, and right before a file is laid (once). */
const steps = vi.hoisted(() => ({ afterMade: new Map<string, () => void>(), beforeLaid: new Map<string, () => Promise<void>>() }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  const mkdir = (async (folder: Parameters<typeof real.mkdir>[0], ...more: [Parameters<typeof real.mkdir>[1]?]) => {
    const made = await real.mkdir(folder, ...more)
    steps.afterMade.get(String(folder))?.()
    return made
  }) as typeof real.mkdir
  const writeFile = (async (file: Parameters<typeof real.writeFile>[0], ...more: [Parameters<typeof real.writeFile>[1], Parameters<typeof real.writeFile>[2]?]) => {
    // The bytes of a file go beside its name first: such a writing is known by its folder.
    const at = String(file).endsWith('.tmp') ? path.dirname(String(file)) : String(file)
    const step = steps.beforeLaid.get(at)
    steps.beforeLaid.delete(at)
    await step?.()
    return real.writeFile(file, ...more)
  }) as typeof real.writeFile
  return { ...real, default: { ...real, mkdir, writeFile }, mkdir, writeFile }
})

let root: string
let workspace: string
let backend: Backend
let asks: Asks
let close: () => Promise<void>

/** A name that no disk takes. */
const TOO_LONG = 'n'.repeat(300)

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'export-leaves-no-folder-')))
  workspace = path.join(root, 'bakery')
  await mkdir(path.join(workspace, 'stood'), { recursive: true })
  await writeFile(path.join(workspace, 'stood', 'keep.txt'), 'kept')
  await mkdir(path.join(workspace, 'bare'))
  ;({ asks, backend, close } = await toolOn(workspace, { drawsTheRound: true }))
}, 120_000)

afterAll(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await close()
  await rm(root, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('an export whose writing is refused', () => {
  it.each(KINDS)('leaves the workspace as it was: two new folders and a name that is too long, and a folder that is too long between them: %j', async (kind) => {
    const before = await listed(workspace)
    for (const wanted of [`left/behind/${TOO_LONG}`, `far/deep/${TOO_LONG}/loaf`]) {
      expect((await asks({ ...kind, path: wanted })).isError, wanted).toBe(true)
      expect(await listed(workspace), wanted).toEqual(before)
    }
  })

  it.each(KINDS)('keeps a folder that stood before, with its file or empty, and takes away the new one in it: %j', async (kind) => {
    const before = await listed(workspace)
    for (const wanted of [`stood/new/${TOO_LONG}`, `bare/${TOO_LONG}`]) expect((await asks({ ...kind, path: wanted })).isError, wanted).toBe(true)
    expect(await listed(workspace)).toEqual(before)
    expect(before).toEqual(expect.arrayContaining(['bare', 'stood', path.join('stood', 'keep.txt')]))
  })

  it('keeps a new folder into which another laid a file before the refusal, with that file', async () => {
    const shared = path.join(workspace, 'shared')
    steps.afterMade.set(shared, () => writeFileSync(path.join(shared, 'theirs.txt'), 'theirs'))
    try {
      expect((await asks({ format: 'svg', path: `shared/${TOO_LONG}` })).isError).toBe(true)
    } finally {
      steps.afterMade.clear()
    }
    expect(await readdir(shared)).toEqual(['theirs.txt'])
  })

  it('writes a file into a new folder that a refused writing took away between the making and the laying', async () => {
    const fresh = path.join(workspace, 'fresh')
    let honest: Promise<Answer> | undefined
    let reached = (): void => {}
    let ended = (): void => {}
    const [honestAtItsFile, refusedHasEnded] = [new Promise<void>((resolve) => (reached = resolve)), new Promise<void>((resolve) => (ended = resolve))]
    // The refused writing has made the folder: the honest one comes up to its file, and waits there until the refused one has ended.
    steps.beforeLaid.set(path.join(fresh, `${TOO_LONG}.svg`), async () => {
      steps.beforeLaid.set(fresh, async () => {
        reached()
        await refusedHasEnded
      })
      honest = asks({ format: 'svg', path: 'fresh/loaf' })
      await honestAtItsFile
    })
    expect((await asks({ format: 'svg', path: `fresh/${TOO_LONG}` })).isError).toBe(true)
    expect(existsSync(fresh)).toBe(false)
    ended()
    const answer = await honest
    expect(answer?.isError).toBe(false)
    expect(await readdir(fresh)).toEqual(['loaf.svg'])
    expect(answer?.blocks.at(-1)).toBe(await readFile(path.join(fresh, 'loaf.svg'), 'utf8'))
  })
})

describe.skipIf(process.platform === 'win32')('an export whose writing fails in the folder of the tool’s own, where the workspace is no folder on this computer', () => {
  beforeAll(async () => {
    const temporary = path.join(root, 'temporary')
    await mkdir(temporary)
    const here = await backend.connect()
    vi.spyOn(backend, 'connect').mockResolvedValue({ ...here, workspace: path.join(root, 'on-another-disk') })
    for (const variable of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(variable, temporary)
  })

  it.each(KINDS)('leaves no folder on the way to the file, and its own folder stands: %j', async (kind) => {
    const first = await asks({ ...kind, path: 'kept/first' })
    const own = /^Wrote (.+)[\\/]kept[\\/]/.exec(first.blocks[0])?.[1] ?? `no folder named in: ${first.blocks[0]}`
    const before = await listed(own)
    const ending = /first(\.[a-z.]+) \(/.exec(first.blocks[0])?.[1] ?? ''
    // The disk refuses the file before it is made, after the folders on the way were made.
    steps.beforeLaid.set(path.join(own, 'tray', 'rack', `loaf${ending}`), () => Promise.reject(Object.assign(new Error('ENOSPC: no space left on device, open'), { code: 'ENOSPC' })))
    const answer = await asks({ ...kind, path: 'tray/rack/loaf' })
    expect(answer).toMatchObject({ isError: true, blocks: [expect.stringContaining('ENOSPC')] })
    expect(await listed(own)).toEqual(before)
  })
})
