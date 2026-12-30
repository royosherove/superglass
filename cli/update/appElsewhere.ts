import { constants } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { addressSaid } from '../../src/api/runningAt.mjs'
import { TECH } from '../../src/name.mjs'
import { ArchClient } from '../client'
import type { Health } from '../client'
import { onThisComputer } from '../host/found'
import type { Found } from '../host/found'
import { own } from '../mcpFile'

/**
 * An app of this copy that runs on another port than the one that a command looks at. `start` and
 * `serve --background` leave a log in the system's temporary folder, and its first lines say the address: each address
 * of this computer that one names is asked for its health, and an app of this copy is one that says that it runs
 * its files. Nothing is written and nothing is started.
 */

const IS_LOG = new RegExp(`^(?:${TECH.temporary.read.join('|')})-serve-(\\d{1,16})\\.log$`)

/** The most logs that are read, the newest first, and how much of each one. */
const LOGS_MOST = 100
const READ_MOST = 4096

/** How long each address has for its answer, in milliseconds: all are asked at once. */
const ANSWERS_WITHIN_MS = 1000

/** Whether a log is a plain file of this user. */
const isOwn = async (file: string): Promise<boolean> => {
  const at = await lstat(file).catch(() => null)
  return at !== null && at.isFile() && own(at)
}

/** The first letters of a log: nothing where it cannot be read. */
async function beginningOf(file: string): Promise<string> {
  // Opened so that what took its place since it was asked is neither followed nor waited for.
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)).catch(() => null)
  if (handle === null) return ''
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(READ_MOST), 0, READ_MOST, 0)
    return buffer.toString('utf8', 0, bytesRead)
  } catch {
    return ''
  } finally {
    await handle.close()
  }
}

/** The newest logs of this user. Whose each one is, is asked before they are counted: anybody may lay a file into this folder. */
async function newestLogs(folder: string): Promise<string[]> {
  const named = (await readdir(folder).catch((): string[] => []))
    .flatMap((name) => (IS_LOG.test(name) ? { file: path.join(folder, name), at: Number(IS_LOG.exec(name)?.[1]) } : []))
    .sort((a, b) => b.at - a.at)
  const logs: string[] = []
  for (const { file } of named) {
    if (logs.length === LOGS_MOST) break
    if (await isOwn(file)) logs.push(file)
  }
  return logs
}

/** The client of an address where it is one of this computer; an address that is none is passed over. */
function clientHere(address: string | undefined): ArchClient[] {
  if (address === undefined) return []
  try {
    const client = new ArchClient(address)
    return onThisComputer(client.url) ? [client] : []
  } catch {
    return []
  }
}

/** Each address of this computer that a log names, once. */
async function addressesIn(folder: string): Promise<ArchClient[]> {
  const said = await Promise.all((await newestLogs(folder)).map(async (file) => addressSaid(await beginningOf(file))))
  return [...new Set(said)].flatMap(clientHere)
}

/** The app that runs this copy's files (`mine`) at an address that a log in `folder` names, or null. */
export async function appElsewhere(mine: (health: Health) => boolean, folder = tmpdir()): Promise<Found | null> {
  const found = await Promise.all(
    (await addressesIn(folder)).map(async (client) => {
      const health = await client.health(ANSWERS_WITHIN_MS)
      return health !== null && mine(health) ? { client, health } : null
    }),
  )
  return found.find((one) => one !== null) ?? null
}
