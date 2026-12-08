import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { diagramsAmong } from '../../server'
import type { ArchClient, Health } from '../client'
import { packageRoot, packageVersion } from '../paths'
import { examine, readAgentList, saysHosted } from './checks'
import type { AgentList, Local, Pictures, Report, Trial } from './checks'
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

function canWrite(dir: string): boolean {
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
function runsThisInstallation(health: Health): boolean {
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

/** Whether the server says that it listens beyond this computer (`reach` of `GET /api/connect`). A server that does not say listens here alone, as one does unless it is told otherwise. */
async function listensBeyond(client: ArchClient): Promise<boolean> {
  try {
    const answer = await client.request('GET', '/api/connect')
    return answer.status === 200 && (answer.body as { reach?: unknown } | null)?.reach === 'network'
  } catch {
    return false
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
 * `doctor`'s report of the server behind `client`. This machine's disk is read only for a server that is this
 * machine's: one that says it is hosted, or whose workspace is no folder here, is described by its own answers.
 * `env` is the terminal's that asked: a line of the report that stops the server is one that runs there.
 *
 * `tryAgent` is the one thing that does more than look, and is there only where the person asked for it
 * (tryAgent.ts): it is handed the server's agents once a server has answered.
 */
export async function doctorReport(client: ArchClient, env: NodeJS.ProcessEnv, tryAgent?: (agents: AgentList | null) => Promise<Trial>): Promise<Report> {
  const said = await client.ask(5000)
  const health = said === 'sign-in' ? null : said
  const agents = health ? await agentList(client) : null
  const here = health !== null && !saysHosted(agents) && isFolder(health.workspace)
  // What this installation carries says nothing of a server that runs from another one (a release beside the repository).
  const mine = here && runsThisInstallation(health)
  const local: Local | null = here ? { writable: canWrite(health.workspace), tools: mine ? toolsAreBuilt() : null, pictures: mine ? await picturesHere() : null } : null
  const network = here && (await listensBeyond(client))
  // With no server the line still stands and says that nothing is known: nothing was asked.
  const trial = tryAgent === undefined ? undefined : health ? await tryAgent(agents) : null
  return examine({ version: packageVersion(), node: process.versions.node, nodeAsked: nodeAsked(), address: client.url, stop: stopLine(client.url, env), port: portAgain(client.url, env), health, agents, local, network, ...(said === 'sign-in' ? { signIn: client.signInSaid() } : {}), ...(trial === undefined ? {} : { trial }) })
}
