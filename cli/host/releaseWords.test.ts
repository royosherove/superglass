import { spawnSync } from 'node:child_process'
import { existsSync, realpathSync, writeSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { EventEmitter } from 'node:events'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { variableNames } from '../../src/api/variables.mjs'
import { NAME, TECH } from '../../src/name.mjs'
import type { RunningServer } from '../../server'
import { versionLine } from '../commands/version'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { addPictures } from './installed'
import { RELEASE_FACTS } from '../release/plan'

/**
 * Sentences of other files that tell a person what to type, as they read in the repository and in a release:
 * the line that stops a server, after a start in the background (cli/commands/running.ts) and where `status`
 * finds one running (cli/commands/diagrams.ts); what a picture export says where nothing draws pictures
 * (server/render.ts); and what the launcher says where the built command line is not beside it (cli/bin.js).
 * In the repository they are what they were; in a release they name what works there.
 */

/** What the background start is told by the process it starts: here, the address of a server of this test. */
const started = vi.hoisted(() => ({ url: null as string | null }))

// The background start runs the command line as a process of its own, which under the test runner is not the
// command line: in its place a process that says what a started server says, of a server that is there.
vi.mock('node:child_process', async (original) => {
  const real = await original<typeof import('node:child_process')>()
  const spawn = (...args: Parameters<typeof real.spawn>): ReturnType<typeof real.spawn> => {
    if (started.url === null) return real.spawn(...args)
    const [, , options] = args as unknown as [string, string[], { stdio: [unknown, number, number] }]
    writeSync(options.stdio[1], `Superglass is running at ${started.url}\n`)
    return Object.assign(new EventEmitter(), { pid: 4242, unref: () => undefined }) as unknown as ReturnType<typeof real.spawn>
  }
  return { ...real, spawn }
})

let root: string
let server: RunningServer | null = null

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-release-words-'))
})

afterEach(async () => {
  started.url = null
  await server?.close()
  server = null
  vi.doUnmock('./installed')
  vi.doUnmock('playwright-core')
  vi.resetModules()
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** The command line, run with these variables beside its own, and a server, as they are in a release (`release`) or in the repository. */
async function installation(release: boolean): Promise<{ arch3d: (args: string[], env?: NodeJS.ProcessEnv) => Promise<{ code: number; out: string; err: string }>; serve: (name: string) => Promise<RunningServer> }> {
  vi.resetModules()
  if (release) {
    const real = await vi.importActual<typeof import('./installed')>('./installed')
    vi.doMock('./installed', () => ({ ...real, isRelease: () => true, installedAs: () => 'release', commandLine: () => './superglass', commandName: () => './superglass' }))
  }
  const { run } = await import('../run')
  const { testServer } = await import('./testing')
  return {
    serve: (name) => testServer(root, path.join(root, name)),
    arch3d: async (args, env = {}) => {
      const out: string[] = []
      const err: string[] = []
      const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', ...env }, cwd: root, home: path.join(root, 'home') }
      const code = await run(args, io)
      return { code, out: out.join('\n'), err: err.join('\n') }
    },
  }
}

describe.each([
  ['the repository', false, 'Stop it with: npx superglass stop'],
  ['a release', true, 'Stop it with: ./superglass stop'],
])('the line that stops a server, in %s', (_where, release, line) => {
  it(`is "${line} --server <its address>" where \`status\` finds a server on another port than the usual one`, async () => {
    const { arch3d, serve } = await installation(release)
    server = await serve(`status-${release}`)
    const ran = await arch3d(['status', '--server', server.url])
    expect(ran.err).toBe('')
    expect(ran.out.split('\n').at(-1)?.trim()).toBe(`${line} --server ${server.url}`)
  })

  it(`is "${line} --server <its address>" after a start in the background on a port of its own`, async () => {
    const { arch3d, serve } = await installation(release)
    server = await serve(`background-${release}`)
    started.url = server.url
    // Port 0: the command looks for no server that is already there, and starts one.
    const ran = await arch3d(['serve', '--background', '--port', '0', '--dir', path.join(root, `background-${release}`)])
    expect(ran.err).toBe(versionLine())
    expect(ran.out.split('\n').at(-1)?.trim()).toBe(`${line} --server ${server.url}`)
  })
})

describe('a start in the background', () => {
  const [todays, earlier] = variableNames('DIR')
  /** The workspace's variable under both names, set to two folders that no row serves: the --dir of a row goes before both. */
  const twoFolders = (): NodeJS.ProcessEnv => ({ [todays]: path.join(root, 'named-first'), [earlier]: path.join(root, 'named-other') })
  const LINE = `Note: ${todays} and ${earlier} are set to different values. ${earlier} is not used: take it out, or set it to the same value.`

  it('says on standard error, once, the line of a variable that is set under both names to different values, and finds the server that it started', async () => {
    const { arch3d, serve } = await installation(false)
    server = await serve('background-two-names')
    started.url = server.url
    // Port 0: the command looks for no server that is already there, and starts one.
    const ran = await arch3d(['serve', '--background', '--port', '0', '--dir', path.join(root, 'background-two-names')], twoFolders())
    expect(ran.err).toBe(`${LINE}\n${versionLine()}`)
    expect(ran.out.split('\n').at(-1)?.trim()).toBe(`Stop it with: ${NAME.npx} stop --server ${server.url}`)
  })

  it('names its log in the system’s temporary folder after the product’s technical word, and the file is there', async () => {
    const { arch3d, serve } = await installation(false)
    server = await serve('background-log')
    started.url = server.url
    const ran = await arch3d(['serve', '--background', '--port', '0', '--dir', path.join(root, 'background-log')])
    const log = /^ {2}Log {8}(.+)$/m.exec(ran.out)?.[1] ?? ''
    expect(path.dirname(log)).toBe(tmpdir())
    expect(path.basename(log).startsWith(`${TECH.temporary.written}-serve-`)).toBe(true)
    expect(existsSync(log)).toBe(true)
  })

  it('`start` says that line once as well, where it starts the app, and goes on to say where the app is running', async () => {
    const { arch3d, serve } = await installation(false)
    server = await serve('start-two-names')
    started.url = server.url
    const ran = await arch3d(['start', '--port', '0', '--no-open', '--dir', path.join(root, 'start-two-names')], twoFolders())
    expect(ran.err).toBe(`${versionLine()}\n${LINE}`)
    expect(ran.out.split('\n')[0]).toBe(`${NAME.display} is running at ${server.url} in the background (process 4242)`)
  })

  it('`start` leaves a note of the app that it started under each name that is written, the same one line in each and no other note, and a second `start` on another port finds that app by it and starts nothing', async () => {
    const { arch3d, serve } = await installation(false)
    const { noteNames } = await import('./found')
    const app = await serve('start-notes')
    server = app
    started.url = app.url
    const workspace = path.join(root, 'start-notes')
    const start = () => arch3d(['start', '--port', '0', '--no-open', '--dir', workspace])
    expect((await start()).out.split('\n')[0]).toBe(`${NAME.display} is running at ${app.url} in the background (process 4242)`)
    const { read, written } = noteNames()
    expect((await readdir(workspace)).filter((name) => read.includes(name)).sort()).toEqual([...written].sort())
    expect(await Promise.all(written.map((name) => readFile(path.join(workspace, name), 'utf8')))).toEqual(written.map(() => `{"url":"${app.url}"}\n`))
    // Typed again, the line starts nothing: where the note were not read, the stand-in would say a second start.
    const again = await start()
    expect(again.out).toContain('no second one was started')
    expect(again.code).toBe(EXIT.refused)
  })
})

describe.each([
  ['the repository', false, 'npx superglass'],
  ['a release', true, './superglass'],
])('main’s sentences that give a line to copy, in %s', (_where, release, name) => {
  it(`name the command "${name}" where \`status\` finds no server`, async () => {
    const { arch3d } = await installation(release)
    const ran = await arch3d(['status'])
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out.split('\n')[1]).toBe(`Start one with: ${name} serve --background   (it returns at once; without --background it runs until interrupted)`)
  })

  it(`name the command "${name}" where a command needs a server and none answers, and where a command is not known`, async () => {
    const { arch3d } = await installation(release)
    expect((await arch3d(['list', '--server', 'http://127.0.0.1:1'])).err).toContain(`Start one with "${name} serve --background", or work on a folder with --dir.`)
    expect((await arch3d(['--nothing'])).err).toContain(`Run "${name} --help" for the commands.`)
  })
})

describe('a picture export where the package that starts Chromium is not there', () => {
  const exported = async (release: boolean): Promise<{ status: number; error: string }> => {
    vi.doMock('playwright-core', () => {
      throw new Error("Cannot find package 'playwright-core'")
    })
    const { serve } = await installation(release)
    server = await serve(`pictures-${release}`)
    await server.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
    const answer = await fetch(`${server.url}/api/diagrams/flow/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'png' }) })
    return { status: answer.status, error: ((await answer.json()) as { error: string }).error }
  }

  it('says in the repository doctor’s own sentence, and that doctor gives the lines', async () => {
    const { status, error } = await exported(false)
    expect(status).toBe(503)
    expect(error).toBe(`This export needs headless Chromium, and the package that starts it is not here. ${addPictures('source', null)}`)
    expect(error).toMatch(/ "superglass doctor" gives the lines that add it\.$/)
  })

  it('loads no package that is not this copy’s own, in doctor and in an export alike, and both say what adds it', async () => {
    let loaded = 0
    vi.doMock('playwright-core', () => {
      loaded += 1
      return { chromium: { executablePath: () => root, launch: () => Promise.reject(new Error('started')) } }
    })
    vi.resetModules()
    const real = await vi.importActual<typeof import('./installed')>('./installed')
    vi.doMock('./installed', () => ({ ...real, mayLoadStarter: () => false }))
    const { arch3d, serve } = await installation(false)
    server = await serve('pictures-of-another')
    await server.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
    const answer = await fetch(`${server.url}/api/diagrams/flow/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'png' }) })
    expect([answer.status, ((await answer.json()) as { error: string }).error]).toEqual([503, `This export needs headless Chromium, and the package that starts it is not here. ${addPictures('source', null)}`])
    const said = await arch3d(['doctor', '--server', 'http://127.0.0.1:1'])
    expect(said.out).toContain(`\nno   ${addPictures('source', process.cwd())}\n`)
    expect(loaded).toBe(0)
  })

  it('says in a release what still exports and where the page says how pictures are had, and no line that needs npm', async () => {
    const { status, error } = await exported(true)
    expect(status).toBe(503)
    expect(error).toBe(`This export needs headless Chromium, and the package that starts it is not here. ${addPictures('release', null)}`)
    expect(error).toContain('SVG, PowerPoint and JSON exports work without it. docs/running.md says under "Pictures" how to get them.')
    expect(error).not.toMatch(/npm|npx/)
  })
})

describe('the launcher (cli/bin.js) where the built command line is not beside it', () => {
  /** The launcher, run in a folder of its own that has a package.json and no dist-server: a release that lost a file, or the repository before its build. */
  const launched = async (release: boolean): Promise<{ folder: string; code: number | null; out: string; err: string }> => {
    const folder = path.join(root, `launcher-${release}`)
    await mkdir(path.join(folder, 'cli'), { recursive: true })
    await copyFile(fileURLToPath(new URL('../bin.js', import.meta.url)), path.join(folder, 'cli', 'bin.js'))
    await writeFile(path.join(folder, 'package.json'), JSON.stringify({ name: NAME.command, type: 'module' }))
    if (release) await writeFile(path.join(folder, RELEASE_FACTS), '{}')
    const ran = spawnSync(process.execPath, [path.join(folder, 'cli', 'bin.js'), 'doctor'], { encoding: 'utf8' })
    return { folder: realpathSync(folder), code: ran.status, out: ran.stdout, err: ran.stderr }
  }

  it('says in the repository what it always said: the line that builds it', async () => {
    const { folder, code, out, err } = await launched(false)
    expect(err).toBe(`${NAME.failure}the command has not been built yet.\nRun "npm run build" in ${folder} (or "npm run build:server" for the command line alone), then try again.\n`)
    expect(out).toBe('')
    expect(code).toBe(EXIT.unavailable)
  })

  it('says in a release that a file of it is missing and to unpack it again, and no line that needs npm', async () => {
    const { code, out, err } = await launched(true)
    expect(err).toBe(`${NAME.failure}a file of this release is missing (dist-server/cli.js). Unpack the release again.\n`)
    expect(out).toBe('')
    expect(code).toBe(EXIT.unavailable)
  })
})
