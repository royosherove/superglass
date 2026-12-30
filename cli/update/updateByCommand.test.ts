import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { typedLine } from '../ask'
import type { Outcome } from '../command'
import { EXIT } from '../errors'
import { installSkill } from '../skill'
import { checkedOf } from './checked'
import { beforeSaid, REFRESH, stoppingSaid } from './installSaid'
import { globalCopyIn, nodeIn, npmIn, projectCopyIn } from './madeUp'
import { appIn, npmError, standInNpm } from './npmStandIn'
import type { Npm } from './npmStandIn'
import { planOf } from './plan'
import type { Plan } from './plan'
import { updateByCommand } from './updateByCommand'

/** `superglass update` from the answer of the check on, on made-up copies with a stand-in for npm. What a person types is handed by the row. */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))
const types = (line: string) => vi.mocked(typedLine).mockResolvedValueOnce(line)
beforeEach(() => {
  vi.mocked(typedLine).mockClear()
})

let folder: string
beforeAll(async () => {
  folder = realpathSync(await mkdtemp(path.join(tmpdir(), 'update-command-')))
})
afterAll(() => rm(folder, { recursive: true, force: true }))

const APP = { url: 'http://127.0.0.1:4317', pid: 77, startedBy: null }

interface Row {
  npm?: Npm | null
  yes?: boolean
  json?: boolean
  project?: boolean
  /** Changes the plan at its first, its second … making. */
  plan?: (plan: Plan, making: number) => Plan
  before?: (root: string, home: string) => unknown
}

/** One `superglass update` of 0.3.0 where 0.4.0 is out. */
async function update(name: string, { npm = standInNpm(), yes = false, json = false, project = false, plan: turned = (plan) => plan, before }: Row = {}): Promise<{ said: Outcome; err: string[]; root: string; home: string; version: () => unknown }> {
  const place = path.join(folder, name)
  const home = path.join(place, 'home')
  const root = project ? projectCopyIn(path.join(place, 'project')) : globalCopyIn(path.join(place, 'prefix'), false)
  appIn(root, '0.3.0')
  const node = nodeIn(path.join(place, 'node'))
  npmIn(path.join(place, 'node', 'lib', 'node_modules'))
  mkdirSync(home)
  await before?.(root, home)
  const err: string[] = []
  const io = { out: () => undefined, err: (text: string) => err.push(...text.split('\n')), outBytes: () => undefined, readStdin: async () => '', env: { HOME: home }, cwd: place, home, ...(npm === null ? {} : { installer: npm.run }) }
  const checked = checkedOf({ copy: { version: '0.3.0', installed: project ? 'local' : 'global', root }, latest: '0.4.0', asked: '2026-01-01T00:00:00.000Z', registry: 'registry.npmjs.org' })
  let making = 0
  const planned = async (): Promise<Plan> =>
    turned(await planOf({ copy: { version: '0.3.0', root, skill: path.join(root, 'skills', 'superglass') }, latest: '0.4.0', registry: 'https://registry.npmjs.org', node, windows: false, uncommitted: async () => false, asRoot: false, home, app: { url: 'http://127.0.0.1:1', health: async () => null, mine: () => true } }), (making += 1))
  const said = await updateByCommand({ io, json, yes, said: { json: checked, text: ['Superglass 0.4.0 is out. You have 0.3.0.', 'To update, run:', checked.line].join('\n') }, planned, windows: false })
  return { said, err, root, home, version: () => (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: unknown }).version }
}

describe('superglass update, for a copy that the app updates', () => {
  it('says what it will do, asks once, says each step with the line that repairs the copy before the one that can break it, and at its end what to do next', async () => {
    types(' Y ')
    const { said, err, root, home, version } = await update('asked', { before: (from, to) => installSkill(path.join(from, 'skills', 'superglass'), path.join(to, '.claude', 'skills', 'superglass'), false), npm: standInNpm({ app: { skill: 'New.' } }) })
    const skill = path.join(home, '.claude', 'skills', 'superglass')
    expect(err).toEqual([
      'Superglass 0.4.0 is out. You have 0.3.0.',
      `This installs Superglass 0.4.0 in ${root}.`,
      'npm fetches it from registry.npmjs.org, and it is tried in a folder of its own before this copy is touched.',
      `The skill of your agents is written again if it changed: ${skill}`,
      'Update now? Type y, then Enter. Anything else installs nothing.',
      'Fetching 0.4.0. This can take a few minutes.',
      'Checking that it runs on this computer.',
      'Installing it.',
      'If this step is cut off, this line repairs the copy:',
      expect.stringMatching(/^ {2}.*npm-cli\.js install '@inceptionstack\/superglass@0\.4\.0' --global --prefix /),
      'Checking the copy in its place.',
    ])
    expect(said.exit).toBe(EXIT.ok)
    expect(said.text.split('\n')).toEqual(['Superglass 0.4.0 is installed. You had 0.3.0.', `The skill in ${skill} was written again.`, expect.stringMatching(/^To start it: .* start$/), REFRESH, 'To go back to 0.3.0, run: npm install -g @inceptionstack/superglass@0.3.0'])
    expect(version()).toBe('0.4.0')
    expect(typedLine).toHaveBeenCalledTimes(1)
  })

  it.each(['', 'n', 'yes', 'yy'])('installs nothing for the line "%s"', async (line) => {
    types(line)
    const npm = standInNpm()
    const { said, version } = await update(`line ${line}`, { npm })
    expect(said).toMatchObject({ exit: EXIT.refused, text: 'Nothing was installed.', json: { update: { state: 'refused', because: 'said-no' } } })
    expect([npm.got.length, version()]).toEqual([0, '0.3.0'])
  })

  it('with a yes typed with the command asks nothing; with --json it says nothing on standard error and prints the end as one object', async () => {
    const plain = await update('yes', { yes: true })
    expect(plain.err).not.toContain('Update now? Type y, then Enter. Anything else installs nothing.')
    const { said, err } = await update('json', { yes: true, json: true })
    expect(err).toEqual([])
    expect(said.json).toMatchObject({ package: '@inceptionstack/superglass', version: '0.3.0', state: 'newer', latest: '0.4.0', plan: { to: '0.4.0', does: 'install' }, update: { state: 'installed', version: '0.4.0', skills: [], picturesLost: false, refresh: REFRESH } })
    expect(typedLine).not.toHaveBeenCalled()
  })

  it('for a copy in a project names the project, that its package.json and its lock file change, and what npm removes there', async () => {
    const { said, err } = await update('in a project', { yes: true, project: true })
    expect(err[1]).toBe(`This installs Superglass 0.4.0 in the project ${path.join(folder, 'in a project', 'project')}. Its package.json and its lock file change.`)
    expect(said.text.split('\n').at(-1)).toBe(`To go back to 0.3.0, run this in ${path.join(folder, 'in a project', 'project')}: npm install @inceptionstack/superglass@0.3.0`)
    expect(err[2]).toBe('npm also removes from its node_modules every package that its package.json does not ask for, such as one that you linked or copied there.')
    expect(said.exit).toBe(EXIT.ok)
  })

  it.each([['a global copy', false], ['a copy in a project', true]])('has the lines before the question as one text out of the plan alone, for %s', async (name, project) => {
    const { said, err } = await update(`the text for ${name}`, { yes: true, project })
    const text = beforeSaid((said.json as { plan: Plan }).plan)
    expect(text.split('\n')).toEqual(err.slice(1, 1 + text.split('\n').length))
    expect(text).toContain('npm fetches it from registry.npmjs.org, and it is tried')
  })

  it('says that the package that draws pictures went with the old copy, where it lay inside it', async () => {
    const { said } = await update('pictures', { yes: true, before: (root) => mkdirSync(path.join(root, 'node_modules', 'playwright-core')) })
    expect(said.text).toContain('The package playwright-core, which draws pictures, lay inside the old copy and went with it.')
    expect(said.json).toMatchObject({ update: { picturesLost: true } })
  })
})

describe('superglass update, where nothing is installed or something fails', () => {
  it('begins nothing while an app of this copy runs: it gives the two commands to type, also where the app began while the question stood', async () => {
    const npm = standInNpm()
    const runs = await update('runs', { npm, plan: (plan) => ({ ...plan, app: APP }) })
    expect(runs.said.exit).toBe(EXIT.refused)
    expect(runs.said.text.split('\n')).toEqual([
      'Superglass 0.4.0 is out. You have 0.3.0.',
      'An app of this copy runs at http://127.0.0.1:4317 (process 77), and an update replaces its files. Stop it first, then update:',
      expect.stringMatching(/^ {2}\S.* stop$/),
      expect.stringMatching(/^ {2}\S.* update$/),
    ])
    expect(typedLine).not.toHaveBeenCalled()
    types('y')
    const since = await update('runs since', { npm, plan: (plan, making) => (making === 1 ? plan : { ...plan, app: { ...APP, startedBy: 'mcp' } }) })
    expect(since.said).toMatchObject({ exit: EXIT.refused, json: { update: { because: 'app-runs', says: expect.stringContaining('end that program first, such as the session of an agent') } } })
    expect(npm.got).toEqual([])
  })

  it('says why it does not install and the command that does, with no command where another tool keeps the project', async () => {
    const root = await update('as root', { plan: (plan) => ({ ...plan, does: 'line', because: 'root' }) })
    expect(root.said).toMatchObject({ exit: EXIT.refused, text: ['Superglass 0.4.0 is out. You have 0.3.0.', 'This command runs as root, and the app installs nothing as root.', 'To update, run:', 'npm install -g @inceptionstack/superglass@0.4.0'].join('\n') })
    const yarn = await update('yarn', { project: true, before: (at) => writeFileSync(path.resolve(at, '..', '..', '..', 'yarn.lock'), '') })
    expect(yarn.said).toMatchObject({ exit: EXIT.refused, text: expect.stringContaining('nother tool than npm keeps the packages of') })
    expect(yarn.said.text).not.toContain('npm install')
  })

  it('for a member of a workspace says which folder keeps it, and the line to type in the project, and starts no npm', async () => {
    const npm = standInNpm()
    const top = path.join(folder, 'member')
    const { said } = await update('member', { npm, yes: true, project: true, before: () => writeFileSync(path.join(top, 'pnpm-workspace.yaml'), '') })
    const says = `${top}, above ${path.join(top, 'project')}, has the file pnpm-workspace.yaml. The two may share their packages, so the app does not install it there.`
    // The project of these rows has a lock file of npm.
    expect(said).toMatchObject({ exit: EXIT.refused, text: ['Superglass 0.4.0 is out. You have 0.3.0.', says, 'To update, run:', 'npm install @inceptionstack/superglass@0.4.0'].join('\n'), json: { update: { state: 'refused', because: 'workspace', says } } })
    expect(npm.got).toEqual([])
    const pnpm = await update('member of pnpm', { yes: true, project: true, before: (at) => {
      const project = path.resolve(at, '..', '..', '..')
      rmSync(path.join(project, 'package-lock.json'))
      writeFileSync(path.join(project, '..', 'pnpm-workspace.yaml'), '')
    } })
    expect(pnpm.said.text.split('\n').at(-1)).toBe('pnpm add @inceptionstack/superglass@0.4.0')
  })

  it('ends with 1 where it failed: nothing was changed, or the line that repairs the copy', async () => {
    const same = await update('failed', { yes: true, npm: standInNpm({ first: () => npmError('ETARGET') }) })
    expect(same.said).toMatchObject({ exit: EXIT.failed, text: 'npm did not finish: registry.npmjs.org does not have it (ETARGET). Nothing was changed: Superglass 0.3.0 is as it was.' })
    const root = path.join(folder, 'broken', 'prefix', 'lib', 'node_modules', '@inceptionstack', 'superglass')
    const broken = await update('broken', { yes: true, npm: standInNpm({ second: () => {
      rmSync(path.join(root, 'dist'), { recursive: true })
      return npmError('ENOSPC')
    } }) })
    expect(broken.said.exit).toBe(EXIT.failed)
    expect(broken.said.text.split('\n')).toEqual([`npm did not finish: the disk is full (ENOSPC). The copy in ${root} may be broken. To repair it, run:`, expect.stringMatching(/^ {2}.*npm-cli\.js install '@inceptionstack\/superglass@0\.4\.0' /)])
    expect(broken.said.json).toMatchObject({ update: { state: 'failed', changed: 'maybe' } })
  })

  it.each(['stdout', 'stderr'] as const)('goes on where the terminal closed and %s cannot be written, so that npm puts the copy back', async (to) => {
    const { said } = await update(`closed ${to}`, { yes: true, npm: standInNpm({ first: (run) => new Promise((resolve) => {
      run.gone?.addEventListener('abort', () => resolve({ by: 'called-off', code: null, out: '', tail: '' }))
      process.emit('SIGHUP')
      process[to].emit('error', Object.assign(new Error('write EIO'), { code: 'EIO' }))
    }) }) })
    expect(said.text).toBe('It was stopped. Nothing was changed: Superglass 0.3.0 is as it was.')
    process[to].emit('error', new Error('write EIO'))
  })

  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('%s calls npm off and does not end the command before it says how the copy stands', async (signal) => {
    const listeners = process.listenerCount(signal)
    const { said, err } = await update(`by ${signal}`, { yes: true, npm: standInNpm({ first: (run) => new Promise((resolve) => {
      run.gone?.addEventListener('abort', () => resolve({ by: 'called-off', code: null, out: '', tail: '' }))
      process.emit(signal)
      process.emit(signal)
    }) }) })
    expect(said).toMatchObject({ exit: EXIT.failed, text: 'It was stopped. Nothing was changed: Superglass 0.3.0 is as it was.' })
    expect(err.slice(-2)).toEqual([stoppingSaid('fetching', false), stoppingSaid('fetching', true)])
    expect(process.listenerCount(signal)).toBe(listeners)
  })

  it('a signal while npm lays the copy, and each one after it, says that npm needs its time; with --json none says anything', async () => {
    const npm = (): Npm => standInNpm({ second: () => {
      for (let nth = 0; nth < 3; nth += 1) process.emit('SIGINT')
      return { by: 'called-off', code: null, out: '', tail: '' }
    } })
    const { said, err } = await update('while it lays', { yes: true, npm: npm() })
    expect(said.text).toBe('It was stopped. Nothing was changed: Superglass 0.3.0 is as it was.')
    const from = err.indexOf(stoppingSaid('installing', false))
    expect(err.slice(from, from + 3)).toEqual([stoppingSaid('installing', false), stoppingSaid('installing', true), stoppingSaid('installing', true)])
    expect((await update('while it lays, as an object', { yes: true, json: true, npm: npm() })).err).toEqual([])
  })

  it('installs nothing where the streams hand it nothing that installs', async () => {
    expect((await update('handed nothing', { yes: true, npm: null })).said).toMatchObject({ exit: EXIT.unavailable, text: 'This run was handed nothing that installs. Nothing was installed.' })
  })
})
