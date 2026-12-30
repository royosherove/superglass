import path from 'node:path'
import { TECH } from '../../src/name.mjs'
import { commandLine } from '../host/installed'
import { pathSaid } from '../pathSaid'
import { installSkill } from '../skill'
import { holdsPrints, listFiles, looked, printsOf, skillThere } from '../skillFiles'
import type { Prints } from '../skillFiles'
import { notedSkill, noteSkill } from '../skillNote'
import type { Plan } from './plan'

/**
 * The skill of the agents after an update: written again in each folder where the copy is the one of the version
 * before, or one that the note says the app wrote. Every other copy is left, with the one command that replaces it,
 * and so is one beside which a person keeps a file under a name that the new version brings. Nothing is written into
 * a folder that holds no skill, and nothing is deleted.
 */

/** What became of one copy of the skill. */
export interface SkillEnd {
  dir: string
  wrote: boolean
  /** What a person can do, where the skill of the new version is not there. */
  line: string | null
}

/** Where a copy of the app keeps the skill that it hands out. */
export const skillIn = (root: string): string => path.join(root, 'skills', TECH.skill.written)

/** The files of a new skill that would be written over a person's own: something else stands at that name in the folder, and the app did not write it there (`wrote`). */
async function overOwn(source: string, dir: string, wrote: Prints): Promise<string[]> {
  const brought = await printsOf(source)
  const over: string[] = []
  for (const file of await listFiles(source)) {
    if (Object.hasOwn(wrote, file) || (await looked(path.join(dir, file))) === undefined) continue
    if (brought === null || !(await holdsPrints(dir, { [file]: brought[file] }))) over.push(file)
  }
  return over
}

/** `before`: the digests of the skill of the version that was replaced, read before it was. */
export async function skillsAgain({ from, skills, root, installed, stage }: Plan, before: Prints | null, windows: boolean): Promise<SkillEnd[]> {
  const kept = path.dirname(stage ?? '')
  const source = skillIn(root)
  const ends: SkillEnd[] = []
  for (const { agents, dir, there } of skills) {
    if (there !== 'current' && there !== 'changed') continue
    const command = `${commandLine(installed, windows, process.cwd(), root)} skill install --target ${agents[0]} --force`
    const now = (await skillThere(source, dir).catch(() => null))?.is
    // It is the new one already, which the note says from now on, or it went since.
    if (now === 'current' || now === 'missing') {
      if (now === 'current') await noteSkill(kept, dir, source)
      ends.push({ dir, wrote: false, line: null })
      continue
    }
    const noted = await notedSkill(kept, dir)
    let wrote: Prints | undefined
    if (now === 'changed') for (const prints of [before, noted]) if (prints !== null && (await holdsPrints(dir, prints))) wrote = { ...wrote, ...prints }
    if (wrote === undefined) {
      ends.push({ dir, wrote: false, line: `The skill in ${pathSaid(dir)} differs from the one of ${from}, and is left as it is. To replace it, run: ${command}` })
      continue
    }
    const over = await overOwn(source, dir, wrote).catch(() => null)
    if (over !== null && over.length > 0) {
      ends.push({ dir, wrote: false, line: `The skill in ${pathSaid(dir)} is left as it is: the new version brings ${over.map((file) => pathSaid(file)).join(', ')}, and what stands there under that name is yours. Give yours another name first, or it is written over. Then run: ${command}` })
      continue
    }
    try {
      await installSkill(source, dir, true)
      await noteSkill(kept, dir, source)
      ends.push({ dir, wrote: true, line: null })
    } catch {
      ends.push({ dir, wrote: false, line: `The skill in ${pathSaid(dir)} could not be written. To write it, run: ${command}` })
    }
  }
  return ends
}
