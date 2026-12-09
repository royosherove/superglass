import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import path from 'node:path'
import { cliBuilt, cliScript, packageRoot, skillDir } from '../cli/paths'
import { listFiles, LOCAL_FILE, localNotes } from '../cli/skillFiles'
import { mcpEntry, reachOf } from '../src/api/connect'
import type { ConnectFacts } from '../src/api/connect'
import { NAME, TECH } from '../src/name.mjs'
import { fromOwnPage } from './ownPage'
import type { Workspace } from './workspace'

/**
 * What the server says of itself to an agent a person runs themselves, and the skill it hands out:
 * `GET /api/connect` (the facts the dialog "Connect your own agent" and its prompt are made of) and
 * `GET /api/skill`, `GET /api/skill/<file>` (the files of the skill, with LOCAL.md for this server).
 *
 * Nothing here is a secret and nothing is read from a home folder: no file of `--agent-config`, no value of
 * the environment, no chat, no process id.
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
}

/** What is read from the disk: once, and again when a request asks for it afresh. */
interface Installation {
  script: string
  built: boolean
  skillFiles: string[]
}

let installation: Promise<Installation> | null = null

function installed(fresh: boolean): Promise<Installation> {
  if (fresh || installation === null) {
    installation = listFiles(skillDir())
      .catch((): string[] => [])
      // As an address writes them, whatever the disk's own separator is.
      .then((files) => ({ script: cliScript(), built: cliBuilt(), skillFiles: files.map((file) => file.split(path.sep).join('/')) }))
  }
  return installation
}

const skillAddress = (host: ConnectHost): string => `${host.address}/api/skill`

async function connectFacts(host: ConnectHost, fresh: boolean): Promise<ConnectFacts> {
  const { script, built } = await installed(fresh)
  const names = new Map((await host.workspace.list()).map((diagram) => [diagram.id, diagram.name]))
  const open = [...host.followers.keys()].map((id) => ({ id, name: names.get(id) ?? id, tabs: host.tabsOn(id) })).filter((diagram) => diagram.tabs > 0)
  return {
    address: host.address,
    reach: reachOf(host.host),
    workspace: host.workspace.dir,
    home: homedir(),
    command: { script, built },
    // A page and a command line of every version read the entry under the earliest key, and each makes the entry that it offers anew.
    entry: mcpEntry(script, { server: host.address }, TECH.mcpKey.read.at(-1)),
    skill: { folder: skillDir(), address: skillAddress(host) },
    open,
    ...(host.live ? { live: true as const } : {}),
  }
}

/** One file of the skill as text; LOCAL.md is written for this server. Null for a name that is not the skill's. */
async function skillFile(host: ConnectHost, name: string): Promise<string | null> {
  const { script, skillFiles } = await installed(false)
  if (name === LOCAL_FILE) return localNotes(packageRoot(), mcpEntry(script, { server: host.address }), host.address)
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
  if (text === null) return host.send(res, 404, { error: `There is no GET ${where}. GET /api/skill lists the files of the skill.` })
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' })
  res.end(text)
}
