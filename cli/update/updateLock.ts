import { randomUUID } from 'node:crypto'
import { lstat, open, unlink } from 'node:fs/promises'
import path from 'node:path'
import { pathSaid } from '../pathSaid'
import { plainFile } from '../skillFiles'
import { isLeft, LEFT_AFTER_MS, NotBegun, refusedAt } from './updateStage'

/**
 * One update at a time for one person, whatever process installs: a file in the folder of the updates that only
 * one of them can make. A file that is older than any update takes was left by one that was cut off (a computer
 * that lost its power), and the next update takes its place.
 *
 * The age is counted by the clock of the computer. One that sleeps in the middle of an update may wake beside a
 * second update that took its place: whether the lock still stands is asked just before npm installs, not while it does.
 */

export interface Lock {
  /** Whether the file is still the one that this update made. */
  stands: () => Promise<boolean>
  /** Takes the file away, where it is still this update's. */
  release: () => Promise<void>
}

const NAME_OF_LOCK = 'lock'

const clock = (ms: number): string => new Date(ms).toTimeString().slice(0, 5)

/** The process that a lock names, where it names one. */
function processOf(text: string): number | null {
  try {
    const { pid } = JSON.parse(text) as { pid?: unknown }
    return typeof pid === 'number' && Number.isSafeInteger(pid) && pid > 0 ? pid : null
  } catch {
    return null
  }
}

/**
 * Takes away a lock that was left. Only one at a time may do so, by a second file that only one can make: it looks
 * at the lock again while it holds that file, so a lock that another update made meanwhile is never touched.
 */
async function leftAway(file: string, now: () => number): Promise<void> {
  const turn = `${file}.old`
  try {
    await (await open(turn, 'wx', 0o600)).close()
  } catch {
    // Another takes it away right now. One that was cut off while it did so has left its file.
    const at = await lstat(turn).catch(() => null)
    if (at?.isFile() === true && isLeft(at, now())) await unlink(turn).catch(() => undefined)
    return
  }
  try {
    const at = await lstat(file)
    if (at.isFile() && isLeft(at, now())) await unlink(file)
  } finally {
    await unlink(turn).catch(() => undefined)
  }
}

/**
 * Takes the lock in a folder that stands.
 * @throws NotBegun where another update is at work, and where the file cannot be made
 */
export async function takeLock(updates: string, now: () => number = Date.now): Promise<Lock> {
  const file = path.join(updates, NAME_OF_LOCK)
  const mine = JSON.stringify({ pid: process.pid, at: new Date(now()).toISOString(), mark: randomUUID() })
  for (let tries = 0; tries < 2; tries += 1) {
    try {
      const made = await open(file, 'wx', 0o600)
      try {
        await made.writeFile(mine)
      } catch (error) {
        await unlink(file).catch(() => undefined)
        throw error
      } finally {
        await made.close()
      }
      const stands = async (): Promise<boolean> => (await plainFile(file))?.toString('utf8') === mine
      return {
        stands,
        release: async () => {
          if (await stands()) await unlink(file).catch(() => undefined)
        },
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw refusedAt(file, error)
    }
    const at = await lstat(file).catch(() => null)
    // It went since: its update is over.
    if (at === null) continue
    if (!at.isFile()) throw new NotBegun(`${pathSaid(file)} is no plain file: it stands where an update notes that it is at work.`)
    if (!isLeft(at, now())) {
      const pid = processOf((await plainFile(file))?.toString('utf8') ?? '')
      throw new NotBegun(`Another update is at work since ${clock(at.mtimeMs)}${pid === null ? '' : ` (process ${pid})`}. If it was cut off, you can update again from ${clock(at.mtimeMs + LEFT_AFTER_MS + 60_000)} on.`)
    }
    await leftAway(file, now).catch(() => undefined)
  }
  throw new NotBegun('Another update has just begun.')
}
