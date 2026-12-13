import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { packageVersion } from '../paths'
import { run, topHelp } from '../run'
import { startRegistry } from '../update/registryStandIn'
import type { Registry } from '../update/registryStandIn'

/**
 * `superglass update --check` as a command line, against a stand-in registry: no case here reaches a network.
 * Each runs with a home and a folder of its own and with an environment of its own.
 */

let root: string
let registry: Registry
/** A second stand-in, which a setting of npm names: nothing may ask it. */
let other: Registry

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-update-'))
  mkdirSync(path.join(root, 'home'))
  mkdirSync(path.join(root, 'work'))
  registry = await startRegistry()
  other = await startRegistry()
})
afterAll(async () => {
  await Promise.all([registry.close(), other.close()])
  await rm(root, { recursive: true, force: true })
})
beforeEach(async () => {
  await Promise.all([registry.allClosed(), other.allClosed()])
  registry.reset()
  other.reset()
  registry.latestIs('99.0.0')
})

const OFF = variableWritten('NO_UPDATE_CHECK')
const USAGE = `${NAME.command} update --check [--json]`

/** One command line with a folder and a home of its own; `asks` hands it the stand-in, and without it the streams hand it nobody to ask. */
async function typed(args: string[], { env = {}, asks = true }: { env?: NodeJS.ProcessEnv; asks?: boolean } = {}) {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: () => undefined,
    readStdin: async () => '',
    env,
    cwd: path.join(root, 'work'),
    home: path.join(root, 'home'),
    ...(asks ? { registry: { address: registry.address, dial: registry.dial } } : {}),
  }
  const code = await run([...args, '--dir', path.join(root, 'work')], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** Every file under the row's folder with its bytes, and every folder. */
function onDisk(): Record<string, string> {
  const names = readdirSync(root, { recursive: true, withFileTypes: true })
  return Object.fromEntries(names.map((entry) => [path.join(entry.parentPath, entry.name), entry.isFile() ? readFileSync(path.join(entry.parentPath, entry.name), 'base64') : '<folder>']))
}

describe('superglass update --check', () => {
  it('says whom it asks, then that a newer version is out and the command for this copy', async () => {
    const said = await typed(['update', '--check'])
    expect(said.code).toBe(EXIT.ok)
    expect(said.err).toBe(`Asking 127.0.0.1:${registry.port} for the latest version of ${NPM_PACKAGE}.`)
    expect(said.out.split('\n')[0]).toBe(`${NAME.display} 99.0.0 is out. You have ${packageVersion()}.`)
    expect(registry.got).toHaveLength(1)
  })

  it('with --json prints one object on standard output and nothing on standard error, also where no answer came', async () => {
    const newer = await typed(['update', '--check', '--json'])
    expect(newer).toMatchObject({ code: EXIT.ok, err: '' })
    expect(JSON.parse(newer.out)).toMatchObject({ package: NPM_PACKAGE, version: packageVersion(), check: 'on', state: 'newer', latest: '99.0.0' })
    const none = await typed(['update', '--check', '--json'], { asks: false })
    expect(none).toMatchObject({ code: EXIT.unavailable, err: '' })
    expect(JSON.parse(none.out)).toMatchObject({ check: 'on', state: 'unknown', latest: null, line: null })
  })

  it('dials nothing where the streams hand it nobody to ask: it says that nothing was asked and ends with 5', async () => {
    const said = await typed(['update', '--check'], { asks: false })
    expect(said).toEqual({ code: EXIT.unavailable, out: 'Nothing was asked: this run was handed no registry.', err: '' })
    expect(registry.got).toEqual([])
  })

  it('asks nothing with the variable set, and says so in one sentence', async () => {
    const said = await typed(['update', '--check'], { env: { [OFF]: '1' } })
    expect(said).toEqual({ code: EXIT.ok, out: `${OFF} is set: nothing was asked.`, err: '' })
    expect(JSON.parse((await typed(['update', '--check', '--json'], { env: { [OFF]: '1' } })).out)).toMatchObject({ check: 'off', why: 'variable', state: null })
    expect(registry.got).toEqual([])
  })

  it('without --check is a wrong command line: it says the usage and asks nothing', async () => {
    const said = await typed(['update'])
    expect(said.code).toBe(EXIT.usage)
    expect(said.out).toBe('')
    expect(said.err).toContain(`"update" needs the option --check.\nUsage: ${USAGE}`)
    expect((await typed(['update', '--no-check'])).code).toBe(EXIT.usage)
    expect(registry.got).toEqual([])
  })

  it('reads no setting of npm: a registry that the environment and the home name is not asked', async () => {
    writeFileSync(path.join(root, 'home', '.npmrc'), `registry=${other.address}/\n`)
    const said = await typed(['update', '--check'], { env: { npm_config_registry: other.address, NPM_CONFIG_REGISTRY: other.address, HOME: path.join(root, 'home') } })
    expect(said.code).toBe(EXIT.ok)
    expect(registry.got).toHaveLength(1)
    expect(other.got).toEqual([])
  })

  it('leaves the home and the folder as they were, byte for byte, in every state', async () => {
    const before = onDisk()
    await typed(['update', '--check'])
    await typed(['update', '--check', '--json'], { asks: false })
    await typed(['update', '--check'], { env: { [OFF]: '1' } })
    await typed(['update'])
    expect(onDisk()).toEqual(before)
  })

  it('--help says the usage, the host that is asked and the variable, and asks nothing', async () => {
    const said = await typed(['update', '--help'])
    expect(said.code).toBe(EXIT.ok)
    expect(said.out.split('\n')[0]).toBe(USAGE)
    expect(said.out).toContain('registry.npmjs.org')
    expect(said.out).toContain(`${OFF}=1`)
    expect(registry.got).toEqual([])
  })

  it('stands in the list of commands with one line, under the heading of the commands that run the app', () => {
    const running = topHelp().split('\n\n').find((section) => section.startsWith(`Running ${NAME.display}`)) ?? ''
    expect(running.split('\n').filter((line) => /^ {2}update /.test(line))).toHaveLength(1)
  })
})
