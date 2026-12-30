import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'

/** Made-up folders for the tests of an update: a Node, an npm and a global copy of the app. Nothing in them is a program, and nothing is started. */

/** Lays a folder of npm under a `node_modules`, with a package.json of a name and, unless told otherwise, its command line. Answers the path of that command line. */
export function npmIn(modules: string, name = 'npm', withCli = true): string {
  const npm = path.join(modules, 'npm')
  mkdirSync(path.join(npm, 'bin'), { recursive: true })
  writeFileSync(path.join(npm, 'package.json'), JSON.stringify({ name }))
  if (withCli) writeFileSync(path.join(npm, 'bin', 'npm-cli.js'), '')
  return path.join(npm, 'bin', 'npm-cli.js')
}

/** Lays an empty file that stands for Node in the folder `bin` of a place, or in a folder of another name there. */
export function nodeIn(place: string, file = 'node', bin = 'bin'): string {
  mkdirSync(path.join(place, bin), { recursive: true })
  const node = path.join(place, bin, file)
  writeFileSync(node, '')
  return node
}

/**
 * Lays a prefix of npm with a global copy of the app in it, as npm lays one on Unix or on Windows: the copy
 * with its package.json and its command line, and the command in the place where that system keeps it.
 */
export function globalCopyIn(prefix: string, windows: boolean): string {
  const copy = path.join(prefix, ...(windows ? [] : ['lib']), 'node_modules', ...NPM_PACKAGE.split('/'))
  mkdirSync(path.join(copy, 'cli'), { recursive: true })
  writeFileSync(path.join(copy, 'package.json'), JSON.stringify({ name: NPM_PACKAGE }))
  writeFileSync(path.join(copy, 'cli', 'bin.js'), '')
  if (windows) writeFileSync(path.join(prefix, `${NAME.command}.cmd`), '')
  else {
    mkdirSync(path.join(prefix, 'bin'))
    symlinkSync(path.join(copy, 'cli', 'bin.js'), path.join(prefix, 'bin', NAME.command))
  }
  return copy
}

/** Lays a project with a copy of the app in it, as npm lays one there: the project names the app among its dependencies. Answers the folder of the copy. */
export function projectCopyIn(project: string): string {
  const copy = path.join(project, 'node_modules', ...NPM_PACKAGE.split('/'))
  mkdirSync(path.join(copy, 'cli'), { recursive: true })
  writeFileSync(path.join(copy, 'package.json'), JSON.stringify({ name: NPM_PACKAGE }))
  writeFileSync(path.join(copy, 'cli', 'bin.js'), '')
  writeFileSync(path.join(project, 'package.json'), JSON.stringify({ dependencies: { [NPM_PACKAGE]: '^0.3.0' } }))
  writeFileSync(path.join(project, 'package-lock.json'), '{}')
  return copy
}
