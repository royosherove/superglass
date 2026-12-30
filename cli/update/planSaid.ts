import { onThisComputer } from '../host/found'
import { commandName } from '../host/installed'
import type { Installed } from '../host/installed'
import { quoted } from '../host/shellWord'
import { leadsTo, portAgain, startAgain, stopLine } from '../host/words'
import { isPath, pathSaid } from '../pathSaid'
import type { Plan } from './plan'

/**
 * The plan of an update as lines for a person: how this copy was installed and, for a global copy and one in a
 * project, the npm command that updates it, what that command writes, why the app does not install it itself where
 * it does not, the skill folders and the app that runs. It reads nothing but the plan, and no line says that
 * anything was installed.
 *
 * The npm command is a line that a person copies into a terminal. It is written only where every word of it
 * can be typed: a path with a line break, a tab, a control or a mark that no person sees gets one sentence and
 * no line. On Windows there is no line to copy either: the words of the command stand one on each line.
 */

/** How a copy came here, in a few words after its kind. */
const HOW: Record<Installed, string> = {
  global: 'npm installed it for every folder',
  local: 'npm installed it into one project',
  npx: 'npx fetched it for one run',
  source: 'it is the repository',
  release: 'it was unpacked from a release archive',
  other: 'how it was installed is not known',
}

/** Where the lines are read: the system of the terminal, its environment, the folder that `--dir` named and the address that was looked at for an app. */
export interface SaidWhere {
  windows: boolean
  env: NodeJS.ProcessEnv
  dir: string | undefined
  server: string
}

/**
 * The npm command for a person: under a line that says what it is, Node, npm's command line and the arguments
 * on one line, each as a shell of Unix takes it for one word. Where a word cannot be typed there is one
 * sentence that names it, written out, and no line. On Windows the words stand as they are, one on each line:
 * how its terminals read a line was not tried, so none is offered to copy.
 */
function npmCommand(to: string | null, words: readonly string[], windows: boolean): string[] {
  const untyped = words.find((word) => !isPath(word))
  if (untyped !== undefined) return [`No npm command is written here: the path ${pathSaid(untyped)} holds a mark that cannot be typed safely.`]
  if (windows) return [`The npm command that updates it to ${to} is the program and the arguments below, each on a line of its own. It is not written as one line to copy: such a line was not tried on a Windows computer.`, ...words.map((word) => `  ${word}`)]
  return [`The npm command that updates it to ${to}:`, words.map((word) => quoted(word, false, '')).join(' ')]
}

/** The addresses at which `stop` stops a process: the rule of that command. */
const STOPPED_FROM_HERE = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/

/** Whether `stop`, typed in this terminal, stops the app of a plan. */
const stopsFromHere = ({ url, pid }: NonNullable<Plan['app']>): boolean => STOPPED_FROM_HERE.test(url) && pid !== null && pid > 1

/**
 * What a person does before an update where an app of this copy runs: its files would change under it. The two
 * commands stand each on a line of its own, the second one the update itself.
 */
export function appFirst(app: NonNullable<Plan['app']>, env: NodeJS.ProcessEnv): string[] {
  const runs = `An app of this copy runs at ${app.url}${app.pid === null ? '' : ` (process ${app.pid})`}, and an update replaces its files.`
  const update = `${commandName()} update`
  if (app.startedBy !== null) return [`${runs} A program started it for its own use: end that program first, such as the session of an agent. Then type:`, `  ${update}`]
  if (!stopsFromHere(app)) return [`${runs} Stop it where it was started, then type:`, `  ${update}`]
  return [`${runs} Stop it first, then update:`, `  ${stopLine(app.url, env)}`, `  ${update}`]
}

function appLines({ app }: Plan, { windows, env, dir, server }: SaidWhere): string[] {
  if (app === null) return onThisComputer(server) ? [] : [`${server} is on another computer: no app was looked for there.`]
  const runs = `An app of this copy runs at ${app.url}${app.pid === null ? '' : ` (process ${app.pid})`}.`
  if (app.startedBy !== null) return [`${runs} A program started it for its own use: it stops with that program.`]
  if (!stopsFromHere(app)) return [`${runs} Stop it where it was started before an update, and start it again after it.`]
  const again = `${startAgain(dir, windows)}${portAgain(app.url, env)}`
  return [`${runs} Before an update, stop it: ${stopLine(app.url, env)}`, `${leadsTo('After it, start it again', again)}: ${again}`]
}

const SKILL_LINE: Partial<Record<Plan['skills'][number]['there'], (dir: string) => string>> = {
  current: (dir) => `The skill in ${pathSaid(dir)} is this version's, unchanged: an update would write it again if the skill changed.`,
  changed: (dir) => `The skill in ${pathSaid(dir)} differs from the one of this version: an update would leave it as it is.`,
}

/** Why the app does not install the version of a plan itself, in one sentence. Null where it does, and where there is no version. */
export function whyNot({ because, npm, cannotWrite, workspace, root }: Plan): string | null {
  const project = pathSaid(npm.folder ?? root)
  switch (because) {
    case null:
    case 'no-version':
      return null
    case 'not-global':
      return 'The app does not update a copy that was installed this way.'
    case 'other-tool':
      return `Another tool than npm keeps the packages of ${project}: update the app there with that tool.`
    case 'workspace':
      return `${pathSaid(workspace?.root ?? '')}, above ${project}, has ${workspace?.has}. The two may share their packages, so the app does not install it there.`
    case 'unsayable':
      return 'A path of the npm command holds a mark that cannot be typed safely.'
    case 'root':
      return 'This command runs as root, and the app installs nothing as root.'
    case 'no-npm':
      return `npm was not found beside ${pathSaid(npm.node)}.`
    case 'not-writable':
      return `You may not write ${pathSaid(cannotWrite ?? root)}.`
    case 'uncommitted':
      return `package.json or the lock file in ${project} has changes that are not committed, and an update writes both.`
    case 'git-silent':
      return `${project} is in a git repository, and nobody could say whether package.json and the lock file have changes that are not committed: git did not answer, or the settings of the repository name a filter, a program that git would start to find out.`
  }
}

/** The reasons that no other line of a plan says. */
const SAID_APART: ReadonlyArray<Plan['because']> = ['other-tool', 'workspace', 'root', 'uncommitted', 'git-silent']

/** Whether another tool than npm, or a workspace, keeps the project: no npm command is said then. */
const notByNpm = (because: Plan['because']): boolean => because === 'other-tool' || because === 'workspace'

/** What npm takes away at every install in a project: said before the question too. */
export const NPM_REMOVES = 'npm also removes from its node_modules every package that its package.json does not ask for, such as one that you linked or copied there.'

/** What an update writes and whether the person may. */
function writesLines({ npm, root, cannotWrite, because }: Plan): string[] {
  const may = `you may ${cannotWrite === null ? 'write there' : `not write ${cannotWrite === root ? 'there' : pathSaid(cannotWrite)}`}.`
  if (npm.folder === null) return [`An update writes ${pathSaid(root)}: ${may}`]
  return [`An update writes the packages of ${pathSaid(npm.folder)}, its package.json and its lock file: ${may}`, ...(notByNpm(because) ? [] : [NPM_REMOVES])]
}

/** The line of a copy that an earlier version wrote and nobody changed. */
const EARLIER_SKILL = (dir: string): string => `The skill in ${pathSaid(dir)} is one that an earlier version wrote, unchanged: an update would write it again.`

export function planLines(plan: Plan, where: SaidWhere): string[] {
  const { npm, to, stage, root, because, workspace } = plan
  const copy = `This copy: ${plan.from}, installed as ${plan.installed} (${HOW[plan.installed]}), in ${pathSaid(root)}`
  // Every other copy has the one command of the check, and no line of npm that the app would run.
  if (npm.prefix === null && npm.folder === null) return [copy]
  const command =
    notByNpm(because)
      ? []
      : npm.cli !== null && npm.args !== null
      ? npmCommand(to, [npm.node, npm.cli, ...npm.args], where.windows)
      : to !== null && npm.cli === null
        ? [`npm was not found beside ${pathSaid(npm.node)}: the exact command cannot be said.`]
        : []
  return [
    copy,
    ...command,
    ...writesLines(plan),
    ...(SAID_APART.includes(because) ? [`The app does not install it: ${whyNot(plan)}`] : []),
    ...(workspace === null ? [] : [`To update it, run this in ${pathSaid(npm.folder ?? root)}: ${workspace.line}`]),
    ...(stage === null ? [] : [`A newer release would first be tried in ${pathSaid(stage)}: a dry run does not make that folder.`]),
    ...plan.skills.flatMap(({ there, dir, writes }) => (there === 'changed' && writes ? [EARLIER_SKILL(dir)] : (SKILL_LINE[there]?.(dir) ?? []))),
    ...appLines(plan, where),
  ]
}
