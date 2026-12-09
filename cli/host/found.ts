import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { variableValue } from '../../src/api/variables.mjs'
import { ArchClient, defaultServerUrl } from '../client'
import type { Health } from '../client'
import { sameFolder } from '../files'
import type { Io } from '../io'
import type { Globals } from '../where'
import { ownFolder, startWorkspace } from './place'

/**
 * An app that `start` put on another port than the usual one is still found. `start` leaves a note of the
 * address in the workspace; every command that was given no address reads it where nothing answers at the
 * usual one: `stop`, `doctor` and `status` by `serverLookedAt`, the commands that work on diagrams by
 * `resolveWhere` of cli/where.ts, and a second `start` for its own workspace.
 */

/** The note's file, in the workspace folder: its name is no diagram's, and the server reads nothing of it. */
const NOTE = '.arch3d-started.json'

export interface Found {
  client: ArchClient
  health: Health
}

/** Notes where the app of `workspace` answers. A folder that cannot be written keeps no note: the lines `start` prints name the address all the same. */
export function noteStarted(workspace: string, url: string): void {
  try {
    writeFileSync(path.join(workspace, NOTE), `${JSON.stringify({ url })}\n`)
  } catch {
    // The note is a help, never a condition of starting.
  }
}

function notedClient(workspace: string, label?: string): ArchClient | null {
  try {
    const note = JSON.parse(readFileSync(path.join(workspace, NOTE), 'utf8')) as { url?: unknown }
    return typeof note.url === 'string' ? new ArchClient(note.url, label) : null
  } catch {
    // No note, or one that names no address: the same as none.
    return null
  }
}

/** The app of `workspace` where `start` noted it, as long as it still answers there and still shows that folder: a note outlives its app. */
export async function startedApp(workspace: string, label?: string): Promise<Found | null> {
  const client = notedClient(workspace, label)
  const health = client && (await client.health(1000))
  return client && health && (await sameFolder(health.workspace, workspace)) ? { client, health } : null
}

/**
 * The folders whose note may name the app a command means, nearest first: the one the command works on where
 * no server answers (`--dir`, else `SUPERGLASS_DIR`, else `./diagrams` of the folder it is typed in), then the one
 * `start` serves.
 */
function foldersInHand(globals: Globals, io: Io): string[] {
  const started = startWorkspace({ dir: globals.dir, env: io.env, cwd: io.cwd, home: io.home })
  return (globals.dir ?? variableValue(io.env, 'DIR')) ? [started] : [ownFolder(io.cwd), started]
}

/**
 * The one resolver's last step, for every command that was given no address and found no app at the usual
 * one: the app `start` noted for a folder the command has in hand, where it still answers.
 */
export async function startedInHand(globals: Globals, io: Io, label?: string): Promise<Found | null> {
  for (const folder of foldersInHand(globals, io)) {
    const started = await startedApp(folder, label)
    if (started) return started
  }
  return null
}

/**
 * The server `stop`, `doctor` and `status` look at: the one that was named (`--server`, else SUPERGLASS_SERVER),
 * else the usual address; and where nothing answers there, the app `start` noted (`startedInHand`).
 * An address that is none throws what `ArchClient` throws.
 */
export async function serverLookedAt(globals: Globals, io: Io): Promise<ArchClient> {
  const named = globals.server ?? variableValue(io.env, 'SERVER')
  const first = new ArchClient(named ?? defaultServerUrl(io.env))
  if (named !== undefined || (await first.health(1000))) return first
  return (await startedInHand(globals, io))?.client ?? first
}
