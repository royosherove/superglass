/**
 * What a release holds: the ONE list of what Superglass needs to run on a machine that has Node and nothing else.
 * `scripts/pack-release.mjs` copies what this plan names and nothing more.
 *
 * Pure: it is handed the repository's `package.json`, its lock file and the packages a built Node side
 * imports, and answers with names, versions and paths. Every path is written with `/` and counted from the
 * root of the repository or of the release.
 */

import { NAME } from '../../src/name.mjs'

/** The fields of `package.json` a release is made from. */
export interface Manifest {
  name: string
  version: string
  description?: string
  license?: string
  type?: string
  engines?: Record<string, string>
  bin?: Record<string, string>
  files?: string[]
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
}

interface LockedPackage {
  version?: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  peerDependenciesMeta?: Record<string, { optional?: boolean }>
}

/** The lock file (`package-lock.json`, version 3): every installed package under the path of its folder. */
export interface Lock {
  packages: Record<string, LockedPackage>
}

export interface ReleasePlan {
  /** The one folder a release unpacks to, and the archive's name without its ending. */
  folder: string
  /** Files and folders of the repository that go in as they are. */
  copies: string[]
  /** The folders of the packages that go in, each `node_modules/…` as in the repository, with the version in each. */
  packages: Record<string, string>
  /** The `package.json` of the release. */
  manifest: Manifest & { private: true }
  /** The two files a person runs, by their names, with their text: `superglass`, and `superglass.cmd` for Windows. */
  launchers: Record<string, string>
  /** The packages the Node side asks for only on demand that this release does not carry, each with what is then missing. */
  leftOut: Record<string, string>
}

/** A release that cannot be made, in a sentence that names the package. */
export class ReleaseError extends Error {}

/** The file at the root of a release that says what it is: its version, when it was made, what it carries and what it leaves out. */
export const RELEASE_FACTS = 'RELEASE.json'

/** The two built folders: they are made by `npm run build` and handed to the maker, never copied from `files`. */
export const BUILT = { app: 'dist', server: 'dist-server' } as const

/** What a release holds beside what `files` of `package.json` names. */
const ALWAYS = ['README.md', 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'package-lock.json']

/**
 * The packages the Node side loads only when a person asks for what they do, and says its sentence without.
 * One of them is carried where `package.json` names it under `optionalDependencies`, and left out otherwise.
 */
export const ON_DEMAND: Readonly<Record<string, string>> = {
  'playwright-core': 'Pictures (PNG, PDF) are drawn by Chromium through this package. Without it SVG, PowerPoint and JSON exports work, and a picture says what is missing.',
}

/** The package a bare import names: `zod/v4` is `zod`, `@scope/kit/server/x.js` is `@scope/kit`. */
export function packageOf(specifier: string): string {
  return specifier.split('/', specifier.startsWith('@') ? 2 : 1).join('/')
}

const IMPORT = /(?:^|[;\n])\s*(?:import|export)\b[^'"`;()]*?\bfrom\s*["']([^"']+)["']|(?:^|[;\n])\s*import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g

/** The bare imports of a built module as they are written (`zod`, `kit/server/x.js`), each once: not its own files, not Node's own modules. */
export function bareImports(code: string): string[] {
  const named = [...code.matchAll(IMPORT)].map((match) => match[1] ?? match[2] ?? match[3] ?? '')
  return [...new Set(named.filter((specifier) => !/^(\.|\/|node:)/.test(specifier)))].sort()
}

/** The packages a built module imports, each once. */
export function importedPackages(code: string): string[] {
  return [...new Set(bareImports(code).map(packageOf))].sort()
}

/**
 * The folder that holds `name` for code in the folder `from`, found the way Node finds it (the nearest
 * `node_modules` going up) and never looked for above the root: null where it is not inside.
 * `from` is '' for the root itself; `has` says whether a folder is there.
 */
export function foundInside(from: string, name: string, has: (folder: string) => boolean): string | null {
  for (let dir = from; ; dir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '') {
    // Node never looks in a folder `node_modules/node_modules`.
    if (!dir.endsWith('node_modules')) {
      const candidate = `${dir === '' ? '' : `${dir}/`}node_modules/${name}`
      if (has(candidate)) return candidate
    }
    if (dir === '') return null
  }
}

/**
 * The shell's launcher, line by line. It is run by its path, or through a link a person laid in a folder of
 * their PATH: so a link is followed to the file, and the folder that file lies in is the release. A launcher
 * that was copied out of its release says so in a sentence, since Node would say it in a stack trace.
 */
function shellLauncher(noNode: string): string[] {
  return [
    '#!/bin/sh',
    `command -v node >/dev/null 2>&1 || { echo "${noNode}" >&2; exit 5; }`,
    'self=$0',
    'while [ -L "$self" ]; do link=$(readlink "$self"); case $link in /*) self=$link ;; *) self=$(dirname "$self")/$link ;; esac; done',
    'here=$(dirname "$self")',
    `[ -f "$here/cli/bin.js" ] || { echo "${NAME.display}: this launcher is not in its release (no cli/bin.js beside it in $here). Run the ${NAME.command} of the unpacked release, or make a link to it." >&2; exit 1; }`,
    'exec node "$here/cli/bin.js" "$@"',
    '',
  ]
}

/**
 * The two launchers: Node runs `cli/bin.js` of the folder the launcher lies in. Where the machine has no
 * Node, one sentence says what to get, since nothing of Superglass can say it then.
 */
function launchers(engines: Manifest['engines']): Record<string, string> {
  const floor = /\d+(\.\d+)*/.exec(engines?.node ?? '')?.[0]
  const none = `${NAME.display} needs Node${floor === undefined ? '' : ` ${floor} or newer`}, and no Node was found. Get it at nodejs.org, then run this again.`
  return {
    [NAME.command]: shellLauncher(none).join('\n'),
    [NAME.launcherCmd]: ['@echo off', `where node >nul 2>nul || (echo ${none} 1>&2 & exit /b 5)`, 'node "%~dp0cli\\bin.js" %*', ''].join('\r\n'),
  }
}

/** A package the lock file must hold, said with who asks for it. */
function locked(lock: Lock, from: string, name: string): string {
  const folder = foundInside(from, name, (candidate) => candidate in lock.packages)
  if (folder === null) throw new ReleaseError(`"${name}" is needed by ${from === '' ? `the Node side of ${NAME.display}` : from} and is not in package-lock.json. Run "npm install", then make the release again.`)
  return folder
}

/** The folders of `roots` and of everything they need, by the lock file. What a package only may use (an optional or a peer package that is not installed) is left out. */
function closure(lock: Lock, roots: readonly string[]): string[] {
  const folders = new Set<string>()
  const visit = (folder: string): void => {
    if (folders.has(folder)) return
    folders.add(folder)
    const entry = lock.packages[folder]
    for (const name of Object.keys(entry.dependencies ?? {})) visit(locked(lock, folder, name))
    const mayUse = [...Object.keys(entry.optionalDependencies ?? {}), ...Object.keys(entry.peerDependencies ?? {})]
    for (const name of mayUse) {
      const there = foundInside(folder, name, (candidate) => candidate in lock.packages)
      if (there !== null) visit(there)
    }
  }
  for (const name of roots) visit(locked(lock, '', name))
  return [...folders].sort()
}

/**
 * The plan of a release of `manifest`, whose built Node side imports the packages `imported`.
 *
 * A release carries, as its dependencies, exactly the imported packages that `package.json` names, at the
 * lock file's versions, with everything they need: so no page library goes in, and a package the Node side
 * begins to import without `package.json` naming it stops the release instead of failing on a person's machine.
 */
export function releasePlan(manifest: Manifest, lock: Lock, imported: readonly string[]): ReleasePlan {
  const needed = imported.filter((name) => name in (manifest.dependencies ?? {}))
  const optional = imported.filter((name) => !needed.includes(name) && name in (manifest.optionalDependencies ?? {}))
  const others = imported.filter((name) => !needed.includes(name) && !optional.includes(name))
  const leftOut = others.filter((name) => name in ON_DEMAND)
  const unknown = others.filter((name) => !(name in ON_DEMAND))
  if (unknown.length > 0)
    throw new ReleaseError(`The built Node side imports ${unknown.map((name) => `"${name}"`).join(', ')}, which "dependencies" of package.json does not name: a release would not carry it. Name it there, then make the release again.`)

  const folders = closure(lock, [...needed, ...optional])
  const versionOf = (folder: string): string => lock.packages[folder].version ?? ''
  const exact = (names: readonly string[]): Record<string, string> => Object.fromEntries(names.map((name) => [name, versionOf(locked(lock, '', name))]))
  const { name, version, description, license, type, engines, bin } = manifest
  return {
    folder: `${name}-${version}`,
    copies: [...(manifest.files ?? []).filter((file) => file !== BUILT.app && file !== BUILT.server), ...ALWAYS],
    packages: Object.fromEntries(folders.map((folder) => [folder, versionOf(folder)])),
    manifest: { name, version, description, license, private: true, type, engines, bin, dependencies: exact(needed), ...(optional.length > 0 ? { optionalDependencies: exact(optional) } : {}) },
    launchers: launchers(engines),
    leftOut: Object.fromEntries(leftOut.map((name) => [name, ON_DEMAND[name]])),
  }
}

/**
 * What a release folder lacks to stand alone, each in one sentence that names the package: every package its
 * built Node side imports, and every package a carried package needs, must be found INSIDE the release (a
 * release unpacked under a checkout would otherwise find that checkout's packages in silence). Empty: it stands alone.
 *
 * `imports` is what each built file imports, by the file's folder; `needs` is what each carried package's own
 * `package.json` names as its dependencies, by the package's folder; `has` says whether a folder is in the release.
 */
export function standsAlone(imports: Readonly<Record<string, readonly string[]>>, needs: Readonly<Record<string, readonly string[]>>, has: (folder: string) => boolean): string[] {
  const lacks = new Set<string>()
  for (const [folder, names] of Object.entries(imports))
    for (const name of names) if (!(name in ON_DEMAND) && foundInside(folder, name, has) === null) lacks.add(`"${name}" is imported by the code in ${folder}/ and is not in this release.`)
  for (const [folder, names] of Object.entries(needs))
    for (const name of names) if (foundInside(folder, name, has) === null) lacks.add(`"${name}" is needed by ${folder} and is not in this release.`)
  return [...lacks].sort()
}

/**
 * Which bare imports of a release's built Node side do not resolve to a file INSIDE the release, each in one
 * sentence. A package's folder can be there and its entry file gone, and under a checkout Node finds the
 * checkout's copy in silence: so the proof is by the file each import resolves to.
 *
 * `resolved` is that file for each import as written, counted from the release's root (null: Node resolves it
 * to nothing); `isFile` says whether a file of the release is there.
 */
export function resolvesInside(resolved: Readonly<Record<string, string | null>>, isFile: (file: string) => boolean): string[] {
  const outside = (file: string): boolean => file.startsWith('../') || file.startsWith('/') || /^[A-Za-z]:/.test(file)
  const wrong = (file: string | null): string | null => {
    if (file === null) return 'resolves to no file'
    if (outside(file)) return `resolves to a file outside this release (${file})`
    return isFile(file) ? null : `resolves to ${file}, which is not in this release`
  }
  return Object.entries(resolved)
    .flatMap(([specifier, file]) => {
      const why = wrong(file)
      return why === null ? [] : [`"${specifier}" is imported by the code in ${BUILT.server}/ and ${why}.`]
    })
    .sort()
}
