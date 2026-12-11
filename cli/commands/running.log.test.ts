import { EventEmitter } from 'node:events'
import { lstatSync, readdirSync, readFileSync, readlinkSync, writeSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../../server'
import { runningAt } from '../../src/api/runningAt.mjs'
import { NAME, TECH } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { homeOf, testServer } from '../host/testing'
import type { Io } from '../io'
import { run } from '../run'
import { versionLine } from './version'

/** The log of a server that is started in the background (`serve --background`, which `start` runs): how its file is made. */

/** The process that stands in for the started server: what it writes into the log, and how often it was started. */
const child = vi.hoisted(() => ({ says: '', starts: 0 }))

// The background start runs the command line as a process of its own, which under the test runner is not the
// command line: in its place a process that writes one line into the log it is handed.
vi.mock('node:child_process', async (original) => {
  const real = await original<typeof import('node:child_process')>()
  const spawn = (...args: Parameters<typeof real.spawn>): ReturnType<typeof real.spawn> => {
    const [, , options] = args as unknown as [string, string[], { stdio: [unknown, number, number] }]
    child.starts += 1
    writeSync(options.stdio[1], child.says)
    return Object.assign(new EventEmitter(), { pid: 4242, unref: () => undefined }) as unknown as ReturnType<typeof real.spawn>
  }
  return { ...real, spawn }
})

/** The moment of every start here: the log is named after it. */
const AT = 1_795_707_146_830
/** What a file of the person's says before a start. */
const WAS = 'A line of the person’s own.\n'

let root: string
/** The temporary folder that a case's start sees: empty but for what the case lays. */
let temporary: string
/** A file of the person's, outside the temporary folder. */
let kept: string
let server: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-running-log-'))
  server = await testServer(root, path.join(root, 'diagrams'))
  child.says = `${runningAt(server.url)}\n`
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  temporary = await mkdtemp(path.join(root, 'temporary-'))
  kept = `${temporary}-kept.txt`
  await writeFile(kept, WAS)
  for (const variable of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(variable, temporary)
  vi.useFakeTimers({ toFake: ['Date'], now: AT })
  child.starts = 0
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

/** The log's name at a moment. */
const logAt = (moment: number): string => path.join(temporary, `${TECH.temporary.written}-serve-${moment}.log`)

/** What stands at a name: its kind, and what it holds. */
function standing(name: string): string {
  const found = lstatSync(name)
  if (found.isSymbolicLink()) return `a link to ${readlinkSync(name)}`
  return found.isDirectory() ? `a folder of ${readdirSync(name).length} names` : `a file that says ${readFileSync(name, 'utf8')}`
}

/** A start in the background on a port of its own: how it ended, what it printed and what it said on standard error. */
async function startInBackground(): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: homeOf(root) }
  const code = await run(['serve', '--background', '--port', '0', '--dir', path.join(root, 'diagrams')], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

describe('the log of a start in the background', () => {
  it.each([
    ['a link to a file of the person’s', (name: string) => symlink(kept, name)],
    ['a file', (name: string) => writeFile(name, WAS)],
    ['a folder', (name: string) => mkdir(name)],
  ])('is made anew under the next name, for this user alone, where %s stands at its name: what stands there is left as it was', async (_what, lay) => {
    await lay(logAt(AT))
    const before = [standing(logAt(AT)), standing(kept)]

    const ran = await startInBackground()
    expect({ code: ran.code, err: ran.err }).toEqual({ code: EXIT.ok, err: versionLine() })
    expect([standing(logAt(AT)), standing(kept)]).toEqual(before)
    expect(/^ {2}Log {8}(.+)$/m.exec(ran.out)?.[1]).toBe(logAt(AT + 1))
    expect(standing(logAt(AT + 1))).toBe(`a file that says ${child.says}`)
    expect(process.platform === 'win32' ? 0 : lstatSync(logAt(AT + 1)).mode & 0o077).toBe(0)
  })

  it('starts no server where its name and the names after it all stand already: one sentence names the first of them, and every file there is as it was', async () => {
    const laid = Array.from({ length: 20 }, (_, later) => logAt(AT + later))
    for (const name of laid) await writeFile(name, WAS)

    const ran = await startInBackground()
    expect(ran).toEqual({ code: EXIT.failed, out: '', err: `${NAME.failure}The server was not started, because its log could not be made: ${logAt(AT)} and the 4 names after it are taken.` })
    expect(child.starts).toBe(0)
    expect(readdirSync(temporary).map((name) => standing(path.join(temporary, name)))).toEqual(laid.map(() => `a file that says ${WAS}`))
  })
})
