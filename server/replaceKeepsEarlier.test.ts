import { spawnSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NONE_REPLACED } from '../src/api/refusedEnds'
import { LIMITS } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { NOT_REPLACED_TOO_LONG, notReplacedNotKept, remember } from './history'
import { Workspace } from './workspace'

/**
 * A diagram is made anew only where the drawing that stands is kept for an undo: what the workspace does where
 * the system does not let it keep one.
 */

const removing = vi.hoisted(() => ({ refused: false }))
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>()
  return { ...real, rm: (...asked: Parameters<typeof real.rm>) => (removing.refused ? Promise.reject(Object.assign(new Error('kept'), { code: 'EPERM' })) : real.rm(...asked)) }
})

const TEXT = LIMITS.text
let dir: string
let workspace: Workspace
const states = (): string => path.join(dir, '.history', 'bakery')
const bytes = (): Promise<string> => readFile(path.join(dir, `bakery${TECH.drawing.written}`), 'utf8')

/** Lays the bound of the system on the size of a file that this process may write, or takes it off. False where the system has no such tool. */
const boundFiles = (most: number | null): boolean => spawnSync('prlimit', ['--pid', String(process.pid), `--fsize=${most ?? 'unlimited'}:`]).status === 0

const box = (id: string, label: string) => ({ op: 'addShape', kind: 'box', id, label })
const replaced = () => workspace.create({ name: 'Bakery', ops: [box('till', 'Till')], replace: true })

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'replace-keeps-'))
  workspace = new Workspace(dir)
  await workspace.create({ name: 'Bakery', ops: Array.from({ length: 80 }, (_, at) => box(`tray${at}`, `Tray ${at}`)) })
})
afterEach(async () => {
  removing.refused = false
  ;(LIMITS as { text: number }).text = TEXT
  await chmod(states(), 0o755).catch(() => undefined)
  await rm(dir, { recursive: true, force: true })
})

describe('a diagram whose earlier drawing cannot be kept', () => {
  it.each([
    ['its folder of earlier states may not be written to', 'EACCES', async () => {
      await mkdir(states(), { recursive: true })
      await chmod(states(), 0o555)
    }],
    ['.history is a file', '', () => writeFile(path.join(dir, '.history'), 'flour')],
    ['.history is a link', '', async () => {
      await mkdir(path.join(dir, 'elsewhere'))
      await symlink(path.join(dir, 'elsewhere'), path.join(dir, '.history'))
    }],
  ])('is not replaced where %s, and the refusal says so', async (_, why, laid) => {
    await laid()
    const first = await bytes()
    await expect(replaced()).rejects.toMatchObject({ code: 'not-kept', status: 409, message: `${notReplacedNotKept(why)} ${NONE_REPLACED}` })
    expect(await bytes()).toBe(first)
    expect((await workspace.get('bakery')).revision).toBe(1)
    // A change of a part of it is made all the same: it costs its undo alone.
    expect((await workspace.applyOps('bakery', [box('till', 'Till')])).revision).toBe(2)
  })

  it('is not replaced where the system ends the write of the earlier state, and nothing of that state is left', async ({ skip }) => {
    const first = await bytes()
    if (!boundFiles(4000)) skip()
    try {
      await expect(replaced()).rejects.toMatchObject({ code: 'not-kept', message: `${notReplacedNotKept('EFBIG')} ${NONE_REPLACED}` })
    } finally {
      boundFiles(null)
    }
    expect(await bytes()).toBe(first)
    expect(await readdir(states())).toEqual([])
    await replaced()
    await workspace.undo('bakery')
    expect(await bytes()).toBe(first)
  })

  it('is not replaced where the earlier drawing is longer than an undo puts back', async () => {
    const first = await bytes()
    ;(LIMITS as { text: number }).text = first.length - 1
    await expect(replaced()).rejects.toMatchObject({ code: 'not-kept', message: `${NOT_REPLACED_TOO_LONG} ${NONE_REPLACED}` })
    expect(await bytes()).toBe(first)
  })
})

describe('an earlier state', () => {
  it('counts as kept where only the oldest one cannot be removed', async () => {
    for (let at = 0; at < 50; at++) expect(await remember(dir, 'bakery', `${at}`)).toBeNull()
    const first = await bytes()
    removing.refused = true
    expect(await replaced()).toMatchObject({ created: false, changed: true })
    removing.refused = false
    expect(await readdir(states())).toHaveLength(51)
    await workspace.undo('bakery')
    expect(await bytes()).toBe(first)
  })

  it('has a name of its own where many are kept in one millisecond', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    try {
      await Promise.all(Array.from({ length: 12 }, (_, at) => remember(dir, 'bakery', `${at}`)))
    } finally {
      clock.mockRestore()
    }
    const kept = await Promise.all((await readdir(states())).map((name) => readFile(path.join(states(), name), 'utf8')))
    expect(kept.map(Number).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, at) => at))
  })
})
