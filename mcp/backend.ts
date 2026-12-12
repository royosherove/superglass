import { accessSync, constants, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { ArchClient, defaultServerUrl, DEFAULT_SERVER_PORT, ServerUnreachable } from '../cli/client'
import { sameFolder } from '../cli/files'
import { homeWorkspace } from '../cli/host/place'
import { appDir } from '../cli/paths'
import { expandHome } from '../cli/where'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { AGENT_LABEL } from '../src/api/agentLabel.mjs'
import { variableValue } from '../src/api/variables.mjs'

/**
 * The Superglass server behind the MCP server.
 *
 * One `superglass mcp` entry in an MCP client's configuration has to be enough, so this finds or makes a server:
 *
 *  1. a server it was pointed at (`--server`, `SUPERGLASS_SERVER`), which must be running;
 *  2. else the server a person has running on the default address (`superglass serve`), so the agent draws into
 *     the workspace that person has open in the app;
 *  3. else a server started inside this process, on the default port when it is free (so the person can open
 *     the app at the usual address and watch) and on any free port otherwise. It stops with this process.
 *
 * A server that another MCP process started for itself (step 3 of another session) is used only when it serves
 * this session's own folder: two agent sessions in two projects must not end up drawing into one project's
 * folder just because one of them got to the port first.
 *
 * Everything then goes through the HTTP API, whichever of the three it is: one code path, and what the agent
 * draws shows up live in any browser tab that has the diagram open.
 */

export interface BackendOptions {
  /** A server to use; it must be running. */
  server?: string
  /** The workspace folder of the server this process starts when none is running. */
  dir?: string
  /** The port of that server. Default: 4317 when free, else any free port. */
  port?: number
  /** Who the changes are reported as to people watching (`X-Superglass-Client`). */
  label?: string
  env?: NodeJS.ProcessEnv
  cwd?: string
  home?: string
}

export interface Connection {
  client: ArchClient
  /** `running`: a server that was already there. `embedded`: started by this process, and stopped with it. */
  mode: 'running' | 'embedded'
  /** The workspace folder, as a path on this machine. */
  workspace: string
}

function isWritableFolder(dir: string): boolean {
  try {
    accessSync(dir, constants.W_OK)
    return true
  } catch {
    return false
  }
}

/**
 * The workspace folder for a server this process starts: `--dir`, else `SUPERGLASS_DIR`, else `./diagrams`.
 *
 * Some MCP clients start their servers in a folder nobody can write to (the file system root, for desktop
 * apps). Diagrams then go to the folder in the person's home that `start` uses, instead of failing on the first one.
 */
export function workspaceFolder(options: Pick<BackendOptions, 'dir' | 'env' | 'cwd' | 'home'> = {}): string {
  const env = options.env ?? process.env
  const cwd = options.cwd ?? process.cwd()
  const home = options.home ?? homedir()
  const chosen = options.dir ?? variableValue(env, 'DIR')
  if (chosen) return path.resolve(cwd, expandHome(chosen, home))
  const local = path.join(cwd, 'diagrams')
  const usable = existsSync(local) ? isWritableFolder(local) : path.dirname(cwd) !== cwd && isWritableFolder(cwd)
  return usable ? local : homeWorkspace(home)
}

export class Backend {
  private readonly options: BackendOptions
  private readonly label: string
  private connection: Promise<Connection> | null = null
  private embedded: RunningServer | null = null

  constructor(options: BackendOptions = {}) {
    this.options = options
    this.label = options.label ?? AGENT_LABEL
  }

  /** The address this process was told to use, if any. Then nothing else is tried. */
  private pinned(): string | undefined {
    return this.options.server ?? (variableValue(this.options.env ?? process.env, 'SERVER') || undefined)
  }

  private async open(): Promise<Connection> {
    const pinned = this.pinned()
    if (pinned !== undefined) {
      const client = new ArchClient(pinned, this.label)
      const health = await client.ask(5000)
      if (health === 'sign-in') throw new Error(client.signInSaid())
      if (!health) throw new ServerUnreachable(client.url, 'the address this MCP server was configured with')
      return { client, mode: 'running', workspace: health.workspace }
    }

    const dir = workspaceFolder(this.options)
    const wantsOwnFolder = this.options.dir !== undefined || Boolean(variableValue(this.options.env ?? process.env, 'DIR'))
    const usual = new ArchClient(defaultServerUrl(this.options.env), this.label)
    // A server on this session's folder always suits. One on another folder suits when a person started it and
    // this process was not given a folder of its own: then that workspace is where the person wants things.
    const suits = async (): Promise<Connection | null> => {
      const health = await usual.health()
      if (!health) return null
      const elsewhere = !(await sameFolder(health.workspace, dir))
      if (elsewhere && (wantsOwnFolder || health.startedBy !== undefined)) return null
      return { client: usual, mode: 'running', workspace: health.workspace }
    }
    const found = await suits()
    if (found) return found

    const start = (port: number): Promise<RunningServer> => startServer({ dir, port, appDir: appDir(), startedBy: this.label })
    let running: RunningServer
    try {
      running = await start(this.options.port ?? Number(new URL(usual.url).port || DEFAULT_SERVER_PORT))
    } catch (error) {
      const inUse = error instanceof Error && (error.cause as NodeJS.ErrnoException | undefined)?.code === 'EADDRINUSE'
      if (!inUse || this.options.port !== undefined) throw error
      // Someone took the port between the look and the start. If it is a Superglass server that suits, use it.
      const raced = await suits()
      if (raced) return raced
      running = await start(0)
    }
    this.embedded = running
    return { client: new ArchClient(running.url, this.label), mode: 'embedded', workspace: running.workspace.dir }
  }

  /** Finds or starts the server on first use; the same connection is handed out from then on. */
  connect(): Promise<Connection> {
    if (!this.connection) {
      const attempt = this.open()
      this.connection = attempt
      // A failed attempt is not remembered: the next tool call tries again (the server may have been started since).
      attempt.catch(() => {
        if (this.connection === attempt) this.connection = null
      })
    }
    return this.connection
  }

  /**
   * Runs a request against the server. When a server that was merely found has gone away (the process that
   * owned it exited), another one is found or started and the request is made once more.
   */
  async call<T>(action: (client: ArchClient, connection: Connection) => Promise<T>): Promise<T> {
    const connection = await this.connect()
    try {
      return await action(connection.client, connection)
    } catch (error) {
      if (!(error instanceof ServerUnreachable) || connection.mode === 'embedded' || this.pinned() !== undefined) throw error
      this.connection = null
      const again = await this.connect()
      return action(again.client, again)
    }
  }

  /** Stops the server this process started, if it started one. */
  async close(): Promise<void> {
    const running = this.embedded
    this.embedded = null
    this.connection = null
    if (running) await running.close()
  }
}
