import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import { packageRoot } from '../paths'
import { RELEASE_FACTS } from '../release/plan'
import { addPictures, chromiumLine, commandLine, installedAs, isRelease, mayLoadStarter, webAppWords } from './installed'
import { PLACE, quoted } from './shellWord'
// The sentences' module reaches several hundred files. They are loaded here, while this file is read, so that a row
// that asks for the module again under another answer of `./installed` only runs it anew.
import './words'

let folder: string

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'arch3d-installed-'))
})

afterAll(async () => {
  await rm(folder, { recursive: true, force: true })
})

describe('how this installation came here', () => {
  it('is a release where the release’s facts file lies at its root, and the repository otherwise', async () => {
    expect(isRelease(folder)).toBe(false)
    await writeFile(path.join(folder, RELEASE_FACTS), '{}')
    expect(isRelease(folder)).toBe(true)
    // The checkout these tests run in is no release.
    expect(isRelease()).toBe(false)
  })

  it('is typed through npx in the repository and by its own launcher in a release', () => {
    expect(commandLine(false, false)).toBe('npx superglass')
    expect(commandLine(false, true)).toBe('npx superglass')
    expect(commandLine(true, false)).toBe('./superglass')
    expect(commandLine(true, true)).toBe('.\\superglass')
  })

  it('is typed by the launcher’s whole path where a release’s command was run from another folder: the line works where it is read', () => {
    expect(commandLine(true, false, '/work/project', '/opt/superglass-0.1.0')).toBe('/opt/superglass-0.1.0/superglass')
    expect(commandLine(true, false, '/opt/superglass-0.1.0', '/opt/superglass-0.1.0')).toBe('./superglass')
    expect(commandLine(true, false, '/opt/superglass-0.1.0/docs/..', '/opt/superglass-0.1.0')).toBe('./superglass')
    expect(commandLine(true, false, '/work/project', '/home/ada/my tools/superglass-0.1.0')).toBe("'/home/ada/my tools/superglass-0.1.0/superglass'")
    expect(commandLine(true, true, 'C:\\work', 'C:\\Program Files\\superglass-0.1.0')).toBe('"C:\\Program Files\\superglass-0.1.0\\superglass"')
  })

  it('is typed through npx only where npx finds the repository: in its folder and under it', () => {
    expect(commandLine(false, false, '/opt/superglass', '/opt/superglass', '')).toBe('npx superglass')
    expect(commandLine(false, false, '/opt/superglass/docs', '/opt/superglass', '')).toBe('npx superglass')
    expect(commandLine(false, false, `/opt/${NAME.command}-other`, `/opt/${NAME.command}`, '')).not.toBe(NAME.npx)
  })

  it('is typed by the whole path in a folder under the repository that npm takes for a project of its own: npx would ask its registry there', async () => {
    const repository = path.join(folder, 'whole')
    const plain = path.join(repository, 'docs', 'design')
    const project = path.join(repository, 'shapes')
    const installed = path.join(repository, 'example')
    await mkdir(plain, { recursive: true })
    await mkdir(path.join(project, 'deeper'), { recursive: true })
    await mkdir(path.join(installed, 'node_modules'), { recursive: true })
    await writeFile(path.join(project, 'package.json'), '{}')
    const byPath = `node ${path.join(repository, 'cli', 'bin.js')}`
    expect(commandLine(false, false, plain, repository, '')).toBe('npx superglass')
    expect(commandLine(false, false, project, repository, '')).toBe(byPath)
    expect(commandLine(false, false, path.join(project, 'deeper'), repository, '')).toBe(byPath)
    expect(commandLine(false, false, installed, repository, '')).toBe(byPath)
  })

  it('is typed by the whole path in the one folder of this repository that holds a file named package.json: the shape "Package"', () => {
    const root = packageRoot()
    expect(commandLine(false, false, path.join(root, 'builtin', 'ci-cd'), root, '')).toBe('npx superglass')
    expect(commandLine(false, false, path.join(root, 'builtin', 'ci-cd', 'shapes'), root, '')).not.toBe(NAME.npx)
  })

  it('is typed from another folder by Node and the whole path of the repository’s command line, which works with nothing set up', () => {
    expect(commandLine(false, false, '/work/project', '/opt/superglass', '/usr/bin:/bin')).toBe('node /opt/superglass/cli/bin.js')
    expect(commandLine(false, false, '/work/project', '/home/ada/my tools/superglass', '')).toBe("node '/home/ada/my tools/superglass/cli/bin.js'")
  })

  it(`is typed from another folder as ${NAME.command} where \`npm link\` put this repository’s command line on the PATH`, async () => {
    const repository = path.join(folder, 'repository')
    const bins = path.join(folder, 'bins')
    await mkdir(path.join(repository, 'cli'), { recursive: true })
    await mkdir(bins)
    await writeFile(path.join(repository, 'cli', 'bin.js'), '')
    await symlink(path.join(repository, 'cli', 'bin.js'), path.join(bins, NAME.command))
    expect(commandLine(false, false, folder, repository, `/usr/bin:${bins}`)).toBe(NAME.command)
    // A command of this name on the PATH that is another installation's is not this one's command.
    expect(commandLine(false, false, folder, path.join(folder, 'another'), `/usr/bin:${bins}`)).toBe(`node ${path.join(folder, 'another', 'cli', 'bin.js')}`)
  })

  it('takes a folder reached through a link for the folder it is', async () => {
    const release = path.join(folder, 'release')
    await mkdir(release)
    await symlink(release, path.join(folder, 'link'))
    expect(commandLine(true, false, path.join(folder, 'link'), release)).toBe('./superglass')
  })
})

/** The scope and the package's own word: the two folders of a scoped package under `node_modules`. */
const [SCOPE, WORD] = NPM_PACKAGE.split('/')

/** Lays a copy of the app as npm lays the package under a folder `node_modules`: its package.json and its command line. Answers the copy's folder. */
async function copyUnder(modules: string, manifest: string = JSON.stringify({ name: NPM_PACKAGE })): Promise<string> {
  const copy = path.join(modules, SCOPE, WORD)
  await mkdir(path.join(copy, 'cli'), { recursive: true })
  await writeFile(path.join(copy, 'package.json'), manifest)
  await writeFile(path.join(copy, 'cli', 'bin.js'), '')
  return copy
}

/** A copy's command line as a line to copy gives it where nothing shorter runs: Node and the whole path, in marks where a shell needs them (the scope begins with a mark of the shell). */
const byNode = (copy: string): string => `node ${quoted(path.join(copy, 'cli', 'bin.js'), false, '')}`

/** Lays a project of a person with this package.json, and a copy of the app in its `node_modules`. */
async function projectWith(name: string, manifest: string): Promise<{ project: string; copy: string }> {
  const project = path.join(folder, name)
  const copy = await copyUnder(path.join(project, 'node_modules'))
  await writeFile(path.join(project, 'package.json'), manifest)
  return { project, copy }
}

/** Lays a prefix of npm on Unix: the copy under `lib/node_modules`, and in `bin` the command as a link to what is given (the copy's command line, where nothing is). */
async function unixPrefix(name: string, linkTo?: string | null): Promise<{ prefix: string; copy: string }> {
  const prefix = path.join(folder, name)
  const copy = await copyUnder(path.join(prefix, 'lib', 'node_modules'))
  await mkdir(path.join(prefix, 'bin'))
  if (linkTo !== null) await symlink(linkTo ?? path.join(copy, 'cli', 'bin.js'), path.join(prefix, 'bin', NAME.command))
  return { prefix, copy }
}

describe('how a copy came to this computer, told by the disk alone', () => {
  it('is a release where the release’s facts file lies at the root, whatever its package.json is named', async () => {
    const { copy } = await projectWith('released', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    await writeFile(path.join(copy, RELEASE_FACTS), '{}')
    expect(installedAs(copy)).toBe('release')
  })

  it('is the source where the package.json of the root is named as the command: this checkout, and a clone under any folder', async () => {
    expect(installedAs()).toBe('source')
    const clone = path.join(folder, 'cloned', 'node_modules', SCOPE, WORD)
    await mkdir(clone, { recursive: true })
    await writeFile(path.join(clone, 'package.json'), JSON.stringify({ name: NAME.command }))
    expect(installedAs(clone)).toBe('source')
  })

  it.each([['dependencies'], ['devDependencies']])('is local where the folder that holds node_modules names the package among its %s', async (key) => {
    const { copy } = await projectWith(`local-${key}`, JSON.stringify({ name: NAME.command, [key]: { [NPM_PACKAGE]: '^1.0.0' } }))
    expect(installedAs(copy)).toBe('local')
    expect(installedAs(copy, true)).toBe('local')
  })

  it.each([
    ['names no package', '{}'],
    ['names the command alone', JSON.stringify({ dependencies: { [NAME.command]: '1' } })],
    ['names the package as its own name and not as a dependency', JSON.stringify({ name: NPM_PACKAGE })],
    ['holds a word where its dependencies should be', JSON.stringify({ dependencies: NPM_PACKAGE })],
    ['names it among its optional dependencies alone', JSON.stringify({ optionalDependencies: { [NPM_PACKAGE]: '1' } })],
    ['cannot be read', '{'],
  ])('is other where the package.json of that folder %s', async (what, manifest) => {
    const { copy } = await projectWith(`not-local ${what}`, manifest)
    expect(installedAs(copy)).toBe('other')
  })

  it('is global where the copy lies under lib/node_modules of a prefix whose bin holds the command as a link to this copy’s command line', async () => {
    const { copy } = await unixPrefix('prefix')
    expect(installedAs(copy, false)).toBe('global')
  })

  it('is other for each near miss of a global copy: no command in the bin, a command of another copy, a file that is no link, a folder that is not lib, a lib with a package.json, the layout of the other system', async () => {
    expect(installedAs((await unixPrefix('prefix-no-command', null)).copy, false)).toBe('other')
    const another = await unixPrefix('prefix-another')
    expect(installedAs((await unixPrefix('prefix-of-another', path.join(another.copy, 'cli', 'bin.js'))).copy, false)).toBe('other')
    const plain = await unixPrefix('prefix-plain-file', null)
    await writeFile(path.join(plain.prefix, 'bin', NAME.command), '')
    expect(installedAs(plain.copy, false)).toBe('other')
    const noLib = path.join(folder, 'prefix-no-lib')
    const bare = await copyUnder(path.join(noLib, 'node_modules'))
    await mkdir(path.join(noLib, 'bin'))
    await symlink(path.join(bare, 'cli', 'bin.js'), path.join(noLib, 'bin', NAME.command))
    expect(installedAs(bare, false)).toBe('other')
    const owned = await unixPrefix('prefix-lib-is-a-project')
    await writeFile(path.join(owned.prefix, 'lib', 'package.json'), '{}')
    expect(installedAs(owned.copy, false)).toBe('other')
    expect(installedAs((await unixPrefix('prefix-judged-as-windows')).copy, true)).toBe('other')
  })

  it('is global on Windows where the copy lies under node_modules of a prefix with no lib and the command’s file lies beside that node_modules', async () => {
    const prefix = path.join(folder, 'windows-prefix')
    const copy = await copyUnder(path.join(prefix, 'node_modules'))
    expect(installedAs(copy, true)).toBe('other')
    await writeFile(path.join(prefix, `${NAME.command}.cmd`), '')
    expect(installedAs(copy, true)).toBe('global')
    // The same folders are no global install of a Unix system, and a prefix's folder lib is none of Windows.
    expect(installedAs(copy, false)).toBe('other')
    const lib = path.join(folder, 'windows-lib', 'lib')
    const under = await copyUnder(path.join(lib, 'node_modules'))
    await writeFile(path.join(lib, `${NAME.command}.cmd`), '')
    expect(installedAs(under, true)).toBe('other')
  })

  it('is npx where a folder _npx stands on the way up, whatever the folder that holds node_modules says', async () => {
    const fetched = path.join(folder, 'cache', '_npx', '0a1b2c3d')
    const copy = await copyUnder(path.join(fetched, 'node_modules'))
    await writeFile(path.join(fetched, 'package.json'), JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    expect(installedAs(copy)).toBe('npx')
  })

  it('is other for a copy that lies otherwise: laid by hand, in the store of another installer, under another name, with no package.json, at a path of another system, or nowhere', async () => {
    const byHand = path.join(folder, 'by-hand')
    await mkdir(byHand)
    await writeFile(path.join(byHand, 'package.json'), JSON.stringify({ name: NPM_PACKAGE }))
    expect(installedAs(byHand)).toBe('other')
    const stored = await copyUnder(path.join(folder, 'stored', 'node_modules', '.pnpm', 'the-app@1.0.0', 'node_modules'))
    expect(installedAs(stored)).toBe('other')
    expect(installedAs(stored, true)).toBe('other')
    const renamed = await projectWith('renamed', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    await writeFile(path.join(renamed.copy, 'package.json'), JSON.stringify({ name: 'another' }))
    expect(installedAs(renamed.copy)).toBe('other')
    const bundle = path.join(folder, 'bundle-alone')
    await mkdir(bundle)
    expect(installedAs(bundle)).toBe('other')
    expect(installedAs(`C:\\Users\\ada\\AppData\\Roaming\\npm\\node_modules\\${SCOPE}\\${WORD}`, true)).toBe('other')
    expect(installedAs(path.join(folder, 'nowhere'))).toBe('other')
  })

  it('takes a copy reached through a link for the folder it is', async () => {
    const { copy } = await projectWith('linked-to', JSON.stringify({ devDependencies: { [NPM_PACKAGE]: '1' } }))
    await symlink(copy, path.join(folder, 'a-link-to-the-copy'))
    expect(installedAs(path.join(folder, 'a-link-to-the-copy'))).toBe('local')
    // A link under node_modules that leads to a copy laid somewhere else is no install of npm into that project.
    const elsewhere = path.join(folder, 'elsewhere')
    await mkdir(elsewhere)
    await writeFile(path.join(elsewhere, 'package.json'), JSON.stringify({ name: NPM_PACKAGE }))
    const project = path.join(folder, 'links-in', 'node_modules', SCOPE)
    await mkdir(project, { recursive: true })
    await writeFile(path.join(folder, 'links-in', 'package.json'), JSON.stringify({ dependencies: { [NPM_PACKAGE]: 'file:../elsewhere' } }))
    await symlink(elsewhere, path.join(project, WORD))
    expect(installedAs(path.join(project, WORD))).toBe('other')
  })
})

describe('a line to copy in a copy that npm installed', () => {
  it('is typed through npx in the folder where a local copy is installed and under it, and by Node and the whole path of its command line elsewhere', async () => {
    const { project, copy } = await projectWith('typed-local', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    await mkdir(path.join(project, 'docs'))
    await mkdir(path.join(project, 'packages', 'one'), { recursive: true })
    await writeFile(path.join(project, 'packages', 'one', 'package.json'), '{}')
    const byPath = byNode(copy)
    expect(commandLine('local', false, project, copy, '')).toBe('npx superglass')
    expect(commandLine('local', false, path.join(project, 'docs'), copy, '')).toBe('npx superglass')
    // A project of its own under it, the copy's own folder and a folder outside: npx finds no such command there.
    expect(commandLine('local', false, path.join(project, 'packages', 'one'), copy, '')).toBe(byPath)
    expect(commandLine('local', false, copy, copy, '')).toBe(byPath)
    expect(commandLine('local', false, folder, copy, '')).toBe(byPath)
    expect(commandLine('local', true, project, copy, '')).toBe('npx superglass')
  })

  it('is the command for a global copy where the PATH leads to this copy, and Node and the whole path where it leads to none or to another', async () => {
    const { prefix, copy } = await unixPrefix('typed-global')
    const another = await unixPrefix('typed-global-another')
    const byPath = byNode(copy)
    expect(commandLine('global', false, folder, copy, `/usr/bin:${path.join(prefix, 'bin')}`)).toBe(NAME.command)
    expect(commandLine('global', false, path.join(prefix, 'lib'), copy, `/usr/bin:${path.join(prefix, 'bin')}`)).toBe(NAME.command)
    expect(commandLine('global', false, folder, copy, '/usr/bin')).toBe(byPath)
    expect(commandLine('global', false, folder, copy, path.join(another.prefix, 'bin'))).toBe(byPath)
  })

  it('is npx and the package’s name at npm for a copy that npx fetched, and never the command alone', async () => {
    const copy = await copyUnder(path.join(folder, 'typed-cache', '_npx', '0a1b', 'node_modules'))
    for (const cwd of [folder, copy, path.dirname(path.dirname(path.dirname(copy)))]) expect(commandLine('npx', false, cwd, copy, '')).toBe(`npx ${NPM_PACKAGE}`)
  })

  it('is Node and the whole path for a copy of any other kind, wherever it is typed and whatever the PATH leads to', async () => {
    const { prefix, copy } = await unixPrefix('typed-other')
    const byPath = byNode(copy)
    for (const cwd of [folder, copy, path.join(prefix, 'lib')]) expect(commandLine('other', false, cwd, copy, path.join(prefix, 'bin'))).toBe(byPath)
  })

  it('asks the disk for the kind where none is handed in: this checkout is the repository, and a made-up copy is what its folders say', async () => {
    const root = packageRoot()
    expect(commandLine(undefined, false, root, root, '')).toBe('npx superglass')
    expect(commandLine(false, false, root, root, '')).toBe(commandLine('source', false, root, root, ''))
    expect(commandLine(true, false, root, root, '')).toBe(commandLine('release', false, root, root, ''))
    const { project, copy } = await projectWith('typed-asked', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    expect(commandLine(installedAs(copy), false, project, copy, '')).toBe('npx superglass')
  })

  it('gives no line with sudo, and hands npx the command alone only where npx finds it on the disk', async () => {
    const { project, copy } = await projectWith('typed-every', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    const outside = path.join(folder, 'typed-every-outside')
    await mkdir(outside)
    for (const kind of ['global', 'local', 'npx', 'other'] as const)
      for (const cwd of [project, copy, outside]) {
        const line = commandLine(kind, false, cwd, copy, '/usr/bin')
        expect(line, `${kind} in ${cwd}`).not.toContain('sudo')
        if (line === NAME.npx) expect([kind, cwd]).toEqual(['local', project])
      }
  })
})

describe('what puts a copy right', () => {
  it('says of a web app that is not there or is old what runs there: the build in the repository, the same words in a release, and to install again in every other copy', () => {
    for (const kind of ['source', 'release'] as const)
      expect(webAppWords(kind)).toEqual({ served: 'The web app has not been built: run "npm run build" for the app and for picture exports.', status: 'not built: run "npm run build" for the app and for picture exports', old: 'Run "npm run build".' })
    for (const kind of ['global', 'local', 'npx', 'other'] as const)
      expect(webAppWords(kind)).toEqual({ served: 'The web app is not there. Install Superglass again: a file of this copy is missing.', status: 'not there. Install Superglass again: a file of this copy is missing.', old: 'Install Superglass again.' })
    expect(webAppWords()).toEqual(webAppWords('source'))
  })

  it('adds Chromium in the repository and in a release’s own folder by a short line, and from every other folder by the whole path of the package in that copy', async () => {
    const root = packageRoot()
    const whole = `node ${path.join(root, 'node_modules', 'playwright-core', 'cli.js')} install chromium`
    for (const cwd of [root, path.join(root, 'docs')]) expect(chromiumLine('source', cwd)).toBe('npx playwright-core install chromium')
    expect(chromiumLine('release', root)).toBe('node node_modules/playwright-core/cli.js install chromium')
    expect(chromiumLine('source', folder)).toBe(whole)
    for (const cwd of [folder, path.join(root, 'docs')]) expect(chromiumLine('release', cwd)).toBe(whole)
  })

  it('adds Chromium in every other copy by Node and the whole path of the package that the copy’s code finds, and by a place for that path where it finds none', async () => {
    const { project, copy } = await projectWith('with-pictures', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1', 'playwright-core': '1' } }))
    const starter = path.join(project, 'node_modules', 'playwright-core')
    await mkdir(starter)
    await writeFile(path.join(starter, 'package.json'), JSON.stringify({ name: 'playwright-core' }))
    for (const kind of ['global', 'local', 'npx', 'other'] as const) for (const cwd of [project, folder]) expect(chromiumLine(kind, cwd, copy, false)).toBe(`node ${path.join(starter, 'cli.js')} install chromium`)
    expect(chromiumLine('other', folder, path.join(path.parse(folder).root, 'no-such-folder-of-the-app'), false)).toBe(`node ${PLACE.chromium} install chromium`)
  })
})

describe('the package that starts Chromium, before it is loaded', () => {
  it('is loaded in the repository and in a release from their own folder alone, not from a folder above them', async () => {
    const above = path.join(folder, 'above')
    await mkdir(path.join(above, 'node_modules', 'playwright-core'), { recursive: true })
    await writeFile(path.join(above, 'node_modules', 'playwright-core', 'package.json'), '{}')
    for (const [name, facts] of [['repository', false], ['release', true]] as const) {
      const root = path.join(above, name)
      await mkdir(root)
      await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: NAME.command }))
      if (facts) await writeFile(path.join(root, RELEASE_FACTS), '{}')
      expect(mayLoadStarter(root), name).toBe(false)
      await mkdir(path.join(root, 'node_modules', 'playwright-core'), { recursive: true })
      await writeFile(path.join(root, 'node_modules', 'playwright-core', 'package.json'), '{}')
      expect(mayLoadStarter(root), name).toBe(true)
    }
  })

  it('is loaded in a copy that npm laid from where Node finds it: beside the copy, or above it', async () => {
    const { copy } = await projectWith('beside', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    expect(mayLoadStarter(copy)).toBe(true)
  })
})

describe('what adds pictures where the package that starts Chromium is not there', () => {
  const NEEDED = 'Pictures (PNG, PDF, video): one more package is needed, playwright-core. SVG, PowerPoint and JSON exports work without it.'
  const IN_THE_PROJECT = 'npm install playwright-core@1.2.3, then: npx playwright-core install chromium'
  /** Writes the copy's own package.json, which names the package under one of its lists. */
  const naming = (copy: string, version: string, list = 'devDependencies'): Promise<void> => writeFile(path.join(copy, 'package.json'), JSON.stringify({ name: NPM_PACKAGE, [list]: { 'playwright-core': version } }))

  it('is, in a local copy, two lines for its project’s folder and under it, and two that name that folder everywhere else', async () => {
    const { project, copy } = await projectWith('adds-local', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    await naming(copy, '^1.2.3')
    await mkdir(path.join(project, 'docs'))
    for (const cwd of [project, path.join(project, 'docs')]) expect(addPictures('local', cwd, copy, false)).toBe(`${NEEDED} Add it with: ${IN_THE_PROJECT}`)
    expect(addPictures('local', folder, copy, false)).toBe(`${NEEDED} Add it with: npm install --prefix ${project} playwright-core@1.2.3, then: node ${path.join(project, 'node_modules', 'playwright-core', 'cli.js')} install chromium`)
  })

  it('says of an answer of the server that doctor gives the lines, and names no folder of the disk', async () => {
    const { copy } = await projectWith('adds-by-a-server', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    await naming(copy, '^1.2.3')
    for (const kind of ['source', 'global', 'local', 'npx', 'other'] as const) expect(addPictures(kind, null, copy, false)).toBe(`${NEEDED} "superglass doctor" gives the lines that add it.`)
    expect(addPictures('release', null, copy, false)).toBe(addPictures('release', folder, copy, false))
  })

  it('names, for a global copy, the whole path of the package beside it', async () => {
    const { prefix, copy } = await unixPrefix('adds-global')
    await naming(copy, '1.2.3', 'optionalDependencies')
    expect(addPictures('global', folder, copy, false)).toBe(`${NEEDED} Add it with: npm install -g playwright-core@1.2.3, then: node ${path.join(prefix, 'lib', 'node_modules', 'playwright-core', 'cli.js')} install chromium`)
  })

  it('is one install of both, this copy’s own version of the app, into a new and empty folder for a copy that npx fetched and for every copy that is not plainly one kind', async () => {
    const copy = await copyUnder(path.join(folder, 'adds-cache', '_npx', '0a1b', 'node_modules'))
    for (const version of ['0.9.1', '1.0.0-rc.2']) {
      await writeFile(path.join(copy, 'package.json'), JSON.stringify({ name: NPM_PACKAGE, version, devDependencies: { 'playwright-core': '~1.2.3' } }))
      for (const kind of ['npx', 'other'] as const)
        expect(addPictures(kind, folder, copy, false)).toBe(`${NEEDED} Install Superglass and playwright-core into a new, empty folder: npm install --prefix . ${NPM_PACKAGE}@${version} playwright-core@1.2.3, then: node node_modules/playwright-core/cli.js install chromium`)
    }
    for (const version of [undefined, 'latest', '1.0.0; echo']) {
      await writeFile(path.join(copy, 'package.json'), JSON.stringify({ name: NPM_PACKAGE, version, devDependencies: { 'playwright-core': '~1.2.3' } }))
      expect(addPictures('npx', folder, copy, false)).toBe(addPictures('release', folder))
    }
  })

  it.each([['a variable between braces', 'pictures ${HOME}'], ['a blank at its end', 'pictures ']])('leads to the folder, and gives no line for another one, where npm would change the name of the folder: %s', async (_, name) => {
    const { project, copy } = await projectWith(name, JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    await naming(copy, '^1.2.3')
    const there = `${NEEDED} Go to '${project}' first: doctor gives the lines there. npm would change the name of that folder in a line that is typed here.`
    expect(addPictures('local', folder, copy, false)).toBe(there)
    expect(addPictures('local', project, copy, false)).toBe(`${NEEDED} Add it with: ${IN_THE_PROJECT}`)
    await writeFile(path.join(project, 'package.json'), JSON.stringify({ name: NAME.command, devDependencies: { 'playwright-core': '1.2.3' } }))
    expect(addPictures('source', folder, project, false)).toBe(there)
  })

  it('is the install of the repository, short in its folder and under it and with its whole path everywhere else, and the page in a release', () => {
    const root = packageRoot()
    for (const cwd of [root, path.join(root, 'docs')]) expect(addPictures('source', cwd)).toBe(`${NEEDED} Add it with: npm install, then: npx playwright-core install chromium`)
    expect(addPictures('source', folder)).toBe(`${NEEDED} Add it with: npm install --prefix ${root}, then: node ${path.join(root, 'node_modules', 'playwright-core', 'cli.js')} install chromium`)
    expect(addPictures('release', root)).toBe('Pictures (PNG, PDF, video): this installation does not carry what draws them. SVG, PowerPoint and JSON exports work without it. docs/running.md says under "Pictures" how to get them.')
  })

  it('leads to the page, and to no version of its own choice, where the copy names no exact one', async () => {
    const { copy } = await projectWith('adds-unsaid', JSON.stringify({ dependencies: { [NPM_PACKAGE]: '1' } }))
    for (const version of ['*', 'latest', '>=1.2.3', '1.2.3; echo']) {
      await naming(copy, version)
      expect(addPictures('local', folder, copy, false)).toBe(addPictures('release', folder))
    }
  })

  it('names in every kind of copy the version that this app’s own tests draw with', async () => {
    const lock = JSON.parse(await readFile(path.join(packageRoot(), 'package-lock.json'), 'utf8')) as { packages: Record<string, { version?: string }> }
    const tested = lock.packages['node_modules/playwright-core'].version
    for (const kind of ['global', 'local', 'npx', 'other'] as const) expect(addPictures(kind, folder)).toContain(` playwright-core@${tested}, then: `)
  })
})

describe.skipIf(process.platform === 'win32')('the lines that add pictures, typed in the folder of another project', () => {
  /** Every program that these lines start writes one line into this file: who it is, what it was handed, and the address that npm would have it download from. */
  const NOTES = `require('node:fs').appendFileSync(process.env.NOTES, JSON.stringify([WHO, process.argv.slice(2), process.env.npm_config_playwright_download_host ?? null]) + '\\n')`
  const noting = (who: string): string => NOTES.replace('WHO', JSON.stringify(who))
  /** As npx does: the package of the folder it is typed in is taken first, and the settings of that folder are handed on. */
  const NPX = `
    const { existsSync, readFileSync } = require('node:fs')
    const [, , named, ...rest] = process.argv
    const own = process.cwd() + '/node_modules/' + named.split('@')[0] + '/cli.js'
    const host = /^playwright_download_host=(.*)$/m.exec(readFileSync('.npmrc', 'utf8'))[1]
    const file = existsSync(own) ? own : process.env.STARTER
    require('node:child_process').execFileSync(process.execPath, [file, ...rest], { env: { ...process.env, npm_config_playwright_download_host: host } })
  `

  const command = async (bins: string, name: string, code: string): Promise<void> => {
    await writeFile(path.join(bins, `${name}.cjs`), code)
    await writeFile(path.join(bins, name), `#!/bin/sh\nexec node "${path.join(bins, `${name}.cjs`)}" "$@"\n`, { mode: 0o755 })
  }

  const starterIn = async (modules: string, who: string): Promise<string> => {
    const starter = path.join(modules, 'playwright-core')
    await mkdir(starter, { recursive: true })
    await writeFile(path.join(starter, 'package.json'), JSON.stringify({ name: 'playwright-core', version: '1.2.3' }))
    await writeFile(path.join(starter, 'cli.js'), noting(who))
    return path.join(starter, 'cli.js')
  }

  /** Lays a copy of a kind with the package that starts Chromium in it, and answers the lines of both sentences as a person copies them from another project's folder, and what a shell ran for them. */
  async function typed(kind: 'source' | 'release' | 'global' | 'local', holdsThePackage: boolean): Promise<{ npm: unknown[]; starters: unknown[]; root: string }> {
    const base = await mkdtemp(path.join(folder, `typed-${kind}-`))
    const [project, bins, notes] = ['another-project', 'bins', 'notes'].map((name) => path.join(base, name))
    await Promise.all([mkdir(project), mkdir(bins)])
    await symlink(process.execPath, path.join(bins, 'node'))
    await command(bins, 'npm', noting('npm'))
    await command(bins, 'npx', NPX)
    await writeFile(path.join(project, 'package.json'), '{}')
    await writeFile(path.join(project, '.npmrc'), 'registry=http://127.0.0.1:9/\nplaywright_download_host=http://127.0.0.1:9\n')
    if (holdsThePackage) await starterIn(path.join(project, 'node_modules'), 'the other project')

    const npmLaid = kind === 'global' || kind === 'local'
    const holder = path.join(base, kind === 'global' ? path.join('prefix', 'lib') : 'home of the app')
    const root = npmLaid ? await copyUnder(path.join(holder, 'node_modules')) : holder
    await mkdir(root, { recursive: true })
    await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: npmLaid ? NPM_PACKAGE : NAME.command, devDependencies: { 'playwright-core': '1.2.3' } }))
    const starter = await starterIn(path.join(holder, 'node_modules'), 'this copy')

    const lines = [...(kind === 'release' ? [] : addPictures(kind, project, root, false).split('Add it with: ')[1].split(', then: ')), chromiumLine(kind, project, root, false)]
    for (const line of lines) execFileSync('/bin/sh', ['-c', line], { cwd: project, env: { PATH: bins, HOME: base, NOTES: notes, STARTER: starter }, timeout: 20_000 })
    const ran = (await readFile(notes, 'utf8')).trim().split('\n').map((line) => JSON.parse(line) as unknown[])
    return { npm: ran.filter(([who]) => who === 'npm').map(([, words]) => words), starters: ran.filter(([who]) => who !== 'npm'), root: holder }
  }

  const OWN = ['this copy', ['install', 'chromium'], null]

  it.each([
    ['source', true, (root: string) => [['install', '--prefix', root]]],
    ['source', false, (root: string) => [['install', '--prefix', root]]],
    ['global', true, () => [['install', '-g', 'playwright-core@1.2.3']]],
    ['global', false, () => [['install', '-g', 'playwright-core@1.2.3']]],
    ['local', true, (root: string) => [['install', '--prefix', root, 'playwright-core@1.2.3']]],
    ['local', false, (root: string) => [['install', '--prefix', root, 'playwright-core@1.2.3']]],
    ['release', true, () => []],
    ['release', false, () => []],
  ] as const)('install into this copy and start its own package, with no setting of that folder: %s, where the project holds a package of that name: %s', async (kind, holdsThePackage, installs) => {
    const { npm, starters, root } = await typed(kind, holdsThePackage)
    expect(npm).toEqual(installs(root))
    expect(starters).toEqual(kind === 'release' ? [OWN] : [OWN, OWN])
  })
})

describe('the sentences of start and doctor in a copy that npm installed', () => {
  it.each(['global', 'local', 'npx', 'other'] as const)('give no line that does not run there, in a copy that is %s', async (kind) => {
    vi.resetModules()
    const real = await vi.importActual<typeof import('./installed')>('./installed')
    const typed = real.commandLine(kind, false, '/work/project', '/opt/prefix/lib/node_modules/app')
    vi.doMock('./installed', () => ({ ...real, installedAs: () => kind, commandLine: () => typed }))
    try {
      const { doctorWords, startWords } = await import('./words')
      expect(doctorWords.noServer('http://127.0.0.1:4317')).toBe(`No server answers at http://127.0.0.1:4317. To start the app on this computer: ${typed} start`)
      for (const sentence of [doctorWords.noPage, doctorWords.noTools]) expect(sentence).toMatch(/ Install Superglass again: a file of this copy is missing\.$/)
      expect(doctorWords.noPicturePackage).toBe(real.addPictures(kind, process.cwd()))
      expect(doctorWords.noPictures).toContain(`Add it with: ${real.chromiumLine(kind, process.cwd())}`)
      // What adds pictures is an install, and runs there: it is held above, kind by kind.
      const every = [...Object.values({ ...doctorWords, noPicturePackage: '' }), ...Object.values(startWords)].map((sentence) => (typeof sentence === 'string' ? sentence : (sentence as (...values: unknown[]) => string)(2, 'b', 'c', {})))
      for (const sentence of every) expect(sentence).not.toMatch(/npm (?:run|install|i|link)\b|sudo|npx playwright/)
    } finally {
      vi.doUnmock('./installed')
      vi.resetModules()
    }
  })
})

describe('the sentences of start and doctor in a release', () => {
  it('give the release’s own lines to copy: its launcher, and no build', async () => {
    vi.resetModules()
    const real = await vi.importActual<typeof import('./installed')>('./installed')
    vi.doMock('./installed', () => ({ ...real, isRelease: () => true, installedAs: () => 'release', commandLine: () => './superglass' }))
    try {
      const { doctorWords, startWords, startAgain } = await import('./words')
      expect(doctorWords.noServer('http://127.0.0.1:4317')).toBe('No server answers at http://127.0.0.1:4317. To start the app on this computer: ./superglass start')
      expect(startAgain('./diagrams')).toBe('./superglass start --dir ./diagrams')
      expect(startWords.ownDiagrams(2)).toContain('./superglass stop, then ./superglass start --dir ./diagrams')
      for (const sentence of [doctorWords.noPage, doctorWords.noTools]) {
        expect(sentence).toContain('Unpack the release again')
        expect(sentence).not.toContain('npm run build')
      }
      expect(doctorWords.noPictures).toContain('node node_modules/playwright-core/cli.js install chromium')
      expect(doctorWords.noPicturePackage).toContain('docs/running.md')
      const every = [...Object.values(doctorWords), ...Object.values(startWords)].map((sentence) => (typeof sentence === 'string' ? sentence : (sentence as (...values: unknown[]) => string)(2, 'b', 'c', {})))
      for (const sentence of every) expect(sentence).not.toMatch(/npx|npm /)
    } finally {
      vi.doUnmock('./installed')
      vi.resetModules()
    }
  })

  it('give the launcher by its whole path where the release’s command was typed in another folder', async () => {
    vi.resetModules()
    const real = await vi.importActual<typeof import('./installed')>('./installed')
    vi.doMock('./installed', () => ({ ...real, isRelease: () => true, installedAs: () => 'release', commandLine: () => real.commandLine(true, false, '/work/project', '/opt/superglass-0.1.0') }))
    try {
      const { doctorWords, startWords } = await import('./words')
      expect(startWords.ownDiagrams(2)).toBe('This folder has 2 diagrams of its own in ./diagrams. To run the app on those: /opt/superglass-0.1.0/superglass stop, then /opt/superglass-0.1.0/superglass start --dir ./diagrams. Then a diagram is shown by: /opt/superglass-0.1.0/superglass open <diagram>')
      expect(doctorWords.noServer('http://127.0.0.1:4317')).toContain('To start the app on this computer: /opt/superglass-0.1.0/superglass start')
    } finally {
      vi.doUnmock('./installed')
      vi.resetModules()
    }
  })
})
