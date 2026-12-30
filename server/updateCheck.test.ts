import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { homedir, hostname, tmpdir, userInfo } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Installed } from '../cli/host/installed'
import { packageRoot, packageVersion } from '../cli/paths'
import { askLatest } from '../cli/update/ask'
import { checkForNewer } from '../cli/update/check'
import type { WhyOff } from '../cli/update/checked'
import { HOUR_MS, FIRST_MS } from '../cli/update/daily'
import { says, startRegistry } from '../cli/update/registryStandIn'
import type { Registry } from '../cli/update/registryStandIn'
import { NPM_PACKAGE } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'
import { SLOW_RUNNER } from './testing/slowRunner'
import { standInServer } from './testing/standInServer'
import { newerRelease } from './updateCheck'
import type { Asked, UpdateCheck } from './updateCheck'

/**
 * What a server learns by itself of a newer release, and what GET /api/update says of it. The registry is a
 * stand-in on this computer or a function of the row, the clock and the wait are in the row's hand: no case
 * asks a network, and none waits.
 */

/** A word that stands in the names of the folders of these servers, and may stand in no answer. */
const MADE_UP = 'zanzibarquux'
const MOMENT = Date.parse('2026-12-13T21:40:00.000Z')
const HOST = 'registry.example'
const THIS = packageVersion()
const NEWER = '9999.0.0'

let root: string
const open: RunningServer[] = []

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), `update-check-${MADE_UP}-`))
  await mkdir(path.join(root, 'page'))
  await writeFile(path.join(root, 'page', 'index.html'), '<!doctype html><title>Superglass</title>')
})

afterEach(async () => {
  await Promise.all(open.splice(0).map((server) => server.close()))
})

afterAll(() => rm(root, { recursive: true, force: true }))

/**
 * The clock and the wait of a row: the clock goes on only as the row says, and a wait ends only when the row wakes
 * it. `minute` lets the minute after the listen go by: the clock goes on by it and the last wait is woken.
 */
function hands(): { now: () => number; on: (ms: number) => void; minute: () => void; wait: NonNullable<Extract<UpdateCheck, { ask: unknown }>['wait']>; waits: Array<{ ms: number; wake: () => void; stopped: boolean }> } {
  let at = MOMENT
  const waits: Array<{ ms: number; wake: () => void; stopped: boolean }> = []
  return {
    now: () => at,
    on: (ms) => {
      at += ms
    },
    minute: () => {
      at += FIRST_MS
      waits[waits.length - 1].wake()
    },
    wait: (ms, wake) => {
      const one = { ms, wake, stopped: false }
      waits.push(one)
      return () => {
        one.stopped = true
      }
    },
    waits,
  }
}

/** An asker of a row: it counts its questions, and answers each as the row says, at once or when the row lets it. */
function asker(first: Asked | 'never' = { state: 'unknown' }): { ask: (gone: AbortSignal) => Promise<Asked>; asked: AbortSignal[]; says: (next: Asked | 'never') => void; answers: (came: Asked) => void } {
  let next = first
  let held: (came: Asked) => void = () => undefined
  const asked: AbortSignal[] = []
  return {
    ask: (gone) => {
      asked.push(gone)
      return next === 'never' ? new Promise<Asked>((give) => (held = give)) : Promise.resolve(next)
    },
    asked,
    says: (said) => {
      next = said
    },
    answers: (came) => held(came),
  }
}

/** Every promise that is settled has been heard. */
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

async function serving(updateCheck?: UpdateCheck, port = 0): Promise<RunningServer> {
  const server = await startServer({ dir: path.join(root, `workspace-${open.length}`), port, watch: false, appDir: path.join(root, 'page'), agents: false, ...(updateCheck === undefined ? {} : { updateCheck }) })
  open.push(server)
  return server
}

async function said(server: RunningServer): Promise<Record<string, unknown>> {
  const answer = await fetch(`${server.url}/api/update`)
  expect(answer.status).toBe(200)
  return (await answer.json()) as Record<string, unknown>
}

/** One request as it is written, with a Host of the row's choosing. */
function raw(server: RunningServer, pathname: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const going = request({ host: '127.0.0.1', port: server.port, path: pathname, method: 'GET', headers }, (answer) => {
      answer.resume()
      answer.on('end', () => resolve(answer.statusCode ?? 0))
    })
    going.on('error', reject)
    going.end()
  })
}

/** The names and the bytes of every file under a folder. */
async function listed(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => [])
  const rows = entries.map(async (entry) => {
    const file = path.join(entry.parentPath, entry.name)
    return `${path.relative(folder, file)} ${entry.isFile() ? (await readFile(file)).toString('base64') : '(folder)'}`
  })
  return (await Promise.all(rows)).sort()
}

const off = { package: NPM_PACKAGE, version: THIS, check: 'off', state: null, latest: null, asked: null, line: null, whatsNew: [] }

describe('a server that is handed no check', () => {
  it('asks nobody and says so at the route: the check is off, because a program started this server, and no registry is named', async () => {
    const server = await standInServer(await mkdtemp(path.join(root, 'helper-')))
    open.push(server)
    expect(await said(server)).toEqual({ ...off, installed: 'source', why: 'program', registry: null })
  })

  it.each<WhyOff>(['variable', 'flag', 'ci', 'listening', 'hosted', 'program', 'installed'])('says the why that it is handed with a check that is off: %s', async (why) => {
    const server = await serving({ off: why, registry: HOST, installed: 'global' })
    expect(await said(server)).toEqual({ ...off, installed: 'global', why, registry: HOST })
  })

  it('makes no asker, no timer and no question: it has no clock and no wait to make them with', () => {
    const timers = vi.spyOn(globalThis, 'setTimeout')
    for (const option of [undefined, { off: 'flag', registry: HOST, installed: 'global' } as const]) {
      const newer = newerRelease(option)
      newer.start()
      newer.close()
    }
    expect(timers).not.toHaveBeenCalled()
    timers.mockRestore()
  })
})

describe('the question of a server that asks by itself', () => {
  it('is begun a minute after the server listens and not before, and the hour runs from it: a server that cannot listen asks nothing and waits for nothing', async () => {
    const { ask, asked } = asker()
    const { now, on, wait, waits } = hands()
    const server = await serving({ ask, registry: HOST, installed: 'global', now, wait })
    expect([asked.length, waits.map((one) => one.ms)]).toEqual([0, [FIRST_MS]])
    expect(await said(server)).toMatchObject({ check: 'on', state: 'unknown', latest: null, asked: null })
    // Woken a millisecond early: nothing is asked, and it waits for the rest.
    on(FIRST_MS - 1)
    waits[0].wake()
    expect([asked.length, waits[1].ms]).toEqual([0, 1])
    on(1)
    waits[1].wake()
    expect([asked.length, waits[2].ms]).toEqual([1, HOUR_MS])
    on(HOUR_MS - 1)
    waits[2].wake()
    expect([asked.length, waits[3].ms]).toEqual([1, 1])
    on(1)
    waits[3].wake()
    expect([asked.length, waits[4].ms]).toEqual([2, HOUR_MS])
    await expect(serving({ ask, registry: HOST, installed: 'global', now, wait }, server.port)).rejects.toThrow('already in use')
    expect([asked.length, waits.length]).toEqual([2, 5])
  })

  it('asks nothing in a server that is closed before its first minute is over, however often one is started', async () => {
    const { ask, asked } = asker()
    const { now, on, wait, waits } = hands()
    for (let started = 0; started < 20; started += 1) {
      await serving({ ask, registry: HOST, installed: 'global', now, wait })
      on(FIRST_MS - 1)
      await Promise.all(open.splice(0).map((server) => server.close()))
    }
    expect(waits.map((one) => [one.ms, one.stopped])).toEqual(Array.from({ length: 20 }, () => [FIRST_MS, true]))
    // A wait that is woken after its server closed asks nothing and waits for nothing.
    on(HOUR_MS)
    for (const one of [...waits]) one.wake()
    expect([asked.length, waits.length]).toEqual([0, 20])
  })

  it('waits a minute from the new time where the clock is set back in that minute: never longer, and no question sooner', () => {
    const { ask, asked } = asker()
    const { now, on, wait, waits } = hands()
    const newer = newerRelease({ ask, registry: HOST, installed: 'global', now, wait })
    newer.start()
    on(-365 * 24 * HOUR_MS)
    waits[0].wake()
    expect([asked.length, waits[1].ms]).toEqual([0, FIRST_MS])
    on(FIRST_MS)
    waits[1].wake()
    expect([asked.length, waits[2].ms]).toEqual([1, HOUR_MS])
    newer.close()
  })

  it('delays nothing where the registry never answers: the server answers at once, says unknown, and closes as ever', async () => {
    const { ask, asked } = asker('never')
    const { now, minute, wait } = hands()
    const server = await serving({ ask, registry: HOST, installed: 'global', now, wait })
    minute()
    expect((await fetch(`${server.url}/api/health`)).status).toBe(200)
    expect(await said(server)).toEqual({ package: NPM_PACKAGE, version: THIS, installed: 'global', check: 'on', state: 'unknown', latest: null, asked: null, registry: HOST, line: null, whatsNew: [] })
    await open.splice(0)[0].close()
    expect(asked.map((gone) => gone.aborted)).toEqual([true])
  })

  it('asks nothing after the close, and keeps no answer that comes late', async () => {
    const { ask, asked, answers } = asker('never')
    const { now, on, minute, wait, waits } = hands()
    const newer = newerRelease({ ask, registry: HOST, installed: 'global', now, wait })
    newer.start()
    minute()
    newer.close()
    expect(waits.map((one) => [one.ms, one.stopped])).toEqual([[FIRST_MS, false], [HOUR_MS, true]])
    answers({ state: 'known', version: NEWER })
    await settled()
    expect(newer.says()).toMatchObject({ state: 'unknown', latest: null, asked: null })
    on(2 * HOUR_MS)
    waits[1].wake()
    expect(asked).toHaveLength(1)
    expect(waits).toHaveLength(2)
  })

  it('asks again after an hour and never sooner, whenever its timer is woken: early, late, and with the clock set back', async () => {
    const { ask, asked } = asker()
    const { now, on, minute, wait, waits } = hands()
    const newer = newerRelease({ ask, registry: HOST, installed: 'global', now, wait })
    const wake = (): void => waits[waits.length - 1].wake()
    newer.start()
    minute()
    expect([asked.length, waits[1].ms]).toEqual([1, HOUR_MS])
    // Woken a millisecond early: nothing is asked, and it waits for the rest.
    on(HOUR_MS - 1)
    wake()
    expect([asked.length, waits[2].ms]).toEqual([1, 1])
    on(1)
    wake()
    expect([asked.length, waits[3].ms]).toEqual([2, HOUR_MS])
    // A computer that slept for three hours: one question, not three.
    on(3 * HOUR_MS)
    wake()
    expect([asked.length, waits[4].ms]).toEqual([3, HOUR_MS])
    // The clock set back by a year: nothing is asked, the hour is counted from the new time, and no wait is longer than an hour.
    on(-365 * 24 * HOUR_MS)
    wake()
    expect([asked.length, waits[5].ms]).toEqual([3, HOUR_MS])
    on(HOUR_MS)
    wake()
    expect(asked).toHaveLength(4)
    await settled()
    newer.close()
  })

  it('waits the minute and then the hour on timers of the process that do not keep the process alive, and ends the timer that waits at the close', () => {
    const timers = vi.spyOn(globalThis, 'setTimeout')
    const ended = vi.spyOn(globalThis, 'clearTimeout')
    let at = MOMENT
    const { ask, asked } = asker('never')
    const newer = newerRelease({ ask, registry: HOST, installed: 'global', now: () => at })
    newer.start()
    expect([asked.length, timers.mock.calls.map(([, ms]) => ms)]).toEqual([0, [FIRST_MS]])
    // The minute is over: the row wakes what the first timer would wake, and takes that timer away.
    at += FIRST_MS
    const [first, minuteOver] = [timers.mock.results[0].value as NodeJS.Timeout, timers.mock.calls[0][0] as () => void]
    clearTimeout(first)
    minuteOver()
    expect([asked.length, timers.mock.calls.map(([, ms]) => ms)]).toEqual([1, [FIRST_MS, HOUR_MS]])
    const hour = timers.mock.results[1].value as NodeJS.Timeout
    expect([first.hasRef(), hour.hasRef()]).toEqual([false, false])
    newer.close()
    expect(ended).toHaveBeenLastCalledWith(hour)
    timers.mockRestore()
    ended.mockRestore()
  })

  it('lets an earlier question go when the next one begins: one is under way at the most', () => {
    const { ask, asked } = asker('never')
    const { now, on, minute, wait, waits } = hands()
    const newer = newerRelease({ ask, registry: HOST, installed: 'global', now, wait })
    newer.start()
    minute()
    on(HOUR_MS)
    waits[1].wake()
    expect(asked.map((gone) => gone.aborted)).toEqual([true, false])
    newer.close()
  })

  it.each<[how: string, ask: () => Promise<Asked>]>([
    ['throws', () => { throw new Error('no') }],
    ['refuses', () => Promise.reject(new Error('no'))],
    ['hands back nothing', () => Promise.resolve(undefined as unknown as Asked)],
    ['hands back a version that is none', () => Promise.resolve({ state: 'known', version: '<b>1</b>' })],
  ])('takes an asker that %s for silence: unknown, and nothing printed', async (_how, ask) => {
    const printed = [vi.spyOn(console, 'error'), vi.spyOn(console, 'log'), vi.spyOn(console, 'warn')]
    const { now, minute, wait } = hands()
    const newer = newerRelease({ ask, registry: HOST, installed: 'global', now, wait })
    newer.start()
    minute()
    await settled()
    expect(newer.says()).toMatchObject({ check: 'on', state: 'unknown', latest: null, line: null })
    for (const one of printed) {
      expect(one).not.toHaveBeenCalled()
      one.mockRestore()
    }
    newer.close()
  })
})

describe('what the server keeps of an answer', () => {
  const kinds: Array<[installed: Installed, line: string]> = [
    ['global', `npm install -g ${NPM_PACKAGE}@${NEWER}`],
    ['local', `npm install ${NPM_PACKAGE}@${NEWER}`],
    ['npx', `npx ${NPM_PACKAGE}@${NEWER} start`],
  ]

  it.each(kinds)('says a newer version with the one command of a copy that is %s, and when it was asked', async (installed, line) => {
    const { ask } = asker({ state: 'known', version: NEWER })
    const { now, minute, wait } = hands()
    const server = await serving({ ask, registry: HOST, installed, now, wait })
    minute()
    await settled()
    expect(await said(server)).toEqual({ package: NPM_PACKAGE, version: THIS, installed, check: 'on', state: 'newer', latest: NEWER, asked: new Date(MOMENT + FIRST_MS).toISOString(), registry: HOST, line, whatsNew: [] })
  })

  it.each([THIS, '0.0.1'])('says current where the registry names %s: the same version, or an older one, is never offered', async (version) => {
    const { ask } = asker({ state: 'known', version })
    const { now, minute, wait } = hands()
    const server = await serving({ ask, registry: HOST, installed: 'global', now, wait })
    minute()
    await settled()
    expect(await said(server)).toMatchObject({ state: 'current', latest: version, asked: new Date(MOMENT + FIRST_MS).toISOString(), line: null })
  })

  it('says what is new in the releases that the copy does not have yet, and lets it outlive a later silence as the version does', async () => {
    const news = { version: NEWER, lines: ['Boats have sails.'] }
    const { ask, says } = asker({ state: 'known', version: NEWER, whatsNew: [news, { version: THIS, lines: ['Boats.'] }] })
    const { now, on, minute, wait, waits } = hands()
    const server = await serving({ ask, registry: HOST, installed: 'global', now, wait })
    expect(await said(server)).toMatchObject({ state: 'unknown', whatsNew: [] })
    minute()
    await settled()
    expect(await said(server)).toMatchObject({ state: 'newer', latest: NEWER, whatsNew: [news] })
    says({ state: 'unknown' })
    on(HOUR_MS)
    waits[1].wake()
    await settled()
    expect(await said(server)).toMatchObject({ state: 'newer', latest: NEWER, whatsNew: [news] })
    // A later answer that says nothing of what is new: the words of the earlier one are gone with it.
    says({ state: 'known', version: NEWER })
    on(HOUR_MS)
    waits[2].wake()
    await settled()
    expect(await said(server)).toMatchObject({ state: 'newer', latest: NEWER, whatsNew: [] })
  })

  it('says unknown and the moment of the question where no answer came, and lets an earlier answer outlive a later silence', async () => {
    const { ask, says } = asker({ state: 'unknown' })
    const { now, on, minute, wait, waits } = hands()
    const newer = newerRelease({ ask, registry: HOST, installed: 'global', now, wait })
    newer.start()
    minute()
    await settled()
    expect(newer.says()).toMatchObject({ state: 'unknown', latest: null, asked: new Date(MOMENT + FIRST_MS).toISOString() })
    says({ state: 'known', version: NEWER })
    on(HOUR_MS)
    waits[1].wake()
    await settled()
    const learned = { state: 'newer', latest: NEWER, asked: new Date(MOMENT + FIRST_MS + HOUR_MS).toISOString() }
    expect(newer.says()).toMatchObject(learned)
    says({ state: 'unknown' })
    on(HOUR_MS)
    waits[2].wake()
    await settled()
    expect(newer.says()).toMatchObject(learned)
    newer.close()
  })

  it('reads the version that runs once, when the server starts, and keeps all of it in its memory: its file takes in no file system, starts nothing and prints nothing', async () => {
    const text = await readFile(fileURLToPath(new URL('./updateCheck.ts', import.meta.url)), 'utf8')
    expect(text.match(/packageVersion\(\)/g)).toHaveLength(1)
    expect(text).not.toMatch(/node:(fs|child_process|http|https|net|tls|dns)|console\.|process\.(env|stdout|stderr)/)
  })

  it('writes nothing in the home and nothing in the workspace for a question, answered or not', async () => {
    // A home of the row's own, with one file in it: the real one may be large, and other rows write there meanwhile.
    const home = await mkdtemp(path.join(root, 'home-'))
    await writeFile(path.join(home, 'kept.txt'), 'kept')
    const real = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
    process.env.HOME = home
    process.env.USERPROFILE = home
    try {
      expect(homedir()).toBe(home)
      const { ask, says, answers } = asker('never')
      const { now, on, minute, wait, waits } = hands()
      const server = await serving({ ask, registry: HOST, installed: 'global', now, wait })
      const before = [await listed(home), await listed(server.workspace.dir)]
      expect(before[0]).toHaveLength(1)
      minute()
      answers({ state: 'known', version: NEWER })
      await settled()
      expect(await said(server)).toMatchObject({ state: 'newer' })
      says({ state: 'unknown' })
      on(HOUR_MS)
      waits[1].wake()
      await settled()
      expect([await listed(home), await listed(server.workspace.dir)]).toEqual(before)
    } finally {
      for (const [name, value] of Object.entries(real)) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
    }
  })
})

describe('GET /api/update', () => {
  let registry: Registry
  beforeAll(async () => {
    registry = await startRegistry()
  })
  afterAll(() => registry.close())

  /** A server that asks the stand-in registry with the asker of the command. */
  async function askingStandIn(installed: Installed = 'global'): Promise<RunningServer> {
    registry.reset()
    registry.answerWith(says(200, { 'content-type': 'application/json' }, JSON.stringify({ version: NEWER, whatsNew: [{ version: NEWER, lines: ['Boats have sails.'] }] })))
    const { now, minute, wait } = hands()
    const server = await serving({ ask: (gone) => askLatest({ address: registry.address, dial: registry.dial, gone }), registry: `127.0.0.1:${registry.port}`, installed, now, wait })
    expect(registry.got).toHaveLength(0)
    minute()
    await vi.waitFor(async () => expect(await said(server)).toMatchObject({ state: 'newer' }), SLOW_RUNNER)
    return server
  }

  it('asks the registry the one request of the asker, to the letter, and asks nobody for a request to the route: five hundred of them, with a query, with a body and by every method', async () => {
    const server = await askingStandIn()
    expect(registry.got).toHaveLength(1)
    for (let sent = 0; sent < 500; sent += 1) {
      const method = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'][sent % 7]
      const body = method === 'GET' || method === 'HEAD' ? {} : { body: JSON.stringify({ ask: true, refresh: 1 }), headers: { 'content-type': 'application/json' } }
      await (await fetch(`${server.url}/api/update?ask=1&refresh=true&n=${sent}`, { method, ...body })).arrayBuffer()
    }
    expect(await said(server)).toMatchObject({ state: 'newer', latest: NEWER })
    expect(registry.got).toHaveLength(1)
    await askLatest({ address: registry.address, dial: registry.dial })
    expect(registry.got[0]).toEqual(registry.got[1])
    expect(registry.got[0]).toMatchObject({ method: 'GET', bodyBytes: 0 })
  })

  it.each(['global', 'local'] as const)('gives the object of the command, field by field, for a copy that is %s: the folder of a copy in a project alone is left out', async (installed) => {
    const server = await askingStandIn(installed)
    const route = await said(server)
    const command = await checkForNewer({ io: { env: {}, err: () => undefined, registry: { address: registry.address, dial: registry.dial } }, json: true, copy: { version: THIS, installed, root: packageRoot() }, now: () => new Date(MOMENT + FIRST_MS) })
    const { folder, ...rest } = command.json as Record<string, unknown>
    expect(route).toEqual(rest)
    expect(route.whatsNew).toEqual([{ version: NEWER, lines: ['Boats have sails.'] }])
    expect(Object.keys(route)).toEqual(Object.keys(rest))
    expect(folder === undefined).toBe(installed === 'global')
  })

  it('answers GET, and a press of the app’s own page by POST; no other method, and nothing under its address', async () => {
    const server = await serving()
    expect((await fetch(`${server.url}/api/update`, { method: 'POST' })).status).toBe(403)
    for (const method of ['PUT', 'DELETE', 'PATCH']) {
      const answer = await fetch(`${server.url}/api/update`, { method })
      expect([method, answer.status, answer.headers.get('allow')]).toEqual([method, 405, 'GET, POST'])
    }
    expect((await fetch(`${server.url}/api/update`, { method: 'OPTIONS' })).status).toBe(204)
    const under = await fetch(`${server.url}/api/update/now`)
    expect([under.status, await under.json()]).toEqual([404, { error: 'There is no GET /api/update/now. See docs/api.md for the endpoints.' }])
  })

  it('is read by a page of another port of this computer and by a program, and by no page of another site and under no other name', async () => {
    const server = await serving()
    const local = await fetch(`${server.url}/api/update`, { headers: { Origin: 'http://localhost:5173' } })
    expect([local.status, local.headers.get('access-control-allow-origin')]).toEqual([200, 'http://localhost:5173'])
    expect((await fetch(`${server.url}/api/update`, { headers: { Origin: 'https://example.com' } })).status).toBe(403)
    expect(await raw(server, '/api/update', { Host: 'evil.example.com' })).toBe(403)
    expect(await raw(server, '/api/update', { Host: `localhost:${server.port}` })).toBe(200)
  })

  it('says nothing of the person in any state: no folder of the disk, no home, no user, no computer, and no word of the names of its folders', async () => {
    const options: Array<[check: UpdateCheck, minute: () => void]> = [
      ...(['variable', 'flag', 'ci', 'listening', 'hosted', 'program', 'installed'] as const).map((why): [UpdateCheck, () => void] => [{ off: why, registry: HOST, installed: 'local' }, () => undefined]),
      ...(['global', 'local', 'npx'] as const).flatMap((installed) =>
        [NEWER, THIS, null].map((version): [UpdateCheck, () => void] => {
          const { now, minute, wait } = hands()
          return [{ ask: () => Promise.resolve<Asked>(version === null ? { state: 'unknown' } : { state: 'known', version }), registry: HOST, installed, now, wait }, minute]
        }),
      ),
    ]
    const answers = [await said(await serving())]
    for (const [option, minute] of options) {
      const server = await serving(option)
      minute()
      await settled()
      answers.push(await said(server))
    }
    expect(new Set(answers.map((answer) => `${answer.check} ${answer.state}`))).toEqual(new Set(['off null', 'on newer', 'on current', 'on unknown']))
    const person = [MADE_UP, root, homedir(), userInfo().username, hostname(), packageRoot(), process.cwd(), tmpdir()]
    for (const answer of answers) {
      const { whatsNew, ...rest } = answer
      expect(whatsNew).toEqual([])
      for (const value of Object.values(rest)) {
        expect(value === null || typeof value === 'string').toBe(true)
        for (const word of person) expect(String(value)).not.toContain(word)
        expect(String(value)).not.toMatch(/[\\]|\/(?!superglass)/)
      }
    }
  })
})
