import { lstatSync, readFileSync, realpathSync, unlinkSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import path from 'node:path'
import { inFolderHeld, layFile, seenAt } from '../../server/keptFolder'
import { isRecord } from '../../src/api/fields'
import { variableValue } from '../../src/api/variables.mjs'
import { TECH } from '../../src/name.mjs'
import type { TechForm } from '../../src/name.mjs'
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
 * A note is looked for under every word of its name, today's first, and the app is the first noted one that
 * still answers and still shows that workspace. A note is written under the name that is written today and
 * under each earlier one, never under a newer one. `stop` takes the notes of the app that it ended away.
 * While the app starts again (server/handOver.ts) nobody answers at its address for a moment. The note then names
 * the process that hands the port over, and `stop` waits for as long as that process lives (./stopping.ts).
 */

/**
 * The names of the note's file in a workspace: none is a diagram's, and the server reads nothing of one. `read`:
 * every name under which a note is looked for, today's first. `written`: the name that is written today and
 * each earlier one, so that an older copy of the app finds the app that this one started.
 */
export function noteNames(form: Pick<TechForm, 'written' | 'read'> = TECH.startNote): { read: readonly string[]; written: readonly string[] } {
  return { read: form.read, written: form.read.slice(form.read.indexOf(form.written)) }
}

export interface Found {
  client: ArchClient
  health: Health
}

/** Notes where the app of `workspace` answers, under each name that is written, each by itself, and the process that is `restarting` it where one is. A note is laid where nothing stands or an earlier one, a plain file: whatever else has its name, a link too, is left. A folder that cannot be written keeps no note: the lines `start` prints name the address all the same. */
export function noteStarted(workspace: string, url: string, restarting?: number): void {
  for (const name of noteNames().written) {
    try {
      inFolderHeld(realpathSync(workspace), (at) => {
        const stands = seenAt(path.join(at, name))
        if (stands === undefined || (stands !== 'unseen' && stands.isFile())) layFile(at, name, `${JSON.stringify({ url, restarting })}\n`)
      })
    } catch {
      // The note is a help, never a condition of starting.
    }
  }
}

/** The addresses of this computer's network cards: none where the system does not list them. */
function cardAddresses(): string[] {
  try {
    return Object.values(networkInterfaces()).flatMap((card) => (card ?? []).map((at) => at.address))
  } catch {
    return []
  }
}

/**
 * Whether `address` is of this computer, with nothing behind its port: http or https, and the host is `localhost`,
 * `[::1]`, one of 127.x.x.x, or one of `own`, the addresses of this computer's network cards. `start` notes such an
 * address whichever `--host` it was given. The cards are asked for last, so that a system that cannot list them
 * still knows the first three.
 */
export function onThisComputer(address: string, own?: readonly string[]): boolean {
  const url = URL.parse(address)
  if (!url || !/^https?:$/.test(url.protocol) || url.href !== `${url.protocol}//${url.host}/`) return false
  const host = url.hostname.replace(/^\[|\]$/g, '')
  return host === 'localhost' || host === '::1' || /^127(\.\d+){3}$/.test(host) || (own ?? cardAddresses()).includes(host)
}

/** The most bytes of a note that is read. A note is one address in a line of JSON, about 40 bytes, and an address is at most about 2,000 letters. */
export const NOTE_MOST = 4096

/** Whether two addresses are one port of this computer, whichever of its names each has. */
function samePort(one: string, other: string): boolean {
  const portOf = (url: string): string => new URL(url).port
  return onThisComputer(one) && onThisComputer(other) && portOf(one) === portOf(other)
}

/** What the note under a file's name says; null where no file of its own stands there, or one that is larger than a note. Fails where it is no JSON. */
function noteAt(file: string): Record<string, unknown> | null {
  const looked = lstatSync(file)
  if (!looked.isFile() || looked.size > NOTE_MOST) return null
  const note: unknown = JSON.parse(readFileSync(file, 'utf8'))
  return isRecord(note) ? note : null
}

/**
 * Takes the notes of the app that was at `url` out of its workspace, once that app has ended. A file goes only
 * where it is a note as `noteStarted` writes one and names that very port of this computer: what else stands under
 * a note's name stays, a link too, and so does the note of another app of the same folder.
 */
export function noteEnded(workspace: string, url: string): void {
  if (!path.isAbsolute(workspace)) return
  for (const name of noteNames().read) {
    try {
      inFolderHeld(realpathSync(workspace), (at) => {
        const file = path.join(at, name)
        const note = noteAt(file)
        const isOurs = note !== null && Object.keys(note).every((key) => key === 'url' || key === 'restarting')
        if (isOurs && typeof note.url === 'string' && samePort(note.url, url) && !lives(note.restarting)) unlinkSync(file)
      })
    } catch {
      // No note under this name, or a folder that cannot be written: the note harms nothing where it stays.
    }
  }
}

interface Noted {
  client: ArchClient
  /** The process that hands the port of this address over, as the note names it. */
  restarting: unknown
}

/**
 * Each address of this computer that the notes of `workspace` name, in the order in which a note is
 * looked for: an address that two notes name is asked once, and a note that names any other address is not followed.
 * A note is read only where it is a file of its own of at most `NOTE_MOST` bytes: a link may lead to a file without
 * an end.
 */
function notesOf(workspace: string, label?: string): Noted[] {
  const notes: Noted[] = []
  for (const name of noteNames().read) {
    try {
      const note = noteAt(path.join(workspace, name))
      if (note === null) continue
      const client = typeof note.url === 'string' ? new ArchClient(note.url, label) : null
      if (client && onThisComputer(client.url) && !notes.some((noted) => noted.client.url === client.url)) notes.push({ client, restarting: note.restarting })
    } catch {
      // No note under this name, or one that names no address: the same as none, and it hides no other.
    }
  }
  return notes
}

/**
 * The app of `workspace` where `start` noted it: the first noted address that still answers and still shows that
 * folder. A note outlives its app, and two notes may name two addresses, so no name wins by its word.
 */
export async function startedApp(workspace: string, label?: string): Promise<Found | null> {
  for (const { client } of notesOf(workspace, label)) {
    const health = await client.health(1000)
    if (health && (await sameFolder(health.workspace, workspace))) return { client, health }
  }
  return null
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

/** Whether `pid` is a process of this user that lives. It is looked for and sent nothing. */
function lives(pid: unknown): boolean {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 1) return false
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

/**
 * The app of a folder in hand that starts again now, by its note: the process that hands its port over still
 * lives. Where an address was `named`, only the app at that port. The process of a note is only looked for and
 * never sent a signal: a note is a file of a folder, and a folder may come from somebody else.
 */
export function restartingInHand(globals: Globals, io: Io, named?: string): ArchClient | null {
  const isMeant = (url: string): boolean => named === undefined || samePort(url, named)
  return foldersInHand(globals, io).flatMap((folder) => notesOf(folder)).find(({ client, restarting }) => isMeant(client.url) && lives(restarting))?.client ?? null
}

/** The address that a person named: `--server`, else SUPERGLASS_SERVER. */
export const namedServer = (globals: Globals, io: Io): string | undefined => globals.server ?? variableValue(io.env, 'SERVER')

/**
 * The server `stop`, `doctor` and `status` look at: the one that was named (`--server`, else SUPERGLASS_SERVER),
 * else the usual address; and where nothing answers there, the app `start` noted (`startedInHand`).
 * An address that is none throws what `ArchClient` throws.
 */
export async function serverLookedAt(globals: Globals, io: Io): Promise<ArchClient> {
  const named = namedServer(globals, io)
  const first = new ArchClient(named ?? defaultServerUrl(io.env))
  if (named !== undefined || (await first.health(1000))) return first
  return (await startedInHand(globals, io))?.client ?? first
}
