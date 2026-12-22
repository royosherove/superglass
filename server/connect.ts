import { lstat, readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import path from 'node:path'
import { isHome } from '../cli/io'
import { mcpEntryThere } from '../cli/mcpFile'
import { cliBuilt, cliScript, packageRoot, skillDir } from '../cli/paths'
import { listFiles, LOCAL_FILE, localNotes, SKILL_NAME, skillThere } from '../cli/skillFiles'
import { AGENT_KINDS, MCP_FILES, mcpEntry, reachOf, SKILL_AGENTS } from '../src/api/connect'
import type { ConnectFacts, FoundByKind, McpFileAgent } from '../src/api/connect'
import { NAME, TECH } from '../src/name.mjs'
import { fromOwnPage } from './ownPage'
import { noRouteSaid } from './addressWritten'
import type { Workspace } from './workspace'

/**
 * What the server says of itself to an agent a person runs themselves, and the skill it hands out:
 * `GET /api/connect` (the facts the dialog "Connect your own agent" and its prompt are made of) and
 * `GET /api/skill`, `GET /api/skill/<file>` (the files of the skill, with LOCAL.md for this server).
 *
 * Nothing here is a secret. Of the home folder two things are read: whether the skill stands where Claude Code,
 * Kiro and Codex keep skills (the names in that one folder, and the skill's own files there), and whether the
 * entry of this app's tools stands in the file where Kiro and Codex keep their MCP servers: of that file a yes
 * or a no is said and nothing else. Nothing of Claude Code's configuration is read. Of the environment only
 * whether the variable that moves the folder of Kiro or of Codex is set. No file of `--agent-config`, no chat
 * and no process id is read or said.
 */

/** What the routes need of the running server, handed over as one object. */
export interface ConnectHost {
  /** The server's own address. */
  address: string
  /** The host it listens on, as it was started. */
  host: string
  workspace: Workspace
  /** The diagrams that are followed now, and how many of a diagram's followers are tabs of the app. */
  followers: ReadonlyMap<string, unknown>
  tabsOn: (id: string) => number
  send: (res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>) => void
  /** The server takes live events. */
  live?: true
  /** A command that is given no address finds this server and works in it. Where that is not said, LOCAL.md puts the address on every command. */
  byItself?: boolean
}

/** What is read from the disk: once, and again when a request asks for it afresh. */
interface Installation {
  script: string
  built: boolean
  skillFiles: string[]
  skillFound: SkillFound
  mcpFound: FoundByKind
}

type SkillFound = NonNullable<ConnectFacts['skill']['found']>

/**
 * Whether the skill stands in the folder where each agent keeps it, in the home of the user the server runs as:
 * true where it does (of this version or not), false where the agent has its folder in the home and no skill
 * in it, and no word where the agent has no folder there or what stands in the skill's place is something else.
 * No word for any agent where no home folder is known: nothing is looked at.
 */
async function skillFound(): Promise<SkillFound> {
  const found: SkillFound = {}
  if (!isHome(homedir())) return found
  for (const agent of SKILL_AGENTS) {
    const [own, ...skills] = AGENT_KINDS[agent].folder
    const there = await skillThere(skillDir(), path.join(homedir(), own, ...skills, SKILL_NAME))
    if (there.is === 'current' || there.is === 'changed') found[agent] = true
    else if (there.is !== 'other' && (await lstat(path.join(homedir(), own)).then((folder) => folder.isDirectory(), () => false))) found[agent] = false
  }
  return found
}

/**
 * Whether the entry of this app's tools stands in the file where each agent of `MCP_FILES` keeps its MCP
 * servers, in the home of the user the server runs as: true where it does, false where the file can take it,
 * is not there beside the agent's folder, or holds under the app's key an entry that does not run the app's
 * command, and no word where the file is left as it is, the agent keeps no
 * file in this home, or no home folder is known.
 */
async function mcpFound(): Promise<FoundByKind> {
  const found: FoundByKind = {}
  for (const agent of Object.keys(MCP_FILES) as McpFileAgent[]) {
    const there = await mcpEntryThere(agent, homedir(), process.env)
    if (there.is === 'there' || there.is === 'missing' || there.is === 'other') found[agent] = there.is === 'there'
  }
  return found
}

let installation: Promise<Installation> | null = null

function installed(fresh: boolean): Promise<Installation> {
  if (fresh || installation === null) {
    installation = listFiles(skillDir())
      .catch((): string[] => [])
      // As an address writes them, whatever the disk's own separator is.
      .then(async (files) => ({ script: cliScript(), built: cliBuilt(), skillFiles: files.map((file) => file.split(path.sep).join('/')), skillFound: await skillFound(), mcpFound: await mcpFound() }))
  }
  return installation
}

const skillAddress = (host: ConnectHost): string => `${host.address}/api/skill`

async function connectFacts(host: ConnectHost, fresh: boolean): Promise<ConnectFacts> {
  const { script, built, skillFound: found, mcpFound } = await installed(fresh)
  const names = new Map((await host.workspace.list()).map((diagram) => [diagram.id, diagram.name]))
  const open = [...host.followers.keys()].map((id) => ({ id, name: names.get(id) ?? id, tabs: host.tabsOn(id) })).filter((diagram) => diagram.tabs > 0)
  return {
    address: host.address,
    reach: reachOf(host.host),
    byItself: host.byItself === true,
    workspace: host.workspace.dir,
    home: homedir(),
    command: { script, built },
    // A page and a command line of every version read the entry under the earliest key, and each makes the entry that it offers anew.
    entry: mcpEntry(script, { server: host.address }, TECH.mcpKey.read.at(-1)),
    skill: { folder: skillDir(), address: skillAddress(host), found },
    mcp: { found: mcpFound },
    open,
    ...(host.live ? { live: true as const } : {}),
  }
}

/** One file of the skill as text; LOCAL.md is written for this server. Null for a name that is not the skill's. */
async function skillFile(host: ConnectHost, name: string): Promise<string | null> {
  const { script, skillFiles } = await installed(false)
  if (name === LOCAL_FILE) return localNotes(packageRoot(), mcpEntry(script, { server: host.address }), host.address, host.byItself)
  // Only a name of the list is read, so no path leaves the folder.
  return skillFiles.includes(name) ? readFile(path.join(skillDir(), name), 'utf8') : null
}

/** Answers `/api/connect` and `/api/skill…`; `parts` are the address's parts after `/api`. */
export async function connectRoutes(req: IncomingMessage, res: ServerResponse, parts: string[], query: URLSearchParams, host: ConnectHost): Promise<void> {
  const [first, ...rest] = parts
  const where = `/api/${parts.join('/')}`
  if (req.method !== 'GET') return host.send(res, 405, { error: `${req.method} is not supported here. Use GET.` }, { Allow: 'GET' })

  if (first === 'connect' && rest.length === 0) {
    // The answer names folders of the person's home: it is for programs and this server's own page alone.
    if (!fromOwnPage(req)) {
      return host.send(res, 403, { error: `How to connect an agent is told to programs on this computer and to the ${NAME.display} app this server serves, not to other web pages.` })
    }
    return host.send(res, 200, await connectFacts(host, query.has('fresh')))
  }

  if (first === 'skill' && rest.length === 0) {
    const { skillFiles } = await installed(query.has('fresh'))
    return host.send(res, 200, { address: skillAddress(host), files: [...skillFiles, LOCAL_FILE] })
  }

  const text = first === 'skill' ? await skillFile(host, rest.join('/')) : null
  if (text === null) return host.send(res, 404, { error: noRouteSaid('GET', where, 'GET /api/skill lists the files of the skill.') })
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' })
  res.end(text)
}
