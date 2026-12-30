import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { appendFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NAME, NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { ArchClient } from '../client'
import type { Health } from '../client'
import { runsThisInstallation } from '../host/look'
import { PLACE, quoted } from '../host/shellWord'
import { seeded, testServer } from '../host/testing'
import { isPath } from '../pathSaid'
import { skillDir } from '../paths'
import { installSkill } from '../skill'
import { EARLIER_NAMES } from '../skillFiles'
import { globalCopyIn, nodeIn, npmIn, projectCopyIn } from './madeUp'
import { planOf } from './plan'
import type { Plan, PlanFacts } from './plan'
import { planLines } from './planSaid'

/**
 * The plan of an update, on made-up folders: a prefix of npm with a global copy, a Node with an npm beside
 * it and a home. No row asks a registry, starts npm or installs anything.
 */

let folder: string

beforeAll(async () => {
  folder = realpathSync(await mkdtemp(path.join(tmpdir(), 'update-plan-')))
})
afterAll(() => rm(folder, { recursive: true, force: true }))

const REGISTRY = 'https://registry.npmjs.org'
const KEYS = ['package', 'from', 'to', 'installed', 'root', 'does', 'because', 'npm', 'mayWrite', 'cannotWrite', 'workspace', 'stage', 'skills', 'app']

/** The folder of a home where a newer version would be tried. */
const stageOf = (home: string): string => path.join(home, path.dirname(TECH.homeSettings.written), 'update')

/** A health that fails the row where it is asked. */
const neverAsked = (): Promise<Health | null> => Promise.reject(new Error('the health was asked'))

/**
 * A made-up computer under a name: a prefix with a global copy, a Node with npm beside it, a home, and the facts of a plan for them with a newer version out and no app.
 * A row may name the folder of the prefix, the file of Node and the folder that it lies in.
 */
function made(name: string, windows = false, named: { prefix?: string; node?: string; bin?: string } = {}): { prefix: string; copy: string; node: string; cli: string; home: string; facts: PlanFacts } {
  const place = path.join(folder, name)
  const prefix = path.join(place, named.prefix ?? 'prefix')
  const copy = globalCopyIn(prefix, windows)
  const node = nodeIn(path.join(place, 'node'), named.node ?? (windows ? 'node.exe' : 'node'), named.bin)
  const cli = npmIn(path.join(place, 'node', ...(windows ? ['bin'] : ['lib']), 'node_modules'))
  const home = path.join(place, 'home')
  mkdirSync(home)
  const facts: PlanFacts = { copy: { version: '0.3.0', root: copy, skill: skillDir() }, latest: '0.4.0', registry: REGISTRY, node, windows, uncommitted: undefined, asRoot: false, home, app: { url: 'http://127.0.0.1:1', health: async () => null, mine: () => true } }
  return { prefix, copy, node, cli, home, facts }
}

/** A mark by its number: no row types one. */
const mark = (...points: number[]): string => String.fromCodePoint(...points)

/** The rows of the skill folders of a home in which no skill stands. */
const noSkills = (home: string) =>
  [
    { agents: ['claude'], at: '.claude' },
    { agents: ['codex', 'agents'], at: '.agents' },
    { agents: ['kiro'], at: '.kiro' },
  ].map(({ agents, at }) => ({ agents, dir: path.join(home, at, 'skills', TECH.skill.written), there: 'missing', writes: false }))

/** Every file, folder and link under a folder, with its size and the moments at which it was written and changed. */
function listed(under: string): Record<string, string> {
  const names = readdirSync(under, { recursive: true }) as string[]
  return Object.fromEntries(
    names.sort().map((name) => {
      const at = lstatSync(path.join(under, name))
      return [name, `${at.size} ${at.mtimeMs} ${at.ctimeMs}`]
    }),
  )
}

describe('the plan of an update for a global copy', () => {
  it('says every key, in their order, for a copy that npm laid on Unix', async () => {
    const { prefix, copy, node, cli, home, facts } = made('unix')
    const plan = await planOf(facts)
    expect(plan).toEqual({
      package: NPM_PACKAGE,
      from: '0.3.0',
      to: '0.4.0',
      installed: 'global',
      root: copy,
      does: 'install',
      because: null,
      npm: { node, cli, prefix, registry: REGISTRY, args: ['install', `${NPM_PACKAGE}@0.4.0`, '--global', '--prefix', prefix, '--registry', REGISTRY, '--ignore-scripts', '--no-audit', '--no-fund', '--no-update-notifier'], folder: null },
      mayWrite: true,
      cannotWrite: null,
      workspace: null,
      stage: stageOf(home),
      skills: noSkills(home),
      app: null,
    })
    expect(Object.keys(plan)).toEqual(KEYS)
    expect(Object.keys(plan.npm)).toEqual(['node', 'cli', 'prefix', 'registry', 'args', 'folder'])
    expect(copy).toBe(path.join(prefix, 'lib', 'node_modules', NPM_PACKAGE))
  })

  it('says every key for a copy that npm laid on Windows: the prefix holds node_modules, and npm lies in the folder of Node', async () => {
    const { prefix, copy, node, cli, home, facts } = made('windows', true)
    const plan = await planOf(facts)
    expect(plan).toEqual({
      package: NPM_PACKAGE,
      from: '0.3.0',
      to: '0.4.0',
      installed: 'global',
      root: copy,
      does: 'install',
      because: null,
      npm: { node, cli, prefix, registry: REGISTRY, args: ['install', `${NPM_PACKAGE}@0.4.0`, '--global', '--prefix', prefix, '--registry', REGISTRY, '--ignore-scripts', '--no-audit', '--no-fund', '--no-update-notifier'], folder: null },
      mayWrite: true,
      cannotWrite: null,
      workspace: null,
      stage: stageOf(home),
      skills: noSkills(home),
      app: null,
    })
    expect(Object.keys(plan)).toEqual(KEYS)
    expect(copy).toBe(path.join(prefix, 'node_modules', NPM_PACKAGE))
    expect(cli).toBe(path.join(path.dirname(node), 'node_modules', 'npm', 'bin', 'npm-cli.js'))
  })

  it('says for a copy on Windows, handed as a value, the same arguments whatever is written for a person: the lines list the program and those arguments, one on each line', async () => {
    const { prefix, node, cli, facts } = made('windows-words', true)
    const plan = await planOf(facts)
    const args = ['install', `${NPM_PACKAGE}@0.4.0`, '--global', '--prefix', prefix, '--registry', REGISTRY, '--ignore-scripts', '--no-audit', '--no-fund', '--no-update-notifier']
    expect(plan).toMatchObject({ does: 'install', because: null, npm: { node, cli, prefix, args } })
    const lines = planLines(plan, { ...SAID_HERE, windows: true })
    expect(lines[1]).toMatch(/^The npm command that updates it to 0\.4\.0 is the program and the arguments below, each on a line of its own\. /)
    expect(lines.slice(2, 15)).toEqual([node, cli, ...args].map((word) => `  ${word}`))
    expect(lines.filter((line) => line.includes(' install '))).toEqual([])
  })

  it('names the package by the one constant and the version exactly, and no word of the arguments is a tag or the bare name of the command', async () => {
    const { args } = (await planOf(made('exact').facts)).npm
    expect(args?.[1]).toBe(`${NPM_PACKAGE}@0.4.0`)
    expect(args).not.toContain(NAME.command)
    expect(args?.filter((word) => /latest|next|\^|~|\*/.test(word))).toEqual([])
  })

  it('is the same to the byte when it is made twice', async () => {
    const { facts } = made('twice')
    expect(JSON.stringify(await planOf(facts))).toBe(JSON.stringify(await planOf(facts)))
  })

  it('says the folder of the copy as the disk has it where the copy is named through a link', async () => {
    const { copy, facts } = made('linked')
    const link = path.join(folder, 'linked', 'link')
    symlinkSync(copy, link)
    expect(await planOf({ ...facts, copy: { ...facts.copy, root: link } })).toMatchObject({ root: copy, installed: 'global', does: 'install' })
  })

  it('makes no file and no folder and moves no time of one: the home, the prefix and the place of Node are as they were, name by name', async () => {
    const { home, facts } = made('looked')
    const before = listed(path.join(folder, 'looked'))
    const plan = await planOf(facts)
    expect(listed(path.join(folder, 'looked'))).toEqual(before)
    expect(plan.stage).toBe(stageOf(home))
    expect(readdirSync(home)).toEqual([])
  })
})

describe('what an update does, and why it does not install', () => {
  it('does nothing where no version came, and where the version that came is the same, older, a tag, half a version, a pre-release for a release, or has anything around it', async () => {
    const { facts } = made('versions')
    for (const latest of [null, '0.3.0', '0.2.9', 'latest', '0.4', '0.4.0-beta.1', ' 0.4.0', '0.4.0\n', 'v0.4.0']) {
      const plan = await planOf({ ...facts, latest })
      expect(plan, String(latest)).toMatchObject({ to: null, does: 'nothing', because: 'no-version' })
      expect(plan.npm.args, String(latest)).toBeNull()
    }
  })

  it('gives the line for a copy that is not a global one: the repository, and a folder whose package.json names another package', async () => {
    const { copy, facts } = made('others')
    const repository = path.join(folder, 'others', 'repository')
    mkdirSync(repository)
    writeFileSync(path.join(repository, 'package.json'), JSON.stringify({ name: NAME.command }))
    expect(await planOf({ ...facts, copy: { ...facts.copy, root: repository } })).toMatchObject({ installed: 'source', does: 'line', because: 'not-global', mayWrite: null, cannotWrite: null, npm: { prefix: null, args: null } })
    writeFileSync(path.join(copy, 'package.json'), JSON.stringify({ name: 'another' }))
    expect(await planOf(facts)).toMatchObject({ installed: 'other', does: 'line', because: 'not-global', npm: { prefix: null, args: null } })
  })

  it('gives the line to a process of root, and still says the arguments', async () => {
    const plan = await planOf({ ...made('root').facts, asRoot: true })
    expect(plan).toMatchObject({ does: 'line', because: 'root', mayWrite: true })
    expect(plan.npm.args).toHaveLength(11)
  })

  it('gives the line where no npm stands beside Node, and says no arguments', async () => {
    const { facts } = made('no-npm')
    const plan = await planOf({ ...facts, node: nodeIn(path.join(folder, 'no-npm', 'alone')) })
    expect(plan).toMatchObject({ does: 'line', because: 'no-npm', npm: { cli: null, args: null } })
  })

  it('gives the line where one of the folders cannot be written, names the first of them, and writes nothing to find out', async () => {
    const { prefix, copy, facts } = made('read-only')
    const bin = path.join(prefix, 'bin')
    try {
      chmodSync(bin, 0o555)
      expect(await planOf(facts)).toMatchObject({ does: 'line', because: 'not-writable', mayWrite: false, cannotWrite: bin })
      chmodSync(path.dirname(copy), 0o555)
      expect(await planOf(facts)).toMatchObject({ mayWrite: false, cannotWrite: path.dirname(copy) })
    } finally {
      for (const shut of [bin, path.dirname(copy)]) chmodSync(shut, 0o755)
    }
    expect(await planOf(facts)).toMatchObject({ does: 'install', mayWrite: true, cannotWrite: null })
  })

  it('says the first reason that holds, in the order: not global, root, no npm, not writable', async () => {
    const { prefix, facts } = made('order')
    const alone = nodeIn(path.join(folder, 'order', 'alone'))
    try {
      chmodSync(path.join(prefix, 'bin'), 0o555)
      expect((await planOf({ ...facts, node: alone, asRoot: true })).because).toBe('root')
      expect((await planOf({ ...facts, node: alone })).because).toBe('no-npm')
    } finally {
      chmodSync(path.join(prefix, 'bin'), 0o755)
    }
  })

  it('does nothing where a path of the command holds a mark that cannot be typed: before root and a folder that cannot be written, after no version, and it still says the arguments', async () => {
    const { prefix, facts } = made(`un${mark(0x09)}typed`)
    const plan = await planOf(facts)
    expect(plan).toMatchObject({ to: '0.4.0', installed: 'global', does: 'nothing', because: 'unsayable', mayWrite: true })
    expect(plan.npm.args?.[4]).toBe(prefix)
    try {
      chmodSync(path.join(prefix, 'bin'), 0o555)
      expect(await planOf({ ...facts, asRoot: true })).toMatchObject({ does: 'nothing', because: 'unsayable', mayWrite: false })
    } finally {
      chmodSync(path.join(prefix, 'bin'), 0o755)
    }
    expect(await planOf({ ...facts, latest: null })).toMatchObject({ does: 'nothing', because: 'no-version' })
    // No command is there to say where no npm stands beside Node: that is the reason then.
    expect(await planOf({ ...facts, node: nodeIn(path.join(folder, `un${mark(0x09)}typed`, 'alone')) })).toMatchObject({ does: 'line', because: 'no-npm', npm: { args: null } })
  })

  it('names no folder of a home and no skill folder where no home is known', async () => {
    expect(await planOf({ ...made('homeless').facts, home: '' })).toMatchObject({ stage: null, skills: [] })
  })
})

describe('the plan of an update for a copy in a project', () => {
  /** A made-up computer whose copy stands in a project. Where git is asked without being handed, the row fails. */
  function inProject(name: string): { project: string; facts: PlanFacts } {
    const { facts } = made(name)
    const project = path.join(folder, name, 'project')
    return { project, facts: { ...facts, copy: { ...facts.copy, root: projectCopyIn(project) }, uncommitted: () => Promise.reject(new Error('git was asked')) } }
  }

  it('installs it: npm runs in that project alone, with the exact version and whatever a .npmrc of the project says, and git is not asked where there is no repository', async () => {
    const { project, facts } = inProject('project')
    // The rows run in a folder of a repository: this one ends at the project.
    const plan = await planOf({ ...facts, uncommitted: async () => false })
    expect(plan).toMatchObject({ installed: 'local', does: 'install', because: null, mayWrite: true, cannotWrite: null, npm: { prefix: null, folder: project } })
    expect(plan.npm.args).toEqual(['install', `${NPM_PACKAGE}@0.4.0`, '--prefix', project, '--git=git', '--no-global', '--location=project', '--install-strategy=hoisted', '--no-package-lock-only', '--no-dry-run', '--workspaces=false', '--save', '--registry', REGISTRY, '--ignore-scripts', '--no-audit', '--no-fund', '--no-update-notifier'])
  })

  it.each([
    ['0.3.0', 'dependencies', true],
    ['=0.3.0', 'dependencies', true],
    ['0.3.0', 'devDependencies', true],
    ['^0.3.0', 'dependencies', false],
    ['~0.3.0', 'devDependencies', false],
    ['latest', 'dependencies', false],
  ])('asks npm to write the exact version only where the project names one: %s in %s', async (range, list, exact) => {
    const { project, facts } = inProject(`names ${range} in ${list}`)
    writeFileSync(path.join(project, 'package.json'), JSON.stringify({ [list]: { [NPM_PACKAGE]: range } }))
    const { npm } = await planOf({ ...facts, uncommitted: async () => false })
    expect(npm.args?.includes('--save-exact')).toBe(exact)
  })

  it('asks npm for the packages of development only where the project names the app among them: a setting of the project may leave them out', async () => {
    const { project, facts } = inProject('of development')
    const included = async (): Promise<boolean | undefined> => (await planOf({ ...facts, uncommitted: async () => false })).npm.args?.includes('--include=dev')
    expect(await included()).toBe(false)
    writeFileSync(path.join(project, 'package.json'), JSON.stringify({ devDependencies: { [NPM_PACKAGE]: '^0.3.0' } }))
    expect(await included()).toBe(true)
  })

  it('gives the line where package.json or the lock file has changes that are not committed, and where git does not say', async () => {
    const { project, facts } = inProject('committed')
    mkdirSync(path.join(project, '.git'))
    const asked: unknown[] = []
    const says = (answer: boolean | null): PlanFacts => ({
      ...facts,
      uncommitted: async (...of) => {
        asked.push(of)
        return answer
      },
    })
    expect(await planOf(says(true))).toMatchObject({ does: 'line', because: 'uncommitted' })
    expect(await planOf(says(null))).toMatchObject({ does: 'line', because: 'git-silent' })
    expect(await planOf({ ...facts, uncommitted: undefined })).toMatchObject({ does: 'line', because: 'git-silent' })
    expect(await planOf(says(false))).toMatchObject({ does: 'install', because: null })
    expect(asked[0]).toEqual([project, ['package.json', 'package-lock.json', 'npm-shrinkwrap.json']])
    // Where something else holds the update back, git is not asked.
    for (const held of [{ latest: null }, { asRoot: true }]) expect((await planOf({ ...facts, ...held })).does).not.toBe('install')
  })

  it.each(['yarn.lock', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'bun.lock', 'bun.lockb'])('gives the line where the project has a %s: another tool keeps it', async (lock) => {
    const { project, facts } = inProject(`kept by ${lock}`)
    writeFileSync(path.join(project, lock), '')
    expect(await planOf(facts)).toMatchObject({ does: 'line', because: 'other-tool' })
  })

  describe('under a folder that keeps the packages of several projects', () => {
    const npmLine = `npm install ${NPM_PACKAGE}@0.4.0`
    /** Lays files in the folder above the project, which holds no lock file of its own, and plans. */
    const under = async (name: string, above: Record<string, string>, own?: string): Promise<{ plan: Plan; top: string }> => {
      const { project, facts } = inProject(name)
      const top = path.dirname(project)
      unlinkSync(path.join(project, 'package-lock.json'))
      for (const [file, text] of Object.entries(above)) writeFileSync(path.join(top, file), text)
      if (own !== undefined) writeFileSync(path.join(project, own), '')
      return { plan: await planOf(facts), top }
    }

    it.each([
      ['workspaces in a package.json', { 'package.json': '{"workspaces":["project"]}' }, 'workspaces in its package.json', npmLine],
      ['the workspaces of yarn', { 'package.json': '{"workspaces":{"packages":["project"]}}', 'yarn.lock': '' }, 'workspaces in its package.json', `yarn add ${NPM_PACKAGE}@0.4.0`],
      ['a pnpm-workspace.yaml', { 'pnpm-workspace.yaml': '' }, 'the file pnpm-workspace.yaml', `pnpm add ${NPM_PACKAGE}@0.4.0`],
      ['a pnpm-lock.yaml', { 'pnpm-lock.yaml': '' }, 'the file pnpm-lock.yaml', `pnpm add ${NPM_PACKAGE}@0.4.0`],
      ['a bun.lock', { 'bun.lock': '' }, 'the file bun.lock', `bun add ${NPM_PACKAGE}@0.4.0`],
    ])('%s: installs nothing, has no npm command and gives the line of the tool that keeps them', async (name, above, has, line) => {
      const { plan, top } = await under(`under ${name}`, above)
      expect(plan).toMatchObject({ does: 'line', because: 'workspace', npm: { args: null }, workspace: { root: top, has, line } })
    })

    it('gives the line of npm to a project with a lock file of npm, whatever lies above it, and finds a folder two levels up', async () => {
      const { plan } = await under('under a stray yarn.lock', { 'yarn.lock': '' }, 'package-lock.json')
      expect(plan).toMatchObject({ because: 'workspace', workspace: { has: 'the file yarn.lock', line: npmLine } })
      const { project, facts } = inProject('two up')
      writeFileSync(path.join(path.dirname(project), 'package.json'), '{"workspaces":["none/*"]}')
      const inner = path.join(project, 'packages', 'inner')
      expect(await planOf({ ...facts, copy: { ...facts.copy, root: projectCopyIn(inner) } })).toMatchObject({ because: 'workspace', workspace: { root: path.dirname(project) } })
    })

    it('installs where the package.json above says no workspaces, and opens nothing above that is no plain file', async () => {
      const { project, facts } = inProject('above without')
      const above = path.join(path.dirname(project), 'package.json')
      writeFileSync(above, '{"name":"above"}')
      const free = { ...facts, uncommitted: async () => false }
      expect(await planOf(free)).toMatchObject({ does: 'install', workspace: null })
      unlinkSync(above)
      execFileSync('mkfifo', [above])
      expect(await planOf(free)).toMatchObject({ does: 'install', workspace: null })
    })

    it('installs at the top of a workspace of npm', async () => {
      const { project, facts } = inProject('the top')
      writeFileSync(path.join(project, 'package.json'), JSON.stringify({ workspaces: ['packages/*'], dependencies: { [NPM_PACKAGE]: '^0.3.0' } }))
      expect(await planOf({ ...facts, uncommitted: async () => false })).toMatchObject({ does: 'install', workspace: null })
    })
  })

  it('gives the line where the project, its package.json or its lock file cannot be written, and for a copy that the project does not name', async () => {
    const { project, facts } = inProject('shut')
    for (const shut of [project, path.join(project, 'node_modules'), path.join(project, 'package.json'), path.join(project, 'package-lock.json')]) {
      const { mode } = statSync(shut)
      chmodSync(shut, 0o555)
      const plan = await planOf(facts)
      chmodSync(shut, mode)
      expect(plan).toMatchObject({ does: 'line', because: 'not-writable', mayWrite: false, cannotWrite: shut })
    }
    writeFileSync(path.join(project, 'package.json'), '{"dependencies":{"another":"1"}}')
    expect(await planOf(facts)).toMatchObject({ installed: 'other', does: 'line', because: 'not-global', npm: { folder: null } })
  })
})

/** The shells of this computer that read a line as a terminal's does. */
const SHELLS = ['/bin/sh', '/bin/bash', '/bin/dash', '/bin/zsh'].filter((shell) => existsSync(shell))

/**
 * What a shell makes of the words that follow a command. They are handed to `printf`, which every shell has in
 * itself: the shell is the one program that is started, and nothing of the words is run. The shell stands in a
 * folder of the row's own, has that folder for its home and no folder to find a program in, and is ended after
 * ten seconds.
 */
function readBack(shell: string, words: string, standing: string): string[] {
  const said = execFileSync(shell, ['-c', `printf '%s\\0' ${words}`], { cwd: standing, env: { HOME: standing, PATH: '' }, timeout: 10_000, killSignal: 'SIGKILL', maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
  return said.toString('utf8').split('\0').slice(0, -1)
}

/** What a line to copy holds where it cannot say a word: any of the places. */
const A_PLACE = Object.values(PLACE).join('|')

const [BLANK, QUOTE, DOUBLE, DOLLAR, BACKQUOTE, BACKSLASH, OPEN, CLOSE, SEMICOLON] = [0x20, 0x27, 0x22, 0x24, 0x60, 0x5c, 0x28, 0x29, 0x3b].map((point) => mark(point))
/** A command that a shell would obey where it took a name for more than a name. */
const obeyed = (file: string): string => `touch${BLANK}${file}`

/** Folders with marks in their names: under each a prefix with a global copy and a Node with npm beside it. */
const NAMED: Array<[title: string, name: string]> = [
  ['plain', 'plain'],
  ['a blank', `a${BLANK}b`],
  ['a single quote', `a${QUOTE}b`],
  ['a double quote', `a${DOUBLE}b`],
  ['a line break', `a${mark(0x0a)}b`],
  ['a carriage return', `a${mark(0x0d)}b`],
  ['a tab', `a${mark(0x09)}b`],
  ['an escape', `a${mark(0x1b)}[31mb`],
  ['a dollar command', `a${DOLLAR}${OPEN}${obeyed('made-1')}${CLOSE}b`],
  ['a backquote command', `a${BACKQUOTE}${obeyed('made-2')}${BACKQUOTE}b`],
  ['a quote, then a dollar command', `a${QUOTE}${DOLLAR}${OPEN}${obeyed('made-3')}${CLOSE}${QUOTE}b`],
  ['a quote, then a command between semicolons', `a${QUOTE}${SEMICOLON}${obeyed('made-4')}${SEMICOLON}${QUOTE}b`],
  ['an option', '--global'],
  ['an option with a value', '--registry=http:'],
  ['a backslash', `a${BACKSLASH}b`],
  ['a backslash at the end', `ab${BACKSLASH}`],
  ['two backslashes', `a${BACKSLASH}${BACKSLASH}b`],
  ['a command between semicolons', `a${SEMICOLON}${obeyed('made-5')}${SEMICOLON}b`],
  ['an ampersand', `a${mark(0x26)}b`],
  ['a pipe', `a${mark(0x7c)}b`],
  ['a star', `a${mark(0x2a)}b`],
  ['a hash at the head', `${mark(0x23)}b`],
  ['a bang', `a${mark(0x21)}b`],
  ['a variable of Windows', `a${mark(0x25)}PATH${mark(0x25)}b`],
  ['angle marks', `a${mark(0x3c)}b${mark(0x3e)}c`],
  ['a tilde', mark(0x7e)],
  ['a tilde and a user', `${mark(0x7e)}root`],
  ['a variable', `${DOLLAR}HOME`],
  ['letters of another script', mark(0x5e9, 0x5dc, 0x5d5, 0x5dd)],
  ['a letter with an accent', `caf${mark(0xe9)}`],
  ['a mark that turns the order of a line', `a${mark(0x202e)}b`],
  ['a blank of no width', `a${mark(0x200b)}b`],
  ['a control of the second set', `a${mark(0x9b)}31mb`],
  ['a blank at the end', `ab${BLANK}`],
  ['two hundred letters', 'n'.repeat(200)],
  ['an equals sign at the head', `${mark(0x3d)}ls`],
  ['braces', `${mark(0x7b)}a,b${mark(0x7d)}`],
]

/** A Node whose own file, or the folder that it lies in, has a mark in its name. */
const NODES: Array<[title: string, named: { node?: string; bin?: string }]> = [
  ['a Node file with a line break', { node: `no${mark(0x0a)}de` }],
  ['a Node file with a blank of no width', { node: `no${mark(0x200b)}de` }],
  ['a folder of Node with a line break', { bin: `b${mark(0x0a)}in` }],
  ['a Node file with a blank', { node: `no${BLANK}de` }],
]

const SAID_HERE = { windows: false, env: {}, dir: undefined, server: 'http://127.0.0.1:1' }
const HEAD = 'The npm command that updates it to 0.4.0:'

/** The program and the arguments of the npm command of a plan, word by word. */
const commandOf = ({ npm }: Plan): string[] => [npm.node, npm.cli ?? '', ...(npm.args ?? [])]

describe.skipIf(process.platform === 'win32' || SHELLS.length === 0)('the npm command of a plan, read back by a shell', () => {
  it('is Node, the command line of npm and the arguments, word for word, for 41 made-up copies under folders with marks in their names; a copy whose path cannot be typed gets no line', async () => {
    const standing = path.join(folder, 'read-back-copies')
    mkdirSync(standing)
    const copies = [...NAMED.map(([title, name], at) => ({ title, name: path.join('named', String(at), name), named: {} })), ...NODES.map(([title, named], at) => ({ title, name: path.join('nodes', String(at)), named }))]
    const read: string[] = []
    const refused: string[] = []
    for (const { title, name, named } of copies) {
      const plan = await planOf(made(name, false, named).facts)
      const lines = planLines(plan, SAID_HERE)
      const words = commandOf(plan)
      if (words.every(isPath)) {
        expect(plan, title).toMatchObject({ does: 'install', because: null })
        expect(lines.indexOf(HEAD), title).toBe(1)
        for (const shell of SHELLS) expect(readBack(shell, lines[2], standing), `${title}, by ${shell}`).toEqual(words)
        read.push(title)
      } else {
        expect(plan, title).toMatchObject({ does: 'nothing', because: 'unsayable' })
        expect(lines[1], title).toMatch(/^No npm command is written here: the path ".*" holds a mark that cannot be typed safely\.$/)
        expect(lines.join('\n'), title).not.toMatch(new RegExp(`The npm command that updates it|npm-cli\\.js install|${A_PLACE}`))
        refused.push(title)
      }
    }
    expect(copies).toHaveLength(41)
    expect(read).toHaveLength(31)
    expect(refused).toEqual(['a line break', 'a carriage return', 'a tab', 'an escape', 'a mark that turns the order of a line', 'a blank of no width', 'a control of the second set', 'a Node file with a line break', 'a Node file with a blank of no width', 'a folder of Node with a line break'])
    expect(readdirSync(standing)).toEqual([])
  })

  it('keeps every option where the prefix ends with a backslash, and has no line to read where the prefix holds a tab: in a folder that holds a file named "the", nothing is made', async () => {
    const standing = path.join(folder, 'read-back-the')
    mkdirSync(standing)
    writeFileSync(path.join(standing, 'the'), '')
    const ends = await planOf(made('ends', false, { prefix: `pre${BACKSLASH}` }).facts)
    expect(ends.npm.prefix?.endsWith(BACKSLASH)).toBe(true)
    const line = planLines(ends, SAID_HERE)[2]
    for (const shell of SHELLS) {
      const words = readBack(shell, line, standing)
      expect(words, shell).toEqual(commandOf(ends))
      expect(words.slice(5, 9), shell).toEqual(['--prefix', ends.npm.prefix, '--registry', REGISTRY])
    }
    const tab = await planOf(made('tabbed', false, { prefix: `pre${mark(0x09)}fix` }).facts)
    const lines = planLines(tab, SAID_HERE)
    expect(tab).toMatchObject({ does: 'nothing', because: 'unsayable' })
    expect(lines).toHaveLength(4)
    expect(lines.join('\n')).not.toMatch(new RegExp(`The npm command that updates it|npm-cli\\.js install|--registry|${A_PLACE}`))
    expect(readdirSync(standing)).toEqual(['the'])
    expect(statSync(path.join(standing, 'the')).size).toBe(0)
  })

  it('gives back 2,000 words made from a seed, each as it was written: blanks, quotes, dollar signs, backquotes, backslashes, tildes and the other marks that a shell reads', () => {
    const standing = path.join(folder, 'read-back-words')
    mkdirSync(standing)
    const next = seeded(20261214)
    const pick = (from: readonly string[]): string => from[Math.floor(next() * from.length)]
    const plain = [...'abcXYZ019_']
    const read = [0x20, 0x27, 0x22, 0x24, 0x60, 0x5c, 0x28, 0x29, 0x3b, 0x26, 0x7c, 0x3c, 0x3e, 0x2a, 0x3f, 0x5b, 0x5d, 0x7b, 0x7d, 0x2c, 0x23, 0x21, 0x25, 0x7e, 0x3d, 0x3a, 0x40, 0x5e, 0x2b, 0x2d, 0x2f, 0x2e, 0xe9, 0x5e9, 0xa0, 0x3000, 0x1f4da].map((point) => mark(point))
    const words = Array.from({ length: 2000 }, (_, at) => {
      const body = Array.from({ length: 1 + Math.floor(next() * 12) }, () => pick(next() < 0.6 ? read : plain)).join('')
      // Shapes that a shell reads in a way of their own: a whole path, a tilde at the head, a backslash at the end, an option.
      return `${at % 5 === 0 ? '/' : at % 7 === 0 ? mark(0x7e) : at % 13 === 0 ? '--' : ''}${body}${at % 11 === 0 ? BACKSLASH : ''}`
    })
    const said = words.map((word) => quoted(word, false, PLACE.folder))
    expect(said.filter((word) => word === PLACE.folder)).toEqual([])
    expect(words.filter((word) => /['"$`\\~]/.test(word)).length).toBeGreaterThan(1000)
    const line = said.join(' ')
    expect(Buffer.byteLength(line)).toBeLessThan(100_000)
    for (const shell of SHELLS) expect(readBack(shell, line, standing), shell).toEqual(words)
    expect(readdirSync(standing)).toEqual([])
  })
})

describe('the skill folders of a plan', () => {
  it('says each of the five things that can stand in a folder, and writes only a copy that is this version’s own, unchanged', async () => {
    const one = made('skills-one')
    const [claude, shared] = noSkills(one.home).map(({ dir }) => dir)
    await installSkill(skillDir(), claude, false)
    await installSkill(skillDir(), shared, false)
    await appendFile(path.join(shared, 'SKILL.md'), '\nA line of the person’s own.\n')
    expect((await planOf(one.facts)).skills.map(({ there, writes }) => [there, writes])).toEqual([
      ['current', true],
      ['changed', false],
      ['missing', false],
    ])

    const two = made('skills-two')
    const [earlier, other, file] = noSkills(two.home).map(({ dir }) => dir)
    mkdirSync(earlier, { recursive: true })
    await installSkill(skillDir(), path.join(path.dirname(earlier), EARLIER_NAMES[0]), false)
    mkdirSync(other, { recursive: true })
    writeFileSync(path.join(other, 'notes.txt'), 'not a skill')
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, 'a file where the folder would stand')
    expect((await planOf(two.facts)).skills.map(({ there, writes }) => [there, writes])).toEqual([
      ['earlier', false],
      ['other', false],
      ['other', false],
    ])
  })
})

describe('the app of a plan', () => {
  it('is the app of this copy that answers on this computer, with its process; and who started it where a program did', async () => {
    const { facts } = made('app')
    const mine = { mine: runsThisInstallation }
    const byPerson = await testServer(path.join(folder, 'app', 'person'), path.join(folder, 'app', 'person', 'diagrams'))
    const byProgram = await testServer(path.join(folder, 'app', 'program'), path.join(folder, 'app', 'program', 'diagrams'), { startedBy: 'mcp' })
    try {
      const asked = (url: string) => ({ url, health: () => new ArchClient(url).health(1000), ...mine })
      expect((await planOf({ ...facts, app: asked(byPerson.url) })).app).toEqual({ url: byPerson.url, pid: process.pid, startedBy: null })
      expect((await planOf({ ...facts, app: asked(byProgram.url) })).app).toEqual({ url: byProgram.url, pid: process.pid, startedBy: 'mcp' })
    } finally {
      await Promise.all([byPerson.close(), byProgram.close()])
    }
  })

  it('is null where no app answers', async () => {
    const { facts } = made('no-app')
    expect((await planOf({ ...facts, app: { url: 'http://127.0.0.1:1', health: () => new ArchClient('http://127.0.0.1:1').health(1000), mine: runsThisInstallation } })).app).toBeNull()
  })

  it('is null for an address of another computer, and nothing is asked there', async () => {
    const { facts } = made('far-app')
    for (const url of ['http://192.0.2.7:4317', 'https://diagrams.example']) {
      expect((await planOf({ ...facts, app: { url, health: neverAsked, mine: () => true } })).app, url).toBeNull()
    }
  })

  it('is null where the app that answers runs the code of another copy', async () => {
    const { facts } = made('other-app')
    const another = { ok: true, name: NAME.command, api: 1, workspace: '/', diagrams: 0, app: true, pid: 4242, built: '2001-01-01T00:00:00.000Z' } satisfies Health
    expect((await planOf({ ...facts, app: { url: 'http://127.0.0.1:4317', health: async () => another, mine: runsThisInstallation } })).app).toBeNull()
  })
})

describe('the files of the plan', () => {
  it.each(['plan.ts', 'planSaid.ts', 'npmBeside.ts'])('%s imports no module that starts a program or dials', (file) => {
    const imports = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8').match(/^import .*$/gm) ?? []
    expect(imports.length).toBeGreaterThan(1)
    expect(imports.filter((line) => /['"](node:)?(child_process|worker_threads|http|https|http2|net|tls|dgram)['"]/.test(line))).toEqual([])
  })
})
