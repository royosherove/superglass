import { createHash } from 'node:crypto'
import { constants, existsSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { lstat, open, readdir, readlink, stat } from 'node:fs/promises'
import path from 'node:path'
import { NAME, NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { cliScript, manifestOf } from '../paths'
import type { RunProgram } from './programRun'
import { readVersion, writeVersion } from './version'

/**
 * The proof that a copy of the app is whole and runs on this computer, and the look that says whether anything
 * of a copy changed. Neither writes anything.
 */

/** Files without which no copy works: the command, the server, the tools of agents, the page and the skill. */
const NEEDED = ['cli/bin.js', 'dist-server/cli.js', 'dist-server/mcp.js', 'dist/index.html', `skills/${TECH.skill.written}/SKILL.md`]

/** How long the copy's own command line has to load and answer, in milliseconds. */
export const LOADS_WITHIN_MS = 60_000

export interface Proven {
  /** The folder of the copy. */
  root: string
  version: string
  /** The Node that runs the app. */
  node: string
  /** A folder that no update replaces, in which the command line is started. */
  cwd: string
  env: NodeJS.ProcessEnv
  run: RunProgram
  gone?: AbortSignal
}

const isPlainFile = (file: string): Promise<boolean> => lstat(file).then((at) => at.isFile() && at.size > 0, () => false)

/** The first package that the copy names and that Node would not find from it. */
function lacking(root: string, needs: unknown): string | undefined {
  const names = typeof needs === 'object' && needs !== null ? Object.keys(needs) : []
  return names.find((name) => {
    for (let at = root; ; at = path.dirname(at)) {
      if (existsSync(path.join(at, 'node_modules', name, 'package.json'))) return false
      if (path.dirname(at) === at) return true
    }
  })
}

/** Whether an answer of `version --json` is the app's, in that version. */
function answers(out: string, version: string): boolean {
  try {
    const said = JSON.parse(out) as Record<string, unknown> | null
    return said?.package === NPM_PACKAGE && said.version === version
  } catch {
    return false
  }
}

/**
 * What is wrong with a copy, as a sentence, or null where it is proven: a folder and no link, the app's name and
 * that version, the files that it needs, every package that it names, and its own command line started once.
 * That start reads all code of the server, as every start of the built command line does
 * (server/vite.config.ts), so a release that this Node cannot load is found here.
 */
export async function wrongWith({ root, version, node, cwd, env, run, gone }: Proven): Promise<string | null> {
  const at = await lstat(root).catch(() => null)
  if (at === null) return 'npm ended without an error, and no copy of the app stands where it should.'
  if (!at.isDirectory()) return 'Where the copy should stand is a link or a file.'
  const manifest = manifestOf(root)
  const has = readVersion(manifest?.version)
  if (manifest?.name !== NPM_PACKAGE) return 'What stands there does not have the name of the app.'
  if (has === null || writeVersion(has) !== version) return `What stands there is not version ${version}.`
  for (const file of NEEDED) if (!(await isPlainFile(path.join(root, file)))) return `A file of it is missing: ${file}.`
  if (lacking(root, manifest.dependencies) !== undefined) return 'A package that it needs is missing.'
  const ended = await run({ file: node, args: [cliScript(root), 'version', '--json'], cwd, env, ms: LOADS_WITHIN_MS, gone })
  if (ended.by === 'called-off') return 'It was stopped.'
  return ended.by === 'itself' && ended.code === 0 && answers(ended.out, version) ? null : `${NAME.display} ${version} does not start with the Node of this computer (${process.version}).`
}

/** What is looked at of the place of a copy: folders with all that is in them, files by their bytes, and links by where they lead. */
export interface Looked {
  folders: readonly string[]
  files: readonly string[]
  links: readonly string[]
}

/** What npm itself writes at the top of a folder of packages under a name with a dot. */
const OF_NPM = ['.bin', '.package-lock.json']

/** What another tool keeps at the top of a folder that is looked at, as a cache in a project's `node_modules`: it may change at any moment. */
const ofAnotherTool = (name: string): boolean => name.startsWith('.') && !OF_NPM.includes(name)

/** One line for each thing in a folder: its name and what it is, and for all but a folder its number on the disk, its size and the moment of its last write. */
async function linesOf(folder: string, gone?: AbortSignal, under = ''): Promise<string[]> {
  gone?.throwIfAborted()
  const names = (await readdir(path.join(folder, under))).filter((name) => under !== '' || !ofAnotherTool(name)).sort()
  const lines = await Promise.all(
    names.map(async (name) => {
      const inside = path.join(under, name)
      const at = await lstat(path.join(folder, inside), { bigint: true })
      return at.isDirectory() ? [`${inside}\nfolder`, ...(await linesOf(folder, gone, inside))] : [`${inside}\n${at.isFile() ? 'file' : 'other'} ${at.ino} ${at.size} ${at.mtimeNs}`]
    }),
  )
  return lines.flat()
}

const orNothing = (error: NodeJS.ErrnoException): string => {
  if (error.code === 'ENOENT') return 'nothing'
  throw error
}

function plainAlone(at: Stats): void {
  if (!at.isFile()) throw new Error('no plain file')
}

/**
 * The bytes of a file, through a link too, as a package.json may be one. Only a plain file is opened, and what
 * took its place since it was asked is not waited for: to open a pipe may wait for good.
 */
async function bytesOf(file: string): Promise<string> {
  plainAlone(await stat(file))
  const handle = await open(file, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0))
  try {
    plainAlone(await handle.stat())
    return await handle.readFile('base64')
  } finally {
    await handle.close()
  }
}

/**
 * One text that stays the same for as long as nothing of a place changes. A folder that was moved aside and
 * back again is the same. Null where something cannot be looked at, and where the look is called off (`gone`):
 * then nobody knows.
 */
export async function lookOf({ folders, files, links }: Looked, gone?: AbortSignal): Promise<string | null> {
  try {
    const hash = createHash('sha256')
    const add = (said: string): void => void hash.update(`${said.length} ${said}`)
    for (const folder of folders) for (const line of await linesOf(folder, gone)) add(line)
    for (const file of files) {
      gone?.throwIfAborted()
      add(await bytesOf(file).catch(orNothing))
    }
    for (const at of links) add(await readlink(at).catch(orNothing))
    return hash.digest('hex')
  } catch {
    return null
  }
}
