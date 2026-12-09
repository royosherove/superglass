import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NAME, TECH } from '../src/name.mjs'

/**
 * Where Superglass is installed: the folder that holds `package.json`, the built web app (`dist/`), the bundled
 * Node side (`dist-server/`) and the agent skill (`skills/superglass/`).
 *
 * Found by walking up from this module, so it gives the same answer whether the code runs from the sources
 * (`cli/paths.ts`, under vitest) or from the bundle (`dist-server/…`), wherever the bundler put this module.
 */
let found: string | null = null

function isArch3dRoot(dir: string): boolean {
  const manifest = path.join(dir, 'package.json')
  if (!existsSync(manifest)) return false
  try {
    return (JSON.parse(readFileSync(manifest, 'utf8')) as { name?: unknown }).name === NAME.command
  } catch {
    return false
  }
}

export function packageRoot(): string {
  if (found) return found
  const start = path.dirname(fileURLToPath(import.meta.url))
  let dir = start
  for (let depth = 0; depth < 5; depth++) {
    if (isArch3dRoot(dir)) {
      found = dir
      return dir
    }
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  // Not inside a Superglass checkout or package (the bundle was copied somewhere on its own): the layout the
  // build produces puts this module one level below the root.
  found = path.resolve(start, '..')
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
  try {
    const manifest = JSON.parse(readFileSync(path.join(packageRoot(), 'package.json'), 'utf8')) as { version?: unknown }
    return typeof manifest.version === 'string' ? manifest.version : '0.0.0'
  } catch {
    return '0.0.0'
  }
}
