import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { NAME, NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { runProgram } from './programRun'
import type { Ended, ProgramRun, RunProgram } from './programRun'

/**
 * The stand-in for npm in the tests of an update: it lays a made-up package where the arguments say, and
 * notes what it was handed. No test starts npm and none reaches a network. What proves a copy is started for
 * real: the command line of the made-up package, by the Node that runs the tests.
 */

const DONE: Ended = { by: 'itself', code: 0, out: '', tail: '' }

/** How npm ends with an error of its own. */
export const npmError = (code: string): Ended => ({ by: 'itself', code: 1, out: '', tail: `npm error code ${code}\nnpm error a line that nobody is shown\n` })

/** Lays a whole made-up copy of the app in a folder. `loads: false`: its command line fails as it is read. */
export function appIn(folder: string, version: string, { loads = true, skill = 'The skill.', skillFiles = {} }: { loads?: boolean; skill?: string; skillFiles?: Record<string, string> } = {}): void {
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ name: NPM_PACKAGE, version, dependencies: { 'made-up-part': '^1.0.0' } }),
    'node_modules/made-up-part/package.json': '{"name":"made-up-part"}',
    'cli/bin.js': loads ? `console.log(${JSON.stringify(JSON.stringify({ name: NAME.command, package: NPM_PACKAGE, version }))})` : 'throw new Error("made up")',
    'dist-server/cli.js': '//',
    'dist-server/mcp.js': '//',
    'dist/index.html': '<!doctype html>',
    [`skills/${TECH.skill.written}/SKILL.md`]: `---\nname: ${TECH.skill.written}\n---\n${skill}\n`,
    ...Object.fromEntries(Object.entries(skillFiles).map(([file, text]) => [`skills/${TECH.skill.written}/${file}`, text])),
  }
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true })
    writeFileSync(path.join(folder, file), text)
  }
}

/** The value of an option of npm. */
export const valueOf = (args: readonly string[], option: string): string => args[args.indexOf(option) + 1]

/** The options of npm that take the next word as their value. An option that npm does not know, such as the registry of a scope, takes none. */
const WITH_VALUE = ['--prefix', '--registry', '--userconfig', '--globalconfig', '--cache']

/** What npm would install: every word after "install" that is no option and no value of one. */
const packagesOf = (args: readonly string[]): string[] => args.slice(2).filter((word, nth, words) => !word.startsWith('--') && !WITH_VALUE.includes(words[nth - 1]))

/** The folder of the copy that an npm command writes. */
export function laidAt(run: ProgramRun): string {
  const modules = run.args.includes('--global') ? path.join(valueOf(run.args, '--prefix'), 'lib', 'node_modules') : path.join(valueOf(run.args, '--prefix'), 'node_modules')
  return path.join(modules, ...NPM_PACKAGE.split('/'))
}

/** Lays the version of an npm command where that command says, for every folder with the link by which it is typed. Answers the folder of the copy. */
export function layAs(run: ProgramRun, app?: Parameters<typeof appIn>[2]): string {
  const folder = laidAt(run)
  rmSync(folder, { recursive: true, force: true })
  appIn(folder, run.args[2].slice(NPM_PACKAGE.length + 1), app)
  const link = path.join(valueOf(run.args, '--prefix'), 'bin', NAME.command)
  if (run.args.includes('--global') && !existsSync(link)) {
    mkdirSync(path.dirname(link), { recursive: true })
    symlinkSync(path.join(folder, 'cli', 'bin.js'), link)
  }
  return folder
}

/** What npm does in place of its work: an end, or something done to the disk and then an end. */
export type Instead = (run: ProgramRun) => Ended | Promise<Ended>

export interface Npm {
  run: RunProgram
  /** Every npm command, in its order. */
  got: ProgramRun[]
  /** Every other program that was started. */
  proofs: ProgramRun[]
}

/** An npm whose first and second command may do something else than lay the version that they name. */
export function standInNpm({ first, second, app }: { first?: Instead; second?: Instead; app?: Parameters<typeof appIn>[2] } = {}): Npm {
  const [got, proofs]: [ProgramRun[], ProgramRun[]] = [[], []]
  const run: RunProgram = async (asked) => {
    if (path.basename(asked.args[0]) !== 'npm-cli.js') {
      proofs.push(asked)
      return runProgram({ ...asked, file: process.execPath })
    }
    got.push(asked)
    // Two things that npm itself ends at: a word that is no package, and one file named for both settings.
    if (packagesOf(asked.args).length !== 1) return { by: 'itself', code: 1, out: '', tail: 'npm error code E404' }
    if (valueOf(asked.args, '--userconfig') === valueOf(asked.args, '--globalconfig')) return { by: 'itself', code: 1, out: '', tail: 'double-loading config' }
    const instead = got.length === 1 ? first : second
    if (instead !== undefined) return instead(asked)
    layAs(asked, app)
    return DONE
  }
  return { run, got, proofs }
}
