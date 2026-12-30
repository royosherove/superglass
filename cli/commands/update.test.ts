import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { runningAt } from '../../src/api/runningAt.mjs'
import { variableWritten } from '../../src/api/variables.mjs'
import { NAME, NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { packageRoot, packageVersion } from '../paths'
import { run, topHelp } from '../run'
import { says, startRegistry } from '../update/registryStandIn'
import type { Registry } from '../update/registryStandIn'
import { NOTHING_INSTALLED } from './pack'

/**
 * `superglass update --check` and `--dry-run` as a command line, against a stand-in registry: no case here
 * reaches a network. Each runs with a home and a folder of its own and with an environment of its own, and is
 * handed an installer that no command may call.
 */

let root: string
let registry: Registry
/** A second stand-in, which a setting of npm names: nothing may ask it. */
let other: Registry

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-update-'))
  mkdirSync(path.join(root, 'home'))
  mkdirSync(path.join(root, 'work'))
  // The logs of apps in the background are looked for in the temporary folder: this file has one of its own.
  mkdirSync(path.join(root, 'temporary'))
  vi.stubEnv('TMPDIR', path.join(root, 'temporary'))
  registry = await startRegistry()
  other = await startRegistry()
})
afterAll(async () => {
  vi.unstubAllEnvs()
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
const USAGE = `${NAME.command} update [--yes] | --check | --dry-run [--json]`

/** Every plan that a command handed to the installer of a row: none may. */
const installed: unknown[] = []
afterEach(() => expect(installed).toEqual([]))

/** One command line with a folder and a home of its own; `asks` hands it the stand-in, and without it the streams hand it nobody to ask. */
async function typed(args: string[], { env = {}, asks = true, terminal = false }: { env?: NodeJS.ProcessEnv; asks?: boolean; terminal?: boolean } = {}) {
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
    ...(terminal ? { inIsTerminal: true, errIsTerminal: true } : {}),
    ...(asks ? { registry: { address: registry.address, dial: registry.dial } } : {}),
    installer: (plan) => {
      installed.push(plan)
      return Promise.reject(new Error('a command called the installer'))
    },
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
    expect(JSON.parse(none.out)).toMatchObject({ check: 'on', state: 'unknown', latest: null, line: null, whatsNew: [] })
  })

  it('says what is new in the version that is out, in words and as a key of the object', async () => {
    registry.answerWith(says(200, { 'content-type': 'application/json' }, JSON.stringify({ version: '99.0.0', whatsNew: [{ version: '99.0.0', lines: ['Boats have sails.'] }] })))
    expect((await typed(['update', '--check'])).out).toContain('\n\nWhat is new in 99.0.0:\n- Boats have sails.\n\n')
    expect(JSON.parse((await typed(['update', '--check', '--json'])).out)).toMatchObject({ whatsNew: [{ version: '99.0.0', lines: ['Boats have sails.'] }] })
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

describe('superglass update --dry-run', () => {
  /** No app is looked for at the usual address: nothing listens on port 1. */
  const NO_APP = { [variableWritten('SERVER')]: 'http://127.0.0.1:1' }
  const KEYS = ['package', 'from', 'to', 'installed', 'root', 'does', 'because', 'npm', 'mayWrite', 'cannotWrite', 'workspace', 'stage', 'skills', 'app']

  it('says the lines of --check, then how this copy is installed, and last that nothing was installed: one request, and no npm command for a copy that is no global one', async () => {
    const checked = await typed(['update', '--check'])
    registry.reset()
    registry.latestIs('99.0.0')
    const said = await typed(['update', '--dry-run'], { env: NO_APP })
    expect(said.code).toBe(EXIT.ok)
    expect(said.err).toBe(checked.err)
    expect(said.out.split('\n')).toEqual([...checked.out.split('\n'), `This copy: ${packageVersion()}, installed as source (it is the repository), in ${packageRoot()}`, NOTHING_INSTALLED])
    expect(said.out).not.toContain('npm-cli.js')
    expect(registry.got).toHaveLength(1)
  })

  it('with --json prints the object of --check, key by key, with dryRun and the plan after them', async () => {
    const checked = JSON.parse((await typed(['update', '--check', '--json'])).out) as Record<string, unknown>
    const said = await typed(['update', '--dry-run', '--json'], { env: NO_APP })
    expect(said).toMatchObject({ code: EXIT.ok, err: '' })
    const { dryRun, plan, ...rest } = JSON.parse(said.out) as Record<string, unknown> & { plan: Record<string, unknown> }
    expect(Object.keys(JSON.parse(said.out) as object)).toEqual([...Object.keys(checked), 'dryRun', 'plan'])
    expect({ ...rest, asked: null }).toEqual({ ...checked, asked: null })
    expect(dryRun).toBe(true)
    expect(Object.keys(plan)).toEqual(KEYS)
    expect(plan).toMatchObject({ package: NPM_PACKAGE, from: packageVersion(), to: '99.0.0', installed: 'source', root: packageRoot(), does: 'line', because: 'not-global', mayWrite: null, app: null })
    expect(plan.npm).toMatchObject({ prefix: null, registry: registry.address, args: null })
    expect(plan.stage).toBe(path.join(root, 'home', path.dirname(TECH.homeSettings.written), 'update'))
  })

  it('asks nothing with the variable set, says the plan all the same with no version, and ends as --check does', async () => {
    const env = { ...NO_APP, [OFF]: '1' }
    const said = await typed(['update', '--dry-run'], { env })
    expect(said).toMatchObject({ code: EXIT.ok, err: '' })
    expect(said.out.split('\n')).toEqual([`${OFF} is set: nothing was asked.`, expect.stringMatching(/^This copy: /), NOTHING_INSTALLED])
    const object = JSON.parse((await typed(['update', '--dry-run', '--json'], { env })).out) as { plan: unknown }
    expect(object).toMatchObject({ check: 'off', why: 'variable', dryRun: true })
    expect(object.plan).toMatchObject({ to: null, does: 'nothing', because: 'no-version' })
    expect(registry.got).toEqual([])
  })

  it('says the plan with no version where no answer came, and ends with 5 as --check does', async () => {
    const said = await typed(['update', '--dry-run', '--json'], { env: NO_APP, asks: false })
    expect(said.code).toBe(EXIT.unavailable)
    expect((JSON.parse(said.out) as { plan: unknown }).plan).toMatchObject({ to: null, does: 'nothing', npm: { registry: null, args: null } })
  })

  it('finds an app of this copy on a port that nobody named, by the log that it was started with', async () => {
    const app = createServer((_req, res) => void res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, name: 'arch3d', api: 1, workspace: path.join(root, 'bakery'), pid: 77 })))
    await new Promise<void>((listening) => app.listen(0, '127.0.0.1', listening))
    const url = `http://127.0.0.1:${(app.address() as AddressInfo).port}`
    const log = path.join(root, 'temporary', 'superglass-serve-1.log')
    writeFileSync(log, runningAt(url))
    try {
      expect(JSON.parse((await typed(['update', '--dry-run', '--json'], { env: NO_APP })).out)).toMatchObject({ plan: { app: { url, pid: 77, startedBy: null } } })
    } finally {
      await rm(log)
      await new Promise((closed) => app.close(closed))
    }
  })

  it('does not go with --check: the command line is wrong, names the two and asks nothing', async () => {
    const said = await typed(['update', '--check', '--dry-run'], { env: NO_APP })
    expect(said.code).toBe(EXIT.usage)
    expect(said.out).toBe('')
    expect(said.err).toContain(`--check and --dry-run do not go together: give one of them.\nUsage: ${USAGE}`)
    expect(registry.got).toEqual([])
  })

  it('leaves the home and the folder as they were, byte for byte, in every state: the folder where a release would be tried is named and not made', async () => {
    const before = onDisk()
    await typed(['update', '--dry-run'], { env: NO_APP })
    await typed(['update', '--dry-run', '--json'], { env: NO_APP, asks: false })
    await typed(['update', '--dry-run'], { env: { ...NO_APP, [OFF]: '1' } })
    expect(onDisk()).toEqual(before)
  })

  it('--help names the option and says that nothing is installed', async () => {
    const { out } = await typed(['update', '--help'])
    expect(out).toContain('  --dry-run ')
    expect(out).toContain('it installs nothing')
  })
})

describe('superglass update', () => {
  const NO_APP = { [variableWritten('SERVER')]: 'http://127.0.0.1:1' }

  it('needs a yes typed with it where nobody can be asked, and for --json: it says so before it asks the registry', async () => {
    const said = await typed(['update'])
    expect(said).toMatchObject({ code: EXIT.usage, out: '' })
    expect(said.err).toMatch(/Nobody can be asked here: to update without a question, type: .* update --yes\n/)
    expect(said.err).toContain(`Usage: ${USAGE}`)
    const json = await typed(['update', '--json'], { terminal: true })
    expect(json.code).toBe(EXIT.usage)
    expect(`${json.out}${json.err}`).toContain('needs --yes, --check or --dry-run.')
    for (const beside of ['--check', '--dry-run']) expect((await typed(['update', '--yes', beside])).code).toBe(EXIT.usage)
    expect(registry.got).toEqual([])
  })

  it('installs nothing over the repository: it says why, and the command that updates it', async () => {
    const said = await typed(['update', '--yes'], { env: NO_APP })
    expect(said.code).toBe(EXIT.refused)
    expect(said.out.split('\n')).toEqual([`${NAME.display} 99.0.0 is out. You have ${packageVersion()}.`, 'The app does not update a copy that was installed this way.', expect.stringMatching(/^To update, run this in /), 'git pull && npm install && npm run build'])
    const json = await typed(['update', '--yes', '--json'], { env: NO_APP })
    expect(json).toMatchObject({ code: EXIT.refused, err: '' })
    const object = JSON.parse(json.out) as Record<string, unknown>
    expect(object).toMatchObject({ state: 'newer', latest: '99.0.0', plan: { does: 'line' }, update: { state: 'refused', because: 'not-global' } })
    expect(Object.keys(object).slice(-2)).toEqual(['plan', 'update'])
  })

  it('has nothing to do where this copy is the newest, says that no answer came with 5, and asks and installs nothing with the variable set', async () => {
    registry.latestIs(packageVersion())
    const newest = await typed(['update', '--yes'], { env: NO_APP })
    expect(newest).toMatchObject({ code: EXIT.ok, out: `${NAME.display} ${packageVersion()} is the newest.` })
    expect(await typed(['update', '--yes'], { env: NO_APP, asks: false })).toMatchObject({ code: EXIT.unavailable })
    registry.reset()
    expect(await typed(['update', '--yes'], { env: { ...NO_APP, [OFF]: '1' } })).toEqual({ code: EXIT.refused, out: `${OFF} is set: nothing was asked. Nothing was installed.`, err: '' })
    expect(registry.got).toEqual([])
  })
})
