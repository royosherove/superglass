import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RunningServer } from '../../server'
import { TECH } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { noteStarted, serverLookedAt, startedApp, startedInHand } from './found'
import { arch3d, homeOf, testServer } from './testing'
import { doctorWords, portAgain, startWords, stopLine } from './words'

/**
 * An app that `start` put on another port than the usual one: every line that says how to stop it names its
 * address, and `stop`, `doctor` and a second `start` find it by the note `start` left in the workspace. (The
 * start itself runs in the background and is typed by hand on a build: see cli/start.test.ts.)
 */

let root: string
let homeWorkspace: string
/** The app of the home's workspace, on a port that is not the usual one (the tests' usual port is 1, where nothing listens). */
let server: RunningServer
let stopIt: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-found-'))
  homeWorkspace = path.join(homeOf(root), TECH.homeFolder.written)
  server = await testServer(root, homeWorkspace)
  stopIt = `npx superglass stop --server ${server.url}`
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

const io = (env: NodeJS.ProcessEnv = { SUPERGLASS_PORT: '1' }): Io => ({ out: () => {}, err: () => {}, outBytes: () => {}, readStdin: async () => '', env, cwd: root, home: homeOf(root) })

/** The exit code of `doctor` pointed at the app by its address: 0 where this checkout is built, 1 where a part is not. */
const doctorSays = async (): Promise<number> => (await arch3d(root, ['doctor', '--server', server.url])).code

describe('the line that stops an app', () => {
  it('is the bare command where "stop" looks at that address by itself', () => {
    expect(stopLine('http://127.0.0.1:4317', {})).toBe('npx superglass stop')
    expect(stopLine('http://127.0.0.1:5000', { SUPERGLASS_PORT: '5000' })).toBe('npx superglass stop')
    expect(stopLine('http://127.0.0.1:5000', { SUPERGLASS_SERVER: 'http://127.0.0.1:5000' })).toBe('npx superglass stop')
  })

  it('names the address of an app on another port, so that it stops that app as it is typed', () => {
    expect(stopLine('http://127.0.0.1:5000', {})).toBe('npx superglass stop --server http://127.0.0.1:5000')
    expect(stopLine('http://127.0.0.1:4317', { SUPERGLASS_PORT: '5000' })).toBe('npx superglass stop --server http://127.0.0.1:4317')
    expect(startWords.stopIt(stopLine('http://127.0.0.1:5000', {}))).toBe('  Stop it with: npx superglass stop --server http://127.0.0.1:5000')
  })

  it('is the line "status" prints of an app it was pointed at on another port', async () => {
    const ran = await arch3d(root, ['status', '--server', server.url])
    expect(ran.out.split('\n')).toContain(`  Stop it with: ${stopIt}`)
  })
})

describe('an app that "start" put on another port, before anything was noted', () => {
  it('is not found: a command that is given no address looks at the usual one', async () => {
    expect(await startedApp(homeWorkspace)).toBeNull()
    expect((await serverLookedAt({}, io())).url).toBe('http://127.0.0.1:1')
    expect((await arch3d(root, ['doctor'])).code).toBe(EXIT.unavailable)
  })
})

describe('an app that "start" put on another port and noted', () => {
  beforeAll(() => noteStarted(homeWorkspace, server.url))

  it('is the server "stop" and "doctor" look at when they are given no address', async () => {
    expect((await startedApp(homeWorkspace))?.client.url).toBe(server.url)
    expect((await serverLookedAt({}, io())).url).toBe(server.url)
    const ran = await arch3d(root, ['doctor'])
    expect(ran.out.split('\n')).toContain(`ok   ${doctorWords.answers(server.url)}`)
    expect(ran.code).toBe(await doctorSays())
  })

  it('gives way to an address that was named', async () => {
    expect((await serverLookedAt({ server: 'http://127.0.0.1:1' }, io())).url).toBe('http://127.0.0.1:1')
    expect((await serverLookedAt({}, io({ SUPERGLASS_SERVER: 'http://127.0.0.1:1' }))).url).toBe('http://127.0.0.1:1')
  })

  it('is not taken for the app of another folder', async () => {
    const other = path.join(root, 'other')
    await mkdir(other, { recursive: true })
    noteStarted(other, server.url)
    expect(await startedApp(other)).toBeNull()
    expect((await serverLookedAt({ dir: other }, io())).url).toBe('http://127.0.0.1:1')
  })

  it('is not looked for by a note that names no address', async () => {
    const broken = path.join(root, 'broken')
    await mkdir(broken, { recursive: true })
    await writeFile(path.join(broken, '.arch3d-started.json'), '{ "url": 5000 }')
    expect(await startedApp(broken)).toBeNull()
  })

  it('is the app a second "start" shows: it says where it runs and how to stop it there, and starts nothing', async () => {
    const ran = await arch3d(root, ['start'])
    const lines = ran.out.split('\n')
    expect(lines.slice(0, 2).join('\n')).toBe(startWords.startedEarlier(server.url, homeWorkspace))
    expect(lines[2]).toBe(`  Stop it with: ${stopIt}`)
    expect(lines).toContain(`ok   ${doctorWords.answers(server.url)}`)
    expect(ran.code).toBe(await doctorSays())
    expect((await arch3d(root, ['start', '--json'])).json()).toMatchObject({ url: server.url, started: false })
  })

  it('keeps a "start" on yet another port from starting a second server on the folder, and its line stops the app that runs', async () => {
    const ran = await arch3d(root, ['start', '--port', '0'])
    expect(ran.out.split('\n').slice(0, 2).join('\n')).toBe(startWords.sameWorkspace(server.url, homeWorkspace, '--port 0', 'npx superglass start', stopIt))
    expect(ran.out).toContain(`To run it that way instead: ${stopIt}, then npx superglass start --port 0`)
    expect(ran.code).toBe(EXIT.refused)
  })

  it('is stopped by the line "start" gives where it shows another folder than the one asked for', async () => {
    const mine = path.join(root, 'mine')
    const ran = await arch3d(root, ['start', '--dir', mine, '--port', String(server.port)])
    expect(ran.out).toContain(`To run ${mine} instead: ${stopIt}, then npx superglass start --dir ${mine} --port ${server.port}\n`)
    expect(ran.code).toBe(EXIT.refused)
  })

  it('has its address in the lines of "doctor" that say how to stop it', () => {
    expect(doctorWords.notWritable(stopIt)).toContain(`To use a folder of yours: ${stopIt}, then npx superglass start --dir <folder>`)
    expect(doctorWords.reachedNetwork(stopIt)).toContain(`run it for this computer only: ${stopIt}, then npx superglass start`)
  })
})

describe('the one resolver: a command that is given no address finds the app "start" noted', () => {
  let project: string
  /** A second app, of ./diagrams in a folder of its own, on yet another port. */
  let own: RunningServer

  beforeAll(async () => {
    project = path.join(root, 'project')
    own = await testServer(root, path.join(project, 'diagrams'))
    noteStarted(path.join(project, 'diagrams'), own.url)
    await arch3d(root, ['new', 'Of the home', '--server', server.url])
    await arch3d(root, ['new', 'Of the project', '--server', own.url])
  })

  afterAll(() => own.close())

  it('"status" says where it answers and how it is stopped there, and gives no line that starts a second server', async () => {
    const ran = await arch3d(root, ['status'])
    expect(ran.out.split('\n')[0]).toContain(`Superglass is running at ${server.url}`)
    expect(ran.out.split('\n')).toContain(`  Stop it with: ${stopIt}`)
    expect(ran.out).not.toContain('serve --background')
    expect(ran.code).toBe(0)
  })

  it('"list" lists its diagrams and "open" prints a diagram\'s address on it, with no word of a folder', async () => {
    const listed = await arch3d(root, ['list', '--json'])
    expect(listed.json()).toMatchObject({ server: server.url, diagrams: [{ id: 'of-the-home' }] })
    expect(listed.err).toBe('')
    expect((await arch3d(root, ['open', 'of-the-home', '--print'])).out).toBe(`${server.url}/?doc=of-the-home`)
  })

  it('finds the app of ./diagrams of the folder it is typed in before the home\'s: two apps, each folder its own', async () => {
    expect((await startedInHand({}, { ...io(), cwd: project }))?.client.url).toBe(own.url)
    expect((await startedInHand({}, io()))?.client.url).toBe(server.url)
    expect((await arch3d(root, ['list', '--json'], { cwd: project })).json()).toMatchObject({ server: own.url, diagrams: [{ id: 'of-the-project' }] })
    expect((await arch3d(root, ['status', '--json'], { cwd: project })).json()).toMatchObject({ running: true, url: own.url })
  })

  it('gives "open" the address of a file, or of a diagram of --dir, on the app that shows its folder: never the line that starts a second server', async () => {
    const address = `${own.url}/?doc=of-the-project`
    expect((await arch3d(root, ['open', './diagrams/of-the-project.superglass.json', '--print'], { cwd: project })).out).toBe(address)
    expect((await arch3d(root, ['open', 'of-the-project', '--print', '--dir', './diagrams'], { cwd: project })).out).toBe(address)
  })

  it('gives way to an app that answers on the usual port (SUPERGLASS_PORT) and to an address that was named', async () => {
    expect((await arch3d(root, ['list', '--json'], { env: { SUPERGLASS_PORT: String(own.port) } })).json()).toMatchObject({ server: own.url })
    expect((await arch3d(root, ['list', '--json', '--server', own.url])).json()).toMatchObject({ server: own.url })
    expect((await arch3d(root, ['status', '--json'], { cwd: project, env: { SUPERGLASS_SERVER: server.url } })).json()).toMatchObject({ url: server.url })
  })

  it('is harmed by no stale note: the commands say what they say where there is none', async () => {
    const bare = path.join(root, 'bare')
    const stale = path.join(bare, 'diagrams')
    await mkdir(stale, { recursive: true })
    noteStarted(stale, 'http://127.0.0.1:1')
    const listed = await arch3d(bare, ['list'], { cwd: bare })
    expect(listed.out).toContain(`No diagrams yet in ${stale}.`)
    expect(listed.err).toContain('Note: no Superglass server is running')
    const status = await arch3d(bare, ['status'], { cwd: bare })
    expect(status.out.split('\n')[0]).toBe('No Superglass server is answering at http://127.0.0.1:1.')
    expect(status.code).toBe(EXIT.unavailable)
  })

  it('has its port in the line "start" gives of a folder with diagrams of its own: typed as printed, the app comes back where it stood', async () => {
    const ran = await arch3d(root, ['start'], { cwd: path.join(root, 'bare') })
    await writeFile(path.join(root, 'bare', 'diagrams', 'one.superglass.json'), '{}')
    const again = await arch3d(root, ['start'], { cwd: path.join(root, 'bare') })
    expect(ran.out).not.toContain('of its own')
    expect(again.out.split('\n')).toContain(startWords.ownDiagrams(1, false, stopIt, ` --port ${server.port}`))
  })
})

describe('the line that starts an app again where it stood', () => {
  const stop = 'npx superglass stop --server http://127.0.0.1:5000'

  it('is the bare command of an app on the port "start" takes by itself', () => {
    expect(portAgain('http://127.0.0.1:4317', {})).toBe('')
    expect(portAgain('http://127.0.0.1:5000', { SUPERGLASS_PORT: '5000' })).toBe('')
    expect(startWords.ownDiagrams(2, false, 'npx superglass stop', portAgain('http://127.0.0.1:4317', {}))).toBe(startWords.ownDiagrams(2))
  })

  it('names the port of an app on another one, in every sentence that says "stop, then start"', () => {
    const port = portAgain('http://127.0.0.1:5000', {})
    expect(port).toBe(' --port 5000')
    expect(portAgain('http://127.0.0.1:5000', { SUPERGLASS_SERVER: 'http://127.0.0.1:5000' })).toBe(port)
    expect(startWords.ownDiagrams(2, false, stop, port)).toBe(
      `This folder has 2 diagrams of its own in ./diagrams. To run the app on those: ${stop}, then npx superglass start --dir ./diagrams --port 5000. Then a diagram is shown by: npx superglass open <diagram>`,
    )
    expect(doctorWords.notWritable(stop, port)).toContain(`To use a folder of yours: ${stop}, then npx superglass start --dir <folder> --port 5000`)
    expect(doctorWords.reachedNetwork(stop, port).endsWith(`run it for this computer only: ${stop}, then npx superglass start --port 5000`)).toBe(true)
  })
})

describe('the note is said where a person looks', () => {
  it.each(['start', 'stop', 'status', 'open', 'list'])('the help of "%s" names the note and that the app "start" started is found by it', async (command) => {
    const help = (await arch3d(root, [command, '--help'])).out
    expect(help).toContain('.arch3d-started.json')
    expect(help).toMatch(command === 'start' ? /Every time it starts a server, "start" notes the address/ : /else the app "start" started for this folder/)
  })

  it.each(['stop', 'status'])('the help of "%s" says where it looks, in order', async (command) => {
    expect((await arch3d(root, [command, '--help'])).out).toContain('(at --server, else SUPERGLASS_SERVER, else the usual address, else\nwhere "superglass start" noted the app of this folder: see --server below)')
  })

  it('the page "What is kept where" has its row', () => {
    const page = readFileSync(new URL('../../docs/running.md', import.meta.url), 'utf8')
    expect(page).toContain('| `W/.arch3d-started.json` | 32 bytes: the address of the app `start` last started for this folder')
  })
})

describe('a folder that "start" made', () => {
  it('is said to be new and empty, so that a mistyped --dir is seen', () => {
    expect(startWords.madeWorkspace).toBe('  That workspace folder did not exist: it was made now, and it is empty.')
  })
})
