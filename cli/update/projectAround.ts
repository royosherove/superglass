import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { NPM_PACKAGE } from '../../src/name.mjs'
import { manifestOf } from '../paths'
import { readVersion } from './version'

/**
 * What keeps the packages of a project in which the app is installed: npm, another tool, or a folder above it
 * that keeps the packages of several projects together. It only looks at the disk, and starts nothing.
 */

/** The tools that install packages: the command that brings one to a version, and its words for a package of development and for an exact version. */
const TOOLS = {
  npm: { add: 'npm install', dev: '--save-dev', exact: '--save-exact' },
  pnpm: { add: 'pnpm add', dev: '--save-dev', exact: '--save-exact' },
  yarn: { add: 'yarn add', dev: '--dev', exact: '--exact' },
  bun: { add: 'bun add', dev: '--dev', exact: '--exact' },
} as const

type Tool = keyof typeof TOOLS

/** The files by which another tool than npm is known. */
const OTHER_TOOLS: ReadonlyArray<[file: string, tool: Tool]> = [
  ['pnpm-workspace.yaml', 'pnpm'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
]

/** The lock files of npm in a project. */
export const NPM_LOCKS = ['package-lock.json', 'npm-shrinkwrap.json'] as const

const holds = (folder: string, file: string): boolean => existsSync(path.join(folder, file))

/** The file in a folder by which another tool than npm is known, with that tool. */
export const otherTool = (folder: string): readonly [file: string, tool: Tool] | undefined => OTHER_TOOLS.find(([file]) => holds(folder, file))

/** How the package.json of a project names the app: as a package of development, and as one exact version. */
export function entryIn(project: string): { dev: boolean; exact: boolean } {
  const manifest = manifestOf(project) as { dependencies?: Record<string, unknown>; devDependencies?: Record<string, unknown> } | undefined
  const [main, development] = [manifest?.dependencies?.[NPM_PACKAGE], manifest?.devDependencies?.[NPM_PACKAGE]]
  const range = main ?? development
  return { dev: main === undefined && development !== undefined, exact: typeof range === 'string' && readVersion(range.trim().replace(/^[=v]+/, '')) !== null }
}

/** Whether the package.json of a folder says workspaces. It is opened only where it is a plain file, or a link to one: opening another thing may wait for a program. */
function saysWorkspaces(folder: string): boolean {
  try {
    return statSync(path.join(folder, 'package.json')).isFile() && manifestOf(folder)?.workspaces !== undefined
  } catch {
    return false
  }
}

/** A folder above a project that may keep the packages of both. */
export interface WorkspaceAbove {
  /** That folder. */
  root: string
  /** What stands in it that says so, in a few words. */
  has: string
  /** The line that brings the app to the version where it is typed in the project. */
  line: string
}

/** The nearest folder above a project that says workspaces or has a file of another tool than npm, or null. */
export function workspaceAbove(project: string, to: string): WorkspaceAbove | null {
  for (let at = project; path.dirname(at) !== at; ) {
    at = path.dirname(at)
    const other = otherTool(at)
    const workspaces = saysWorkspaces(at)
    if (other === undefined && !workspaces) continue
    // A project with a lock file of npm is npm's own, whatever lies above it.
    const tool = TOOLS[other === undefined || NPM_LOCKS.some((file) => holds(project, file)) ? 'npm' : other[1]]
    const { dev, exact } = entryIn(project)
    const line = [tool.add, ...(dev ? [tool.dev] : []), ...(exact ? [tool.exact] : []), `${NPM_PACKAGE}@${to}`].join(' ')
    return { root: at, has: workspaces ? 'workspaces in its package.json' : `the file ${other?.[0]}`, line }
  }
  return null
}
