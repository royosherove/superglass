import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { variableValue } from '../../src/api/variables.mjs'
import { NAME } from '../../src/name.mjs'
import { packageRoot } from '../paths'
import { bareImports, BUILT, foundInside, importedPackages, ON_DEMAND, packageOf, releasePlan, ReleaseError, resolvesInside, standsAlone } from './plan'
import type { Lock, Manifest } from './plan'

const MANIFEST: Manifest = {
  name: NAME.command,
  version: '1.2.3',
  description: 'Draw it.',
  license: 'MIT',
  type: 'module',
  engines: { node: '>=22.12' },
  bin: { [NAME.command]: 'cli/bin.js' },
  files: ['dist', 'dist-server', 'cli/bin.js', 'skills', 'docs/cli.md'],
  dependencies: { kit: '^1.0.0', zod: '^4.0.0', react: '^19.0.0' },
}

/** `kit` needs `deep` and its own older `zod`; it may use `extra` (not installed) and `peer` (installed). */
const LOCK: Lock = {
  packages: {
    '': {},
    'node_modules/kit': { version: '1.4.0', dependencies: { deep: '^2.0.0', zod: '^3.0.0' }, optionalDependencies: { extra: '^1.0.0' }, peerDependencies: { peer: '^1.0.0' } },
    'node_modules/kit/node_modules/zod': { version: '3.9.0' },
    'node_modules/deep': { version: '2.1.0' },
    'node_modules/peer': { version: '1.0.5' },
    'node_modules/zod': { version: '4.6.7' },
    'node_modules/react': { version: '19.3.1' },
    'node_modules/playwright-core': { version: '1.65.1' },
  },
}

describe('what a built module imports', () => {
  it('names each package once: a part of a package is that package, a scope belongs to its name', () => {
    expect(packageOf('zod')).toBe('zod')
    expect(packageOf('zod/v4')).toBe('zod')
    expect(packageOf('@scope/kit/server/mcp.js')).toBe('@scope/kit')
    const code = [
      'import { a } from "./chunk-1.js";',
      'import path from "node:path";',
      'import { McpServer } from "@scope/kit/server/mcp.js";',
      'import { b,',
      '  c } from "zod";',
      'import "side-effect";',
      'export { d } from "re-exported/part";',
      'const draw = async () => (await import("playwright-core")).chromium;',
      'import { e } from "zod";',
    ].join('\n')
    expect(importedPackages(code)).toEqual(['@scope/kit', 'playwright-core', 're-exported', 'side-effect', 'zod'])
    expect(bareImports(code)).toEqual(['@scope/kit/server/mcp.js', 'playwright-core', 're-exported/part', 'side-effect', 'zod'])
  })

  it('does not take a sentence about importing for an import', () => {
    expect(importedPackages('const help = "Read it from \'the page\' and import what you need from \\"there\\"."')).toEqual([])
  })
})

describe('where Node finds a package, never looking above the root', () => {
  const has = (folder: string): boolean => folder in LOCK.packages

  it('takes the nearest one going up', () => {
    expect(foundInside('node_modules/kit', 'zod', has)).toBe('node_modules/kit/node_modules/zod')
    expect(foundInside('node_modules/deep', 'zod', has)).toBe('node_modules/zod')
    expect(foundInside('dist-server', 'zod', has)).toBe('node_modules/zod')
    expect(foundInside('', 'kit', has)).toBe('node_modules/kit')
  })

  it('answers null for what is not inside', () => {
    expect(foundInside('dist-server', 'extra', has)).toBeNull()
  })
})

describe('the plan of a release', () => {
  const plan = releasePlan(MANIFEST, LOCK, ['kit', 'zod', 'playwright-core'])

  it('carries what the Node side imports with everything that needs, each from the folder the lock file has it in', () => {
    expect(plan.packages).toEqual({
      'node_modules/deep': '2.1.0',
      'node_modules/kit': '1.4.0',
      'node_modules/kit/node_modules/zod': '3.9.0',
      'node_modules/peer': '1.0.5',
      'node_modules/zod': '4.6.7',
    })
  })

  it('carries no page library: a dependency the Node side does not import stays out', () => {
    expect(Object.keys(plan.packages).filter((folder) => folder.endsWith('/react'))).toEqual([])
    expect(plan.manifest.dependencies).toEqual({ kit: '1.4.0', zod: '4.6.7' })
  })

  it('makes a package.json by which the command line finds its installation, at the lock file’s exact versions', () => {
    expect(plan.manifest).toEqual({
      name: NAME.command,
      version: '1.2.3',
      description: 'Draw it.',
      license: 'MIT',
      private: true,
      type: 'module',
      engines: { node: '>=22.12' },
      bin: { [NAME.command]: 'cli/bin.js' },
      dependencies: { kit: '1.4.0', zod: '4.6.7' },
    })
    expect(plan.folder).toBe(`${NAME.command}-1.2.3`)
  })

  it('copies what "files" names, the README, the licence, the third-party notices and the lock file they point to; the two built folders are handed to the maker', () => {
    expect(plan.copies).toEqual(['cli/bin.js', 'skills', 'docs/cli.md', 'README.md', 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'package-lock.json'])
    expect(plan.copies).not.toContain(BUILT.app)
    expect(plan.copies).not.toContain(BUILT.server)
  })

  it('has a launcher for a shell and one for Windows: each has Node run cli/bin.js of its own folder, and says what to get where there is no Node', () => {
    expect(Object.keys(plan.launchers)).toEqual([NAME.command, NAME.launcherCmd])
    expect(plan.launchers[NAME.command]).toContain('exec node "$here/cli/bin.js" "$@"')
    expect(plan.launchers[NAME.launcherCmd]).toContain('node "%~dp0cli\\bin.js" %*')
    for (const text of Object.values(plan.launchers)) expect(text).toContain('Superglass needs Node 22.12 or newer, and no Node was found. Get it at nodejs.org')
  })

  describe.skipIf(process.platform === 'win32')('the shell’s launcher', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'arch3d-launcher-'))
    const release = path.join(folder, 'my release')
    const launcher = path.join(release, NAME.command)
    const run = (file: string, cwd: string) => spawnSync(file, ['doctor', 'two words'], { cwd, encoding: 'utf8' })

    beforeAll(() => {
      mkdirSync(path.join(release, 'cli'), { recursive: true })
      mkdirSync(path.join(folder, 'bin'))
      // In the place of the command line: it says which file ran, and what it was handed.
      writeFileSync(path.join(release, 'cli', 'bin.js'), 'console.log(JSON.stringify([import.meta.filename, ...process.argv.slice(2)]))\n')
      writeFileSync(path.join(release, 'package.json'), '{ "type": "module" }\n')
      writeFileSync(launcher, plan.launchers[NAME.command])
      chmodSync(launcher, 0o755)
    })

    afterAll(() => rmSync(folder, { recursive: true, force: true }))

    const ran = [path.join(release, 'cli', 'bin.js'), 'doctor', 'two words']

    it('runs cli/bin.js of its own folder from whichever folder it is typed in, with what it was handed', () => {
      expect(JSON.parse(run(NAME.launcher, release).stdout)).toEqual(ran)
      expect(JSON.parse(run(launcher, folder).stdout)).toEqual(ran)
    })

    it('runs it through a link laid in another folder, whether the link names the whole path or the way from its folder', () => {
      symlinkSync(launcher, path.join(folder, 'bin', 'whole'))
      symlinkSync(path.join('..', 'my release', NAME.command), path.join(folder, 'bin', 'near'))
      symlinkSync('near', path.join(folder, 'bin', 'twice'))
      for (const link of ['whole', 'near', 'twice']) expect(JSON.parse(run(path.join(folder, 'bin', link), folder).stdout)).toEqual(ran)
    })

    it('says in one sentence that it is not in its release where it was copied out of it, and runs nothing', () => {
      writeFileSync(path.join(folder, 'bin', 'copied'), plan.launchers[NAME.command])
      chmodSync(path.join(folder, 'bin', 'copied'), 0o755)
      const copied = run(path.join(folder, 'bin', 'copied'), folder)
      expect(copied.status).toBe(1)
      expect(copied.stdout).toBe('')
      expect(copied.stderr.trim()).toBe(`Superglass: this launcher is not in its release (no cli/bin.js beside it in ${path.join(folder, 'bin')}). Run the ${NAME.command} of the unpacked release, or make a link to it.`)
    })
  })

  it('leaves out a package the Node side loads only on demand, and says what is then missing', () => {
    expect(plan.leftOut).toEqual({ 'playwright-core': ON_DEMAND['playwright-core'] })
    expect(Object.keys(plan.packages)).not.toContain('node_modules/playwright-core')
  })

  it('carries such a package where package.json names it under optionalDependencies', () => {
    const named = releasePlan({ ...MANIFEST, optionalDependencies: { 'playwright-core': '^1.65.1' } }, LOCK, ['kit', 'zod', 'playwright-core'])
    expect(named.packages['node_modules/playwright-core']).toBe('1.65.1')
    expect(named.manifest.optionalDependencies).toEqual({ 'playwright-core': '1.65.1' })
    expect(named.leftOut).toEqual({})
  })

  it('refuses a built copy that imports a package package.json does not name, and names it', () => {
    expect(() => releasePlan(MANIFEST, LOCK, ['kit', 'left-pad'])).toThrow(ReleaseError)
    expect(() => releasePlan(MANIFEST, LOCK, ['kit', 'left-pad'])).toThrow(/"left-pad"/)
  })

  it('refuses where the lock file does not hold a needed package, and names it and who needs it', () => {
    const { 'node_modules/deep': _gone, ...rest } = LOCK.packages
    expect(() => releasePlan(MANIFEST, { packages: rest }, ['kit'])).toThrow(/"deep" is needed by node_modules\/kit/)
  })
})

describe('whether a release stands alone', () => {
  const carried = new Set(['node_modules/kit', 'node_modules/kit/node_modules/zod', 'node_modules/deep', 'node_modules/zod'])
  const has = (folder: string): boolean => carried.has(folder)
  const imports = { 'dist-server': ['kit', 'zod', 'playwright-core'] }
  const needs = { 'node_modules/kit': ['deep', 'zod'], 'node_modules/deep': [] }

  it('does when every imported and every needed package is inside it; a package loaded on demand may be missing', () => {
    expect(standsAlone(imports, needs, has)).toEqual([])
  })

  it('names each package that is not, once, with who asks for it', () => {
    const without = (gone: string) => (folder: string) => folder !== gone && has(folder)
    expect(standsAlone(imports, needs, without('node_modules/zod'))).toEqual(['"zod" is imported by the code in dist-server/ and is not in this release.'])
    expect(standsAlone(imports, needs, without('node_modules/deep'))).toEqual(['"deep" is needed by node_modules/kit and is not in this release.'])
  })
})

describe('whether the imports of a release resolve inside it', () => {
  const isFile = (file: string): boolean => file !== 'node_modules/zod/index.js'

  it('do where each resolves to a file of the release', () => {
    expect(resolvesInside({ kit: 'node_modules/kit/dist/index.js', 'kit/server/x.js': 'node_modules/kit/dist/server/x.js' }, isFile)).toEqual([])
  })

  it('names an import whose file is gone though its package’s folder is there, one that Node finds outside the release, and one that resolves to nothing', () => {
    expect(resolvesInside({ zod: 'node_modules/zod/index.js', kit: '../../node_modules/kit/dist/index.js', 'kit/gone': null, deep: 'node_modules/deep/index.js' }, isFile)).toEqual([
      '"kit" is imported by the code in dist-server/ and resolves to a file outside this release (../../node_modules/kit/dist/index.js).',
      '"kit/gone" is imported by the code in dist-server/ and resolves to no file.',
      '"zod" is imported by the code in dist-server/ and resolves to node_modules/zod/index.js, which is not in this release.',
    ])
  })
})

describe('the plan of this repository', () => {
  const root = packageRoot()
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as Manifest
  const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8')) as Lock
  /** What a build of the Node side imported on 26 November 2026 (read from a build of the tree). */
  const READ = ['@modelcontextprotocol/sdk', 'playwright-core', 'pptxgenjs', 'zod']
  /** The page's libraries: what a release must never carry. */
  const PAGE = ['react', 'react-dom', 'three', '@react-three/fiber', '@react-three/drei', 'zustand', 'immer', 'lucide-react']

  it('carries the MCP kit, zod and pptxgenjs with what they need, and no page library', () => {
    const plan = releasePlan(manifest, lock, READ)
    expect(Object.keys(plan.manifest.dependencies ?? {}).sort()).toEqual(['@modelcontextprotocol/sdk', 'pptxgenjs', 'zod'])
    for (const name of PAGE) expect(Object.keys(plan.packages)).not.toContain(`node_modules/${name}`)
    expect(plan.manifest.name).toBe(NAME.command)
    expect(plan.manifest.engines?.node).toBe(manifest.engines?.node)
    expect(plan.copies).toContain('docs/running.md')
  })

  it('carries the package that starts Chromium, which comes with every install at the one exact version that the browser tests draw with', () => {
    const { version } = lock.packages['node_modules/playwright-core']
    expect(manifest.optionalDependencies).toEqual({ 'playwright-core': version })
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(lock.packages['node_modules/playwright'].version).toBe(version)
    // The lock file says the same: the package is asked for once, and is not one of the developer's alone.
    const { '': root, 'node_modules/playwright-core': starter } = lock.packages as unknown as Record<string, Record<string, unknown>>
    expect(root.optionalDependencies).toEqual({ 'playwright-core': version })
    for (const listed of [root.devDependencies, (manifest as unknown as Record<string, unknown>).devDependencies]) expect(Object.keys(listed as object)).not.toContain('playwright-core')
    expect([starter.dev, starter.devOptional]).toEqual([undefined, true])
    const plan = releasePlan(manifest, lock, READ)
    expect(plan.packages['node_modules/playwright-core']).toBe(version)
    expect(plan.leftOut).toEqual({})
  })

  /** The built Node side this case reads: the repository's, or one built elsewhere and named (a build never goes into a shared checkout). */
  const builtServer = variableValue(process.env, 'BUILT_SERVER') ?? path.join(root, BUILT.server)

  it.skipIf(!existsSync(builtServer))('can be made of the Node side as it is built here: every package it imports is carried or loaded on demand', () => {
    const folder = builtServer
    const built = readdirSync(folder).filter((file) => file.endsWith('.js'))
    const imported = [...new Set(built.flatMap((file) => importedPackages(readFileSync(path.join(folder, file), 'utf8'))))]
    expect(() => releasePlan(manifest, lock, imported)).not.toThrow()
  })
})
