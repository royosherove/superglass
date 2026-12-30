import path from 'node:path'
import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import { globalPrefix, installedAs, onDisk } from '../host/installed'
import { PLACE, quoted } from '../host/shellWord'
import { pathSaid } from '../pathSaid'
import { manifestOf } from '../paths'
import { printsOf } from '../skillFiles'
import { lookOf, wrongWith } from './copyProof'
import type { Looked } from './copyProof'
import { FETCHED_MOST_GB, withinBound } from './fetchBound'
import { updateWay } from './line'
import { npmEnvironment } from './npmBeside'
import { notReached, npmSaid } from './npmEnded'
import { NPM_WRITES, npmArguments } from './plan'
import type { Plan } from './plan'
import type { Ended, RunProgram } from './programRun'
import { takeLock } from './updateLock'
import { skillIn, skillsAgain } from './skillAfterUpdate'
import type { SkillEnd } from './skillAfterUpdate'
import { leftStagesAway, newStage, NotBegun, readyFolder, stageAway } from './updateStage'
import type { Stage } from './updateStage'

/**
 * Installs the version of a plan in the place of this copy.
 *
 * The version is fetched first into an empty folder of its own and proven there, and only then npm installs it
 * where the app stands, for every folder or in one project, from what was fetched. Until that step nothing that runs is touched. How it ended is
 * told from the disk and not from what npm says: whether the new copy is proven in its place, whether every
 * file of the old one is as it was, or neither. After it the skill of the agents is written again where it was the
 * app's own. It ends no server and starts none.
 */

/** The steps, in their order. */
export type InstallStep = 'waiting' | 'fetching' | 'proving' | 'installing' | 'checking' | 'skill'

export interface InstallParts {
  /** Told of each step as it begins. */
  says: (step: InstallStep) => void
  /** What starts npm, and the new version's own command line. */
  run: RunProgram
  /** The environment of this process. A program is handed a short list out of it (`npmEnvironment`). */
  env: NodeJS.ProcessEnv
  /** Calls the update off: npm is asked to end with what it started, and has a minute for it where it is laying the copy. */
  gone?: AbortSignal
  now?: () => number
  windows?: boolean
}

export type InstallEnd =
  | {
      state: 'installed'
      version: string
      /** Each folder of a skill that stands there: whether it was written again, and what a person can do where it was not. */
      skills: SkillEnd[]
    }
  | {
      state: 'failed'
      at: InstallStep
      /** `nothing` only where that is known: the copy is as it was. */
      changed: 'nothing' | 'maybe'
      /** What happened, in sentences. Where there is a line to type, the last of them leads to it. */
      says: string
      /** The one line to type: it installs the version anew where the copy may be broken, and with the person's own settings of npm where the registry was not reached. */
      repair: string | null
    }

/** How long npm has for each of its two runs, in minutes. */
const NPM_MINUTES = 5

/**
 * How long npm has to end by itself while it lays the copy, in milliseconds. Asked to end, it puts the copy that it
 * moved aside back in its place, which takes some seconds; ended by force in the middle of that, it leaves no copy.
 */
const PUT_BACK_WITHIN_MS = 60_000

/** The plan with everything that installing needs. */
interface Ready {
  plan: Plan
  to: string
  cli: string
  args: readonly string[]
  registry: string
  place: { prefix: string } | { folder: string }
  updates: string
}

function readyOf(plan: Plan): Ready | null {
  const { cli, args, registry, prefix, folder } = plan.npm
  const place = prefix !== null ? { prefix } : folder !== null ? { folder } : null
  if (plan.does !== 'install' || plan.to === null || cli === null || args === null || registry === null || place === null || plan.stage === null) return null
  return { plan, to: plan.to, cli, args, registry, place, updates: plan.stage }
}

/**
 * The line by which a person installs the version themselves: the whole npm command of the plan, which names the
 * place of this copy. How a terminal of Windows reads such a line was not tried, so the short command stands there.
 */
export function lineToType(plan: Plan, windows: boolean): string | null {
  const { node, cli, args } = plan.npm
  if (plan.to === null) return null
  if (windows || cli === null || args === null) return updateWay({ installed: plan.installed, version: plan.to, root: plan.root }).line
  return [node, cli, ...args].map((word) => quoted(word, false, PLACE.script)).join(' ')
}

/**
 * What both runs of npm are told besides: to ask that registry for the app's own scope too, whatever a setting
 * says; to read no settings of the person or of the computer; and to keep its logs and what it fetches in the stage, so
 * that the second run takes from there what the first one fetched.
 */
const ownArguments = (registry: string, { settings, cache }: Stage): string[] => [`--${NPM_PACKAGE.split('/')[0]}:registry=${registry}`, '--userconfig', settings.user, '--globalconfig', settings.global, '--cache', cache, `--logs-dir=${path.join(cache, '_logs')}`, '--prefer-offline']

/** Where a global copy lies under a prefix of npm. */
const copyUnder = (prefix: string, windows: boolean): string => path.join(prefix, ...(windows ? [] : ['lib']), 'node_modules', ...NPM_PACKAGE.split('/'))

/**
 * What is looked at before npm touches the place of the copy and after: a global copy with the link by which it is
 * typed; of a project every package, as npm may move any of them, and the files that say what is installed.
 */
function lookedAt({ plan, place }: Ready, windows: boolean): Looked {
  if ('prefix' in place) return { folders: [plan.root], files: [], links: windows ? [] : [path.join(place.prefix, 'bin', NAME.command)] }
  return { folders: [path.join(place.folder, 'node_modules')], files: NPM_WRITES.map((file) => path.join(place.folder, file)), links: [] }
}

/** Whether the copy stands as the plan found it: a global one with its command, or one that the project names. */
const standsInPlace = ({ plan, place }: Ready, windows: boolean): boolean => ('prefix' in place ? globalPrefix(plan.root, windows) === place.prefix : installedAs(plan.root, windows) === 'local')

export async function installUpdate(plan: Plan, { says, run, env, gone, now = Date.now, windows = process.platform === 'win32' }: InstallParts): Promise<InstallEnd> {
  let at: InstallStep = 'waiting'
  let [stage, release]: [Stage | null, () => Promise<void>] = [null, async () => undefined]
  const step = (next: InstallStep): void => {
    at = next
    try {
      says(next)
    } catch {
      // Who listens cannot stop an update between two of its steps.
    }
  }
  const nothing = (why: string, ended?: Ended): InstallEnd => {
    const says = `${why} Nothing was changed: ${NAME.display} ${plan.from} is as it was.`
    if (ended === undefined || !notReached(ended)) return { state: 'failed', at, changed: 'nothing', says, repair: null }
    return { state: 'failed', at, changed: 'nothing', says: `${says} The settings of npm on this computer, such as a proxy, are not used here. To update with them, run:`, repair: lineToType(plan, windows) }
  }
  const maybe = (why: string): InstallEnd => ({ state: 'failed', at, changed: 'maybe', says: `${why} The copy in ${pathSaid(plan.root)} may be broken. To repair it, run:`, repair: lineToType(plan, windows) })
  // What an end says that nobody foresaw: only the step that writes, and those after it, leave a doubt.
  const unforeseen = (error: unknown): InstallEnd => {
    const why = error instanceof NotBegun ? error.message : 'The update stopped at an error that was not foreseen.'
    return at === 'waiting' || at === 'fetching' || at === 'proving' ? nothing(why) : maybe(why)
  }

  try {
    step('waiting')
    const ready = readyOf(plan)
    if (ready === null) return nothing('This copy cannot be updated by the app.')
    await readyFolder(ready.updates)
    const lock = await takeLock(ready.updates, now)
    release = lock.release
    if (manifestOf(plan.root)?.version !== plan.from) return nothing(`This copy is not ${plan.from} any more: another update was here.`)
    await leftStagesAway(ready.updates, now())

    step('fetching')
    stage = await newStage(ready.updates)
    const host = new URL(ready.registry).host
    const handed = npmEnvironment(env)
    const npm = (args: readonly string[], cwd: string, until = gone, endsWithin?: number): ReturnType<RunProgram> => run({ file: plan.npm.node, args: [ready.cli, ...args], cwd, env: handed, ms: NPM_MINUTES * 60_000, gone: until, endsWithin })
    const own = ownArguments(ready.registry, stage)
    const { dir, prefix } = stage
    const { done: fetched, tooMuch } = await withinBound(dir, gone, (until) => npm([...npmArguments(ready.to, { prefix }, ready.registry), ...own], dir, until))
    if (tooMuch) return nothing(`npm fetched more than ${FETCHED_MOST_GB} GB for this version and was ended.`)
    if (fetched.by !== 'itself' || fetched.code !== 0) return nothing(npmSaid(fetched, host, NPM_MINUTES), fetched)

    step('proving')
    const proof = { version: ready.to, node: plan.npm.node, cwd: stage.dir, env: handed, run }
    const stagedCopy = copyUnder(stage.prefix, windows)
    const staged = await wrongWith({ ...proof, root: stagedCopy, gone })
    if (staged !== null) return nothing(staged)
    if (globalPrefix(stagedCopy, windows) !== onDisk(stage.prefix)) return nothing(`Version ${ready.to} brings no working command ${NAME.command}.`)
    const place = lookedAt(ready, windows)
    const before = await lookOf(place, gone)
    if (before === null) return nothing(gone?.aborted === true ? 'It was stopped.' : 'The files of this copy cannot be read.')
    const skill = await printsOf(skillIn(plan.root))
    if (!(await lock.stands())) return nothing('Another update took over.')
    if (gone?.aborted === true) return nothing('It was stopped.')

    step('installing')
    const ended = await npm([...ready.args, ...own], plan.npm.folder ?? stage.dir, gone, PUT_BACK_WITHIN_MS)
    const refused = ended.by !== 'itself' || ended.code !== 0 ? npmSaid(ended, host, NPM_MINUTES) : null

    step('checking')
    // The check is not called off: a person is told how the copy stands.
    // npm that was asked to end may have been done by then: where it ended without an error, the copy itself says it.
    const wrong = (ended.code === 0 ? null : refused) ?? (await wrongWith({ ...proof, root: plan.root })) ?? (standsInPlace(ready, windows) ? null : plan.npm.folder === null ? 'The command does not lead to the new copy.' : 'The package.json of the project does not name the new copy.')
    if (wrong !== null) return (await lookOf(place)) === before ? nothing(refused ?? wrong) : maybe(refused ?? wrong)

    step('skill')
    // The new version stands and is proven: nothing of the skills turns that into a failure.
    return { state: 'installed', version: ready.to, skills: await skillsAgain(plan, skill, windows).catch(() => []) }
  } catch (error) {
    return unforeseen(error)
  } finally {
    if (stage !== null) await stageAway(stage.dir)
    await release()
  }
}
