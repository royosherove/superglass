import { mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { request } from 'node:http'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { manifestOf, packageVersion } from '../cli/paths'
import { FIRST_MS } from '../cli/update/daily'
import { byPress, OPEN_SESSION } from '../cli/update/byPress'
import { globalCopyIn, nodeIn, npmIn } from '../cli/update/madeUp'
import { stoppingSaid } from '../cli/update/installSaid'
import { appIn, laidAt, layAs, npmError, standInNpm } from '../cli/update/npmStandIn'
import type { Npm } from '../cli/update/npmStandIn'
import { planOf } from '../cli/update/plan'
import type { Plan } from '../cli/update/plan'
import type { Ended, ProgramRun } from '../cli/update/programRun'
import { AGENT_LABEL } from '../src/api/agentLabel.mjs'
import { NPM_PACKAGE, TECH } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer, ServerOptions } from './app'
import { handOverWords, STOP_SIGNALS } from './handOver'
import { follow } from './testing/follow'
import { standIn } from './testing/successorStandIn'
import type { StandIn } from './testing/successorStandIn'
import { gateWords } from './updateGate'
import { ANSWER_LEAVES_WITHIN_MS, PRESS_MOST_BYTES, pressWords } from './updatePress'
import type { PressSaid } from './updatePress'
import { ASKS_EVERY_S } from './updatingPage'

/**
 * A press of Update and restart, on made-up copies of the app with a stand-in for npm and one for the successor:
 * no row starts npm, asks a network or starts a server of its own but in this process.
 */

const EARLIER = '1.0.0'
/** Newer than whatever version the sources are of. */
const LATEST = '9999.0.0'
const LINE = `npm install -g ${NPM_PACKAGE}@${LATEST}`

let folder: string
const open: Array<{ close: () => Promise<unknown> }> = []
beforeAll(async () => {
  folder = realpathSync(await mkdtemp(path.join(tmpdir(), 'update-press-')))
})
afterEach(async () => {
  for (const one of open.splice(0)) await one.close()
  vi.restoreAllMocks()
})
afterAll(() => rm(folder, { recursive: true, force: true }))

interface Pressed {
  running: RunningServer
  npm: Npm
  /** The folder in which a newer version is tried. */
  updates: string
  /** What the registry says is the latest is learnt now. */
  learns: () => Promise<void>
  version: () => unknown
}

let made = 0
/** A server in the background of a made-up global copy. `turned` changes the plan that is made for it. */
async function server({ npm = standInNpm(), next, turned = (plan) => plan, options = {} }: { npm?: Npm; next?: StandIn; turned?: (plan: Plan) => Plan; options?: Partial<ServerOptions> } = {}): Promise<Pressed> {
  const place = path.join(folder, String((made += 1)))
  const [home, dir] = [path.join(place, 'home'), path.join(place, 'diagrams')]
  for (const one of [home, dir]) mkdirSync(one, { recursive: true })
  const root = globalCopyIn(path.join(place, 'prefix'), false)
  appIn(root, EARLIER)
  const node = nodeIn(path.join(place, 'node'))
  npmIn(path.join(place, 'node', 'lib', 'node_modules'))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const version = (): unknown => manifestOf(root)?.version
  let [at, wake] = [0, (): void => undefined]
  const running = await startServer({
    dir,
    port: 0,
    agents: false,
    startedAs: { program: '/opt/node', options: [], words: ['/opt/superglass/cli/bin.js', 'serve'], cwd: '/opt', env: {} },
    filesVersion: () => version() as string,
    successor: { start: next?.start ?? standIn((_side, gone) => gone()).start },
    updateCheck: { registry: 'registry.example', installed: 'global', ask: async () => ({ state: 'known', version: LATEST }), now: () => at, wait: (_ms, heard) => ((wake = heard), () => undefined) },
    updatePress: {
      ...byPress({ installer: npm.run, env: { HOME: home }, home, registry: undefined })!,
      plan: async (latest) => turned(await planOf({ copy: { version: EARLIER, root, skill: path.join(root, 'skills') }, latest, registry: 'https://registry.example', node, windows: false, uncommitted: undefined, asRoot: false, home, app: { url: '', health: async () => null, mine: () => false } })),
    },
    ...options,
  })
  open.push(running)
  const learns = async (): Promise<void> => {
    at += FIRST_MS
    wake()
    await expect.poll(async () => (await said(running)).state).toBe('newer')
  }
  return { running, npm, updates: path.join(home, path.dirname(TECH.homeSettings.written), 'update'), learns, version }
}

type Said = { state: string; press?: PressSaid }
const said = async (running: RunningServer, headers: Record<string, string> = {}): Promise<Said> => (await fetch(`${running.url}/api/update`, { headers })).json() as Promise<Said>

/** What a browser writes on a press in the page of the server itself. */
const ownPage = ({ url }: RunningServer): Record<string, string> => ({ Origin: url, 'Sec-Fetch-Site': 'same-origin' })

async function press(running: RunningServer, body: unknown = { version: LATEST }, headers: Record<string, string> = ownPage(running)): Promise<{ status: number; body: any }> {
  const answer = await fetch(`${running.url}/api/update`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })
  return { status: answer.status, body: await answer.json() }
}

/** An end of a run of npm that a row brings about. */
function held<T>(): { until: Promise<T>; ends: (how: T) => void } {
  let ends = (_how: T): void => undefined
  return { until: new Promise<T>((resolve) => (ends = resolve)), ends: (how) => ends(how) }
}

/** A successor of the version that a press lays, which stands on the workspace of the server before it. */
const goodOne = (dir: () => string): StandIn =>
  standIn(async (side) => {
    const port = await side.port(LATEST)
    open.push(await startServer({ dir: dir(), port, portWithin: 2000, agents: false, filesVersion: () => LATEST }))
    side.listening()
  })

describe('who can press', () => {
  it('the page of this server alone: a program, a page of another port and one of another site are refused, and nothing is installed', async () => {
    const { running, npm, learns } = await server()
    await learns()
    const askers: Array<[Record<string, string>, unknown]> = [
      [{}, pressWords.needs['needs-the-app']],
      [{ 'Sec-Fetch-Site': 'same-origin' }, pressWords.needs['needs-the-app']],
      [{ Origin: 'http://127.0.0.1:1' }, pressWords.needs['needs-the-app']],
      [{ Origin: running.url, 'Sec-Fetch-Site': 'same-site' }, pressWords.needs['needs-the-app']],
      [{ Origin: 'https://example.com' }, expect.stringContaining('are not allowed')],
      [{ Origin: 'null' }, expect.stringContaining('are not allowed')],
    ]
    for (const [headers, error] of askers) expect(await press(running, undefined, headers)).toEqual({ status: 403, body: { error } })
    expect([npm.got.length, (await said(running)).press]).toEqual([0, { state: 'ready' }])
  })

  it('where the server is hosted for others, nobody', async () => {
    vi.stubEnv('SUPERGLASS_HOSTED', '1')
    try {
      const { running, npm, learns } = await server()
      await learns()
      expect((await press(running)).status).toBe(403)
      expect(npm.got).toEqual([])
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('is answered for the version that the server knows as the latest and for no other, and for nothing before it knows one', async () => {
    const { running, npm, learns } = await server()
    expect(await press(running)).toEqual({ status: 409, body: { error: pressWords.notLatest } })
    await learns()
    for (const version of [packageVersion(), `${LATEST} --global`, 'latest', '']) expect(await press(running, { version })).toEqual({ status: 409, body: { error: pressWords.notLatest } })
    for (const body of [{}, [], { version: 4 }, { version: [LATEST] }, 'null', '']) expect(await press(running, body)).toEqual({ status: 400, body: { error: pressWords.body } })
    expect((await press(running, { version: 'a'.repeat(PRESS_MOST_BYTES) })).status).toBe(413)
    expect(npm.got).toEqual([])
  })

  it('is asked by GET and POST alone', async () => {
    const { running } = await server()
    const answer = await fetch(`${running.url}/api/update`, { method: 'PUT', headers: ownPage(running), body: '{}' })
    expect([answer.status, answer.headers.get('allow')]).toEqual([405, 'GET, POST'])
  })
})

describe('what is said before a press', () => {
  it('is ready where the copy can be installed; a page of another port is told nothing of it', async () => {
    const { running, npm, learns } = await server()
    expect(await said(running)).not.toHaveProperty('press')
    await learns()
    expect((await said(running)).press).toEqual({ state: 'ready' })
    expect((await said(running, { Origin: 'http://127.0.0.1:1' })).press).toBeUndefined()
    expect([npm.got, npm.proofs]).toEqual([[], []])
  })

  it.each<[what: string, turned: Partial<Plan>, press: PressSaid]>([
    ['a copy that npx fetched: the line alone', { because: 'not-global' }, { state: 'refused', says: null, line: LINE }],
    ['a folder that may not be written', { because: 'not-writable', cannotWrite: '/opt/lib' }, { state: 'refused', says: 'You may not write /opt/lib.', line: LINE }],
    ['a member of a workspace: the line of the tool that keeps it', { because: 'workspace', workspace: { root: '/srv/all', has: 'a file', line: 'pnpm add it' } as unknown as Plan['workspace'] }, { state: 'refused', says: expect.stringContaining('/srv/all'), line: 'pnpm add it' }],
    ['a project of another tool: no line', { because: 'other-tool' }, { state: 'refused', says: expect.stringContaining('Another tool than npm'), line: null }],
  ])('is why there is none, and the line to type: %s', async (_what, turned, expected) => {
    const { running, npm, learns } = await server({ turned: (plan) => ({ ...plan, does: 'line', ...turned }) })
    await learns()
    expect((await said(running)).press).toEqual(expected)
    expect((await press(running)).status).toBe(409)
    expect(npm.got).toEqual([])
  })

  it('is how the server was started, where it could not start again', async () => {
    const { running, npm, learns } = await server({ options: { startedAs: undefined } })
    await learns()
    expect((await said(running)).press).toEqual({ state: 'refused', says: handOverWords.byHand, line: LINE })
    expect(await press(running)).toEqual({ status: 409, body: { error: handOverWords.byHand } })
    expect(npm.got).toEqual([])
  })

  it('is nothing on a server that was handed nothing that installs, and a press there installs nothing', async () => {
    const { running, learns } = await server({ options: { updatePress: undefined } })
    await learns()
    expect(await said(running)).not.toHaveProperty('press')
    expect((await press(running)).status).toBe(409)
  })
})

describe('a press', () => {
  it('is answered before anything is installed; then every step goes out to the pages, and the later version answers at the same address', async () => {
    let dir = ''
    const next = goodOne(() => dir)
    const first = held<undefined>()
    const npm = standInNpm()
    const { running, learns, version, updates } = await server({ next, npm: { ...npm, run: async (run) => (npm.got.length === 0 && npm.proofs.length === 0 ? await first.until : undefined, npm.run(run)) } })
    dir = running.workspace.dir
    await learns()
    const page = await follow(running.url, null)
    const other = await fetch(`${running.url}/api/events`, { headers: { Origin: 'http://127.0.0.1:1' } })
    const heard = new Response(other.body).text()

    expect(await press(running)).toEqual({ status: 202, body: { state: 'running', version: LATEST, step: 'waiting' } })
    await expect.poll(() => running.gate.refused()).toBe(gateWords.held)
    expect([npm.got.length, version()]).toEqual([0, EARLIER])
    // A page that comes in the middle of it is told where it is.
    const late = await follow(running.url, null)
    expect((await late.next()).data).toMatchObject({ state: 'running' })
    late.close()
    expect(await press(running)).toEqual({ status: 409, body: { error: handOverWords.underWay } })

    first.ends(undefined)
    const steps: string[] = []
    while (steps.at(-1) !== 'restarting') {
      const { event, data } = await page.next()
      expect([event, data.state, data.version]).toEqual(['update', 'running', LATEST])
      steps.push(data.step)
    }
    expect([...new Set(steps)]).toEqual(['waiting', 'fetching', 'proving', 'installing', 'checking', 'skill', 'restarting'])
    await running.closed
    expect([version(), npm.got.length, next.words.length, readdirSync(updates)]).toEqual([LATEST, 2, 1, []])
    expect(((await (await fetch(`${running.url}/api/health`)).json()) as { version: string }).version).toBe(LATEST)
    expect(await heard).not.toContain('event: update')
  })

  it('that fails leaves the server as it was: what happened stays readable, and a press may try again', async () => {
    const { running, learns, version } = await server({ npm: standInNpm({ first: () => npmError('E404') }) })
    await learns()
    expect((await press(running)).status).toBe(202)
    await expect.poll(async () => (await said(running)).press?.state).toBe('failed')
    expect((await said(running)).press).toEqual({ state: 'failed', version: LATEST, says: expect.stringMatching(/Nothing was changed: Superglass 1\.0\.0 is as it was\.$/), line: null, again: true })
    expect([running.gate.refused(), version()]).toEqual([null, EARLIER])
    expect((await press(running)).status).toBe(202)
    await expect.poll(version).toBe(LATEST)
    await expect.poll(async () => (await said(running)).press?.state).toBe('failed')
  })

  it('that may have broken the copy says the line that repairs it, and offers no other press', async () => {
    const { running, learns } = await server({ npm: standInNpm({ second: (run) => (appIn(path.join(run.args[run.args.indexOf('--prefix') + 1], 'lib', 'node_modules', ...NPM_PACKAGE.split('/')), LATEST, { loads: false }), npmError('EIO')) }) })
    await learns()
    await press(running)
    await expect.poll(async () => (await said(running)).press?.state).toBe('failed')
    expect((await said(running)).press).toMatchObject({ says: expect.stringContaining('may be broken'), line: expect.stringMatching(new RegExp(`npm-cli\\.js install .${NPM_PACKAGE}@${LATEST}. --global`)), again: false })
  })

  it('whose restart is put off says so, and the next press restarts and installs nothing', async () => {
    const { running, npm, learns } = await server()
    await learns()
    await press(running)
    await expect.poll(async () => (await said(running)).press?.state).toBe('failed')
    const stays = { state: 'failed', version: LATEST, says: `${pressWords.installed(LATEST, packageVersion())} ${handOverWords.notReady(LATEST)} To go back to ${EARLIER}, run:`, line: `npm install -g ${NPM_PACKAGE}@${EARLIER}`, again: true }
    expect((await said(running)).press).toEqual(stays)
    const runs = npm.got.length
    expect(await press(running)).toEqual({ status: 202, body: { state: 'running', version: LATEST, step: 'restarting' } })
    await expect.poll(async () => (await said(running)).press).toEqual(stays)
    expect(npm.got).toHaveLength(runs)
  })

  it('whose restart would cut work off says what it is, and no way back: the next press restarts', async () => {
    const { running, learns } = await server({ npm: standInNpm({ second: (run) => {
      layAs(run)
      running.gate.begin('export')
      return { by: 'itself', code: 0, out: '', tail: '' }
    } }) })
    await learns()
    await press(running)
    await expect.poll(async () => (await said(running)).press?.state).toBe('failed')
    expect((await said(running)).press).toEqual({ state: 'failed', version: LATEST, says: `${pressWords.installed(LATEST, packageVersion())} ${gateWords.underWay('export')}`, line: null, again: true })
  })

  it('waits for no work that is under way: it is refused with what it is', async () => {
    const { running, npm, learns } = await server()
    await learns()
    const over = running.gate.begin('export')
    expect(await press(running)).toEqual({ status: 409, body: { error: gateWords.underWay('export') } })
    over()
    await fetch(`${running.url}/api/diagrams`, { headers: { 'X-Superglass-Client': AGENT_LABEL } })
    expect(await press(running)).toEqual({ status: 409, body: { error: gateWords.agentAsked } })
    expect([npm.got.length, (await said(running)).press]).toEqual([0, { state: 'ready' }])
  })

  it('tells what an open session of an agent needs, where one used this server', async () => {
    let at = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => at)
    const { running, learns } = await server()
    await learns()
    await fetch(`${running.url}/api/diagrams`, { headers: { 'X-Superglass-Client': AGENT_LABEL } })
    at += 60_000
    const page = await follow(running.url, null)
    expect((await press(running)).status).toBe(202)
    let data: { step?: string; then?: string[] } = {}
    while (data.step !== 'restarting') ({ data } = await page.next())
    expect(data.then).toEqual([OPEN_SESSION])
  })

  it('is ended with the server: what npm does is called off, and the server is closed only once the installer has put its stage away', async () => {
    const begun = held<AbortSignal | undefined>()
    const { running, learns, updates, version } = await server({
      npm: standInNpm({
        first: (run) =>
          new Promise((resolve) => {
            run.gone?.addEventListener('abort', () => resolve({ by: 'called-off', code: null, out: '', tail: '' }))
            begun.ends(run.gone)
          }),
      }),
    })
    await learns()
    await press(running)
    const gone = await begun.until
    expect([gone?.aborted, readdirSync(updates).length]).toEqual([false, 2])
    await running.close()
    expect([gone?.aborted, readdirSync(updates), version()]).toEqual([true, [], EARLIER])
  })

  it('answers whoever opens the app meanwhile that it is being updated, and no longer once it has ended', async () => {
    const [fetching, fetched, laying, laid] = [held<void>(), held<void>(), held<void>(), held<void>()]
    const appDir = path.join(folder, 'a page')
    mkdirSync(appDir)
    writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>The app</title>')
    const { running, learns } = await server({
      options: { appDir },
      npm: standInNpm({
        first: async (run) => {
          fetching.ends()
          await fetched.until
          layAs(run)
          return { by: 'itself', code: 0, out: '', tail: '' }
        },
        second: async () => {
          laying.ends()
          await laid.until
          return npmError('EIO')
        },
      }),
    })
    const waits = async (): Promise<string | null> => (await fetch(running.url)).headers.get('retry-after')
    await learns()
    await press(running)
    await fetching.until
    // Nothing of the copy is touched yet: the app opens.
    expect(await waits()).toBeNull()
    fetched.ends()
    await laying.until
    // Its page may stand already while the files that it asks for do not.
    expect(await waits()).toBe(String(ASKS_EVERY_S))
    laid.ends()
    await expect.poll(waits).toBeNull()
  })

  /** A server that is stopped while npm lays the copy: npm ends as `how` says once it was asked to. */
  async function stoppedWhileItLays(how: (run: ProgramRun) => Ended): Promise<{ log: string[]; version: () => unknown }> {
    const [begun, asked] = [held<void>(), held<void>()]
    const { running, learns, version } = await server({
      npm: standInNpm({
        second: async (run) => {
          begun.ends()
          await asked.until
          return how(run)
        },
      }),
    })
    const log = vi.mocked(console.error)
    await learns()
    await press(running)
    await begun.until
    const closed = running.close()
    for (const signal of STOP_SIGNALS) process.emit(signal)
    asked.ends()
    await closed
    for (const signal of STOP_SIGNALS) process.emit(signal)
    return { log: log.mock.calls.map(([line]) => String(line)), version }
  }
  const CALLED_OFF: Ended = { by: 'called-off', code: null, out: '', tail: '' }

  it('that is stopped while npm lays the copy says what is going on, at the first signal and at each one after it, and ends its log with how the copy stands', async () => {
    const heard = STOP_SIGNALS.map((signal) => process.listenerCount(signal))
    const { log, version } = await stoppedWhileItLays(() => CALLED_OFF)
    expect(log).toEqual([
      stoppingSaid('installing', false),
      ...STOP_SIGNALS.map(() => stoppingSaid('installing', true)),
      `It was stopped. Nothing was changed: Superglass ${EARLIER} is as it was.`,
    ])
    expect(version()).toBe(EARLIER)
    expect(STOP_SIGNALS.map((signal) => process.listenerCount(signal))).toEqual(heard)
  })

  it('that is stopped with the copy in pieces ends its log with the line that repairs it', async () => {
    const { log } = await stoppedWhileItLays((run) => {
      rmSync(path.join(laidAt(run), 'dist'), { recursive: true })
      return CALLED_OFF
    })
    expect(log.at(-1)).toMatch(new RegExp(`^It was stopped\\. The copy in .* may be broken\\. To repair it, run: .*npm-cli\\.js install .${NPM_PACKAGE}@${LATEST}. --global`))
  })

  it('that is stopped when npm was all but done ends its log with the version that is installed', async () => {
    const { log, version } = await stoppedWhileItLays((run) => {
      layAs(run)
      return { ...CALLED_OFF, code: 0 }
    })
    expect([log.at(-1), version()]).toEqual([pressWords.laid(LATEST), LATEST])
  })

  it('that failed is in the log too, in one line', async () => {
    const { running, learns } = await server({ npm: standInNpm({ first: () => npmError('E404') }) })
    await learns()
    await press(running)
    await expect.poll(async () => (await said(running)).press?.state).toBe('failed')
    expect(vi.mocked(console.error).mock.calls).toEqual([[((await said(running)).press as { says: string }).says]])
  })

  it('whose answer cannot leave begins nothing: after its time it says so, and the next press begins', async () => {
    const { running, npm, learns, version } = await server()
    await learns()
    const real = globalThis.setTimeout
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void, ms?: number, ...more: unknown[]) => real(run, ms === ANSWER_LEAVES_WITHIN_MS ? 1 : ms, ...more)) as typeof setTimeout)
    // One connection with a stream of events that stays open: the answer to what is asked behind it waits.
    const { port } = new URL(running.url)
    const line = connect(Number(port), '127.0.0.1')
    line.on('error', () => undefined).resume()
    const body = JSON.stringify({ version: LATEST })
    line.write(`GET /api/events HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\nPOST /api/update HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: ${running.url}\r\nSec-Fetch-Site: same-origin\r\nContent-Length: ${body.length}\r\n\r\n${body}`)
    await expect.poll(async () => (await said(running)).press).toEqual({ state: 'failed', version: LATEST, says: pressWords.notLeft, line: null, again: true })
    expect([npm.got.length, version()]).toEqual([0, EARLIER])
    line.destroy()
    expect((await press(running)).status).toBe(202)
    await expect.poll(version).toBe(LATEST)
    await expect.poll(async () => (await said(running)).press?.state).toBe('failed')
  })

  it('whose asker hung up is carried out all the same', async () => {
    const { running, learns, version } = await server()
    await learns()
    await new Promise<void>((resolve) => {
      const asking = request(`${running.url}/api/update`, { method: 'POST', headers: ownPage(running) }, (answer) => {
        answer.destroy()
        resolve()
      })
      asking.end(JSON.stringify({ version: LATEST }))
    })
    await expect.poll(version).toBe(LATEST)
    await expect.poll(async () => (await said(running)).press?.state).toBe('failed')
  })
})
