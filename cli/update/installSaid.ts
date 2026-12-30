import { NAME } from '../../src/name.mjs'
import { commandName } from '../host/installed'
import { startAgain } from '../host/words'
import { pathSaid } from '../pathSaid'
import { lineToType } from './install'
import type { InstallEnd, InstallStep } from './install'
import { updateWay } from './line'
import type { Plan } from './plan'
import { NPM_REMOVES } from './planSaid'

/** What a person reads of an update that installs: before it begins, at each step, and at its end. */

export const NOTHING_WAS_INSTALLED = 'Nothing was installed.'

/** What an open session of an agent needs after an update: it keeps the tools of the version that it began with. */
export const REFRESH = 'If an agent session is open, refresh its tools. In Claude Code: type /mcp and choose Reconnect. In other agents: start a new session.'

/** What is to be done, as lines of one text: before the question, whoever asks it, and with --yes. For a plan that installs. */
export function beforeSaid({ to, root, npm, skills }: Plan): string {
  const written = skills.filter(({ writes }) => writes).map(({ dir }) => pathSaid(dir))
  return [
    npm.folder === null ? `This installs ${NAME.display} ${to} in ${pathSaid(root)}.` : `This installs ${NAME.display} ${to} in the project ${pathSaid(npm.folder)}. Its package.json and its lock file change.`,
    ...(npm.folder === null ? [] : [NPM_REMOVES]),
    ...(npm.registry === null ? [] : [`npm fetches it from ${new URL(npm.registry).host}, and it is tried in a folder of its own before this copy is touched.`]),
    ...(written.length === 0 ? [] : [`The skill of your agents is written again if it changed: ${written.join(', ')}`]),
  ].join('\n')
}

export const QUESTION = 'Update now? Type y, then Enter. Anything else installs nothing.'

/** The line of each step, for a person who waits. Before the one step that can leave a broken copy stands what repairs it. */
export function stepSaid(step: InstallStep, plan: Plan, windows: boolean): string[] {
  switch (step) {
    case 'waiting':
      return []
    case 'fetching':
      return [`Fetching ${plan.to}. This can take a few minutes.`]
    case 'proving':
      return ['Checking that it runs on this computer.']
    case 'installing': {
      const line = lineToType(plan, windows)
      return ['Installing it.', ...(line === null ? [] : ['If this step is cut off, this line repairs the copy:', `  ${line}`])]
    }
    case 'checking':
      return ['Checking the copy in its place.']
    case 'skill':
      return []
  }
}

/**
 * What is said to a signal that ends an update, by the step that it is in: to the first one, and to each one after it (`again`),
 * which ends nothing by itself.
 */
export const stoppingSaid = (step: InstallStep, again: boolean): string =>
  `${again ? 'Still stopping' : 'Stopping'}: ${step === 'installing' ? 'npm is not done with the copy yet. It has a minute; ended by force now, the copy may be broken.' : 'looking how the copy stands.'}`

/** What leads back to the version that an update replaced: the words and the line to type under them. */
export function wayBack({ installed, from, root }: Pick<Plan, 'installed' | 'from' | 'root'>): { says: string; line: string | null } {
  const { line, folder } = updateWay({ installed, version: from, root })
  return { says: `To go back to ${from}, run${folder === undefined ? '' : ` this in ${pathSaid(folder)}`}:`, line }
}

/** The end of an update. `picturesLost`: the package that draws pictures lay inside the old copy and went with it. */
export function endSaid(end: InstallEnd, plan: Plan, picturesLost: boolean): string {
  if (end.state === 'failed') return [end.says, ...(end.repair === null ? [] : [`  ${end.repair}`])].join('\n')
  const back = wayBack(plan)
  return [
    `${NAME.display} ${end.version} is installed. You had ${plan.from}.`,
    ...end.skills.flatMap(({ dir, wrote, line }) => (wrote ? [`The skill in ${pathSaid(dir)} was written again.`] : line === null ? [] : [line])),
    ...(picturesLost ? ['The package playwright-core, which draws pictures, lay inside the old copy and went with it. docs/running.md says under "Pictures" how to get it.'] : []),
    `To start it: ${startAgain(undefined)}`,
    REFRESH,
    ...(back.line === null ? [] : [`${back.says} ${back.line}`]),
  ].join('\n')
}

/** What is said where a person cannot be asked. */
export const nobodyToAsk = (): string => `Nobody can be asked here: to update without a question, type: ${commandName()} update --yes`
