import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, realpathSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { askGit, gitOnPath } from './gitAsked'
import { runProgram } from './programRun'
import type { ProgramRun } from './programRun'

/** Whether git says that files have changes that are not committed, on repositories of the rows' own. */

let folder: string
beforeAll(async () => {
  folder = realpathSync(await mkdtemp(path.join(tmpdir(), 'git-asked-')))
})
afterAll(() => rm(folder, { recursive: true, force: true }))

/** A file that stands for git in a folder. */
function gitIn(at: string): string {
  mkdirSync(at, { recursive: true })
  const git = path.join(at, 'git')
  writeFileSync(git, '')
  chmodSync(git, 0o755)
  return git
}

describe('the git of the PATH', () => {
  it('is never one of a project’s own packages, one in the project, or one of a folder that is not named whole', () => {
    const project = path.join(folder, 'project')
    gitIn(path.join(project, 'node_modules', '.bin'))
    gitIn(path.join(project, 'tools'))
    gitIn(path.join(folder, 'above', 'node_modules', '.bin'))
    symlinkSync(path.join(project, 'tools'), path.join(folder, 'a-link'))
    const passed = [path.join(project, 'node_modules', '.bin'), path.join(project, 'tools'), path.join(folder, 'above', 'node_modules', '.bin'), path.join(folder, 'a-link'), '.', '', 'tools', path.join(folder, 'none')]
    expect(gitOnPath(passed.join(path.delimiter), project, false)).toBeNull()
    const git = gitIn(path.join(folder, 'programs'))
    expect(gitOnPath([...passed, path.dirname(git)].join(path.delimiter), project, false)).toBe(git)
  })
})

const GIT = ['/usr/bin/git', '/usr/local/bin/git', '/opt/homebrew/bin/git'].find((file) => existsSync(file))

describe.skipIf(GIT === undefined)('the question to git', () => {
  const FILES = ['package.json', 'package-lock.json']
  /** One git command in a repository of a row, with no settings of this computer. It never climbs out of the row's own folder. */
  const git = (at: string, ...args: string[]): void => {
    execFileSync(GIT!, ['-c', 'user.name=Ada', '-c', 'user.email=ada', ...args], { cwd: at, env: { HOME: folder, GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: folder }, timeout: 20_000, stdio: 'ignore' })
  }
  const env = () => ({ PATH: path.dirname(GIT!), HOME: folder, MADE_UP_TOKEN: 'held', GIT_DIR: '/held' })

  it('answers no for two committed files, whatever else changed, and yes where one of them is changed, staged or new', async () => {
    const at = path.join(folder, 'repository')
    mkdirSync(at)
    writeFileSync(path.join(at, 'package.json'), '{}')
    writeFileSync(path.join(at, 'other.txt'), '')
    git(at, 'init', '-q')
    git(at, 'add', '.')
    git(at, 'commit', '-qm', 'first')
    const asked = () => askGit(runProgram, env(), false)(at, FILES)
    writeFileSync(path.join(at, 'other.txt'), 'changed')
    expect(await asked()).toBe(false)
    writeFileSync(path.join(at, 'package.json'), '{ }')
    expect(await asked()).toBe(true)
    git(at, 'add', 'package.json')
    expect(await asked()).toBe(true)
    git(at, 'commit', '-qm', 'second')
    expect(await asked()).toBe(false)
    writeFileSync(path.join(at, 'package-lock.json'), '{}')
    expect(await asked()).toBe(true)
  })

  it('starts nothing that the repository names, hands git the home alone of what this process has, and gives it ten seconds', async () => {
    const at = path.join(folder, 'watched')
    mkdirSync(at)
    writeFileSync(path.join(at, 'package.json'), '{}')
    git(at, 'init', '-q')
    const watcher = path.join(at, 'watcher')
    writeFileSync(watcher, `#!/bin/sh\necho started > ${path.join(at, 'started')}\n`)
    chmodSync(watcher, 0o755)
    git(at, 'config', 'core.fsmonitor', watcher)
    const got: ProgramRun[] = []
    const ask = askGit((run) => {
      got.push(run)
      return runProgram(run)
    }, env(), false)
    expect(await ask(at, FILES)).toBe(true)
    expect(existsSync(path.join(at, 'started'))).toBe(false)
    expect(got).toHaveLength(2)
    for (const run of got) {
      expect(run).toMatchObject({ file: GIT, cwd: at, ms: 10_000 })
      expect(run.env).toEqual({ HOME: folder, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' })
    }
  })

  /** A repository of a row with one committed package.json, and a program in it that leaves a file where it was started. */
  function withProgram(name: string): { at: string; program: string; started: () => boolean } {
    const at = path.join(folder, name)
    mkdirSync(at)
    writeFileSync(path.join(at, 'package.json'), '{}')
    git(at, 'init', '-q')
    git(at, 'add', '.')
    git(at, 'commit', '-qm', 'first')
    const program = path.join(at, 'program')
    const mark = path.join(folder, `${name} started`)
    writeFileSync(program, `#!/bin/sh\ntouch '${mark}'\ncat\n`)
    chmodSync(program, 0o755)
    return { at, program, started: () => existsSync(mark) }
  }
  const said = (at: string): string => execFileSync(GIT!, ['rev-parse', 'HEAD', 'HEAD^{tree}'], { cwd: at, env: { HOME: folder }, timeout: 20_000 }).toString()
  const asked = (at: string) => askGit(runProgram, env(), false)(at, [...FILES, 'npm-shrinkwrap.json'])

  it.each(['clean', 'process'])('is not asked for the state of the files where the settings of the repository name a filter (%s), in a file that they include too', async (kind) => {
    const { at, program, started } = withProgram(`filter ${kind}`)
    mkdirSync(path.join(at, '.git', 'info'), { recursive: true })
    writeFileSync(path.join(at, '.git', 'info', 'attributes'), 'package.json filter=Made.up\n')
    writeFileSync(path.join(at, 'package.json'), '{ }')
    writeFileSync(path.join(at, '.git', 'more'), `[filter "Made.up"]\n\t${kind} = "'${program}'"\n`)
    git(at, 'config', 'include.path', 'more')
    expect(await asked(at)).toBeNull()
    expect(started()).toBe(false)
  })

  it('answers where the person’s own settings name a filter', async () => {
    const { at } = withProgram('filter of the person')
    const home = path.join(folder, 'a home')
    mkdirSync(home)
    writeFileSync(path.join(home, '.gitconfig'), '[filter "large"]\n\tclean = cat\n')
    expect(await askGit(runProgram, { ...env(), HOME: home }, false)(at, FILES)).toBe(false)
  })

  it('fetches nothing where an object is missing that the repository says to fetch', async () => {
    const { at, program, started } = withProgram('missing')
    const tree = said(at).split('\n')[1]
    for (const [key, value] of [['core.repositoryFormatVersion', '1'], ['extensions.partialClone', 'far'], ['remote.far.promisor', 'true'], ['remote.far.url', at], ['remote.far.uploadpack', `'${program}'`]]) git(at, 'config', key, value)
    unlinkSync(path.join(at, '.git', 'objects', tree.slice(0, 2), tree.slice(2)))
    expect(await asked(at)).toBeNull()
    expect(started()).toBe(false)
  })

  it('looks into no repository that lies in this one', async () => {
    const { at } = withProgram('outer')
    const inner = withProgram('inner')
    const nested = path.join(at, 'npm-shrinkwrap.json')
    renameSync(inner.at, nested)
    git(at, 'update-index', '--add', '--cacheinfo', `160000,${said(nested).split('\n')[0]},npm-shrinkwrap.json`)
    git(at, 'commit', '-qm', 'second')
    git(nested, 'config', 'filter.f.clean', `'${path.join(nested, 'program')}'`)
    writeFileSync(path.join(nested, '.git', 'info', 'attributes'), '* filter=f\n')
    writeFileSync(path.join(nested, 'package.json'), '[]')
    expect(await asked(at)).toBe(false)
    expect(inner.started()).toBe(false)
  })

  it('does not know where there is no git, and where git ends with an error', async () => {
    expect(await askGit(runProgram, { PATH: '' }, false)(folder, FILES)).toBeNull()
    const at = path.join(folder, 'no repository')
    mkdirSync(path.join(at, '.git'), { recursive: true })
    writeFileSync(path.join(at, '.git', 'HEAD'), 'not a head')
    expect(await askGit(async () => ({ by: 'itself', code: 128, out: '', tail: '' }), env(), false)(at, FILES)).toBeNull()
    expect(await askGit(async () => ({ by: 'time', code: null, out: '', tail: '' }), env(), false)(at, FILES)).toBeNull()
  })
})
