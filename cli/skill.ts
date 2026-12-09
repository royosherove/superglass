import { copyFile, mkdir, readdir, realpath, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { AGENT_KINDS } from '../src/api/connect'
import type { AgentKind } from '../src/api/connect'
import { NAME, TECH } from '../src/name.mjs'
import { CliError, EXIT } from './errors'
import { pathSaid } from './pathSaid'
import { isArch3dSkill, listFiles, LOCAL_FILE } from './skillFiles'
import { expandHome } from './where'

export { listFiles, LOCAL_FILE, localNotes } from './skillFiles'

/**
 * Installing the agent skill: copying `skills/arch3d/` to where an agent harness looks for skills.
 *
 * Careful by design, because the destination is someone's home folder: nothing is ever deleted, an existing
 * skill is only overwritten when asked to (`--force`), and a folder that is not a Superglass skill is never
 * written into at all.
 */

export const SKILL_NAME = TECH.skill.written

const target = (kind: AgentKind, name: string = AGENT_KINDS[kind].name): { folder: string; name: string } => ({ folder: path.join(...AGENT_KINDS[kind].folder), name })

/** Where each harness keeps the skills of a user, relative to the home folder: the kinds of agent the app names. */
export const SKILL_TARGETS = {
  claude: target('claude'),
  kiro: target('kiro'),
  codex: target('codex'),
  // Offered in the app as "Another agent"; an installed copy is said by the folder such an agent reads.
  agents: target('agents', 'harnesses that read ~/.agents/skills'),
} satisfies Record<AgentKind, { folder: string; name: string }>

export type SkillTarget = AgentKind

export interface SkillDestination {
  /** The folder the skill ends up in: `…/arch3d`. */
  dir: string
  /** The harness, when the target was one by name. */
  harness: SkillTarget | null
}

/**
 * Where `--target` points. A harness name gives that harness's skills folder; anything else is a path: a
 * skills folder to put the skill's own folder into, or that folder itself when the path already ends in its name.
 */
export function skillDestination(target: string | undefined, home: string, cwd: string): SkillDestination {
  const written = (target ?? 'claude').trim()
  if (written === '') throw new CliError('--target is empty: give claude, kiro, codex, agents, or a folder.', EXIT.usage)
  if (Object.hasOwn(SKILL_TARGETS, written.toLowerCase())) {
    const harness = written.toLowerCase() as SkillTarget
    return { dir: path.join(home, SKILL_TARGETS[harness].folder, SKILL_NAME), harness }
  }
  const folder = path.resolve(cwd, expandHome(written, home))
  return { dir: path.basename(folder) === SKILL_NAME ? folder : path.join(folder, SKILL_NAME), harness: null }
}

export interface InstalledSkill {
  dir: string
  /** The files written, relative to `dir`. */
  files: string[]
  /** True when an earlier copy of the skill was there and has been overwritten. */
  replaced: boolean
}

/**
 * Copies the skill from `source` into `destination`, and adds `LOCAL.md` with the text of `local` when given.
 * @throws CliError: exit 5 when the skill is missing from this installation; exit 4 when the destination
 * holds something (the skill itself without `force`, or anything else, always)
 */
export async function installSkill(source: string, destination: string, force: boolean, local?: string): Promise<InstalledSkill> {
  let files: string[]
  try {
    files = await listFiles(source)
  } catch {
    files = []
  }
  if (!files.includes('SKILL.md')) {
    throw new CliError(`The skill is missing from this ${NAME.display} installation: there is no SKILL.md in ${source}.`, EXIT.unavailable)
  }

  const real = (dir: string): Promise<string> => realpath(dir).catch(() => path.resolve(dir))
  if ((await real(source)) === (await real(destination))) {
    throw new CliError(`${pathSaid(destination)} is the skill folder of this ${NAME.display} installation itself: there is nothing to copy. Point --target somewhere else.`, EXIT.refused)
  }

  let replaced = false
  let existing: string[] | null = null
  try {
    const info = await stat(destination)
    if (!info.isDirectory()) throw new CliError(`${pathSaid(destination)} exists and is not a folder. Nothing was written.`, EXIT.refused)
    existing = await readdir(destination)
  } catch (error) {
    if (error instanceof CliError) throw error
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  if (existing !== null && existing.length > 0) {
    if (!(await isArch3dSkill(destination))) {
      throw new CliError(`${pathSaid(destination)} exists and is not ${NAME.withArticle} skill (it has no SKILL.md named ${SKILL_NAME}), so it is left alone. Nothing was written.`, EXIT.refused)
    }
    if (!force) {
      throw new CliError(`The ${NAME.display} skill is already installed in ${pathSaid(destination)}. Nothing was written. Use --force to overwrite it with this version.`, EXIT.refused)
    }
    replaced = true
  }

  for (const file of files) {
    const target = path.join(destination, file)
    await mkdir(path.dirname(target), { recursive: true })
    await copyFile(path.join(source, file), target)
  }
  if (local !== undefined) {
    await writeFile(path.join(destination, LOCAL_FILE), local, 'utf8')
    files = [...files, LOCAL_FILE]
  }
  return { dir: destination, files, replaced }
}
