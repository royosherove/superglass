import { mkdir, mkdtemp, readdir, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PNG } from '../../src/model/testing/pictures'
import type { RunningServer } from '../app'
import { standInServer, turnEnded } from '../testing/standInServer'
import { SCRATCH_PREFIX } from './index'

/**
 * A temporary folder on a disk that keeps no permissions (FAT, exFAT, some shares and bound folders): whatever the
 * server makes there is said to be open to everybody. No such disk is at hand in a test, so the disk's answer is
 * made: the look at a scratch folder reads the folder's true entry with every bit for the group and for others set.
 */
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  const lstat = async (file: string): Promise<unknown> => {
    const there = await real.lstat(file)
    if (file.includes(SCRATCH_PREFIX)) there.mode |= 0o077
    return there
  }
  return { ...real, default: { ...real, lstat }, lstat }
})

let root: string
/** The temporary folder of this file's servers alone, so that what a server leaves there can be counted. */
let temporary: string
let before: string | undefined
let running: RunningServer
/** The last case closes the server itself, and counts what it left. */
let closed = false

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-no-modes-'))
  temporary = await mkdtemp(path.join(tmpdir(), 'arch3d-no-modes-tmp-'))
  before = process.env.TMPDIR
  process.env.TMPDIR = temporary
  running = await standInServer(root)
})

afterAll(async () => {
  if (!closed) await running.close()
  if (before === undefined) delete process.env.TMPDIR
  else process.env.TMPDIR = before
  await rm(root, { recursive: true, force: true })
  await rm(temporary, { recursive: true, force: true })
})

describe('a temporary folder that keeps no permissions', () => {
  const NO_LOOK =
    'Superglass server: the temporary folder keeps no owners or permissions, or lets others rename what the server makes there: a folder the server made there for the agents does not say that it is this user\'s alone, so the server goes on without that look, and no look holds that folder. Where others use this machine, start the server with TMPDIR set to a folder that this user alone can write in, on a disk that keeps owners and permissions.'
  /** What the server writes into its own log while a case runs. */
  const logged = (): { lines: () => unknown[][]; over: () => void } => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    return { lines: () => said.mock.calls, over: () => said.mockRestore() }
  }

  it('cannot hold the look: the turn is worked in the folder the server made, and the server says so in its own log', async () => {
    const log = logged()
    const ended = await turnEnded(running, 't1', { message: 'fake:pictures', pictures: [PNG] })
    const lines = log.lines()
    log.over()
    expect([ended.error, ended.text]).toEqual([undefined, expect.stringContaining('picture')])
    expect(await readdir(temporary)).toHaveLength(1)
    expect(lines).toEqual([[NO_LOOK]])
  })

  it('and a second message works in the same folder: the log says nothing a second time, and no chat says it', async () => {
    const made = await readdir(temporary)
    const log = logged()
    const ended = await turnEnded(running, 't1', { message: 'fake:pictures' })
    const lines = log.lines()
    log.over()
    expect([ended.error, await readdir(temporary), lines]).toEqual([undefined, made, []])
  })

  it('still looks at a folder for being a folder and no link: with a link at the scratch folder\'s name the next message works in a new folder, nothing is written through the link, and the log says nothing more', async () => {
    const [made] = await readdir(temporary)
    const old = path.join(temporary, made)
    const theirs = path.join(root, 'theirs')
    await mkdir(theirs)
    await rm(old, { recursive: true, force: true })
    await symlink(theirs, old)
    const log = logged()
    const ended = await turnEnded(running, 't1', { message: 'fake:pictures', pictures: [PNG] })
    const lines = log.lines()
    log.over()
    await rm(old, { force: true })
    expect([ended.error, (await readdir(temporary)).length, await readdir(theirs), lines]).toEqual([undefined, 1, [], []])
  })

  it('and as the server closes, its folder goes with it: nothing is left in the temporary folder', async () => {
    await running.close()
    closed = true
    expect(await readdir(temporary)).toEqual([])
  })
})
