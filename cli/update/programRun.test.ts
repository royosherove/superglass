import { mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { KEPT_MOST, runProgram } from './programRun'
import type { ProgramRun } from './programRun'

/** Runs one program to its end. The programs of these rows are a few words for the Node that runs the tests. */

const folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'program-run-')))
afterAll(() => rm(folder, { recursive: true, force: true }))
afterEach(() => vi.useRealTimers())

const run = (code: string, more: Partial<ProgramRun> = {}) => runProgram({ file: process.execPath, args: ['-e', code], cwd: folder, env: { MADE_UP: 'yes' }, ms: 300_000, ...more })

/** Starts a program of its own that never ends, writes its number to a file, and never ends itself. */
const NEVER = `const { pid } = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']); require('node:fs').writeFileSync('pid', String(pid)); setInterval(() => {}, 1000)`

const lives = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return !/^State:\s*Z/m.test(readFileSync(`/proc/${pid}/status`, 'utf8'))
  } catch {
    return false
  }
}
const pidWritten = async (): Promise<number> => {
  let pid = 0
  await vi.waitFor(() => {
    pid = Number(readFileSync(path.join(folder, 'pid'), 'utf8'))
    expect(pid).toBeGreaterThan(1)
  }, { timeout: 20_000 })
  return pid
}

describe('a run of one program', () => {
  it('says the code, the first of its output and the last of its errors, and hands it the environment that it was given', async () => {
    const said = await run('console.log(JSON.stringify([process.env.MADE_UP, process.env.HOME ?? null, process.cwd()])); console.error("e".repeat(20000) + "end"); process.exitCode = 3')
    expect(said).toMatchObject({ by: 'itself', code: 3 })
    expect(JSON.parse(said.out)).toEqual(['yes', null, folder])
    expect(said.tail).toHaveLength(KEPT_MOST)
    expect(said.tail.endsWith('end\n')).toBe(true)
  })

  it('is called off with everything that it started', async () => {
    const off = new AbortController()
    const ended = run(NEVER, { gone: off.signal })
    const pid = await pidWritten()
    expect(lives(pid)).toBe(true)
    off.abort()
    expect(await ended).toMatchObject({ by: 'called-off', code: null })
    await vi.waitFor(() => expect(lives(pid)).toBe(false), { timeout: 20_000 })
  })

  it('is ended at its bound of time and not before', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let over = false
    const ended = run('setInterval(() => {}, 1000)').finally(() => (over = true))
    await vi.advanceTimersByTimeAsync(299_999)
    expect(over).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await ended).toMatchObject({ by: 'time', code: null })
  })

  it('is not started where it was called off before, and says so where there is no such program', async () => {
    expect(await run('', { file: path.join(folder, 'none'), gone: AbortSignal.abort() })).toMatchObject({ by: 'called-off' })
    expect(await run('', { file: path.join(folder, 'none') })).toMatchObject({ by: 'not-started', code: null })
  })
})
