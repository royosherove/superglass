import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../../server'
import { TECH } from '../../src/name.mjs'
import { openInBrowser } from '../browser'
import { runningCommands } from '../commands/running'
import { EXIT } from '../errors'
import { SKILL_TARGETS } from '../skill'
import { settingsFile } from './saidNo'
import { arch3d, homeOf, testServer, wizardOf } from './testing'
import { wizardChoice } from './wizard'
import { offerWords as say } from './words'

/**
 * `start` asks its questions BEFORE it starts the app or opens a browser, and asks nobody where nobody can
 * answer. The wizard, the browser and the command that starts the server are stand-ins that note when they
 * were called: a test cannot start a server in the background, so the stand-in of `serve` hands back a server
 * of the test's own. The agents are stand-ins.
 */

/** What was called, in its order: the wizard, the start of the server, the browser. */
const order: string[] = []
/** What the stand-in of `serve` hands back: the address of the server of the row. */
const served = { url: '' }

vi.mock('./wizard', async (original) => ({ ...(await original<typeof import('./wizard')>()), wizardChoice: vi.fn() }))
vi.mock('../browser', async (original) => ({ ...(await original<typeof import('../browser')>()), openInBrowser: vi.fn() }))
vi.mock('../commands/running', async (original) => {
  const real = await original<typeof import('../commands/running')>()
  const serve = { ...real.runningCommands.find(({ name }) => name === 'serve')!, run: vi.fn() }
  return { ...real, runningCommands: real.runningCommands.map((command) => (command.name === 'serve' ? serve : command)) }
})

let root: string
let made = 0
const servers: RunningServer[] = []
const serve = runningCommands.find(({ name }) => name === 'serve')!

interface Row {
  /** The root of the person's home. */
  own: string
  /** `start` on a workspace where no app answers yet, with the file of stand-in agents that finds Claude Code. */
  start: (more?: string[], options?: { terminal?: boolean; env?: NodeJS.ProcessEnv }) => ReturnType<typeof arch3d>
}

/** A person with an empty home, and an app that the stand-in of `serve` "starts" for them: its server finds Claude Code. */
async function row(): Promise<Row> {
  const base = path.join(root, `row-${made++}`)
  const dir = path.join(base, 'diagrams')
  const server = await testServer(base, dir, { found: ['claude'] })
  servers.push(server)
  served.url = server.url
  const own = path.join(root, `person-${made++}`)
  await mkdir(homeOf(own), { recursive: true })
  // Nothing answers on port 1, where the row asks for the app: this start is the first one.
  return { own, start: (more = [], { terminal = true, env } = {}) => arch3d(own, ['start', '--dir', dir, '--agent-config', path.join(base, 'agents-ready.json'), ...more], { terminal, env }) }
}

const skillOf = (own: string): string => path.join(homeOf(own), SKILL_TARGETS.claude.folder, TECH.skill.written)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'start-before-the-app-'))
})

beforeEach(() => {
  order.length = 0
  vi.mocked(wizardChoice)
    .mockReset()
    .mockImplementation(async (list) => {
      order.push('wizard')
      return wizardOf('y')(list)
    })
  vi.mocked(openInBrowser)
    .mockReset()
    .mockImplementation(() => {
      order.push('browser')
      return true
    })
  vi.mocked(serve.run)
    .mockReset()
    .mockImplementation(async () => {
      order.push('serve')
      return { json: { url: served.url, started: true }, text: `Superglass is running at ${served.url}` }
    })
})

afterAll(async () => {
  for (const server of servers) await server.close()
  await rm(root, { recursive: true, force: true })
})

describe('a first start at a terminal', () => {
  it('asks its questions first: only after the last answer is the server started, and only then is the browser opened; what was chosen is set up before either', async () => {
    const { own, start } = await row()
    let skillThere: boolean | undefined
    vi.mocked(serve.run).mockImplementationOnce(async () => {
      order.push('serve')
      skillThere = existsSync(skillOf(own))
      return { json: { url: served.url, started: true }, text: `Superglass is running at ${served.url}` }
    })
    const ran = await start()
    expect(order).toEqual(['wizard', 'serve', 'browser'])
    expect(skillThere).toBe(true)
    // On the screen too: the question stands above every line of the app.
    expect(ran.all.indexOf('Connect Claude Code to Superglass?')).toBeGreaterThan(-1)
    expect(ran.all.indexOf('Connect Claude Code to Superglass?')).toBeLessThan(ran.all.indexOf('Superglass is running at'))
    expect(ran.all.indexOf('Superglass is running at')).toBeLessThan(ran.all.indexOf('Opening '))
    expect(ran.out.split('\n').slice(-2)).toEqual([expect.stringMatching(/^Installed the Superglass skill for Claude Code in /), 'A new session of Claude Code picks it up.'])
  })

  it('where the person leaves the wizard (Ctrl-C) nothing is written or remembered, no server is started and no browser is opened; start says so and ends with 1', async () => {
    const { own, start } = await row()
    vi.mocked(wizardChoice).mockImplementationOnce(async (list) => {
      order.push('wizard')
      return wizardOf(null)(list)
    })
    const ran = await start()
    expect(order).toEqual(['wizard'])
    expect([ran.code, ran.out]).toEqual([EXIT.failed, say.left])
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it('a no to everything starts the app all the same, writes nothing for an agent and is remembered: the second start asks nothing, and --ask asks again', async () => {
    const { own, start } = await row()
    vi.mocked(wizardChoice).mockImplementationOnce(async (list) => {
      order.push('wizard')
      return wizardOf('n')(list)
    })
    const ran = await start()
    expect(order).toEqual(['wizard', 'serve', 'browser'])
    expect(ran.out.split('\n').at(-1)).toMatch(/^Nothing was set up\. Start does not offer it again\. To be asked again: .* --ask$/)
    expect(await readdir(homeOf(own))).toEqual([path.dirname(TECH.homeSettings.written)])
    expect(existsSync(settingsFile(homeOf(own)))).toBe(true)
    // The app runs by now: a second start opens its page, and asks nothing.
    order.length = 0
    await start()
    expect(order).toEqual(['browser'])
    order.length = 0
    await start(['--ask'])
    expect(order).toEqual(['wizard', 'browser'])
  })

  it('once everything is set up, a second start asks nothing', async () => {
    const { start } = await row()
    await start()
    order.length = 0
    const again = await start()
    expect(order).toEqual(['browser'])
    expect(again.err).not.toContain('Connect ')
  })
})

describe('a start where nobody can answer asks nothing and waits for nothing', () => {
  it.each<[string, string[], { terminal?: boolean; env?: NodeJS.ProcessEnv }]>([
    ['through a pipe', [], { terminal: false }],
    ['in a CI run, at a terminal', [], { env: { CI: 'true' } }],
    ['with --no-connect, at a terminal', ['--no-connect'], {}],
    ['with --set-up none, at a terminal', ['--set-up', 'none'], {}],
    ['with --json, at a terminal', ['--json'], {}],
  ])('%s: no wizard, nothing is written, and the app is started', async (_how, more, options) => {
    const { own, start } = await row()
    const ran = await start(more, options)
    expect(order).toEqual(['serve', 'browser'])
    expect(wizardChoice).not.toHaveBeenCalled()
    expect(ran.all).not.toContain('Connect ')
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it('through a pipe with no option, one line names the command that installs the skill', async () => {
    const { start } = await row()
    expect((await start([], { terminal: false })).out.split('\n').at(-1)).toBe(say.noTerminal('Claude Code', 'claude', false))
  })

  it.each([
    ['all', ['--set-up', 'all']],
    ['the agent', ['--set-up', 'claude']],
    ['its skill alone', ['--set-up', 'claude:skill']],
  ])('--set-up with %s sets it up without a question, through a pipe and at a terminal, before the server is started', async (_what, more) => {
    for (const terminal of [false, true]) {
      const { own, start } = await row()
      let skillThere: boolean | undefined
      vi.mocked(serve.run).mockImplementationOnce(async () => {
        order.push('serve')
        skillThere = existsSync(skillOf(own))
        return { json: { url: served.url, started: true }, text: `Superglass is running at ${served.url}` }
      })
      order.length = 0
      const ran = await start(more, { terminal })
      expect(order).toEqual(['serve', 'browser'])
      expect(skillThere).toBe(true)
      expect(ran.out).toMatch(/^Installed the Superglass skill for Claude Code in /m)
      // No no is kept for what an option leaves out: nobody was asked.
      expect(existsSync(settingsFile(homeOf(own)))).toBe(false)
    }
  })

  it('--set-up says in one line why a thing that it names is not set up, and with --json the object holds what was done for each', async () => {
    const { start } = await row()
    const ran = await start(['--set-up', 'claude,kiro:tools', '--json'], { terminal: false })
    const { setUp, offer, connect } = ran.json()
    expect([offer, connect]).toEqual([undefined, undefined])
    expect(setUp).toEqual([
      // Nothing starts the program of Claude Code in a row: its tools are its own command to copy.
      { agent: 'claude', part: 'tools', did: 'notOffered', said: expect.stringMatching(/^Claude Code tools \(MCP\): not set up, because it is added by its own command: /) },
      { agent: 'kiro', part: 'tools', did: 'notOffered', said: say.notFound('Kiro CLI') },
      { agent: 'claude', part: 'skill', did: 'setUp' },
    ])
    const { start: plain } = await row()
    expect((await plain(['--set-up', 'kiro'], { terminal: false })).out.split('\n').at(-1)).toBe('Kiro CLI was not found on this computer, so nothing was set up for it.')
  })

  it('a word of --set-up that names nothing, and --set-up beside --connect, are refused before anything is started', async () => {
    const { start } = await row()
    for (const more of [['--set-up', 'gemini'], ['--set-up', 'claude:all'], ['--set-up', ''], ['--set-up', 'all', '--connect']]) {
      expect((await start(more)).code).toBe(EXIT.usage)
    }
    expect(order).toEqual([])
  })

  it('--no-connect wins over --set-up, and --connect still installs without a question', async () => {
    const { own, start } = await row()
    await start(['--set-up', 'all', '--no-connect'])
    expect(await readdir(homeOf(own))).toEqual([])
    const connected = await start(['--connect'], { terminal: false })
    expect(connected.out).toMatch(/^Installed the Superglass skill for Claude Code in /m)
    expect(wizardChoice).not.toHaveBeenCalled()
  })
})

describe('a start where the app already runs', () => {
  it('asks before the page of that app is opened, and opens nothing where the person leaves', async () => {
    const base = path.join(root, `row-${made++}`)
    const dir = path.join(base, 'diagrams')
    const server = await testServer(base, dir, { found: ['claude'] })
    servers.push(server)
    const own = path.join(root, `person-${made++}`)
    await mkdir(homeOf(own), { recursive: true })
    const env = { SUPERGLASS_PORT: String(server.port) }
    // `serve` finds the app that runs and starts none: its stand-in says so, as the real one does.
    vi.mocked(serve.run).mockImplementation(async () => ({ json: { url: server.url, started: false }, text: `Superglass is already running at ${server.url}` }))
    vi.mocked(wizardChoice).mockImplementationOnce(async (list) => {
      order.push('wizard')
      return wizardOf(null)(list)
    })
    const left = await arch3d(own, ['start', '--dir', dir], { env, terminal: true })
    expect([order, left.code, left.out]).toEqual([['wizard'], EXIT.failed, say.left])
    order.length = 0
    const ran = await arch3d(own, ['start', '--dir', dir], { env, terminal: true })
    expect(order).toEqual(['wizard', 'browser'])
    expect(ran.all.indexOf('Connect Claude Code to Superglass?')).toBeLessThan(ran.all.indexOf('is already running at'))
  })
})
