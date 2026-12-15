import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../../server'
import { answerOr, SLOW_RUNNER } from '../../server/testing/slowRunner'
import { variableNames, variableWritten } from '../../src/api/variables.mjs'
import { NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { defaultServerUrl } from '../client'
import { EXIT } from '../errors'
import { arch3d as commandLine, homeOf } from '../host/testing'
import type { Io } from '../io'
import { packageVersion } from '../paths'
import { run } from '../run'
import { checkForNewer } from '../update/check'
import { startRegistry } from '../update/registryStandIn'
import { addressAsked, backgroundWords, serverCheck } from './running'
import { versionLine } from './version'

/** `superglass serve` in the foreground, run in this process: how it ends. */

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-running-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** The signals a server in the foreground closes at. */
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

/**
 * `superglass serve` started in this process, on the folder that these words of the command line name (one of
 * the case's own unless it hands others) and with these variables beside the helper's own: how its run ends,
 * a promise that is kept once it says that it is up, what it printed, and what it said on standard error.
 */
function serving(folder: string[] = ['--dir', path.join(root, 'diagrams')], env: NodeJS.ProcessEnv = {}): { served: ReturnType<typeof run>; up: Promise<void>; printed: string[]; errors: string[] } {
  const printed: string[] = []
  const errors: string[] = []
  let said: () => void = () => undefined
  const up = new Promise<void>((resolve) => {
    said = resolve
  })
  const io: Io = {
    out: (text) => {
      printed.push(text)
      if (text.startsWith('Superglass is running at ')) said()
    },
    err: (text) => {
      errors.push(text)
    },
    outBytes: () => undefined,
    readStdin: async () => '',
    // No row's server asks a registry: the variable that switches every such request off is in what the command is handed.
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', [variableWritten('NO_UPDATE_CHECK')]: '1', ...env },
    cwd: root,
    home: homeOf(root),
  }
  return { served: run(['serve', '--port', '0', ...folder], io), up, printed, errors }
}

/**
 * A clock and a wait for a server that asks: the minute after it listens is over at once, with the clock past it,
 * and no later wait ends.
 */
function minuteOver(): { now: () => number; wait: (ms: number, wake: () => void) => () => void } {
  let at = Date.parse('2026-12-13T21:40:00.000Z')
  let waited = false
  return {
    now: () => at,
    wait: (ms, wake) => {
      if (!waited) {
        waited = true
        at += ms
        setImmediate(wake)
      }
      return () => undefined
    },
  }
}

describe('the look for a newer release of a server that serve starts', () => {
  const FLAG = "  --no-update-check      do not ask npm's registry whether a newer release is out\n"
  const person = { noCheck: false, served: {} }

  it('asks in a copy that npm installed, with no switch: the server is handed the asker of the program, and its one question is the request of update --check to the letter', async () => {
    const registry = await startRegistry()
    registry.latestIs('9999.0.0')
    const whom = { address: registry.address, dial: registry.dial }
    const check = serverCheck({ env: {}, registry: whom }, person, 'global')
    expect(check).toMatchObject({ registry: `127.0.0.1:${registry.port}`, installed: 'global' })
    expect('ask' in check).toBe(true)
    const server = await startServer({ dir: path.join(root, 'asks'), port: 0, watch: false, appDir: path.join(root, 'no-app'), agents: false, updateCheck: { ...check, ...minuteOver() } })
    try {
      await vi.waitFor(async () => expect(await (await fetch(`${server.url}/api/update`)).json()).toMatchObject({ check: 'on', state: 'newer', latest: '9999.0.0', line: `npm install -g ${NPM_PACKAGE}@9999.0.0` }), SLOW_RUNNER)
      expect(registry.got).toHaveLength(1)
      await checkForNewer({ io: { env: {}, err: () => undefined, registry: whom }, json: true, copy: { version: packageVersion(), installed: 'global', root } })
      expect(registry.got[0]).toEqual(registry.got[1])
    } finally {
      await server.close()
      await registry.close()
    }
  })

  it.each([undefined, '127.0.0.1', 'localhost', '::1'])('asks where the host that serve hands the server is %j: this computer alone', async (host) => {
    const registry = await startRegistry()
    registry.latestIs('9999.0.0')
    const check = serverCheck({ env: {}, registry: { address: registry.address, dial: registry.dial } }, { noCheck: false, served: { host } }, 'global')
    // The host is a value of the row: its server listens on 127.0.0.1.
    const server = await startServer({ dir: path.join(root, 'here'), port: 0, watch: false, appDir: path.join(root, 'no-app'), agents: false, updateCheck: { ...check, ...minuteOver() } })
    try {
      await vi.waitFor(async () => expect(await (await fetch(`${server.url}/api/update`)).json()).toMatchObject({ check: 'on', state: 'newer', latest: '9999.0.0' }), SLOW_RUNNER)
      expect(registry.got).toHaveLength(1)
    } finally {
      await server.close()
      await registry.close()
    }
  })

  it.each(['0.0.0.0', '::', '192.168.1.20', 'diagrams.example'])('asks nobody where the host that serve hands the server is %s, and the route says why: listening', async (host) => {
    const registry = await startRegistry()
    registry.latestIs('9999.0.0')
    const check = serverCheck({ env: {}, registry: { address: registry.address, dial: registry.dial } }, { noCheck: false, served: { host } }, 'global')
    expect(check).toEqual({ registry: `127.0.0.1:${registry.port}`, installed: 'global', off: 'listening' })
    // The host is a value of the row: its server listens on 127.0.0.1.
    const server = await startServer({ dir: path.join(root, 'beyond'), port: 0, watch: false, appDir: path.join(root, 'no-app'), agents: false, updateCheck: check })
    try {
      expect(await (await fetch(`${server.url}/api/update`)).json()).toMatchObject({ check: 'off', why: 'listening', state: null, latest: null, asked: null, line: null })
      expect(registry.got).toHaveLength(0)
    } finally {
      await server.close()
      await registry.close()
    }
  })

  it.each<[why: string, env: NodeJS.ProcessEnv, facts: { noCheck: boolean; served: { host?: string; startedBy?: string; agents?: boolean } }, installed: 'global' | undefined]>([
    ['variable', { [variableWritten('NO_UPDATE_CHECK')]: '1' }, person, 'global'],
    ['flag', {}, { ...person, noCheck: true }, 'global'],
    ['ci', { CI: 'true' }, person, 'global'],
    ['ci', { CI: 'true' }, { ...person, served: { host: '0.0.0.0' } }, 'global'],
    ['listening', {}, { ...person, served: { host: '0.0.0.0' } }, 'global'],
    ['listening', { [variableWritten('HOSTED')]: 'team' }, { ...person, served: { host: '::', startedBy: 'mcp' } }, 'global'],
    ['hosted', { [variableWritten('HOSTED')]: 'team' }, person, 'global'],
    ['program', {}, { ...person, served: { startedBy: 'mcp' } }, 'global'],
    ['installed', {}, person, undefined],
  ])('hands the server a check that is off and says %s', (why, env, facts, installed) => {
    expect(serverCheck({ env, registry: undefined }, facts, installed)).toEqual({ registry: null, installed: installed ?? 'source', off: why })
  })

  it('says at the route of a server in the foreground that the check is off, with and without the flag, and prints the lines that it printed before', async () => {
    for (const [folder, words] of [['plain', []], ['flagged', ['--no-update-check']]] as const) {
      const { served, up, printed, errors } = serving(['--dir', path.join(root, folder), ...words])
      await up
      const [address] = printed.join('\n').match(/http:\/\/127\.0\.0\.1:\d+/) ?? []
      expect(await (await fetch(`${address}/api/update`)).json()).toMatchObject({ check: 'off', why: 'variable', state: null, latest: null })
      // Four lines, and a fifth where this checkout has no built app to serve.
      const { app } = (await (await fetch(`${address}/api/health`)).json()) as { app: boolean }
      process.emit('SIGINT', 'SIGINT')
      expect(await served).toBe(EXIT.ok)
      expect(printed.map((said) => said.split('\n').length)).toEqual([app ? 4 : 5])
      expect(errors).toEqual([versionLine()])
    }
  })

  it('leaves the check off where --no-update-check stands anywhere among the words, before --update-check or after it', async () => {
    // The variable is handed as 0, which is not set, so that the route says the flag: this copy is a clone, which asks nobody with or without it.
    const unset = { [variableWritten('NO_UPDATE_CHECK')]: '0' }
    const typed: Array<[words: string[], why: string]> = [
      [['--no-update-check', '--update-check'], 'flag'],
      [['--update-check', '--no-update-check'], 'flag'],
      [['--no-update-check', '--update-check', '--update-check'], 'flag'],
      [['--no-update-check'], 'flag'],
      [['--update-check'], 'installed'],
      [[], 'installed'],
    ]
    for (const [words, why] of typed) {
      const { served, up, printed } = serving(['--dir', path.join(root, `typed-${typed.findIndex(([one]) => one === words)}`), ...words], unset)
      await up
      const [address] = printed.join('\n').match(/http:\/\/127\.0\.0\.1:\d+/) ?? []
      const said = (await (await fetch(`${address}/api/update`)).json()) as { check: string; why: string }
      process.emit('SIGINT', 'SIGINT')
      expect(await served).toBe(EXIT.ok)
      expect([words.join(' '), said.check, said.why]).toEqual([words.join(' '), 'off', why])
    }
  })

  it('takes --no-update-check on serve and on start: each comes as far as the next thing that it refuses', async () => {
    for (const name of ['serve', 'start']) {
      const ran = await commandLine(root, [name, '--no-update-check', '--port', 'x'])
      expect([name, ran.code]).toEqual([name, EXIT.usage])
      expect(ran.err).toContain('--port')
      expect(ran.err).not.toContain('update-check')
    }
  })

  it('starts a server in the background with the flag where it was typed, and without it where it was not', () => {
    expect(backgroundWords({ values: { port: '0', 'update-check': false }, positionals: [] }, '/a folder')).toEqual(['serve', '--port=0', '--no-update-check', '--dir=/a folder'])
    expect(backgroundWords({ values: { port: '0', 'update-check': true }, positionals: [] }, undefined)).toEqual(['serve', '--port=0'])
    // Both forms on one line, as the parser hands them: the one that says no is handed on, wherever it stood.
    expect(backgroundWords({ values: { 'update-check': [false, true] }, positionals: [] }, undefined)).toEqual(['serve', '--no-update-check'])
    expect(backgroundWords({ values: { 'update-check': [true, false, true] }, positionals: [] }, undefined)).toEqual(['serve', '--no-update-check'])
    expect(backgroundWords({ values: { 'update-check': [true, true] }, positionals: [] }, undefined)).toEqual(['serve'])
    expect(backgroundWords({ values: {}, positionals: [] }, undefined)).toEqual(['serve'])
    // The host goes with it: the server in the background decides for itself, from the host that it is started with.
    expect(backgroundWords({ values: { host: '0.0.0.0', 'update-check': false }, positionals: [] }, undefined)).toEqual(['serve', '--host=0.0.0.0', '--no-update-check'])
  })

  it.each(['serve', 'start'])('%s --help says the flag in one line under Options', async (name) => {
    const { out } = await commandLine(root, [name, '--help'])
    expect(out.slice(out.indexOf('\nOptions\n'))).toContain(FLAG)
    expect(out.split('update-check')).toHaveLength(2)
  })
})

// Not `onThisComputer` of ../host/found, which says of an address that was noted whether it is of this computer (127.0.0.2 is): this says where a server that serve would start may already answer.
it('serve and start look for a server that already runs at one address: the usual one with no --port, 127.0.0.1 with the port that --port names, and nowhere with --port 0 or a --host that is neither 127.0.0.1 nor localhost', () => {
  const asked = (values: Record<string, string>, env: NodeJS.ProcessEnv = {}): string | null => addressAsked({ env }, { values, positionals: [] })
  const portSet = { [variableWritten('PORT')]: '5055' }
  expect(asked({})).toBe(defaultServerUrl({}))
  expect(asked({}, portSet)).toBe(defaultServerUrl(portSet))
  expect(asked({}, portSet)).not.toBe(asked({}))
  expect(asked({ host: '127.0.0.1' }, portSet)).toBe(defaultServerUrl(portSet))
  expect(asked({ port: '5000' }, portSet)).toBe('http://127.0.0.1:5000')
  expect(asked({ port: '5000', host: 'localhost' })).toBe('http://127.0.0.1:5000')
  expect(asked({ port: '0' })).toBeNull()
  for (const host of ['127.0.0.2', '0.0.0.0', '::1']) expect([asked({ host }), asked({ host, port: '5000' })]).toEqual([null, null])
  expect(() => asked({ port: '70000' })).toThrow('--port must be at most 65535, not 70000.')
})

describe('a server in the foreground', () => {
  it('closes at the hang-up a closed terminal window sends, as it does at Ctrl+C', async () => {
    const { served, up } = serving()
    await up
    process.emit('SIGHUP', 'SIGHUP')
    const ended = await answerOr(served, 'still serving')
    // A server that did not hear it is ended the way it does hear, so that nothing of this case is left running.
    process.emit('SIGINT', 'SIGINT')
    await served
    expect(ended).toBe(EXIT.ok)
  })

  it('serves the folder that the variable names where no --dir is given, under today’s name before the earlier one', async () => {
    const [todays, earlier] = variableNames('DIR')
    /** The workspace that a server says it serves, started with these variables and no --dir, and ended as Ctrl+C ends one. */
    const workspaceSaid = async (env: NodeJS.ProcessEnv): Promise<string | undefined> => {
      const { served, up, printed } = serving([], env)
      await up
      process.emit('SIGINT', 'SIGINT')
      await served
      return /^ {2}Workspace {2}(.*)$/m.exec(printed.join('\n'))?.[1]
    }
    // The earlier name is set in each start, so that neither serves a folder of the machine.
    expect(await workspaceSaid({ [earlier]: path.join(root, 'of-before') })).toBe(path.join(root, 'of-before'))
    expect(await workspaceSaid({ [todays]: path.join(root, 'of-today'), [earlier]: path.join(root, 'of-before') })).toBe(path.join(root, 'of-today'))
  })

  it('says one line on standard error before its version, where a variable is set under both names to different values: both names, the one that is not used and no value; and its version alone where the earlier name alone is set, or where both names say the same', async () => {
    const [todays, earlier] = variableNames('DIR')
    const [first, other] = [path.join(root, 'said-first'), path.join(root, 'said-other')]
    /** What a server has said on standard error by the time it says that it is up, started with these variables and no --dir, and ended as Ctrl+C ends one. */
    const saidBeforeUp = async (env: NodeJS.ProcessEnv): Promise<string[]> => {
      const { served, up, errors } = serving([], env)
      await up
      const said = [...errors]
      process.emit('SIGINT', 'SIGINT')
      await served
      return said
    }
    // The earlier name is set in each start, so that none serves a folder of the machine.
    expect(await saidBeforeUp({ [todays]: first, [earlier]: other })).toEqual([`Note: ${todays} and ${earlier} are set to different values. ${earlier} is not used: take it out, or set it to the same value.`, versionLine()])
    expect(await saidBeforeUp({ [earlier]: other })).toEqual([versionLine()])
    expect(await saidBeforeUp({ [todays]: other, [earlier]: other })).toEqual([versionLine()])
  })

  it('hears a signal every time: one that comes while the server closes finds its listener, and does not end the process in the middle of the close', async () => {
    const { served, up } = serving()
    await up
    const heard = SIGNALS.map((signal) => process.listenerCount(signal))
    process.emit('SIGHUP', 'SIGHUP')
    // A closing terminal sends its hang-up twice, and a person presses Ctrl+C again: a signal nobody listens for ends a process at once.
    expect(SIGNALS.map((signal) => process.listenerCount(signal))).toEqual(heard)
    process.emit('SIGHUP', 'SIGHUP')
    expect(await served).toBe(EXIT.ok)
  })
})

describe('stop', () => {
  // Numbers that reach no process even if one of them were signalled.
  it.each([-2_000_000_000, 1.5])('signals no process where the app names %s as its process: a process is a whole number over 1', async (pid) => {
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => true)
    const health = JSON.stringify({ ok: true, name: TECH.healthName.read[0], api: 1, workspace: root, diagrams: 0, app: true, pid })
    const app = createServer((_request, response) => response.writeHead(200, { 'Content-Type': 'application/json' }).end(health))
    await new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve))
    try {
      const ran = await commandLine(root, ['stop', '--server', `http://127.0.0.1:${(app.address() as AddressInfo).port}`])
      expect(kill).not.toHaveBeenCalled()
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.err).toContain('is not a process this command can stop from here')
    } finally {
      kill.mockRestore()
      await new Promise((closed) => (app.close(closed), app.closeAllConnections()))
    }
  })
})
