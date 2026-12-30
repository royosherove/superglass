import { PORT_WITHIN_MS, WITHIN_MS } from '../../server/handOver'
import { NAME } from '../../src/name.mjs'
import type { ArchClient, Health } from '../client'
import { CliError, EXIT } from '../errors'
import { sameFolder } from '../files'
import type { Io } from '../io'
import type { Globals } from '../where'
import { namedServer, onThisComputer, restartingInHand } from './found'
import type { Found } from './found'
import { stopLine } from './words'

/**
 * How `stop` ends the app also while it starts again (server/handOver.ts). Two processes have to do with one port
 * then: the one that hands it over and the one that follows it, and for a moment neither listens. So `stop` waits
 * for the one that answers, and once that one is stopped it looks whether the other answers in its place.
 */

/** How long `stop` looks for somebody who answers where no note tells of a restart, in milliseconds. */
const LOOKS_AGAIN_MS = 2_000
/** The longest that a restart goes on after its port was let go, with some seconds more, in milliseconds. */
const RESTART_MOST_MS = WITHIN_MS + PORT_WITHIN_MS + 5_000
/** How long a process may take from the signal until its address is silent, in milliseconds. */
const SILENT_WITHIN_MS = 5_000
const EVERY_MS = 100

export const stoppingWords = {
  waits: (url: string): string => `The ${NAME.display} server at ${url} is starting again: it is stopped as soon as it answers.`,
  stillRestarting: (url: string, line: string): string => `The ${NAME.display} server at ${url} is still starting again and does not answer yet. In a moment, stop it with: ${line}`,
} as const

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Who answers at last at an address of this computer where nobody did, or null where nobody does. Rejects where a restart is still under way after its time. */
export async function answersAtLast(globals: Globals, io: Io, first: ArchClient): Promise<Found | null> {
  const named = namedServer(globals, io)
  if (!onThisComputer(first.url)) return null
  const began = performance.now()
  /** Where somebody is to answer: the address of a restart stays the one, also once its note has gone. */
  let client = first
  let said = false
  /** Since when no note tells of a restart. */
  let quiet = began
  for (; ; await sleep(EVERY_MS)) {
    const restarting = restartingInHand(globals, io, named)
    if (restarting) {
      if (!said) io.err(stoppingWords.waits(restarting.url))
      said = true
      client = restarting
      quiet = performance.now()
    }
    const health = await client.health(300)
    if (health) return { client, health }
    if (restarting && performance.now() - began > RESTART_MOST_MS) throw new CliError(stoppingWords.stillRestarting(client.url, stopLine(client.url, io.env)), EXIT.failed)
    if (!restarting && performance.now() - quiet > LOOKS_AGAIN_MS) return null
  }
}

/** The process that `stop` may end: one of this computer that serves people, not one that an agent session started for itself. */
export function processToStop({ client, health }: Found): number {
  if (health.startedBy !== undefined) {
    throw new CliError(`The server at ${client.url} was started by ${health.startedBy === 'mcp' ? 'an agent session (the MCP server)' : health.startedBy} for its own use and stops with it. It is left running.`, EXIT.refused)
  }
  if (!/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(client.url) || typeof health.pid !== 'number' || !Number.isInteger(health.pid) || health.pid <= 1) {
    throw new CliError(`The server at ${client.url} is not a process this command can stop from here. Stop it where it was started (Ctrl+C, or "kill <its process>").`, EXIT.refused)
  }
  return health.pid
}

function askToEnd(pid: number): void {
  try {
    process.kill(pid, 'SIGTERM')
  } catch (error) {
    // It has ended by itself since it answered: what is asked next is who answers now.
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') return
    throw new CliError(`Process ${pid} could not be stopped: ${error instanceof Error ? error.message : String(error)}`, EXIT.failed)
  }
}

/** Stops the app that was found, whichever of its processes answers, and answers the last one that it asked to end. */
export async function stopFound(globals: Globals, io: Io, found: Found): Promise<number> {
  const { client, health } = found
  const isTheApp = async (now: Health | null): Promise<boolean> => now !== null && (await sameFolder(now.workspace, health.workspace))
  let pid = processToStop(found)
  const asked = new Set([pid])
  askToEnd(pid)
  for (let since = performance.now(); ; await sleep(EVERY_MS)) {
    // The note is read first: it goes only once somebody listens again, and whoever that is answers then.
    const restarting = restartingInHand(globals, io, client.url) !== null
    const now = await client.health(300)
    const answers = await isTheApp(now)
    if (!answers && !restarting) return pid
    if (now && answers && now.pid !== undefined && !asked.has(now.pid)) {
      pid = processToStop({ client, health: now })
      asked.add(pid)
      askToEnd(pid)
      since = performance.now()
    } else if (performance.now() - since > (answers ? SILENT_WITHIN_MS : RESTART_MOST_MS)) {
      throw new CliError(answers ? `Process ${pid} was asked to stop but the server at ${client.url} is still answering.` : stoppingWords.stillRestarting(client.url, stopLine(client.url, io.env)), EXIT.failed)
    }
  }
}
