import { onThisComputer } from '../host/found'
import type { Installed } from '../host/installed'
import { quoted } from '../host/shellWord'
import { leadsTo, portAgain, startAgain, stopLine } from '../host/words'
import { isPath, pathSaid } from '../pathSaid'
import type { Plan } from './plan'

/**
 * The plan of an update as lines for a person: how this copy was installed and, for a global copy, the npm
 * command that updates it, what that command writes, the skill folders and the app that runs. It reads
 * nothing but the plan, and no line says that anything was installed.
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

function appLines({ app }: Plan, { windows, env, dir, server }: SaidWhere): string[] {
  if (app === null) return onThisComputer(server) ? [] : [`${server} is on another computer: no app was looked for there.`]
  const runs = `An app of this copy runs at ${app.url}${app.pid === null ? '' : ` (process ${app.pid})`}.`
  if (app.startedBy !== null) return [`${runs} A program started it for its own use: it stops with that program.`]
  if (!STOPPED_FROM_HERE.test(app.url) || app.pid === null || app.pid <= 1) return [`${runs} After an update, stop it where it was started and start it again.`]
  const again = `${startAgain(dir, windows)}${portAgain(app.url, env)}`
  return [`${runs} ${leadsTo('After an update, start it again', again)}: ${stopLine(app.url, env)}, then ${again}`]
}

const SKILL_LINE: Partial<Record<Plan['skills'][number]['there'], (dir: string) => string>> = {
  current: (dir) => `The skill in ${pathSaid(dir)} is this version's, unchanged: an update would write it again if the skill changed.`,
  changed: (dir) => `The skill in ${pathSaid(dir)} was changed: an update would leave it as it is.`,
}

export function planLines(plan: Plan, where: SaidWhere): string[] {
  const { npm, to, root, cannotWrite, stage } = plan
  const copy = `This copy: ${plan.from}, installed as ${plan.installed} (${HOW[plan.installed]}), in ${pathSaid(root)}`
  // Every other copy has the one command of the check, and no line of npm that the app would run.
  if (npm.prefix === null) return [copy]
  const command =
    npm.cli !== null && npm.args !== null
      ? npmCommand(to, [npm.node, npm.cli, ...npm.args], where.windows)
      : to !== null && npm.cli === null
        ? [`npm was not found beside ${pathSaid(npm.node)}: the exact command cannot be said.`]
        : []
  return [
    copy,
    ...command,
    `An update writes ${pathSaid(root)}: you may ${cannotWrite === null ? 'write there' : `not write ${cannotWrite === root ? 'there' : pathSaid(cannotWrite)}`}.`,
    ...(stage === null ? [] : [`A newer release would first be tried in ${pathSaid(stage)}: a dry run does not make that folder.`]),
    ...plan.skills.flatMap(({ there, dir }) => SKILL_LINE[there]?.(dir) ?? []),
    ...appLines(plan, where),
  ]
}
