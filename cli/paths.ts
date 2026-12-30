import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NAME, NPM_PACKAGE, TECH } from '../src/name.mjs'
import { readVersion } from './update/version'

/**
 * Where Superglass is installed: the folder that holds `package.json`, the built web app (`dist/`), the bundled
 * Node side (`dist-server/`) and the agent skill (`skills/superglass/`).
 *
 * Found by walking up from this module, so it gives the same answer whether the code runs from the sources
 * (`cli/paths.ts`, under vitest) or from the bundle (`dist-server/…`), wherever the bundler put this module,
 * in the repository, in a release and in a copy that npm installed.
 */
let found: string | null = null

/** A folder's package.json as it reads, or nothing where it is not there, cannot be read or is no object. */
export function manifestOf(folder: string): Readonly<Record<string, unknown>> | undefined {
  try {
    const read: unknown = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'))
    return typeof read === 'object' && read !== null ? (read as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

/** The names by which a package.json says the app: the command, in the repository and in a release, and the name of the package at npm, in a copy that npm installed. */
const OWN_NAMES: readonly unknown[] = [NAME.command, NPM_PACKAGE]

function isArch3dRoot(dir: string): boolean {
  return OWN_NAMES.includes(manifestOf(dir)?.name)
}

/** How many folders the walk tries: the folder of the code and the four above it. */
const FOLDERS_TRIED = 5

/**
 * The folder of the app for code that lies in a folder: the nearest of that folder and those above it whose
 * package.json says the app. The nearest, so that a folder of a person that holds the app and has a name of
 * the app's is never taken for it.
 */
export function rootFrom(start: string): string {
  let dir = start
  for (let depth = 0; depth < FOLDERS_TRIED; depth++) {
    if (isArch3dRoot(dir)) return dir
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  // Not inside a Superglass checkout or package (the bundle was copied somewhere on its own): the layout the
  // build produces puts this module one level below the root.
  return path.resolve(start, '..')
}

export function packageRoot(): string {
  found ??= rootFrom(path.dirname(fileURLToPath(import.meta.url)))
  return found
}

/** The built web app, which the server serves and headless exports render with. */
export function appDir(): string {
  return path.join(packageRoot(), 'dist')
}

/** The agent skill that `superglass skill install` copies. */
export function skillDir(): string {
  return path.join(packageRoot(), 'skills', TECH.skill.written)
}

/** The command line of an installation: the one place where its path is put together. */
export function cliScript(root: string = packageRoot()): string {
  return path.join(root, 'cli', 'bin.js')
}

/** Whether the command line has been built (`npm run build`): `cli/bin.js` runs `dist-server/cli.js`. */
export function cliBuilt(): boolean {
  return existsSync(path.join(packageRoot(), 'dist-server', 'cli.js'))
}

export function packageVersion(): string {
  const version = manifestOf(packageRoot())?.version
  return typeof version === 'string' ? version : '0.0.0'
}

/**
 * The version that the files of the app are of now, or null where their package.json is not there, is not whole or
 * says no version: an install lays that file anew, and a server that runs may look in the middle of it.
 */
export function versionOnDisk(root: string = packageRoot()): string | null {
  const version = manifestOf(root)?.version
  return readVersion(version) === null ? null : (version as string)
}
