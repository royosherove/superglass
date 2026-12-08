import { lstatSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { lstat, mkdir } from 'node:fs/promises'
import { NAME } from '../../src/name.mjs'

/**
 * The folders the agent service works in under the system's temporary folder (index.ts): its scratch folder and,
 * inside it, one working folder a chat. They hold what the server writes for an agent and the pictures of a
 * person's messages, so each is this user's alone. The temporary folder is every account's and is swept by the
 * system, so a name this server made may stand for something else later: a folder is looked at before it is used.
 */

/** Why a turn does not start where something else stands at the name of its chat's working folder. */
export const NOT_THIS_SERVERS = "a file, a link or a folder that is not this server's alone stands where this chat's working folder belongs. Start the server again."

/**
 * What the server writes into its own log, once, where a folder it has just made in the temporary folder still
 * stands and does not pass the look: a disk that keeps no owners or permissions. No folder there ever would, so the
 * look of owners and permissions is not asked there (`noModes` below), and no chat is told: a person who hosts the
 * app for themselves on such a disk is not stopped by a look that guards against another account. Another account
 * that may rename in the temporary folder can lay a folder of its own at the name and is answered the same: by a
 * name the two cannot be told apart, so the line names both and says that no look holds the folder.
 */
export const NO_LOOK_ON_THIS_DISK =
  `${NAME.display} server: the temporary folder keeps no owners or permissions, or lets others rename what the server makes there: a folder the server made there for the agents does not say that it is this user's alone, so the server goes on without that look, and no look holds that folder. Where others use this machine, start the server with TMPDIR set to a folder that this user alone can write in, on a disk that keeps owners and permissions.`

/**
 * Why a turn does not start where nothing, a file or a link stands at the name of a folder the server has just made
 * in the temporary folder: no disk does that by itself, so it is not taken for one that keeps no owners.
 */
export const NOT_AS_MADE =
  'the folder the server had just made for the agents in the temporary folder no longer stands at its name: something on this machine renames or removes what the server makes there. Start the server with TMPDIR (on Windows: TEMP) set to a folder that this user alone can write in.'

/**
 * What a look found is a folder of this user's alone: a link is none, and neither is a folder with a bit for the
 * group or for others. `noModes`: the folder is on a disk that keeps no owners or permissions, where a folder says
 * no more of itself than that it is one, as on a system without them (Windows).
 */
function ownFolder(there: Stats, noModes: boolean): boolean {
  if (!there.isDirectory()) return false
  if (noModes || typeof process.getuid !== 'function') return true
  return there.uid === process.getuid() && (there.mode & 0o077) === 0
}

/** A look that failed because nothing stands at the name, or because what the name lay under is no folder any more. */
const foundNothing = (error: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')

/** A look that the system refused this user: what stands at the name is somebody else's (another account's mount answers so). */
export const lookRefused = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'EACCES'

/**
 * True where a folder of this user's alone stands at the path; false where something else stands there, or
 * nothing. A look that fails for another reason is no answer: it is the error of whoever asked.
 */
export async function isOwnFolder(folder: string, noModes = false): Promise<boolean> {
  try {
    return ownFolder(await lstat(folder), noModes)
  } catch (error) {
    if (foundNothing(error)) return false
    throw error
  }
}

/**
 * What a folder the server has just made says at its one look: 'own', this user's alone; 'no modes', a folder that
 * does not say so, as every folder is on a disk that keeps no owners or permissions; 'gone' where nothing, a file
 * or a link stands at its name. A look that fails for another reason is no answer, as in `isOwnFolder`.
 */
export async function lookAtFresh(folder: string): Promise<'own' | 'no modes' | 'gone'> {
  try {
    const there = await lstat(folder)
    if (ownFolder(there, false)) return 'own'
    return ownFolder(there, true) ? 'no modes' : 'gone'
  } catch (error) {
    if (foundNothing(error)) return 'gone'
    throw error
  }
}

/** The same look for a process that is ending and can wait for nothing. A look that fails is no leave there, whatever its reason. */
export function isOwnFolderNow(folder: string, noModes = false): boolean {
  try {
    return ownFolder(lstatSync(folder), noModes)
  } catch {
    return false
  }
}

/** Makes a folder for this user alone. One that stands there already is taken only where it is such a folder. */
export async function makeOwnFolder(folder: string, noModes = false): Promise<void> {
  try {
    await mkdir(folder, { mode: 0o700 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    if (!(await isOwnFolder(folder, noModes))) throw new Error(NOT_THIS_SERVERS)
  }
}
