import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import path from 'node:path'
import { stripAnsi, withoutKeys } from '../../server/agent/harnesses'
import { KILL_AFTER_MS, startProgram } from '../../server/agent/process'
import type { RunningProgram } from '../../server/agent/process'
import { withoutSessionMarks } from '../../server/agent/sessionMarks'
import { mcpEntry } from '../../src/api/connect'
import { isHome } from '../io'
import { isPath } from '../pathSaid'

/**
 * Finding the program of Claude Code, and starting its own command that adds the tools (MCP) of this
 * installation for every folder. Nothing here reads the environment, the home or the folder that the command
 * runs in by itself: each is handed in, so that the program can only be found where the caller looks.
 */

/** Where the program is looked for. */
export interface Looked {
  /** The PATH, as the system writes it. */
  path: string
  /** Folders that programs are often installed into, looked in after the PATH. */
  usual: readonly string[]
  /** The folder that the command was started in. */
  start: string
  home: string
  /** Whether the system is Windows: how the PATH is split, what a whole path is, and how the program is named. */
  windows: boolean
}

/** The names under which the program counts. On Windows only a file that the system starts with no shell. */
const namesOn = (windows: boolean): string[] => (windows ? ['claude.exe', 'claude.com'] : ['claude'])

/** A plain file that may be run. A link is followed. */
async function isProgram(file: string): Promise<boolean> {
  try {
    await access(file, constants.X_OK)
    return (await stat(file)).isFile()
  } catch {
    return false
  }
}

/**
 * The whole path of the program of Claude Code, or null: the first folder that holds it, the folders of the
 * PATH in their order and then the usual ones in theirs. It starts nothing and writes nothing.
 *
 * Passed over: a folder that is no whole path, since nothing is made whole from the folder that the command
 * runs in; a folder of the PATH that is the folder of start or lies inside it, unless the folder of start is
 * the home or holds it (a program that a cloned repository carries is never the one, and a terminal that opens
 * in the home still finds what is installed under it); a file whose path cannot be said whole on one line
 * (`isPath`). Paths are compared as they are written: no link is followed to tell what lies inside what.
 */
export async function findClaude(where: Looked): Promise<string | null> {
  const system = where.windows ? path.win32 : path.posix
  const whole = (folder: string): boolean => system.isAbsolute(folder)
  const holds = (outer: string, inner: string): boolean => {
    const from = system.relative(outer, inner)
    return from === '' || (from !== '..' && !from.startsWith(`..${system.sep}`) && !system.isAbsolute(from))
  }
  const startHoldsHome = whole(where.start) && whole(where.home) && holds(where.start, where.home)
  const ofStart = (folder: string): boolean => !startHoldsHome && (!whole(where.start) || holds(where.start, folder))
  const folders = [...where.path.split(system.delimiter).filter((folder) => whole(folder) && !ofStart(folder)), ...where.usual.filter(whole)]
  for (const folder of folders) {
    for (const name of namesOn(where.windows)) {
      const file = path.join(folder, name)
      if (isPath(file) && (await isProgram(file))) return file
    }
  }
  return null
}

/** How long Claude Code gets to add the tools. It may wait for a lock of its own for some seconds. */
export const ADD_WITHIN_MS = 30_000
/** The most bytes that are held of what the program says, both outputs together. What comes after is dropped. */
const MOST_OUTPUT = 64 * 1024
/** How often it is asked whether something that the program started is still there. */
const ASKED_EVERY_MS = 50
/** The signals that end the command: the program is ended with it. */
const ENDS_THE_COMMAND = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

const NOT_STARTED = 'Claude Code could not be started.'
const ENDED_WITH_AN_ERROR = 'Claude Code ended with an error.'
const SAID_NOTHING_OF_IT = 'Claude Code ended without saying that it added the tools (MCP).'
const NOT_PLAIN = 'Claude Code did not say plainly whether it added the tools (MCP).'

/** The code with which Claude Code ends where a server of the name that it was asked to add is there already. */
const HAS_ONE_CODE = 1
/** The words by which it says so, in a line of either output: they name the server. */
const hasOneSaid = (key: string): string => `MCP server ${key} already exists`
/** The words that any other line may hold, of a server of another name or of a file: they say nothing of this server. */
const SOMETHING_EXISTS = 'already exists'

/**
 * How the command of Claude Code ended. `added`: it ended well and said that it added the entry, and said of
 * nothing that it exists already. `alreadyThere`: it ended with the code and the line by which it says that a
 * server of that very name exists; what that server runs is not known. `failed`: every other end, with one
 * sentence of this app. `notFound`: nothing was started. `timedOut`: it was ended at the bound.
 */
export type ClaudeAdd = { is: 'added' } | { is: 'alreadyThere' } | { is: 'failed'; said: string } | { is: 'notFound' } | { is: 'timedOut' }

export interface AddAsked {
  /** The path of the program as `findClaude` answered it and as a person was shown it. */
  shown: string
  /** What `findClaude` was handed for that answer. */
  where: Looked
  /** The environment of the command. What holds a key is not handed on, and neither are the marks of another agent session. */
  env: NodeJS.ProcessEnv
  /** The command line of this installation (`cliScript`). */
  script: string
  /** How long the program gets, in milliseconds. */
  within?: number
}

/** What Claude Code is started with: `mcp add --scope user <key> -- <command> <arguments>`, from the one maker of the entry. */
function addArguments(script: string): string[] {
  return Object.entries(mcpEntry(script).mcpServers).flatMap(([key, { command, args }]) => ['mcp', 'add', '--scope', 'user', key, '--', command, ...args])
}

/** Whether anything is left of the group that the program led. Windows has no such group: there the system ended the tree. */
function groupLives(pid: number | undefined): boolean {
  try {
    return pid !== undefined && process.kill(-pid, 0)
  } catch {
    return false
  }
}

/**
 * Waits until nothing is left of what the program started. What is left gets a moment to end by itself and is
 * then ended for good; the wait itself ends after as long again.
 */
async function leftBehindGone(running: RunningProgram): Promise<void> {
  const from = Date.now()
  while (groupLives(running.pid) && Date.now() - from < 2 * KILL_AFTER_MS) {
    if (Date.now() - from >= KILL_AFTER_MS) running.killNow()
    await new Promise((resolve) => setTimeout(resolve, ASKED_EVERY_MS))
  }
}

/**
 * Starts Claude Code's own command that adds the tools (MCP) of this installation for every folder, and says
 * how it ended. It never throws, and it hands back no letter of what the program said.
 *
 * The program is looked for again right before the start, and is started only where that look answers the
 * path that was shown: so what runs is what `findClaude` found, never a path that a caller made. Where no home
 * is known, nothing is started.
 *
 * It is started with no shell, each argument as it is, in the home, with its input ended at once, with the
 * environment without the keys (`withoutKeys`) and without the marks of another agent session
 * (`withoutSessionMarks`), and with no window on Windows. Its outputs are read and never
 * shown. At the bound it and what it started are asked to end, and forced where they do not. Where the command
 * itself is ended meanwhile, the program is ended with it.
 */
export async function addToClaude(asked: AddAsked): Promise<ClaudeAdd> {
  const { where, within = ADD_WITHIN_MS } = asked
  const found = isHome(where.home) ? await findClaude(where) : null
  if (found === null || found !== asked.shown) return { is: 'notFound' }
  let running: RunningProgram
  try {
    running = startProgram(found, addArguments(asked.script), { cwd: where.home, env: withoutSessionMarks(withoutKeys(asked.env)) })
  } catch {
    return { is: 'failed', said: NOT_STARTED }
  }

  let room = MOST_OUTPUT
  const said = { out: '', err: '' }
  const held =
    (stream: keyof typeof said) =>
    (chunk: string): void => {
      const bytes = Buffer.from(chunk)
      said[stream] += bytes.length <= room ? chunk : bytes.subarray(0, room).toString()
      room = Math.max(0, room - bytes.length)
    }
  running.onOutput(held('out'))
  running.onErrorOutput(held('err'))

  function endedWithTheCommand(signal: NodeJS.Signals): void {
    running.killNow()
    stopListening()
    if (process.listenerCount(signal) === 0) process.kill(process.pid, signal)
  }
  function stopListening(): void {
    for (const signal of ENDS_THE_COMMAND) process.off(signal, endedWithTheCommand)
  }
  for (const signal of ENDS_THE_COMMAND) process.on(signal, endedWithTheCommand)

  let timedOut = false
  const bound = setTimeout(() => {
    timedOut = true
    running.kill()
  }, within)
  const exit = await running.exited
  clearTimeout(bound)
  await leftBehindGone(running)
  stopListening()

  if (timedOut) return { is: 'timedOut' }
  if (exit.error !== undefined) return { is: 'failed', said: NOT_STARTED }
  const texts = [said.out, said.err].map(stripAnsi)
  const lines = texts.flatMap((text) => text.split(/\r\n|\n|\r/))
  const hasOne = Object.keys(mcpEntry(asked.script).mcpServers).map(hasOneSaid)
  if (exit.code === HAS_ONE_CODE && lines.some((line) => hasOne.some((words) => line.includes(words)))) return { is: 'alreadyThere' }
  if (exit.code !== 0) return { is: 'failed', said: ENDED_WITH_AN_ERROR }
  if (!lines.some((line) => /^\s*Added\b/.test(line))) return { is: 'failed', said: SAID_NOTHING_OF_IT }
  return texts.some((text) => text.includes(SOMETHING_EXISTS)) ? { is: 'failed', said: NOT_PLAIN } : { is: 'added' }
}
