import { constants } from 'node:fs'
import type { Stats } from 'node:fs'
import { chmod, lstat, mkdir, mkdtemp, open, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { own } from '../mcpFile'
import { pathSaid } from '../pathSaid'

/**
 * The folder in the person's home in which an update works, and in it one new empty folder for each update:
 * the stage, where a version is fetched and proven before anything that runs is touched. Both can be read by
 * that person alone. Nothing in them is ever moved to where the app stands, so the home may lie on another disk.
 */

/** What stops an update before anything that runs was touched, as one sentence for a person. */
export class NotBegun extends Error {}

/**
 * How old a thing of an update is when the update that made it cannot be at work any more, in milliseconds:
 * longer than the bounds of all its steps together.
 */
export const LEFT_AFTER_MS = 20 * 60_000

/** Whether something was left by an update that was cut off. A moment that lies as far ahead is no moment of this clock, and counts as old. */
export const isLeft = (at: Pick<Stats, 'mtimeMs'>, now: number): boolean => Math.abs(now - at.mtimeMs) > LEFT_AFTER_MS

/** How the names of the stages begin, and the names whole: six letters or digits that the system chooses follow. */
const STAGE = 'stage-'
const IS_STAGE = /^stage-[A-Za-z0-9]{6}$/

const codeOf = (error: unknown): string => (error as NodeJS.ErrnoException).code ?? 'no code'

/** What the system refused, in a sentence with its code and none of its words. */
export function refusedAt(place: string, error: unknown): NotBegun {
  const code = codeOf(error)
  return new NotBegun(code === 'ENOSPC' ? `The disk of ${pathSaid(place)} is full.` : `${pathSaid(place)} cannot be written (${code}).`)
}

/** Makes one folder for this person alone where nothing stands, and takes one that stands only where it is a folder of theirs and no link. */
async function madeOwn(folder: string): Promise<void> {
  try {
    await mkdir(folder, { mode: 0o700 })
    return
  } catch (error) {
    if (codeOf(error) !== 'EEXIST') throw refusedAt(folder, error)
  }
  const at = await lstat(folder).catch((error: unknown) => Promise.reject(refusedAt(folder, error)))
  if (!at.isDirectory() || !own(at)) throw new NotBegun(`${pathSaid(folder)} is not a folder of yours: an update works only in one that is, and not through a link.`)
}

/** Makes the folder of the updates ready: it and the folder above it, which holds what the app keeps in the home. */
export async function readyFolder(updates: string): Promise<void> {
  await madeOwn(path.dirname(updates))
  await madeOwn(updates)
  await chmod(updates, 0o700).catch((error: unknown) => Promise.reject(refusedAt(updates, error)))
}

export interface Stage {
  dir: string
  /** The prefix of npm in it. */
  prefix: string
  /** npm's cache of this update alone. */
  cache: string
  /** Two empty files that stand for the settings of npm, the person's and the computer's: npm ends at once where one file is named for both. */
  settings: { user: string; global: string }
}

export async function newStage(updates: string): Promise<Stage> {
  try {
    const dir = await mkdtemp(path.join(updates, STAGE))
    const stage = { dir, prefix: path.join(dir, 'prefix'), cache: path.join(dir, 'cache'), settings: { user: path.join(dir, 'npmrc'), global: path.join(dir, 'npmrc-global') } }
    await mkdir(stage.prefix)
    for (const file of Object.values(stage.settings)) await (await open(file, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600)).close()
    return stage
  } catch (error) {
    throw refusedAt(updates, error)
  }
}

/** Takes a stage away. One that cannot be taken away stays, and goes by its age with a later update. */
export const stageAway = (dir: string): Promise<void> => rm(dir, { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined)

/** Takes away every stage that an update which was cut off left behind: a folder of this person's with the name of a stage, old enough. Asked by who holds the lock. */
export async function leftStagesAway(updates: string, now: number): Promise<void> {
  for (const name of await readdir(updates).catch((): string[] => [])) {
    if (!IS_STAGE.test(name)) continue
    const dir = path.join(updates, name)
    const at = await lstat(dir).catch(() => null)
    if (at?.isDirectory() === true && own(at) && isLeft(at, now)) await stageAway(dir)
  }
}
