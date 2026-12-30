import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { diagramsAmong } from '../../server'
import { AnswerTooLong } from '../client'
import type { ArchClient, Health } from '../client'
import { packageRoot, packageVersion } from '../paths'
import { examine, HEALTH_WAIT_SECONDS, isCount, LIST_WAIT_SECONDS, readAgentList, saysHosted } from './checks'
import type { AgentList, Local, Pictures, Report } from './checks'
import { onThisComputer } from './found'
import { mayLoadStarter } from './installed'
import type { Tried } from './tryAgent'
import { portAgain, stopLine } from './words'

/**
 * Everything `start` and `doctor` LOOK at: three questions to the server (its health, its agents, how it is
 * reached) and a few reads of this machine's disk. Nothing here starts a program, writes a file or changes a setting.
 */

function isFolder(dir: string): boolean {
  try {
    return statSync(dir).isDirectory()
  } catch {
    return false
  }
}

/** Whether this user may write a folder, as the system says it: nothing is written to find out. */
export function canWrite(dir: string): boolean {
  try {
    accessSync(dir, constants.W_OK)
    return true
  } catch {
    return false
  }
}

/** The folders this installation's built code may be in: beside this code once built, else the build folder. */
function codeFolders(): string[] {
  return [path.dirname(fileURLToPath(import.meta.url)), path.join(packageRoot(), 'dist-server')]
}

/** The MCP server's script, where the server looks for it. */
function toolsAreBuilt(): boolean {
  return codeFolders().some((folder) => existsSync(path.join(folder, 'mcp.js')))
}

function writtenAt(file: string): string[] {
  try {
    return [statSync(file).mtime.toISOString()]
  } catch {
    return []
  }
}

function filesOf(folder: string): string[] {
  try {
    return readdirSync(folder).map((file) => path.join(folder, file))
  } catch {
    return []
  }
}

/**
 * Whether the server that answered runs THIS installation's code: `built` of its health is when its own code
 * was written, so it is held against this installation's files (the built ones, and the source a checkout
 * runs from). A server that does not say is taken for this installation's, as before it said.
 */
export function runsThisInstallation(health: Health): boolean {
  if (typeof health.built !== 'string') return true
  const mine = [...codeFolders().flatMap(filesOf), path.join(packageRoot(), 'server', 'app.ts')]
  return mine.flatMap(writtenAt).includes(health.built)
}

/** Whether what draws pictures is on this machine: the package that starts the browser, where an export of this copy would load it, and the browser. It is asked where it would be, and never started. */
async function picturesHere(): Promise<Pictures> {
  if (!mayLoadStarter()) return 'no-package'
  try {
    return existsSync((await import('playwright-core')).chromium.executablePath()) ? 'here' : 'no-chromium'
  } catch {
    return 'no-package'
  }
}

/** The Node this installation asks for, read from its package.json (`"engines": { "node": ">=22.12" }`). */
function nodeAsked(): string | null {
  try {
    const manifest = JSON.parse(readFileSync(path.join(packageRoot(), 'package.json'), 'utf8')) as { engines?: { node?: unknown } }
    return typeof manifest.engines?.node === 'string' ? (/>=\s*(\d+(?:\.\d+)?)/.exec(manifest.engines.node)?.[1] ?? null) : null
  } catch {
    return null
  }
}

/**
 * The most bytes that are read of a list of agents, and of how the server is reached. A list of a hundred
 * agents with every text as long as a server lets it be, and its longest sentence about the file of agents,
 * is about 1.1 million bytes where every letter is written by its number.
 */
export const MOST_LISTED = 4_000_000

/**
 * What the server answers one question with, waited for `within` thousandths of a second at the most: the
 * answer of a 200 whole, null for any other answer and for none, and `late` where the wait ran out or the
 * answer went past `MOST_LISTED`, however much of an answer had come. The connection is closed then.
 */
async function answered(client: ArchClient, pathname: string, within: number): Promise<{ body: unknown } | 'late' | null> {
  const signal = AbortSignal.timeout(within)
  try {
    const answer = await client.question(pathname, { signal, most: MOST_LISTED })
    return answer.status === 200 ? { body: answer.body } : null
  } catch (error) {
    return signal.aborted || error instanceof AnswerTooLong ? 'late' : null
  }
}

async function agentList(client: ArchClient, within: number): Promise<AgentList | 'late' | null> {
  const answer = await answered(client, '/api/agent/harnesses', within)
  return answer === 'late' || answer === null ? answer : readAgentList(answer.body)
}

/** No trial is asked of a server whose list of agents did not come: which agent its chat starts with is not known. */
const LIST_LATE: Tried = { kind: 'not-asked', why: 'list-late' }

/** What nothing is known of: a server that does not say listens here alone, as one does unless it is told otherwise, and has no count of tabs. */
const NOTHING_SAID = { network: false, tabs: null }

/** The tabs of one entry of `open`: a whole number of 0 or more, else none. */
const tabsOf = (entry: unknown): number => {
  const tabs = (entry as { tabs?: unknown } | null)?.tabs
  return isCount(tabs) ? tabs : 0
}

/**
 * What the server says in one answer (`GET /api/connect`): whether it listens beyond this computer (`reach`),
 * and how many browser tabs have a diagram of its workspace open (the `tabs` of its list `open`, added up).
 * An answer that does not come within the wait is one that says nothing.
 */
async function connectSaid(client: ArchClient, within: number): Promise<{ network: boolean; tabs: number | null }> {
  const answer = await answered(client, '/api/connect', within)
  if (answer === 'late' || answer === null) return NOTHING_SAID
  const { reach, open } = (answer.body ?? {}) as { reach?: unknown; open?: unknown }
  return { network: reach === 'network', tabs: Array.isArray(open) ? open.reduce<number>((sum, entry) => sum + tabsOf(entry), 0) : null }
}

/** How many diagrams a folder holds, by the workspace's own rule for a diagram's file name: an id whose file lies under more than one ending is one. A folder that is not there holds none. */
export function diagramsIn(dir: string): number {
  try {
    return diagramsAmong(readdirSync(dir)).size
  } catch {
    return 0
  }
}

/**
 * `doctor`'s report of the server behind `client`, and beside it the agents as that server listed them where it
 * runs on this computer (null where it does not, and where it did not say). This machine's disk is read only
 * for a server that is this machine's: one that says it is hosted, or whose workspace is no folder here, is
 * described by its own answers. Where none answers at an address of this computer, this installation is looked
 * at for what draws pictures: a server started now would draw with it. `env` is the terminal's that asked: a
 * line of the report that stops the server is one that runs there. `tryIt`, where `doctor` was asked for a trial, is handed whether a server answered
 * and its list of agents after the three questions, and what it comes to is a line of the report. The list
 * and how the server is reached are each waited for `within` thousandths of a second at the most: a list that
 * has not come by then, or is longer than is read, is said in a line of its own, none is handed on, and no trial is asked.
 */
export async function reportWithAgents(
  client: ArchClient,
  env: NodeJS.ProcessEnv,
  tryIt?: (running: boolean, agents: AgentList | null) => Promise<Tried>,
  within = LIST_WAIT_SECONDS * 1000,
): Promise<{ report: Report; agents: AgentList | null }> {
  const said = await client.askInTime(HEALTH_WAIT_SECONDS * 1000)
  const health = said === 'sign-in' || said === 'late' ? null : said
  const listed = health ? await agentList(client, within) : null
  const late = listed === 'late'
  const agents = late ? null : listed
  const here = health !== null && !saysHosted(agents) && isFolder(health.workspace)
  // What this installation carries says nothing of a server that runs from another one (a release beside the repository).
  const mine = here && runsThisInstallation(health)
  const local: Local | null = here ? { writable: canWrite(health.workspace), tools: mine ? toolsAreBuilt() : null, pictures: mine ? await picturesHere() : null } : null
  const ownPictures = said === null && onThisComputer(client.url) ? await picturesHere() : undefined
  const { network, tabs } = here ? await connectSaid(client, within) : NOTHING_SAID
  const trial = tryIt ? { trial: late ? LIST_LATE : await tryIt(health !== null, agents) } : {}
  const report = examine({ version: packageVersion(), node: process.versions.node, nodeAsked: nodeAsked(), address: client.url, stop: stopLine(client.url, env), port: portAgain(client.url, env), health, agents, ...(said === 'late' ? { healthLate: true as const } : {}), ...(late ? { agentsLate: true as const } : {}), local, ...(ownPictures ? { ownPictures } : {}), network, tabs, ...trial, ...(said === 'sign-in' ? { signIn: client.signInSaid() } : {}) })
  return { report, agents: here ? agents : null }
}

/** `doctor`'s report alone, with the line of a trial where `tryIt` asks for one. `within` is `reportWithAgents`'s. */
export async function doctorReport(client: ArchClient, env: NodeJS.ProcessEnv, tryIt?: (running: boolean, agents: AgentList | null) => Promise<Tried>, within?: number): Promise<Report> {
  return (await reportWithAgents(client, env, tryIt, within)).report
}
