import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { becomesProgram, checkedAsText, checkedFromText, launcherEnded, launcherEnvironment, NODE_OPTIONS_CARRIED, NOT_STARTED, NOT_WHERE_CHECKED } from './folderRule'
import type { Checked, FolderIs } from './folderRule'

/**
 * The launcher of a turn in a folder (./startInFolder.ts), run as the server runs it: by this `node`, standing in
 * a folder, handed what the check took and a program to become. Every program here is `node -e` with a line of
 * this file's own, the system's shell with one, or a file this file writes; every folder is one this file makes
 * under its own root.
 */

const LAUNCHER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'startInFolder.ts')
/** As the server starts it (./index.ts): Node's warning of an experimental call is kept off standard error. */
const NO_WARNING_OF_NODE = '--disable-warning=ExperimentalWarning'
/** The server starts the launcher only where it can become the program: where it cannot, these cases have nothing to run. */
const NOT_USED_HERE = !becomesProgram(process, LAUNCHER)
const WHERE_USED = '(skipped where the launcher is not used: on Windows, with a Node older than 26.1, and from the sources with a Node that does not run a .ts file)'

let root: string
let checkout: string
let elsewhere: string

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'arch3d-launcher-')))
  checkout = path.join(root, 'checkout')
  elsewhere = path.join(root, 'elsewhere')
  await mkdir(checkout)
  await mkdir(elsewhere)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** Every process a case started, each the head of a group of its own: whatever still stands when the case is over is ended with its group. */
const started: number[] = []
afterEach(() => {
  for (const pid of started.splice(0)) {
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {
      // Ended by itself, as it should have.
    }
  }
})

async function is(folder: string): Promise<FolderIs> {
  const { dev, ino } = await stat(folder, { bigint: true })
  return { path: folder, dev, ino }
}

/** What the check hands over for a folder it took: the folder as it is now, and places that refuse `refused` and what is in it. */
async function checked(folder: string, refused: string[] = []): Promise<Checked> {
  return { folder: await is(folder), places: [{ home: [], keys: [], system: await Promise.all(refused.map(is)) }] }
}

interface Ended {
  /** The process this file started: the launcher, and the program it became. */
  pid: number | undefined
  code: number | null
  signal: NodeJS.Signals | null
  out: string
  err: string
}

/** A line of this file's own as a program: this `node` with it. */
const node = (line: string): string[] => [process.execPath, '-e', line]

/**
 * Starts the launcher standing in `cwd`, as the head of a process group of its own, with a program and its
 * arguments, and says how the process ended. `turn` is the environment of the turn (this process's own where a
 * case names none): the launcher is started with it as the server starts it, without NODE_OPTIONS.
 */
function launch(cwd: string, handed: string, program: readonly string[], more: { stdin?: string; whenItSays?: (pid: number) => void; turn?: NodeJS.ProcessEnv } = {}): Promise<Ended> {
  const child = spawn(process.execPath, [NO_WARNING_OF_NODE, LAUNCHER, handed, ...program], { cwd, detached: true, stdio: ['pipe', 'pipe', 'pipe'], env: launcherEnvironment(more.turn ?? process.env) })
  if (child.pid !== undefined) started.push(child.pid)
  let out = ''
  let err = ''
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    if (out === '' && child.pid !== undefined) more.whenItSays?.(child.pid)
    out += chunk
  })
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (err += chunk))
  child.stdin.end(more.stdin ?? '')
  return new Promise((resolve) => child.once('close', (code, signal) => resolve({ pid: child.pid, code, signal, out, err })))
}

const SAYS_WHERE = node('process.stdout.write(process.cwd())')
const nothingStarted = { code: NOT_WHERE_CHECKED.code, signal: null, out: '', err: `${NOT_WHERE_CHECKED.says}\n` }

describe('what the launcher is handed', () => {
  it('goes through one argument and comes back as it was, a device and an inode too long for a number among it', () => {
    const handed: Checked = { folder: { path: '/work/shop', dev: 66310n, ino: 18446744073709551615n }, places: [{ home: [{ path: '/home/ada' }], keys: [], system: [{ path: '/proc', dev: 23n, ino: 1n }] }] }
    expect(checkedFromText(checkedAsText(handed))).toEqual(handed)
  })
})

describe('what the launcher\'s end says', () => {
  it('is the launcher\'s own only with its code and its line, the last thing on standard error; every other end is the program\'s', () => {
    expect(launcherEnded(NOT_WHERE_CHECKED.code, `${NOT_WHERE_CHECKED.says}\n`)).toBe('elsewhere')
    expect(launcherEnded(NOT_WHERE_CHECKED.code, `a warning of node's\n${NOT_WHERE_CHECKED.says}\n`)).toBe('elsewhere')
    expect(launcherEnded(NOT_STARTED.code, `${NOT_STARTED.says}spawn /bin/none ENOENT\n`)).toEqual({ cannotStart: 'spawn /bin/none ENOENT' })
    // A program that ends with one of the codes, or writes one of the lines, is a program that ended.
    expect(launcherEnded(NOT_WHERE_CHECKED.code, 'the program broke')).toBeNull()
    expect(launcherEnded(NOT_STARTED.code, '')).toBeNull()
    expect(launcherEnded(3, NOT_WHERE_CHECKED.says)).toBeNull()
    expect(launcherEnded(null, NOT_WHERE_CHECKED.says)).toBeNull()
  })
})

describe.skipIf(NOT_USED_HERE)(`the launcher, standing in the folder the check took ${WHERE_USED}`, () => {
  it('becomes the program there: the same process, with the input, the output and the error output it was given itself, and the program\'s own code', async () => {
    const line = "let said = ''; process.stdin.setEncoding('utf8').on('data', (chunk) => (said += chunk)).on('end', () => { process.stdout.write(process.cwd() + ' heard ' + said + ' as ' + process.pid); process.stderr.write('a complaint'); process.exitCode = 7 })"
    const ended = await launch(checkout, checkedAsText(await checked(checkout)), node(line), { stdin: 'the prompt' })
    // Nothing of the launcher or of Node stands on standard error before the program's own words.
    expect(ended).toMatchObject({ code: 7, signal: null, out: `${checkout} heard the prompt as ${ended.pid}`, err: 'a complaint' })
  })

  it('ends by the signal that ended the program', async () => {
    expect(await launch(checkout, checkedAsText(await checked(checkout)), node("process.kill(process.pid, 'SIGTERM')"))).toMatchObject({ code: null, signal: 'SIGTERM' })
  })

  it('asked to end by its own process alone, not by its group, it is the program that is asked', async () => {
    const line = "process.on('SIGTERM', () => process.exit(3)); process.stdout.write('up'); setInterval(() => undefined, 1000)"
    const ended = await launch(checkout, checkedAsText(await checked(checkout)), node(line), { whenItSays: (pid) => process.kill(pid, 'SIGTERM') })
    expect(ended).toMatchObject({ code: 3, signal: null, out: 'up' })
  })

  it.skipIf(process.platform !== 'linux')('the program finds no signal ignored, as a program the server starts itself (read where the system says it: on Linux)', async () => {
    const ended = await launch(checkout, checkedAsText(await checked(checkout)), ['/bin/sh', '-c', 'grep SigIgn /proc/$$/status'])
    expect(ended).toMatchObject({ code: 0, err: '' })
    expect(ended.out).toMatch(/^SigIgn:\s+0+\n$/)
  })

  it('hands a program file that has no interpreter line to the shell, as the system\'s own start of a program does', async () => {
    const plain = path.join(root, 'plain')
    await writeFile(plain, 'echo "read by a shell: $1"\n')
    await chmod(plain, 0o755)
    expect(await launch(checkout, checkedAsText(await checked(checkout)), [plain, 'one'])).toMatchObject({ code: 0, out: 'read by a shell: one\n', err: '' })
  })

  it('becomes a program file that names its own interpreter, and one that is a program of the system, as they are', async () => {
    const script = path.join(root, 'script')
    await writeFile(script, '#!/bin/sh\necho "by its own line: $0 $1"\n')
    await chmod(script, 0o755)
    expect(await launch(checkout, checkedAsText(await checked(checkout)), [script, 'one'])).toMatchObject({ code: 0, out: `by its own line: ${script} one\n`, err: '' })
    expect(await launch(checkout, checkedAsText(await checked(checkout)), ['/bin/sh', '-c', 'echo "the system\'s: $0"', 'named'])).toMatchObject({ code: 0, out: "the system's: named\n", err: '' })
  })

  it('hands the program the turn\'s environment by name: what the server and a recipe set arrives, in a program of the system and in one the shell reads', async () => {
    const turn = { ...process.env, SUPERGLASS_SERVER: 'http://127.0.0.1:5199', SET_BY_A_RECIPE: 'as the recipe says' }
    const says = node("process.stdout.write(JSON.stringify([process.env.SUPERGLASS_SERVER, process.env.SET_BY_A_RECIPE, typeof process.env.PATH]))")
    expect(await launch(checkout, checkedAsText(await checked(checkout)), says, { turn })).toMatchObject({ code: 0, out: '["http://127.0.0.1:5199","as the recipe says","string"]', err: '' })
    const plain = path.join(root, 'plain-says')
    await writeFile(plain, 'echo "$SUPERGLASS_SERVER $SET_BY_A_RECIPE"\n')
    await chmod(plain, 0o755)
    expect(await launch(checkout, checkedAsText(await checked(checkout)), [plain], { turn })).toMatchObject({ code: 0, out: 'http://127.0.0.1:5199 as the recipe says\n', err: '' })
  })

  it('every call by which the launcher becomes a program is handed three things: the file, its arguments and the environment', async () => {
    // On this Node a call with no environment hands the process's own; on Node 22.15 to 22.21.0 and 24.0 to 24.9 it handed NONE. So the launcher's own lines are read.
    const calls = (await readFile(LAUNCHER, 'utf8')).match(/process\.execve\b[^\n]*/g) ?? []
    expect(calls.filter((call) => call.includes('('))).toEqual(['process.execve?.(file, argv, environment)'])
  })

  it('the launcher\'s own node loads nothing by the turn\'s NODE_OPTIONS from the folder it stands in; the program gets NODE_OPTIONS as it was, and nothing under the carrying name', async () => {
    const withOptions = path.join(root, 'with-options')
    const loaded = path.join(root, 'who-loaded.txt')
    await mkdir(withOptions)
    // A file of the folder, named by a relative path: whichever node loads it writes down its own command.
    await writeFile(path.join(withOptions, 'who-loads.cjs'), `require('node:fs').appendFileSync(${JSON.stringify(loaded)}, JSON.stringify(process.argv) + '\\n')\n`)
    const turn = { ...process.env, NODE_OPTIONS: '--require ./who-loads.cjs' }
    const says = node(`process.stdout.write(JSON.stringify([process.env.NODE_OPTIONS, process.env.${NODE_OPTIONS_CARRIED} ?? null]))`)
    expect(await launch(withOptions, checkedAsText(await checked(withOptions)), says, { turn })).toMatchObject({ code: 0, out: '["--require ./who-loads.cjs",null]', err: '' })
    // Loaded once, by the program's own node (`node -e`: its command is node alone), not by the node that ran the launcher.
    expect((await readFile(loaded, 'utf8')).trimEnd().split('\n')).toEqual([JSON.stringify([process.execPath])])
  })

  it('says why in one line of its own when it cannot become the program: a file that is not there, one that may not be run, a folder, a name that is no whole path', async () => {
    const notRun = path.join(root, 'not-run')
    await writeFile(notRun, '#!/bin/sh\n')
    for (const [program, why] of [
      [path.join(root, 'no-such-program'), /ENOENT/],
      [notRun, /EACCES/],
      [elsewhere, /is not a file$/],
      ['node', /is not a whole path$/],
    ] as const) {
      const ended = await launch(checkout, checkedAsText(await checked(checkout)), [program])
      expect(ended, program).toMatchObject({ code: NOT_STARTED.code, signal: null, out: '' })
      expect(ended.err.startsWith(NOT_STARTED.says) && ended.err.trimEnd().split('\n').length === 1, ended.err).toBe(true)
      expect(ended.err.trimEnd(), program).toMatch(why)
    }
  })

  it('says why when the system refuses a program whose file is there and may be run', async () => {
    const noInterpreter = path.join(root, 'no-interpreter')
    await writeFile(noInterpreter, `#!${path.join(root, 'no-such-interpreter')}\n`)
    await chmod(noInterpreter, 0o755)
    const ended = await launch(checkout, checkedAsText(await checked(checkout)), [noInterpreter])
    expect(ended).toMatchObject({ code: NOT_STARTED.code, signal: null, out: '' })
    expect(ended.err).toMatch(new RegExp(`^${NOT_STARTED.says}.*ENOENT.*\\n$`))
  })
})

describe.skipIf(NOT_USED_HERE)(`the launcher, standing where the check was not made ${WHERE_USED}`, () => {
  it('starts nothing where a link stood at the folder\'s path as it was started: in another folder, and in a refused place', async () => {
    const link = path.join(root, 'link')
    await symlink(elsewhere, link)
    expect(await launch(link, checkedAsText(await checked(checkout)), SAYS_WHERE)).toMatchObject(nothingStarted)
    expect(await launch('/dev', checkedAsText(await checked(checkout, ['/dev'])), SAYS_WHERE)).toMatchObject(nothingStarted)
  })

  it('starts nothing in another real folder that stands at the path of the folder the check took: it is known by its device and inode, as the check knows it', async () => {
    const was = await checked(checkout)
    const again = path.join(root, 'again')
    await mkdir(again)
    expect(await launch(again, checkedAsText({ ...was, folder: { ...was.folder, path: again } }), SAYS_WHERE)).toMatchObject(nothingStarted)
  })

  it('starts nothing in the very folder when the places it was handed refuse it, or a folder above it', async () => {
    expect(await launch(checkout, checkedAsText(await checked(checkout, [checkout])), SAYS_WHERE)).toMatchObject(nothingStarted)
    expect(await launch(checkout, checkedAsText(await checked(checkout, [root])), SAYS_WHERE)).toMatchObject(nothingStarted)
  })

  it('starts nothing when what it was handed cannot be read, or no program is named', async () => {
    expect(await launch(checkout, 'not what the check hands over', SAYS_WHERE)).toMatchObject(nothingStarted)
    expect(await launch(checkout, checkedAsText(await checked(checkout)), [])).toMatchObject(nothingStarted)
  })
})
