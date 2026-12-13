import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { McpFileAgent } from '../../src/api/connect'
import { TECH } from '../../src/name.mjs'
import { isHome } from '../io'
import { NOTE_MOST } from './found'

/**
 * The no that a person typed at a question of `start`, kept for that person and not for a workspace: one small
 * file of the app in their home, a JSON object in which each piece of the app has a key of its own. A yes
 * keeps nothing here: what stands on the disk says it. `start` never fails by this file. Where no home folder
 * is known, nothing is read and nothing is kept.
 */

/** The questions of `start` that a no is kept for: the skill, and the tools of each agent that is asked for them. */
export type Question = 'skill' | `tools-${McpFileAgent}`

/** The key of this piece in the file: an object with a `true` under each question that was answered with a no. */
const DECLINED = 'declined'

export function settingsFile(home: string): string {
  return path.join(home, TECH.homeSettings.written)
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Whether a plain file or folder of its own stands at a path: undefined where nothing does, false for a link and for anything else. */
function standsThere(at: string, kind: 'isFile' | 'isDirectory'): boolean | undefined {
  try {
    return lstatSync(at)[kind]()
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : false
  }
}

/** The object that the file holds, where it is a plain file of its own of at most `NOTE_MOST` bytes in a plain folder; null for anything else. */
function settingsRead(file: string): Record<string, unknown> | null {
  try {
    if (standsThere(path.dirname(file), 'isDirectory') !== true || standsThere(file, 'isFile') !== true || lstatSync(file).size > NOTE_MOST) return null
    const held: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return isObject(held) ? held : null
  } catch {
    return null
  }
}

/** Whether the person of this home said no to the question at an earlier start. */
export function saidNo(home: string, question: Question): boolean {
  if (!isHome(home)) return false
  const declined = settingsRead(settingsFile(home))?.[DECLINED]
  return isObject(declined) && declined[question] === true
}

/**
 * Keeps a no, and says whether it is kept. Every other key of the file stays. The file is written whole, as a
 * new file that takes the place of the old one. A file that is there and cannot be read as the app's own (a
 * link, another shape, too large) is left as it is, and so is a home that cannot be written: the no is then
 * not kept (false), and the question comes again.
 */
export function keepNo(home: string, question: Question): boolean {
  if (!isHome(home)) return false
  const file = settingsFile(home)
  const folder = path.dirname(file)
  try {
    if (standsThere(folder, 'isDirectory') === undefined) mkdirSync(folder)
    const held = settingsRead(file)
    if (standsThere(folder, 'isDirectory') !== true || (held === null && standsThere(file, 'isFile') !== undefined)) return false
    const declined = held?.[DECLINED]
    const next = { ...held, [DECLINED]: { ...(isObject(declined) ? declined : {}), [question]: true } }
    const fresh = `${file}.${process.pid}.new`
    writeFileSync(fresh, `${JSON.stringify(next, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
    renameSync(fresh, file)
    return true
  } catch {
    // A home that cannot be written keeps nothing.
    return false
  }
}
