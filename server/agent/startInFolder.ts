import { accessSync, constants, statSync } from 'node:fs'
import path from 'node:path'
// Named with its ending: from the sources `node` runs this file as it is, and finds the rule by the file's whole name.
import { checkedFromText, NOT_STARTED, NOT_WHERE_CHECKED, programEnvironment, standsWhereChecked, withoutDataVolume, withThoseAbove } from './folderRule.ts'
import type { FolderIs } from './folderRule.ts'

/**
 * The launcher of a turn in a folder: `node startInFolder.js <what the check took> <program> <arguments…>`,
 * started by the server with the folder as its working folder (docs/agent.md, "The folder the agent works in").
 *
 * The server checks a folder by its path, and a path can lead elsewhere a moment later: a link put where the
 * folder stood between the check and the start would have the agent started where the link leads. So the agent's
 * program is not started on a path at all. This process is, and it then asks where it STANDS, which no link
 * can change any more; only when that is the folder the check took, and a place the rule takes, does it BECOME
 * the program (`process.execve`): the same process, in the folder it stands in. Nothing is looked up by a path
 * again.
 *
 * So no process stands between the server and the program. The program is the server's own child and leads the
 * process group and the session the server made for it, as in a turn with no folder: every stop reaches it, its
 * input, output and error output are the three the server gave, and its end is its own. The server starts this
 * file only where it can become the program by a call that was tried: on macOS and Linux with a Node from
 * 26.1 on (`becomesProgram`, ./folderRule.ts). There a call the system refuses answers, and this file says why.
 *
 * The `node` that runs this file is started WITHOUT the turn's `NODE_OPTIONS`, so that it loads nothing by it
 * from the folder it stands in; the server hands that text under another name (`NODE_OPTIONS_CARRIED`), and
 * the program gets the turn's environment whole, `NODE_OPTIONS` as it was (`programEnvironment`).
 */

/** Where this process stands: the folder first, then each folder above it up to the root, each asked from here. */
function whereItStands(): FolderIs[] {
  return withThoseAbove(process.cwd()).map((folder, up) => {
    const named = { path: withoutDataVolume(folder, process.platform) }
    try {
      const { dev, ino } = statSync(up === 0 ? '.' : path.join(...Array<string>(up).fill('..')), { bigint: true })
      return { ...named, dev, ino }
    } catch {
      return named
    }
  })
}

/** True when this process stands in the folder the check took: a folder that is gone, or an argument that cannot be read, is not it. */
function whereChecked(handed: string | undefined): boolean {
  try {
    return handed !== undefined && standsWhereChecked(whereItStands(), checkedFromText(handed))
  } catch {
    return false
  }
}

/** Ends this process with a line of its own on standard error; the code is set and not forced, so that the line is written out. */
function endSaying(line: string, code: number): void {
  process.stderr.write(`${line}\n`)
  process.exitCode = code
}

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * Why a program cannot be run, or null where it can, asked BEFORE this process tries to become it: the call
 * looks nothing up, and what can be told from the file is said in plain words. What only the system can tell
 * (an interpreter that is not there) the call itself answers.
 */
function cannotRun(program: string): string | null {
  // Nothing is looked up for a program: a name that is no whole path would be read from the folder this process stands in.
  if (!path.isAbsolute(program)) return `${program} is not a whole path`
  try {
    accessSync(program, constants.X_OK)
    return statSync(program).isFile() ? null : `${program} is not a file`
  } catch (error) {
    return wordsOf(error)
  }
}

/**
 * The signals Node ignores for itself. What a process ignores stays ignored in the program that replaces it,
 * and what it catches is given back to the program as the system has it: so each is caught from the moment
 * before, and the program finds every signal as a program the server starts itself does.
 */
const IGNORED_BY_NODE = ['SIGPIPE', 'SIGXFSZ'] as const
/** The shell a program file with no interpreter line is handed to, where the call answers that the file is no program: as Linux's own start of a program by its name does. */
const SHELL = '/bin/sh'

/**
 * Replaces this process by a program with its whole list of arguments, its own name first, and the environment
 * handed by name: an older Node gave a program none where none was handed. Comes back only where the system
 * refused: with its word for why ("ENOEXEC").
 */
function replacedBy(file: string, argv: readonly string[], environment: NodeJS.ProcessEnv): { code: unknown; words: string } {
  try {
    process.execve?.(file, argv, environment)
    return { code: undefined, words: 'this Node has no process.execve' }
  } catch (error) {
    return { code: typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined, words: wordsOf(error) }
  }
}

function become(program: string, args: readonly string[]): void {
  const cannot = cannotRun(program)
  if (cannot !== null) return endSaying(`${NOT_STARTED.says}${cannot}`, NOT_STARTED.code)
  for (const signal of IGNORED_BY_NODE) process.on(signal, () => undefined)
  // The turn's environment whole: NODE_OPTIONS, which this node was started without, is the program's again.
  const environment = programEnvironment(process.env)
  let refused = replacedBy(program, [program, ...args], environment)
  // Refused as no program of the system (a file with no interpreter line): the shell's to read.
  if (refused.code === 'ENOEXEC') refused = replacedBy(SHELL, [SHELL, program, ...args], environment)
  endSaying(`${NOT_STARTED.says}${refused.words}`, NOT_STARTED.code)
}

const [handed, program, ...args] = process.argv.slice(2)
if (program === undefined || !whereChecked(handed)) endSaying(NOT_WHERE_CHECKED.says, NOT_WHERE_CHECKED.code)
else become(program, args)
