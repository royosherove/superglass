import { constants, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { Stats } from 'node:fs'
import path from 'node:path'
import { SKILL_AGENTS } from '../../src/api/connect'
import type { McpFileAgent, SkillAgent } from '../../src/api/connect'
import { TECH } from '../../src/name.mjs'
import { isHome } from '../io'
import { own } from '../mcpFile'
import { NOTE_MOST } from './found'

/**
 * The no that a person typed at a question of `start`, kept for that person and not for a workspace: one small
 * file of the app in their home, a JSON object in which each piece of the app has a key of its own. A yes
 * keeps nothing here: what stands on the disk says it, and a no that was kept for the thing is taken away.
 * `start` never fails by this file. Where no home folder is known, nothing is read and nothing is written.
 */

/** A thing that `start` offers and that a no is kept for: the skill for one agent, or the tools of one agent that is asked for them. */
export type Question = { skill: SkillAgent } | { tools: McpFileAgent }

/** The key of this piece in the file: an object with a `true` under the key of each thing that was answered with a no. */
const DECLINED = 'declined'

/** The key of a thing under `declined`, made here alone from the id of its agent. */
const keyOf = (question: Question): string => ('skill' in question ? `skill-${question.skill}` : `tools-${question.tools}`)

/** The key of a no to the skill from before each agent had a key of its own: it is read as a no to the skill for every agent, and is never written. */
const EVERY_SKILL = 'skill'

/** Whether the noes that a file holds say no to that thing. */
const holds = (declined: Record<string, unknown>, question: Question): boolean => declined[keyOf(question)] === true || ('skill' in question && declined[EVERY_SKILL] === true)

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
  return isObject(declined) && holds(declined, question)
}

/**
 * The noes as one typed line leaves them: without the no to each thing of `take`, with a no to each thing of
 * `keep`. A no to the skill for every agent that goes for one agent stays for each other agent, under that
 * agent's own key, so that no skill is offered that the person did not pick.
 */
function turned(declined: Record<string, unknown>, keep: readonly Question[], take: readonly Question[]): Record<string, unknown> {
  const next = { ...declined }
  const skills = take.flatMap((question) => ('skill' in question ? [question.skill] : []))
  if (skills.length > 0 && next[EVERY_SKILL] === true) {
    delete next[EVERY_SKILL]
    for (const skill of SKILL_AGENTS) if (!skills.includes(skill)) next[keyOf({ skill })] = true
  }
  for (const question of take) delete next[keyOf(question)]
  for (const question of keep) next[keyOf(question)] = true
  return next
}

/**
 * What one typed line changes, by one write: a no is kept to each thing of `keep`, and the no to each thing of
 * `take` is taken away: all of it, or nothing. Says whether a no to every thing of `keep` stands afterwards.
 * Every other key of the file stays. The file is written whole, as a new file that takes the place of the old
 * one; where no key would change, nothing is written and nothing is made. A file that is there and is not the
 * app's own to write (a link, a file of another owner, a file that the person made read-only, another shape,
 * too large) is left as it is, and so is a home that cannot be written.
 */
export function changeNoes(home: string, keep: readonly Question[], take: readonly Question[]): boolean {
  if (!isHome(home)) return false
  const file = settingsFile(home)
  const folder = path.dirname(file)
  const stands = settingsRead(file)
  const declined = stands?.held[DECLINED]
  const before = isObject(declined) ? declined : {}
  const next = turned(before, keep, take)
  const kept = keep.every((question) => holds(before, question))
  if (JSON.stringify(next) === JSON.stringify(before)) return kept
  try {
    if (at(folder) === undefined) mkdirSync(folder)
    // Written is the app's own file that the person may write, or a new file in a plain folder of their own.
    if (stands === null ? at(file) !== undefined || !plain(at(folder), 'isDirectory') : !stands.writable) return kept
    const fresh = `${file}.${process.pid}.new`
    writeFileSync(fresh, `${JSON.stringify({ ...stands?.held, [DECLINED]: next }, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
    renameSync(fresh, file)
    return true
  } catch {
    // A home that cannot be written: what stood there stands.
    return kept
  }
}

/** Keeps a no to each of these things by one write, and says whether they are kept: all of them, or none. A no that stands is never taken away here. */
export function keepNo(home: string, ...questions: [Question, ...Question[]]): boolean {
  return changeNoes(home, questions, [])
}
