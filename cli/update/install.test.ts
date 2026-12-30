import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { quoted } from '../host/shellWord'
import { skillDir } from '../paths'
import { installSkill } from '../skill'
import { keptFolder, noteSkill } from '../skillNote'
import { installUpdate, lineToType } from './install'
import type { InstallEnd, InstallParts, InstallStep } from './install'
import { globalCopyIn, nodeIn, npmIn, projectCopyIn } from './madeUp'
import { appIn, laidAt, layAs, npmError, standInNpm, valueOf } from './npmStandIn'
import type { Npm } from './npmStandIn'
import { planOf } from './plan'
import type { Plan } from './plan'
import { LEFT_AFTER_MS } from './updateStage'

/** Installing an update, on made-up folders with a stand-in for npm: no row starts npm, reaches a network or writes outside its own folder. */

let folder: string
beforeAll(async () => {
  folder = realpathSync(await mkdtemp(path.join(tmpdir(), 'update-install-')))
})
afterAll(() => rm(folder, { recursive: true, force: true }))

const REGISTRY = 'https://registry.npmjs.org'

interface Made {
  plan: Plan
  root: string
  prefix: string
  home: string
  updates: string
}

/** A made-up computer: a whole global copy of 0.3.0, a Node with npm beside it, and a home. The plan is for 0.4.0. */
async function made(name: string, home = path.join(folder, name, 'home'), before: (home: string, skill: string) => Promise<unknown> = async () => undefined): Promise<Made> {
  const place = path.join(folder, name)
  const prefix = path.join(place, 'prefix')
  const root = globalCopyIn(prefix, false)
  appIn(root, '0.3.0')
  const node = nodeIn(path.join(place, 'node'))
  npmIn(path.join(place, 'node', 'lib', 'node_modules'))
  if (!existsSync(home)) mkdirSync(home)
  const skill = path.join(root, 'skills', TECH.skill.written)
  await before(home, skill)
  const plan = await planOf({ copy: { version: '0.3.0', root, skill }, latest: '0.4.0', registry: REGISTRY, node, windows: false, uncommitted: undefined, asRoot: false, home, app: { url: 'http://127.0.0.1:1', health: async () => null, mine: () => true } })
  return { plan, root, prefix, home, updates: path.join(home, path.dirname(TECH.homeSettings.written), 'update') }
}

async function install({ plan }: Made, npm: Npm, parts: Partial<InstallParts> = {}): Promise<{ end: InstallEnd; steps: InstallStep[] }> {
  const steps: InstallStep[] = []
  const end = await installUpdate(plan, { says: (step) => steps.push(step), run: npm.run, env: { HOME: '/srv/home', MADE_UP_TOKEN: 'held' }, windows: false, ...parts })
  return { end, steps }
}

/** The same computer with the copy in a project that names it. */
async function madeInProject(name: string): Promise<Made & { project: string }> {
  const own = await made(name)
  const project = path.join(folder, name, 'project')
  const root = projectCopyIn(project)
  appIn(root, '0.3.0')
  const facts = { copy: { version: '0.3.0', root, skill: skillDir() }, latest: '0.4.0', registry: REGISTRY, node: own.plan.npm.node, windows: false, uncommitted: undefined, asRoot: false, home: own.home, app: { url: 'http://127.0.0.1:1', health: async () => null, mine: () => true } }
  return { ...own, root, project, plan: await planOf({ ...facts, uncommitted: async () => false }) }
}

const versionAt = (root: string): unknown => (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: unknown }).version

/** Holds that an update failed at a step with the copy as it was, and that it left nothing behind. */
function untouched({ root, updates }: Made, end: InstallEnd, at: InstallStep, why: string): void {
  expect(end).toEqual({ state: 'failed', at, changed: 'nothing', says: `${why} Nothing was changed: Superglass 0.3.0 is as it was.`, repair: null })
  expect(versionAt(root)).toBe('0.3.0')
  if (existsSync(updates)) expect(readdirSync(updates)).toEqual([])
}

describe('an update of a global copy', () => {
  it('fetches the version, proves it, installs it in place, proves it again, and leaves neither a stage nor a lock', async () => {
    const own = await made('whole')
    const npm = standInNpm()
    const { end, steps } = await install(own, npm)
    expect(end).toEqual({ state: 'installed', version: '0.4.0', skills: [] })
    expect(steps).toEqual(['waiting', 'fetching', 'proving', 'installing', 'checking', 'skill'])
    expect(versionAt(own.root)).toBe('0.4.0')
    expect(readdirSync(own.updates)).toEqual([])
    expect(npm.proofs).toHaveLength(2)
  })

  it('hands npm a list of arguments: the exact version, first with a prefix in the stage and then with the one of this copy, no scripts, no settings, and one cache for both', async () => {
    const own = await made('arguments')
    const npm = standInNpm()
    await install(own, npm)
    const [first, second] = npm.got
    const stage = first.cwd
    expect(path.dirname(stage)).toBe(own.updates)
    const besides = [`--@inceptionstack:registry=${REGISTRY}`, '--userconfig', path.join(stage, 'npmrc'), '--globalconfig', path.join(stage, 'npmrc-global'), '--cache', path.join(stage, 'cache'), `--logs-dir=${path.join(stage, 'cache', '_logs')}`, '--prefer-offline']
    expect(second.args).toEqual([own.plan.npm.cli, ...(own.plan.npm.args ?? []), ...besides])
    expect(first.args).toEqual(second.args.map((word) => (word === own.prefix ? path.join(stage, 'prefix') : word)))
    expect(first.args).toEqual(expect.arrayContaining([`${NPM_PACKAGE}@0.4.0`, '--ignore-scripts', '--no-audit']))
    for (const run of npm.got) expect(run).toMatchObject({ file: own.plan.npm.node, ms: 300_000, env: { HOME: '/srv/home' } })
    for (const run of [...npm.got, ...npm.proofs]) expect(Object.keys(run.env)).toEqual(['HOME'])
  })

  it('gives npm a minute to end in peace while it lays the copy, and no other program more time than it had', async () => {
    const npm = standInNpm()
    await install(await made('in peace'), npm)
    expect([...npm.got, ...npm.proofs].map(({ endsWithin }) => endsWithin)).toEqual([undefined, 60_000, undefined, undefined])
  })

  it('installs where this copy stands, whatever prefix the settings of npm in the home and the environment name', async () => {
    const own = await made('prefix')
    const other = path.join(folder, 'prefix', 'other')
    writeFileSync(path.join(own.home, '.npmrc'), `prefix=${other}\n`)
    const npm = standInNpm()
    const { end } = await install(own, npm, { env: { HOME: own.home, npm_config_prefix: other } })
    expect(end.state).toBe('installed')
    expect(valueOf(npm.got[1].args, '--prefix')).toBe(own.prefix)
    expect(versionAt(own.root)).toBe('0.4.0')
    expect(existsSync(other)).toBe(false)
  })

  it('makes the stage for this person alone, with an empty file for each of the two settings of npm', async () => {
    const own = await made('alone')
    const modes: number[] = []
    let settings = ['none']
    await install(own, standInNpm({
      first: (run) => {
        modes.push(statSync(own.updates).mode & 0o777, statSync(run.cwd).mode & 0o777)
        settings = ['--userconfig', '--globalconfig'].map((option) => readFileSync(valueOf(run.args, option), 'utf8'))
        return npmError('E404')
      },
    }))
    expect(modes).toEqual([0o700, 0o700])
    expect(settings).toEqual(['', ''])
  })
})

describe('an update that ends before anything that runs is touched', () => {
  it.each([
    ['a version that is gone', npmError('ETARGET'), 'npm did not finish: registry.npmjs.org does not have it (ETARGET).'],
    ['a full disk', npmError('ENOSPC'), 'npm did not finish: the disk is full (ENOSPC).'],
    ['files that are not what the registry describes', npmError('EINTEGRITY'), 'npm did not finish: what came is not what registry.npmjs.org describes (EINTEGRITY).'],
    ['an error without a sentence', npmError('EUSAGE'), 'npm ended with the error EUSAGE.'],
    ['an end without an error', { by: 'itself', code: 7, out: '', tail: 'a line' }, 'npm ended with the exit code 7 and named no error.'],
    ['five minutes', { by: 'time', code: null, out: '', tail: '' }, 'npm was not done after 5 minutes and was ended.'],
    ['a damaged package', npmError('Z_DATA_ERROR'), 'npm did not finish: what came is not what registry.npmjs.org describes (Z_DATA_ERROR).'],
    ['a package that is no archive', npmError('TAR_BAD_ARCHIVE'), 'npm did not finish: what came is not what registry.npmjs.org describes (TAR_BAD_ARCHIVE).'],
    ['an error of a name that nobody foresaw', npmError('UNABLE_TO_VERIFY'), 'npm ended with the error UNABLE_TO_VERIFY.'],
    ['Ctrl+C', { by: 'called-off', code: null, out: '', tail: '' }, 'It was stopped.'],
    ['an npm that does not start', { by: 'not-started', code: null, out: '', tail: '' }, 'npm could not be started.'],
  ] as const)('%s: says why, and that nothing was changed', async (name, ended, why) => {
    const own = await made(`fetching ${name}`)
    const npm = standInNpm({ first: () => ended })
    const { end, steps } = await install(own, npm)
    untouched(own, end, 'fetching', why)
    expect(steps).toEqual(['waiting', 'fetching'])
    expect(npm.got).toHaveLength(1)
  })

  it('no network: says besides that the settings of npm are not used here, with the line that uses them', async () => {
    const own = await made('no network')
    const { end } = await install(own, standInNpm({ first: () => npmError('ENOTFOUND') }))
    expect(end).toEqual({
      state: 'failed',
      at: 'fetching',
      changed: 'nothing',
      says: 'npm did not finish: registry.npmjs.org was not reached (ENOTFOUND). Nothing was changed: Superglass 0.3.0 is as it was. The settings of npm on this computer, such as a proxy, are not used here. To update with them, run:',
      repair: [own.plan.npm.node, own.plan.npm.cli!, ...own.plan.npm.args!].map((word) => quoted(word, false, '')).join(' '),
    })
    expect(versionAt(own.root)).toBe('0.3.0')
  })

  const lays = (change: (root: string) => void) => (run: Parameters<Npm['run']>[0]) => {
    appIn(laidAt(run), '0.4.0')
    change(laidAt(run))
    return { by: 'itself', code: 0, out: '', tail: '' } as const
  }
  it.each([
    ['another version', (root: string) => appIn(root, '0.4.1'), 'What stands there is not version 0.4.0.'],
    ['another name', (root: string) => writeFileSync(path.join(root, 'package.json'), '{"name":"another","version":"0.4.0"}'), 'What stands there does not have the name of the app.'],
    ['a file that is missing', (root: string) => unlinkSync(path.join(root, 'dist', 'index.html')), 'A file of it is missing: dist/index.html.'],
    ['a package that is missing', (root: string) => rmSync(path.join(root, 'node_modules'), { recursive: true }), 'A package that it needs is missing.'],
    ['code that does not load', (root: string) => appIn(root, '0.4.0', { loads: false }), `Superglass 0.4.0 does not start with the Node of this computer (${process.version}).`],
    ['nothing', (root: string) => rmSync(root, { recursive: true }), 'npm ended without an error, and no copy of the app stands where it should.'],
    ['a link in the place of the copy', (root: string) => {
      renameSync(root, `${root}-elsewhere`)
      symlinkSync(`${root}-elsewhere`, root)
    }, 'Where the copy should stand is a link or a file.'],
  ] as const)('a stage with %s is not proven, and npm is not started for this copy', async (name, change, why) => {
    const own = await made(`proving ${name}`)
    const npm = standInNpm({ first: lays(change) })
    const { end } = await install(own, npm)
    untouched(own, end, 'proving', why)
    expect(npm.got).toHaveLength(1)
  })

  it('a home that is no folder, a file or a link where the folder of the app stands, and a plan that installs nothing: npm is never started', async () => {
    const npm = standInNpm()
    const plain = path.join(folder, 'plain')
    writeFileSync(plain, '')
    const noFolder = await made('home is a file', plain)
    untouched(noFolder, (await install(noFolder, npm)).end, 'waiting', `${path.dirname(noFolder.updates)} cannot be written (ENOTDIR).`)

    const linked = await made('linked')
    mkdirSync(path.join(folder, 'elsewhere'))
    symlinkSync(path.join(folder, 'elsewhere'), path.dirname(linked.updates))
    untouched(linked, (await install(linked, npm)).end, 'waiting', `${path.dirname(linked.updates)} is not a folder of yours: an update works only in one that is, and not through a link.`)
    expect(readdirSync(path.join(folder, 'elsewhere'))).toEqual([])

    const line = await made('line')
    untouched(line, (await install({ ...line, plan: { ...line.plan, does: 'line' } }, npm)).end, 'waiting', 'This copy cannot be updated by the app.')
    expect(npm.got).toEqual([])
  })

  it.each([
    ['is not there', () => undefined],
    ['leads to another file', (link: string, root: string) => symlinkSync(path.join(root, 'package.json'), link)],
  ])('a version whose command %s: it is found where the version was fetched', async (name, instead) => {
    const own = await made(`a command that ${name}`)
    const npm = standInNpm({ first: (run) => {
      const root = layAs(run)
      const link = path.join(valueOf(run.args, '--prefix'), 'bin', 'superglass')
      unlinkSync(link)
      instead(link, root)
      return { by: 'itself', code: 0, out: '', tail: '' }
    } })
    untouched(own, (await install(own, npm)).end, 'proving', 'Version 0.4.0 brings no working command superglass.')
    expect(npm.got).toHaveLength(1)
  })

  it('more than 2 GB: npm is ended, and nothing of what it fetched stays', async () => {
    const own = await made('without an end')
    const npm = standInNpm({ first: (run) => new Promise((resolve) => {
      run.gone?.addEventListener('abort', () => resolve({ by: 'called-off', code: null, out: '', tail: '' }))
      const cache = valueOf(run.args, '--cache')
      mkdirSync(cache)
      // Two files whose size is only said: they take no room on the disk.
      for (const name of ['one', 'two']) {
        writeFileSync(path.join(cache, name), '')
        truncateSync(path.join(cache, name), 1024 ** 3 + 1)
      }
    }) })
    untouched(own, (await install(own, npm)).end, 'fetching', 'npm fetched more than 2 GB for this version and was ended.')
    expect(npm.got).toHaveLength(1)
  })

  it('called off after the proof: the copy is not touched', async () => {
    const own = await made('called off')
    const off = new AbortController()
    const npm = standInNpm()
    const { end } = await install(own, { ...npm, run: async (run) => {
      const ended = await npm.run(run)
      if (npm.proofs.length === 1) off.abort()
      return ended
    } }, { gone: off.signal })
    untouched(own, end, 'proving', 'It was stopped.')
    expect(npm.got).toHaveLength(1)
  })
})

describe('an update that fails in the place of the copy', () => {
  it('called off while npm lays the copy: npm hears of it, and the copy that npm put back is said to be as it was', async () => {
    const own = await made('put back')
    const off = new AbortController()
    const aside = path.join(path.dirname(own.root), '.moved-aside')
    const { end } = await install(own, standInNpm({ second: async (run) => {
      renameSync(own.root, aside)
      off.abort()
      expect(run.gone?.aborted).toBe(true)
      renameSync(aside, own.root)
      return { by: 'called-off', code: null, out: '', tail: '' }
    } }), { gone: off.signal })
    untouched(own, end, 'checking', 'It was stopped.')
  })

  it('called off when npm was all but done: the version that npm laid whole is installed', async () => {
    const own = await made('all but done')
    const off = new AbortController()
    const { end } = await install(own, standInNpm({ second: (run) => {
      layAs(run)
      off.abort()
      return { by: 'called-off', code: 0, out: '', tail: '' }
    } }), { gone: off.signal })
    expect(end).toEqual({ state: 'installed', version: '0.4.0', skills: [] })
    expect(versionAt(own.root)).toBe('0.4.0')
  })

  it('called off in the middle, with npm ended by force: the line that repairs the copy is said', async () => {
    const own = await made('by force')
    const { end } = await install(own, standInNpm({ second: () => {
      rmSync(path.join(own.root, 'dist'), { recursive: true })
      return { by: 'called-off', code: null, out: '', tail: '' }
    } }))
    expect(end).toMatchObject({ state: 'failed', changed: 'maybe', says: `It was stopped. The copy in ${own.root} may be broken. To repair it, run:`, repair: lineToType(own.plan, false) })
  })

  it('says that nothing was changed where every file is as it was, a folder that npm moved aside and back again too', async () => {
    const own = await made('moved back')
    const { end, steps } = await install(own, standInNpm({
      second: () => {
        renameSync(own.root, `${own.root}-aside`)
        renameSync(`${own.root}-aside`, own.root)
        return npmError('EACCES')
      },
    }))
    untouched(own, end, 'checking', 'npm did not finish: it may not write where it had to (EACCES).')
    expect(steps.at(-1)).toBe('checking')
  })

  it.each([
    ['a file that is gone', (root: string) => unlinkSync(path.join(root, 'dist-server', 'cli.js'))],
    ['a file with other bytes of the same number', (root: string) => writeFileSync(path.join(root, 'dist-server', 'cli.js'), '##')],
    ['a copy that is gone', (root: string) => rmSync(root, { recursive: true })],
  ])('says that the copy may be broken, with the one line that repairs it: %s', async (name, change) => {
    const own = await made(`half ${name}`)
    const { end } = await install(own, standInNpm({
      second: () => {
        change(own.root)
        return npmError('EROFS')
      },
    }))
    expect(end).toEqual({
      state: 'failed',
      at: 'checking',
      changed: 'maybe',
      says: `npm did not finish: it may not write where it had to (EROFS). The copy in ${own.root} may be broken. To repair it, run:`,
      repair: [own.plan.npm.node, own.plan.npm.cli!, ...own.plan.npm.args!].map((word) => quoted(word, false, '')).join(' '),
    })
    expect(readdirSync(own.updates)).toEqual([])
  })

  it('does not take npm at its word: a copy that npm says it laid is proven in its place', async () => {
    const elsewhere = await made('elsewhere')
    const done = { by: 'itself', code: 0, out: '', tail: '' } as const
    untouched(elsewhere, (await install(elsewhere, standInNpm({ second: () => done }))).end, 'checking', 'What stands there is not version 0.4.0.')
    const broken = await made('broken')
    const { end } = await install(broken, standInNpm({ second: (run) => {
      appIn(laidAt(run), '0.4.0', { loads: false })
      return done
    } }))
    expect(end).toMatchObject({ state: 'failed', at: 'checking', changed: 'maybe' })
    const unlinked = await made('unlinked')
    expect((await install(unlinked, standInNpm({ second: (run) => {
      appIn(laidAt(run), '0.4.0')
      unlinkSync(path.join(unlinked.prefix, 'bin', 'superglass'))
      return done
    } }))).end).toMatchObject({ changed: 'maybe', says: expect.stringContaining('The command does not lead to the new copy.') })
  })

  it('ends with an answer where what it was handed fails: before the copy is touched nothing was changed, after it nobody knows', async () => {
    const boom = (): never => {
      throw new Error('made up')
    }
    const early = await made('early')
    untouched(early, (await install(early, standInNpm({ first: boom }))).end, 'fetching', 'The update stopped at an error that was not foreseen.')
    const late = await made('late')
    expect((await install(late, standInNpm({ second: boom }))).end).toMatchObject({ state: 'failed', at: 'installing', changed: 'maybe', repair: expect.stringContaining('0.4.0') })
    const deaf = await made('deaf')
    expect((await install(deaf, standInNpm(), { says: boom })).end.state).toBe('installed')
  })
})

describe('an update of a copy in a project', () => {
  it('proves the version in the stage as for every copy, and then runs npm in the project', async () => {
    const own = await madeInProject('in a project')
    const npm = standInNpm()
    expect((await install(own, npm)).end).toEqual({ state: 'installed', version: '0.4.0', skills: [] })
    expect(npm.got.map(({ cwd }) => cwd)).toEqual([path.dirname(valueOf(npm.got[0].args, '--cache')), own.project])
    expect(npm.got[0].args).toContain('--global')
    expect(npm.got[1].args).not.toContain('--global')
    // What a .npmrc of the project could turn is said to npm itself, and in the line to type as well.
    for (const word of ['--git=git', '--no-global', '--workspaces=false', '--save']) {
      expect(npm.got[1].args).toContain(word)
      expect(lineToType(own.plan, false)).toContain(` ${quoted(word, false, '')} `)
    }
    expect(valueOf(npm.got[1].args, '--prefix')).toBe(own.project)
    expect(versionAt(own.root)).toBe('0.4.0')
  })

  it('says that nothing was changed only where every package and the two files of the project are as they were', async () => {
    const same = await madeInProject('project as it was')
    untouched(same, (await install(same, standInNpm({
      second: () => {
        mkdirSync(path.join(same.project, 'node_modules', '.cache'))
        return npmError('EACCES')
      },
    }))).end, 'checking', 'npm did not finish: it may not write where it had to (EACCES).')
    const changes: Array<(project: string) => void> = [
      (project) => writeFileSync(path.join(project, 'package.json'), '{"dependencies":{"@inceptionstack/superglass":"^0.4.0"}}'),
      (project) => unlinkSync(path.join(project, 'package-lock.json')),
      (project) => mkdirSync(path.join(project, 'node_modules', 'another')),
    ]
    for (const [at, change] of changes.entries()) {
      const own = await madeInProject(`project changed ${at}`)
      const { end } = await install(own, standInNpm({
        second: () => {
          change(own.project)
          return npmError('EACCES')
        },
      }))
      expect(end, String(at)).toMatchObject({ state: 'failed', changed: 'maybe', repair: expect.stringContaining('--prefix') })
    }
  })

  it.each([['package-lock.json', true], ['npm-shrinkwrap.json', false]])('ends before npm runs in the project where %s is a pipe', async (file, stands) => {
    const own = await madeInProject(`a pipe for ${file}`)
    if (stands) unlinkSync(path.join(own.project, file))
    execFileSync('mkfifo', [path.join(own.project, file)])
    const npm = standInNpm()
    untouched(own, (await install(own, npm)).end, 'proving', 'The files of this copy cannot be read.')
    expect(npm.got).toHaveLength(1)
  })

  it('does not take npm at its word where the project no longer names the app', async () => {
    const own = await madeInProject('unnamed')
    const { end } = await install(own, standInNpm({
      second: (run) => {
        appIn(laidAt(run), '0.4.0')
        writeFileSync(path.join(own.project, 'package.json'), '{}')
        return { by: 'itself', code: 0, out: '', tail: '' }
      },
    }))
    expect(end).toMatchObject({ changed: 'maybe', says: expect.stringContaining('The package.json of the project does not name the new copy.') })
  })
})

describe('the skill of the agents after an update', () => {
  const NEW = { app: { skill: 'The skill of the new version.' } }
  const inHome = (home: string, agents: string): string => path.join(home, `.${agents}`, 'skills', TECH.skill.written)
  const text = (dir: string): string => readFileSync(path.join(dir, 'SKILL.md'), 'utf8')

  it('is written again where the copy is the one of the version that was replaced, and stays beside what a person added', async () => {
    const own = await made('skill current', undefined, async (home, skill) => {
      await installSkill(skill, inHome(home, 'claude'), false, 'the notes of this computer')
      writeFileSync(path.join(inHome(home, 'claude'), 'mine.md'), 'mine')
    })
    const dir = inHome(own.home, 'claude')
    const { end } = await install(own, standInNpm(NEW))
    expect(end).toEqual({ state: 'installed', version: '0.4.0', skills: [{ dir, wrote: true, line: null }] })
    expect(text(dir)).toContain('The skill of the new version.')
    expect(readdirSync(dir).sort()).toEqual(['LOCAL.md', 'SKILL.md', 'mine.md'])
    expect(existsSync(inHome(own.home, 'kiro'))).toBe(false)
  })

  it('is written again where an earlier version wrote it and noted it, and is left where a person changed it since, with the command that replaces it', async () => {
    const earlier = path.join(folder, 'the earlier skill')
    appIn(earlier, '0.2.0', { skill: 'The skill of long ago.' })
    const own = await made('skill earlier', undefined, async (home) => {
      const source = path.join(earlier, 'skills', TECH.skill.written)
      for (const agents of ['claude', 'agents', 'kiro']) await installSkill(source, inHome(home, agents), false)
      for (const agents of ['claude', 'agents']) await noteSkill(keptFolder(home), inHome(home, agents), source)
      writeFileSync(path.join(inHome(home, 'agents'), 'SKILL.md'), `${text(inHome(home, 'agents'))}A line of mine.\n`)
    })
    expect(own.plan.skills.map(({ there, writes }) => [there, writes])).toEqual([['changed', true], ['changed', false], ['changed', false]])
    const { end } = await install(own, standInNpm(NEW))
    const left = (agents: string, target: string): object => ({ dir: inHome(own.home, agents), wrote: false, line: expect.stringMatching(new RegExp(`^The skill in .* differs from the one of 0\\.3\\.0, and is left as it is\\. To replace it, run: .* skill install --target ${target} --force$`)) })
    expect(end).toMatchObject({ skills: [{ dir: inHome(own.home, 'claude'), wrote: true, line: null }, left('agents', 'codex'), left('kiro', 'kiro')] })
    expect(text(inHome(own.home, 'agents'))).toContain('A line of mine.')
    expect(text(inHome(own.home, 'kiro'))).toContain('The skill of long ago.')
    // What was written is noted: the next update knows it again.
    const again = await planOf({ copy: { version: '0.4.0', root: own.root, skill: path.join(earlier, 'skills', TECH.skill.written) }, latest: null, registry: null, node: own.plan.npm.node, windows: false, uncommitted: undefined, asRoot: false, home: own.home, app: { url: 'http://127.0.0.1:1', health: async () => null, mine: () => true } })
    expect(again.skills[0]).toMatchObject({ there: 'changed', writes: true })
  })

  it('is left where the new version brings a file under the name of one that a person added, and the line names that file', async () => {
    const lay = (mine: Record<string, string>) => async (home: string, skill: string): Promise<void> => {
      await installSkill(skill, inHome(home, 'claude'), false)
      mkdirSync(path.join(inHome(home, 'claude'), 'ref'))
      for (const [file, text] of Object.entries(mine)) writeFileSync(path.join(inHome(home, 'claude'), file), text)
    }
    const brings = { app: { ...NEW.app, skillFiles: { 'extra.md': 'of the app', 'ref/more.md': 'of the app' } } }
    const own = await made('skill beside', undefined, lay({ 'extra.md': 'my own notes', 'ref/mine.md': 'mine' }))
    const dir = inHome(own.home, 'claude')
    const { end } = await install(own, standInNpm(brings))
    expect(end).toMatchObject({ state: 'installed', skills: [{ dir, wrote: false, line: expect.stringMatching(/^The skill in .* is left as it is: the new version brings extra\.md, and what stands there under that name is yours\. Give yours another name first, or it is written over\. Then run: .* skill install --target claude --force$/) }] })
    expect(readFileSync(path.join(dir, 'extra.md'), 'utf8')).toBe('my own notes')
    expect(text(dir)).toContain('The skill.')
    // One with the very bytes that the new version brings is no person's text that could be lost.
    const same = await made('skill beside, the same', undefined, lay({ 'extra.md': 'of the app', 'mine.md': 'mine' }))
    expect((await install(same, standInNpm(brings))).end).toMatchObject({ skills: [{ wrote: true, line: null }] })
    expect(readFileSync(path.join(inHome(same.home, 'claude'), 'ref', 'more.md'), 'utf8')).toBe('of the app')
  })

  it('is not written where it did not change, and one that a person changed while the update worked is left', async () => {
    const lay = async (home: string, skill: string): Promise<void> => {
      await installSkill(skill, inHome(home, 'claude'), false)
    }
    const same = await made('skill same', undefined, lay)
    expect((await install(same, standInNpm())).end).toMatchObject({ skills: [{ wrote: false, line: null }] })
    const meanwhile = await made('skill meanwhile', undefined, lay)
    const file = path.join(inHome(meanwhile.home, 'claude'), 'SKILL.md')
    const npm = standInNpm(NEW)
    const { end } = await install(meanwhile, { ...npm, run: async (run) => {
      if (npm.got.length === 1) writeFileSync(file, `${readFileSync(file, 'utf8')}mine\n`)
      return npm.run(run)
    } })
    expect(end).toMatchObject({ state: 'installed', skills: [{ wrote: false, line: expect.stringContaining('is left as it is') }] })
    expect(readFileSync(file, 'utf8')).toMatch(/mine\n$/)
  })

  it('that cannot be written does not fail the update: the command that writes it is said', async () => {
    const own = await made('skill shut', undefined, (home, skill) => installSkill(skill, inHome(home, 'claude'), false))
    const dir = inHome(own.home, 'claude')
    chmodSync(dir, 0o500)
    const { end } = await install(own, standInNpm(NEW))
    chmodSync(dir, 0o700)
    expect(end).toMatchObject({ state: 'installed', skills: [{ dir, wrote: false, line: expect.stringMatching(/could not be written\. To write it, run: .* skill install --target claude --force$/) }] })
  })
})

describe('one update at a time', () => {
  it('a second one while the first is at work changes nothing and says since when, and the lock of the first stays', async () => {
    const own = await made('two')
    let second: InstallEnd | undefined
    const never = standInNpm()
    const { end } = await install(own, standInNpm({
      first: async () => {
        second = (await install(own, never)).end
        return npmError('E404')
      },
    }))
    expect(second).toMatchObject({ state: 'failed', at: 'waiting', changed: 'nothing', says: expect.stringMatching(new RegExp(`^Another update is at work since \\d\\d:\\d\\d \\(process ${process.pid}\\)\\.`)) })
    expect(never.got).toEqual([])
    untouched(own, end, 'fetching', 'npm did not finish: registry.npmjs.org does not have it (E404).')
  })

  it('takes over what one that was cut off left: its lock and its stage, once they are older than any update takes, and no folder of another name', async () => {
    const own = await made('left')
    const [lock, stage, mine] = [path.join(own.updates, 'lock'), path.join(own.updates, 'stage-L3ft0f'), path.join(own.updates, 'stage-notes of mine')]
    mkdirSync(stage, { recursive: true })
    mkdirSync(mine)
    writeFileSync(lock, '{"pid":1}')
    const at = Date.now()
    for (const thing of [lock, stage, mine]) utimesSync(thing, at / 1000, at / 1000)
    expect((await install(own, standInNpm(), { now: () => at + LEFT_AFTER_MS - 1000 })).end).toMatchObject({ state: 'failed', at: 'waiting' })
    expect(readdirSync(own.updates).sort()).toEqual(['lock', 'stage-L3ft0f', 'stage-notes of mine'])
    expect((await install(own, standInNpm(), { now: () => at + LEFT_AFTER_MS + 1000 })).end.state).toBe('installed')
    expect(readdirSync(own.updates)).toEqual(['stage-notes of mine'])
  })

  it('does not install over a copy that is no longer the version of the plan, and stops where its lock was taken', async () => {
    const own = await made('moved on')
    appIn(own.root, '0.3.5')
    const npm = standInNpm()
    expect((await install(own, npm)).end).toMatchObject({ at: 'waiting', changed: 'nothing', says: expect.stringContaining('This copy is not 0.3.0 any more') })
    const lost = await made('lost')
    const taken = standInNpm({ first: (run) => {
      layAs(run)
      writeFileSync(path.join(lost.updates, 'lock'), 'of another')
      return { by: 'itself', code: 0, out: '', tail: '' }
    } })
    expect((await install(lost, taken)).end).toMatchObject({ at: 'proving', changed: 'nothing' })
    expect(readFileSync(path.join(lost.updates, 'lock'), 'utf8')).toBe('of another')
    expect([...npm.got, ...taken.got]).toHaveLength(1)
  })

  it('a home that cannot be written: npm is not started', async () => {
    const own = await made('read only')
    chmodSync(own.home, 0o500)
    const npm = standInNpm()
    const { end } = await install(own, npm)
    chmodSync(own.home, 0o700)
    untouched(own, end, 'waiting', `${path.dirname(own.updates)} cannot be written (EACCES).`)
    expect(npm.got).toEqual([])
  })
})
