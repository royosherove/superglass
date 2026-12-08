import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { NAME } from '../../src/name.mjs'
import { packageRoot } from '../paths'
import { RELEASE_FACTS } from '../release/plan'
import { commandLine, isRelease } from './installed'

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

describe('the sentences of start and doctor in a release', () => {
  it('give the release’s own lines to copy: its launcher, and no build', async () => {
    vi.resetModules()
    const real = await vi.importActual<typeof import('./installed')>('./installed')
    vi.doMock('./installed', () => ({ ...real, isRelease: () => true, commandLine: () => './superglass' }))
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
    vi.doMock('./installed', () => ({ ...real, isRelease: () => true, commandLine: () => real.commandLine(true, false, '/work/project', '/opt/superglass-0.1.0') }))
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
