import { copyFile, mkdir, readdir, realpath, rename, stat, writeFile } from 'node:fs/promises'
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
 * Installing the agent skill: copying `skills/superglass/` to where an agent harness looks for skills.
 *
 * Careful by design, because the destination is someone's home folder: nothing is ever deleted, an existing
 * skill is only overwritten when asked to (`--force`), and a folder that is not a Superglass skill is never
 * written into at all. A copy of the skill that lies beside the destination under a name that the skill had
 * before is renamed to the name that is written, on that same `--force` and never without it.
 */

export const SKILL_NAME = TECH.skill.written

/** The names that the skill had before the one that is written, the newest first. */
const EARLIER_NAMES = TECH.skill.read.slice(TECH.skill.read.indexOf(SKILL_NAME) + 1)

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
  /** The folder the skill ends up in: `…/superglass`. */
  dir: string
  /** The harness, when the target was one by name. */
  harness: SkillTarget | null
}

/**
 * Where `--target` points. A harness name gives that harness's skills folder; anything else is a path: a
 * skills folder to put the skill's own folder into, or that folder itself when the path already ends in its name.
 * A path that ends in a name that the skill had before is the skill's own folder too: the skill goes beside it
 * under the name that is written, never inside it.
 */
export function skillDestination(target: string | undefined, home: string, cwd: string): SkillDestination {
  const written = (target ?? 'claude').trim()
  if (written === '') throw new CliError('--target is empty: give claude, kiro, codex, agents, or a folder.', EXIT.usage)
  if (Object.hasOwn(SKILL_TARGETS, written.toLowerCase())) {
    const harness = written.toLowerCase() as SkillTarget
    return { dir: path.join(home, SKILL_TARGETS[harness].folder, SKILL_NAME), harness }
  }
  const folder = path.resolve(cwd, expandHome(written, home))
  const last = path.basename(folder)
  if (last === SKILL_NAME) return { dir: folder, harness: null }
  return { dir: path.join(EARLIER_NAMES.includes(last) ? path.dirname(folder) : folder, SKILL_NAME), harness: null }
}

export interface InstalledSkill {
  dir: string
  /** The files written, relative to `dir`. */
  files: string[]
  /** True when an earlier copy of the skill was there and has been overwritten. */
  replaced: boolean
  /** The folder of a copy under an earlier name, which was renamed to `dir`. There only where such a copy was. */
  renamed?: string
  /** The folder of a copy under an earlier name, which stands beside `dir` as it was. There only where such a copy was. */
  left?: string
}

/** A folder as the system finds it through every link, or as it is written where nothing is there. */
const real = (dir: string): Promise<string> => realpath(dir).catch(() => path.resolve(dir))

/**
 * The first folder beside the destination, under a name that the skill had before, that holds the skill. The
 * destination itself is no such copy, by whatever path or link it is reached.
 */
async function earlierCopy(destination: string): Promise<string | undefined> {
  for (const name of EARLIER_NAMES) {
    const folder = path.join(path.dirname(destination), name)
    if ((await isArch3dSkill(folder)) && (await real(folder)) !== (await real(destination))) return folder
  }
  return undefined
}

/** What is said of a folder that is this installation's own skill: nothing is copied onto it or through it. */
const ownFolderSaid = (folder: string): string => `${pathSaid(folder)} is the skill folder of this ${NAME.display} installation itself: there is nothing to copy. Point --target somewhere else.`

/** The line of a copy under an earlier name: that it was renamed, or that it is left and what a person can do. Nothing where no such copy was. */
export function earlierSaid({ renamed, left, replaced }: InstalledSkill): string | undefined {
  if (renamed !== undefined) return `Renamed ${pathSaid(renamed)} to ${SKILL_NAME}. Nothing in it was deleted.`
  if (left === undefined) return undefined
  return `${pathSaid(left)} ${replaced ? 'is' : 'could not be renamed and is'} left as it is. It still teaches the earlier names: to keep only one skill, delete that folder yourself.`
}

/**
 * Copies the skill from `source` into `destination`, and adds `LOCAL.md` with the text of `local` when given.
 * A copy of the skill under an earlier name, beside a destination that holds nothing, is renamed to the
 * destination with `force` and written over; where `move` cannot rename it, and where the destination holds the
 * skill already, that copy is left as it was.
 * @throws CliError: exit 5 when the skill is missing from this installation; exit 4 when the destination
 * holds something (the skill itself without `force`, or anything else, always), when a copy under an earlier
 * name lies beside it without `force`, and when that copy is this installation's own skill
 */
export async function installSkill(source: string, destination: string, force: boolean, local?: string, move = rename): Promise<InstalledSkill> {
  let files: string[]
  try {
    files = await listFiles(source)
  } catch {
    files = []
  }
  if (!files.includes('SKILL.md')) {
    throw new CliError(`The skill is missing from this ${NAME.display} installation: there is no SKILL.md in ${source}.`, EXIT.unavailable)
  }

  if ((await real(source)) === (await real(destination))) {
    throw new CliError(ownFolderSaid(destination), EXIT.refused)
  }

  let existing: string[] | null = null
  try {
    const info = await stat(destination)
    if (!info.isDirectory()) throw new CliError(`${pathSaid(destination)} exists and is not a folder. Nothing was written.`, EXIT.refused)
    existing = await readdir(destination)
  } catch (error) {
    if (error instanceof CliError) throw error
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const holdsSomething = existing !== null && existing.length > 0
  if (holdsSomething) {
    if (!(await isArch3dSkill(destination))) {
      throw new CliError(`${pathSaid(destination)} exists and is not ${NAME.withArticle} skill (it has no SKILL.md named ${SKILL_NAME}), so it is left alone. Nothing was written.`, EXIT.refused)
    }
    if (!force) {
      throw new CliError(`The ${NAME.display} skill is already installed in ${pathSaid(destination)}. Nothing was written. Use --force to overwrite it with this version.`, EXIT.refused)
    }
  }

  const copy = await earlierCopy(destination)
  // A link that a person laid to this installation's own skill under an earlier name is never renamed, and nothing is written through it.
  const ownSkill = copy !== undefined && (await real(copy)) === (await real(source))
  let renamed = false
  if (copy !== undefined && !holdsSomething) {
    if (ownSkill) throw new CliError(ownFolderSaid(copy), EXIT.refused)
    if (!force) {
      throw new CliError(
        `The ${NAME.display} skill is already installed in ${pathSaid(copy)}, under an earlier name. Nothing was written. Use --force to rename that folder to ${SKILL_NAME} and overwrite the skill's files in it with this version: nothing is deleted.`,
        EXIT.refused,
      )
    }
    renamed = await move(copy, destination).then(() => true, () => false)
  }
  const earlier = copy === undefined || ownSkill ? {} : renamed ? { renamed: copy } : { left: copy }

  for (const file of files) {
    const target = path.join(destination, file)
    await mkdir(path.dirname(target), { recursive: true })
    await copyFile(path.join(source, file), target)
  }
  if (local !== undefined) {
    await writeFile(path.join(destination, LOCAL_FILE), local, 'utf8')
    files = [...files, LOCAL_FILE]
  }
  return { dir: destination, files, replaced: holdsSomething || renamed, ...earlier }
}
