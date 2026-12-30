import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { variableNames } from '../src/api/variables.mjs'
import { TECH } from '../src/name.mjs'
import { ArchClient } from './client'
import { EXIT } from './errors'
import type { Report } from './host/checks'
import { arch3d, homeOf, testServer } from './host/testing'
import { startAgain, startWords, withDiagrams } from './host/words'

/**
 * `superglass start` against a server that already runs, started in this process. (A unit test cannot start one in
 * the background: that runs the program this process was started as, which under the test runner is not the
 * command line. The whole road is carried out by hand on a build.)
 */

let root: string
/** The workspace folder in the home of the person the tests run as. */
let homeWorkspace: string
/** The roots that a case made for a home of its own. */
const ownRoots: string[] = []
/** A folder a person works in, with two diagrams of today in ./diagrams. */
let project: string
const NOT_OPENED = 'No browser was opened from here.'

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-start-'))
  homeWorkspace = path.join(homeOf(root), TECH.homeFolder.written)
  project = path.join(root, 'project')
  await mkdir(project, { recursive: true })
  for (const name of ['Checkout', 'Factory']) expect((await arch3d(root, ['new', name, '--dir', path.join(project, 'diagrams')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  for (const made of [root, ...ownRoots]) await rm(made, { recursive: true, force: true })
})

/** Runs `body` with a server of the test's own on `dir`, and the environment that makes it the server on the usual address. */
async function serving(dir: string, body: (server: RunningServer, env: NodeJS.ProcessEnv) => Promise<void>, startedBy?: string): Promise<void> {
  const server = await testServer(root, dir, { startedBy })
  try {
    await body(server, { SUPERGLASS_PORT: String(server.port) })
    // Whatever `start` said, the server that was there is the one that still answers: no second one took its place.
    expect((await new ArchClient(server.url).health())?.pid).toBe(process.pid)
  } finally {
    await server.close()
  }
}

describe('start where the app already runs on its workspace', () => {
  it('says so from any folder, names the workspace by its whole path with how many diagrams it holds, and prints no line "ok"', async () => {
    await serving(homeWorkspace, async (server, env) => {
      const elsewhere = path.join(root, 'elsewhere')
      await mkdir(elsewhere, { recursive: true })
      const ran = await arch3d(root, ['start'], { cwd: elsewhere, env })
      const lines = ran.out.split('\n')
      expect(lines.slice(0, 2)).toEqual([`Superglass is already running at ${server.url}`, `  Workspace  ${homeWorkspace} (0 diagrams)`])
      // The tests run with SUPERGLASS_NO_BROWSER, and `start` says what that meant.
      // The app was there before this command: how it is stopped is said here, as a first start says it.
      expect(lines[2]).toBe(startWords.stopIt())
      expect(lines[2]).toBe('  Stop it with: npx superglass stop')
      expect(lines[3]).toBe(`${NOT_OPENED} Open ${server.url} yourself.`)
      // Under them only what is missing: no line "ok", no agent's line while one is installed, and pictures only where they cannot be taken here.
      expect(lines[4]).toBe('')
      expect(lines.filter((line) => line.startsWith('ok'))).toEqual([])
      expect(ran.out).not.toMatch(/Agent:/)
      expect(lines.at(-3)).toMatch(/^Reached from: this computer only\./)
      // Under who can reach it, and an empty line: that an agent drives the app.
      expect(lines.slice(-2)).toEqual(['', startWords.agentNative])
      const json = (await arch3d(root, ['start', '--json'], { cwd: elsewhere, env })).json()
      expect(json).toMatchObject({ url: server.url, workspace: homeWorkspace, started: false, opened: false, report: { running: true, here: true } })
      const pictures = (json.report as Report).checks.filter((check) => check.id === 'pictures' && check.status === 'no').map((check) => `no   ${check.says}`)
      expect(lines.filter((line) => line.includes('Pictures ('))).toEqual(pictures)
      // It exits as its report does: 0 when the app is whole.
      expect(ran.code).toBe(json.report.exit)
      expect(ran.code).not.toBe(EXIT.refused)
    })
  })

  it('takes --dir before SUPERGLASS_DIR, and SUPERGLASS_DIR before the folder in the home', async () => {
    const named = path.join(root, 'named')
    const other = path.join(root, 'other')
    await serving(named, async (server, env) => {
      const already = `Superglass is already running at ${server.url}\n  Workspace  ${named}`
      expect((await arch3d(root, ['start', '--dir', named], { env })).out).toContain(already)
      expect((await arch3d(root, ['start'], { env: { ...env, SUPERGLASS_DIR: named } })).out).toContain(already)
      expect((await arch3d(root, ['start', '--dir', named], { env: { ...env, SUPERGLASS_DIR: other } })).out).toContain(already)
      // The other way round the app on the port shows another folder than the one asked for.
      const refused = await arch3d(root, ['start', '--dir', other], { env: { ...env, SUPERGLASS_DIR: named } })
      expect(refused.code).toBe(EXIT.refused)
      expect((await arch3d(root, ['start'], { env })).code).toBe(EXIT.refused)
    })
  })
})

describe('start where the home holds the workspace folder under the word before today’s', () => {
  /** The folder's two names, today's first: both are the declaration's. */
  const [TODAYS, EARLIER] = TECH.homeFolder.read
  /** How the line of the other folder begins. */
  const OTHER_HOME = 'Your home has another workspace, '

  /** A root of its own, whose home holds these folders, each with so many diagrams: no case meets another's folders. */
  async function rootWith(folders: Record<string, number>): Promise<string> {
    const own = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-homes-'))
    ownRoots.push(own)
    for (const [folder, diagrams] of Object.entries(folders)) {
      const dir = path.join(homeOf(own), folder)
      await mkdir(dir, { recursive: true })
      for (let nth = 1; nth <= diagrams; nth += 1) expect((await arch3d(own, ['new', `Drawing ${nth}`, '--dir', dir])).code).toBe(EXIT.ok)
    }
    return own
  }

  it('start with both home folders opens the new one, says how many diagrams the other holds and gives the line that opens it', async () => {
    const own = await rootWith({ [TODAYS]: 0, [EARLIER]: 2 })
    const [todays, earlier] = [TODAYS, EARLIER].map((folder) => path.join(homeOf(own), folder))
    await serving(todays, async (server, env) => {
      const ran = await arch3d(own, ['start'], { env })
      const lines = ran.out.split('\n')
      expect(lines.slice(0, 3)).toEqual([`Superglass is already running at ${server.url}`, `  Workspace  ${todays} (0 diagrams)`, startWords.stopIt()])
      expect(lines[3]).toBe(startWords.otherHome(2, earlier))
      expect(lines[3]).toBe(`${OTHER_HOME}${earlier}, with 2 diagrams that are not shown here. To run the app on those: npx superglass stop, then npx superglass start --dir ${earlier}`)
      expect(lines[4]).toBe(`${NOT_OPENED} Open ${server.url} yourself.`)
      expect((await arch3d(own, ['start', '--json'], { env })).json()).toMatchObject({ workspace: todays, started: false, otherHome: { folder: earlier, diagrams: 2 } })
      // Nothing is moved or copied: the two diagrams lie where they lay.
      expect(await Promise.all([todays, earlier].map(async (folder) => (await readdir(folder)).filter((file) => file.endsWith('.superglass.json')).length))).toEqual([0, 2])
    })
    // A folder with a space in its path stands in the line as a shell takes it, so that the line runs as it is typed.
    const spaced = path.join(homeOf(own), 'ada lovelace', EARLIER)
    expect(startAgain(spaced)).not.toBe(`npx superglass start --dir ${spaced}`)
    expect(startWords.otherHome(1, spaced)).toBe(`${OTHER_HOME}${spaced}, with 1 diagram that is not shown here. To run the app on it: npx superglass stop, then ${startAgain(spaced)}`)
    // Beside an agent session's server, which "stop" leaves alone, the line starts the other folder on a port of its own.
    await serving(todays, async (_server, env) => {
      expect((await arch3d(own, ['start'], { env })).out.split('\n')).toContain(startWords.otherHome(2, earlier, true))
    }, 'mcp')
    // The app that answers shows the other folder already: nothing is said of it.
    await serving(earlier, async (_server, env) => {
      const ran = await arch3d(own, ['start'], { env })
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.out).not.toContain(OTHER_HOME)
    })
  })

  it('start says no such line where --dir or the variable names the folder, and where the other folder holds no diagram', async () => {
    const own = await rootWith({ [TODAYS]: 0, [EARLIER]: 2 })
    const named = path.join(own, 'named')
    await serving(named, async (_server, env) => {
      for (const ran of [await arch3d(own, ['start', '--dir', named], { env }), await arch3d(own, ['start'], { env: { ...env, SUPERGLASS_DIR: named } })]) {
        expect(ran.out).toContain(`  Workspace  ${named}`)
        expect(ran.out).not.toContain(OTHER_HOME)
      }
      expect((await arch3d(own, ['start', '--dir', named, '--json'], { env })).json()).not.toHaveProperty('otherHome')
    })
    const empty = await rootWith({ [TODAYS]: 0, [EARLIER]: 0 })
    await serving(path.join(homeOf(empty), TODAYS), async (_server, env) => {
      expect((await arch3d(empty, ['start'], { env })).out).not.toContain(OTHER_HOME)
      expect((await arch3d(empty, ['start', '--json'], { env })).json()).not.toHaveProperty('otherHome')
    })
  })

  it('start with the earlier folder alone opens it and makes no folder beside it', async () => {
    const own = await rootWith({ [EARLIER]: 2 })
    const earlier = path.join(homeOf(own), EARLIER)
    await serving(earlier, async (server, env) => {
      const ran = await arch3d(own, ['start'], { env })
      expect(ran.out.split('\n').slice(0, 2)).toEqual([`Superglass is already running at ${server.url}`, `  Workspace  ${earlier} (2 diagrams)`])
      expect(ran.out).not.toContain(OTHER_HOME)
      expect(ran.code).not.toBe(EXIT.refused)
      expect(await readdir(homeOf(own))).toEqual([EARLIER])
    })
  })
})

describe('start’s line "Workspace"', () => {
  it('says how many diagrams the folder holds, in the lines of a first start, and leaves the other lines as they are', () => {
    // A unit test cannot start a server in the background: these are the lines "serve" prints for one.
    const first = ['Superglass is running at http://127.0.0.1:4317 in the background (process 41873)', '  Workspace  /home/ada/superglass-diagrams', '  Log        /tmp/superglass-serve-1795707146830.log', '  Stop it with: npx superglass stop']
    expect(withDiagrams(first.join('\n'), 1).split('\n')).toEqual([first[0], '  Workspace  /home/ada/superglass-diagrams (1 diagram)', first[2], first[3]])
  })

  it('adds no count to lines that name a folder in a sentence', () => {
    const said = startWords.otherFolder('http://127.0.0.1:4317', '/work/diagrams', '/home/ada/superglass-diagrams', startAgain(undefined))
    expect(withDiagrams(said, 2)).toBe(said)
  })
})

describe('start on another port or host while the app on the usual port shows the very workspace asked for', () => {
  it.each([['--port', '0'], ['--port', '5000'], ['--host', '127.0.0.2']])('starts no second server on that folder with %s %s: it names the running app, opens it and exits with 4', async (option, value) => {
    await serving(homeWorkspace, async (server, env) => {
      const ran = await arch3d(root, ['start', option, value], { env })
      expect(ran.code).toBe(EXIT.refused)
      const lines = ran.out.split('\n')
      expect(lines.slice(0, 2).join('\n')).toBe(startWords.sameWorkspace(server.url, homeWorkspace, `${option} ${value}`, 'npx superglass start'))
      expect(lines[0]).toBe(`Superglass is already running at ${server.url} with this workspace, ${homeWorkspace}: that is the app that opens now, and no second one was started (${option} ${value}).`)
      expect(lines[1]).toBe(`To run it that way instead: npx superglass stop, then npx superglass start ${option} ${value}`)
      expect(lines[2]).toBe(`${NOT_OPENED} Open ${server.url} yourself.`)
      expect((await arch3d(root, ['start', option, value, '--json'], { env })).json()).toMatchObject({ url: server.url, workspace: homeWorkspace, started: false })
    })
  })
})

describe('start in a folder that has diagrams of its own in ./diagrams', () => {
  it('says how many and gives the line that opens them, and moves or copies none', async () => {
    await serving(homeWorkspace, async (_server, env) => {
      const ran = await arch3d(root, ['start'], { cwd: project, env })
      expect(ran.out.split('\n')).toContain(startWords.ownDiagrams(2))
      expect((await arch3d(root, ['start', '--json'], { cwd: project, env })).json().ownDiagrams).toBe(2)
      expect((await readdir(path.join(project, 'diagrams'))).filter((file) => file.endsWith('.superglass.json'))).toHaveLength(2)
      expect((await readdir(homeWorkspace)).filter((file) => file.endsWith('.superglass.json'))).toHaveLength(0)
    })
  })

  it('does not say it where ./diagrams is the folder that was asked for', async () => {
    await serving(path.join(project, 'diagrams'), async (server, env) => {
      const ran = await arch3d(root, ['start', '--dir', './diagrams'], { cwd: project, env })
      expect(ran.out).toContain(`Superglass is already running at ${server.url}\n  Workspace  ${path.join(project, 'diagrams')} (2 diagrams)\n`)
      expect(ran.out).not.toContain('of its own')
    })
  })
})

describe('start where the server on the port shows another folder', () => {
  it('names that folder, opens that app, gives the line that runs this workspace in its place, and exits with 4', async () => {
    // The usual case: a plain "superglass serve" in the folder a person works in.
    const theirs = path.join(project, 'diagrams')
    await serving(theirs, async (server, env) => {
      const ran = await arch3d(root, ['start'], { cwd: project, env })
      expect(ran.code).toBe(EXIT.refused)
      const lines = ran.out.split('\n')
      expect(lines[0]).toBe(`Superglass is already running at ${server.url} with the diagrams of ${theirs}: that is the app that opens now.`)
      // The line to copy stands by itself.
      expect(lines[1]).toBe(`To run ${homeWorkspace} instead: npx superglass stop, then npx superglass start`)
      expect(lines[2]).toBe(`${NOT_OPENED} Open ${server.url} yourself.`)
      // What is missing is said of the app that is shown. Its folder stands in the sentence above, so no line counts its diagrams.
      expect(lines.filter((line) => line.startsWith('ok'))).toEqual([])
      expect(ran.out).not.toContain('(2 diagrams)')
      // That app already shows this folder's diagrams.
      expect(ran.out).not.toContain('of its own')
      expect((await arch3d(root, ['start', '--json'], { cwd: project, env })).json()).toMatchObject({ url: server.url, workspace: theirs, app: true, asked: homeWorkspace, started: false, report: { running: true } })
    })
  })

  it('repeats the folder a person named in the line to copy', async () => {
    await serving(homeWorkspace, async (_server, env) => {
      const ran = await arch3d(root, ['start', '--dir', './diagrams'], { cwd: project, env })
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.out.split('\n')[1]).toBe(`To run ${path.join(project, 'diagrams')} instead: npx superglass stop, then npx superglass start --dir ./diagrams`)
    })
  })

  it('gives another line where that server is an agent session’s, which "stop" leaves alone', async () => {
    await serving(path.join(root, 'session'), async (server, env) => {
      const ran = await arch3d(root, ['start'], { env })
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.out.split('\n').slice(0, 2).join('\n')).toBe(startWords.otherFolderOfASession(server.url, path.join(root, 'session'), homeWorkspace, 'npx superglass start'))
      // The line for this folder's own diagrams does not send a person to "stop" either.
      expect((await arch3d(root, ['start'], { cwd: project, env })).out.split('\n')[2]).toBe(startWords.ownDiagrams(2, true))
    }, 'mcp')
  })

  it('leaves the refusal of "serve" as it is', async () => {
    await serving(path.join(root, 'served'), async (_server, env) => {
      const serve = await arch3d(root, ['serve', '--background', '--dir', homeWorkspace], { env })
      expect(serve.code).toBe(EXIT.refused)
      expect(serve.err).toContain('serving another folder')
      expect(serve.err).toContain('--port 0 --background')
    })
  })
})

describe('"serve" where a server of an agent session answers', () => {
  it('holds the folder of its variable against that server’s, under today’s name before the earlier one', async () => {
    const served = path.join(root, 'of-a-session')
    const [todays, earlier] = variableNames('DIR')
    await serving(served, async (_server, env) => {
      /** What "serve" answers with these variables beside the server's port, with what it said on standard error, or its refusal. */
      const answered = async (folders: NodeJS.ProcessEnv): Promise<unknown> => {
        const ran = await arch3d(root, ['serve', '--background', '--json'], { env: { ...env, ...folders } })
        return ran.code === EXIT.ok ? { ...ran.json(), said: ran.err } : ran.err
      }
      // The same folder: the server that is there is the one, nothing is started, and nothing is said of two names.
      expect(await answered({ [earlier]: served })).toMatchObject({ started: false, workspace: served, said: '' })
      expect(await answered({ [todays]: served, [earlier]: path.join(root, 'another') })).toMatchObject({ started: false, workspace: served, said: '' })
    }, 'mcp')
  })
})

describe('a port that is taken by another program', () => {
  it('is named in the server’s refusal as the port that was asked for, also where SUPERGLASS_PORT named it', async () => {
    const other = createServer().listen(0, '127.0.0.1')
    await new Promise((resolve) => other.once('listening', resolve))
    const { port } = other.address() as AddressInfo
    const before = process.env.SUPERGLASS_PORT
    process.env.SUPERGLASS_PORT = String(port)
    try {
      await expect(startServer({ dir: path.join(root, 'taken'), watch: false })).rejects.toThrow(`Port ${port} is already in use on 127.0.0.1.`)
    } finally {
      if (before === undefined) delete process.env.SUPERGLASS_PORT
      else process.env.SUPERGLASS_PORT = before
      await new Promise((resolve) => other.close(resolve))
    }
  })
})

describe('a server that is started with no folder and no port', () => {
  it('takes both from their variables, today’s name before the earlier one', async () => {
    const [todaysFolder, earlierFolder] = variableNames('DIR')
    const [todaysPort, earlierPort] = variableNames('PORT')
    const before = [todaysFolder, earlierFolder, todaysPort, earlierPort].map((name) => [name, process.env[name]] as const)
    const others = [createServer().listen(0, '127.0.0.1'), createServer().listen(0, '127.0.0.1')]
    await Promise.all(others.map((other) => new Promise((resolve) => other.once('listening', resolve))))
    const [takenToday, takenBefore] = others.map((other) => (other.address() as AddressInfo).port)
    /** The folder of a server that is handed none, on a free port: it is asked nothing and closed. */
    const folderServed = async (): Promise<string> => {
      const server = await startServer({ port: 0, watch: false })
      await server.close()
      return server.workspace.dir
    }
    try {
      // The earlier name is set in every start, so that none takes a folder or a port of the machine.
      process.env[earlierFolder] = path.join(root, 'of-before')
      expect(await folderServed()).toBe(path.join(root, 'of-before'))
      process.env[todaysFolder] = path.join(root, 'of-today')
      expect(await folderServed()).toBe(path.join(root, 'of-today'))
      process.env[earlierPort] = String(takenBefore)
      process.env[todaysPort] = String(takenToday)
      await expect(startServer({ watch: false })).rejects.toThrow(`Port ${takenToday} is already in use on 127.0.0.1.`)
    } finally {
      for (const [name, value] of before) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
      await Promise.all(others.map((other) => new Promise((resolve) => other.close(resolve))))
    }
  })
})
