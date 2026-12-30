import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { settingsFile } from './host/saidNo'
import { isHome } from './io'
import { own } from './mcpFile'
import { looked, plainFile, printsOf } from './skillFiles'
import type { Prints } from './skillFiles'

/**
 * What `skill install` and an update wrote of the skill in each folder where an agent keeps it: a digest of every
 * file, kept in the home beside the person's settings of the app. By it a later version tells a copy that the app wrote and nobody
 * changed, which it may write again, from one that a person changed, which is left. The note is a help and no
 * more: where it cannot be read or written, the copy counts as changed and nothing fails.
 */

/** The file of the notes, in the folder where the app keeps what is this person's. */
export const skillNoteFile = (kept: string): string => path.join(kept, 'skills.json')

/** That folder in a home. */
export const keptFolder = (home: string): string => path.dirname(settingsFile(home))

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Every note as it stands, by the folder of the skill. Nothing where the file is no plain file of the app's shape. */
async function notes(kept: string): Promise<Record<string, unknown>> {
  try {
    const read: unknown = JSON.parse((await plainFile(skillNoteFile(kept)))?.toString('utf8') ?? '')
    return isObject(read) && isObject(read.written) ? read.written : {}
  } catch {
    return {}
  }
}

/** Whether a name in the file is one of a file inside the folder of a skill, and leads nowhere else. */
const isInside = (file: string): boolean => file !== '' && !path.isAbsolute(file) && !file.split(/[\\/]/).includes('..')

/** The digests that the app noted for the skill in a folder, or null where it noted none. */
export async function notedSkill(kept: string, dir: string): Promise<Prints | null> {
  const noted = (await notes(kept))[dir]
  return isObject(noted) && Object.keys(noted).length > 0 && Object.entries(noted).every(([file, print]) => isInside(file) && typeof print === 'string') ? (noted as Prints) : null
}

/** Notes that the skill of `source` was written into `dir`. A link, or anything that is not this person's own plain file or folder, is left as it is. */
export async function noteSkill(kept: string, dir: string, source: string): Promise<void> {
  try {
    if (!isHome(kept)) return
    const prints = await printsOf(source)
    if (prints === null) return
    if ((await looked(kept)) === undefined) mkdirSync(kept)
    const [folder, file] = [await looked(kept), await looked(skillNoteFile(kept))]
    if (!folder?.isDirectory() || !own(folder) || file === null || (file !== undefined && (!file.isFile() || !own(file)))) return
    const fresh = `${skillNoteFile(kept)}.${process.pid}.new`
    writeFileSync(fresh, `${JSON.stringify({ written: { ...(await notes(kept)), [dir]: prints } }, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
    renameSync(fresh, skillNoteFile(kept))
  } catch {
    // A home that cannot be written: the skill stands all the same.
  }
}
