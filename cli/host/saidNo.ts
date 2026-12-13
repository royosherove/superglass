import { constants, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { Stats } from 'node:fs'
import path from 'node:path'
import type { McpFileAgent, SkillAgent } from '../../src/api/connect'
import { TECH } from '../../src/name.mjs'
import { isHome } from '../io'
import { own } from '../mcpFile'
import { NOTE_MOST } from './found'

/**
 * The no that a person typed at a question of `start`, kept for that person and not for a workspace: one small
 * file of the app in their home, a JSON object in which each piece of the app has a key of its own. A yes
 * keeps nothing here: what stands on the disk says it. `start` never fails by this file. Where no home folder
 * is known, nothing is read and nothing is kept.
 */

/** A thing that `start` offers and that a no is kept for: the skill for one agent, or the tools of one agent that is asked for them. */
export type Question = { skill: SkillAgent } | { tools: McpFileAgent }

/** The key of this piece in the file: an object with a `true` under the key of each thing that was answered with a no. */
const DECLINED = 'declined'

/** The key of a thing under `declined`, made here alone from the id of its agent. */
const keyOf = (question: Question): string => ('skill' in question ? `skill-${question.skill}` : `tools-${question.tools}`)

/** The key of a no to the skill from before each agent had a key of its own: it is read as a no to the skill for every agent, and is never written. */
const EVERY_SKILL = 'skill'

export function settingsFile(home: string): string {
  return path.join(home, TECH.homeSettings.written)
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** What stands at a path, a link not followed: undefined where nothing does, null where the system does not say. */
function at(place: string): Stats | undefined | null {
  try {
    return lstatSync(place)
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : null
  }
}

/** Whether a plain file or folder of the person's own stands there: no link, and nothing of another owner. */
const plain = (stands: Stats | undefined | null, kind: 'isFile' | 'isDirectory'): stands is Stats => stands != null && stands[kind]() && own(stands)

/**
 * The app's own file as it stands: the object that it holds, and whether the person may write it. Null where
 * no such file stands and for a file that is left as it is: a link at the file or at its folder, a file or a
 * folder of another owner, anything else that is no plain file, more than `NOTE_MOST` bytes, no JSON object.
 */
function settingsRead(file: string): { held: Record<string, unknown>; writable: boolean } | null {
  try {
    const stands = at(file)
    if (!plain(at(path.dirname(file)), 'isDirectory') || !plain(stands, 'isFile') || stands.size > NOTE_MOST) return null
    const held: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return isObject(held) ? { held, writable: (stands.mode & constants.S_IWUSR) !== 0 } : null
  } catch {
    return null
  }
}

/** Whether the person of this home said no to that thing at an earlier start. */
export function saidNo(home: string, question: Question): boolean {
  if (!isHome(home)) return false
  const declined = settingsRead(settingsFile(home))?.held[DECLINED]
  return isObject(declined) && (declined[keyOf(question)] === true || ('skill' in question && declined[EVERY_SKILL] === true))
}

/**
 * Keeps a no to each of these things by one write, and says whether they are kept: all of them, or none. Every
 * other key of the file stays. The file is written whole, as a new file that takes the place of the old one. A
 * file that is there and is not the app's own to write (a link, a file of another owner, a file that the person
 * made read-only, another shape, too large) is left as it is, and so is a home that cannot be written: no no
 * is then kept (false), and the question comes again.
 */
export function keepNo(home: string, ...questions: [Question, ...Question[]]): boolean {
  if (!isHome(home)) return false
  const file = settingsFile(home)
  const folder = path.dirname(file)
  try {
    if (at(folder) === undefined) mkdirSync(folder)
    const stands = settingsRead(file)
    // Written is the app's own file that the person may write, or a new file in a plain folder of their own.
    if (stands === null ? at(file) !== undefined || !plain(at(folder), 'isDirectory') : !stands.writable) return false
    const declined = stands?.held[DECLINED]
    const noes = Object.fromEntries(questions.map((question) => [keyOf(question), true]))
    const next = { ...stands?.held, [DECLINED]: { ...(isObject(declined) ? declined : {}), ...noes } }
    const fresh = `${file}.${process.pid}.new`
    writeFileSync(fresh, `${JSON.stringify(next, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
    renameSync(fresh, file)
    return true
  } catch {
    // A home that cannot be written keeps nothing.
    return false
  }
}
