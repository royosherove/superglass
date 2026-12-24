import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { diagramsAmong } from '../../server'
import type { ArchClient, Health } from '../client'
import { packageRoot, packageVersion } from '../paths'
import { examine, readAgentList, saysHosted } from './checks'
import type { AgentList, Local, Pictures, Report } from './checks'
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

/** Whether what draws pictures is on this machine: the package that starts the browser, and the browser. It is asked where it would be, and never started. */
async function picturesHere(): Promise<Pictures> {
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

async function agentList(client: ArchClient): Promise<AgentList | null> {
  try {
    const answer = await client.request('GET', '/api/agent/harnesses')
    return answer.status === 200 ? readAgentList(answer.body) : null
  } catch {
    return null
  }
}

/** What nothing is known of: a server that does not say listens here alone, as one does unless it is told otherwise, and has no count of tabs. */
const NOTHING_SAID = { network: false, tabs: null }

/** The tabs of one entry of `open`: a whole number of 0 or more, else none. */
const tabsOf = (entry: unknown): number => {
  const tabs = (entry as { tabs?: unknown } | null)?.tabs
  return typeof tabs === 'number' && Number.isInteger(tabs) && tabs >= 0 ? tabs : 0
}

/**
 * What the server says in one answer (`GET /api/connect`): whether it listens beyond this computer (`reach`),
 * and how many browser tabs have a diagram of its workspace open (the `tabs` of its list `open`, added up).
 */
async function connectSaid(client: ArchClient): Promise<{ network: boolean; tabs: number | null }> {
  try {
    const answer = await client.request('GET', '/api/connect')
    if (answer.status !== 200) return NOTHING_SAID
    const { reach, open } = (answer.body ?? {}) as { reach?: unknown; open?: unknown }
    return { network: reach === 'network', tabs: Array.isArray(open) ? open.reduce<number>((sum, entry) => sum + tabsOf(entry), 0) : null }
  } catch {
    return NOTHING_SAID
  }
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
 * described by its own answers. `env` is the terminal's that asked: a line of the report that stops the server
 * is one that runs there. `tryIt`, where `doctor` was asked for a trial, is handed whether a server answered
 * and its list of agents after the three questions, and what it comes to is a line of the report.
 */
export async function reportWithAgents(client: ArchClient, env: NodeJS.ProcessEnv, tryIt?: (running: boolean, agents: AgentList | null) => Promise<Tried>): Promise<{ report: Report; agents: AgentList | null }> {
  const said = await client.ask(5000)
  const health = said === 'sign-in' ? null : said
  const agents = health ? await agentList(client) : null
  const here = health !== null && !saysHosted(agents) && isFolder(health.workspace)
  // What this installation carries says nothing of a server that runs from another one (a release beside the repository).
  const mine = here && runsThisInstallation(health)
  const local: Local | null = here ? { writable: canWrite(health.workspace), tools: mine ? toolsAreBuilt() : null, pictures: mine ? await picturesHere() : null } : null
  const { network, tabs } = here ? await connectSaid(client) : NOTHING_SAID
  const trial = tryIt ? { trial: await tryIt(health !== null, agents) } : {}
  const report = examine({ version: packageVersion(), node: process.versions.node, nodeAsked: nodeAsked(), address: client.url, stop: stopLine(client.url, env), port: portAgain(client.url, env), health, agents, local, network, tabs, ...trial, ...(said === 'sign-in' ? { signIn: client.signInSaid() } : {}) })
  return { report, agents: here ? agents : null }
}

/** `doctor`'s report alone, with the line of a trial where `tryIt` asks for one. */
export async function doctorReport(client: ArchClient, env: NodeJS.ProcessEnv, tryIt?: (running: boolean, agents: AgentList | null) => Promise<Tried>): Promise<Report> {
  return (await reportWithAgents(client, env, tryIt)).report
}
