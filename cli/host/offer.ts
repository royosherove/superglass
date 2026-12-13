import { builtinHarnesses } from '../../server/agent/harnesses'
import { AGENT_KINDS, skillAgentsFound } from '../../src/api/connect'
import type { SkillAgent } from '../../src/api/connect'
import { typedLine } from '../ask'
import { CliError } from '../errors'
import type { Io } from '../io'
import { skillDir } from '../paths'
import { earlierPlaceSaid, earlierSaid, installedSaid, installSkill, NEW_SESSION, skillDestination } from '../skill'
import { listFiles, LOCAL_FILE, skillThere } from '../skillFiles'
import type { SkillThere } from '../skillFiles'
import type { AgentList } from './checks'
import { keepNo, saidNo } from './saidNo'
import { commandOf, offerWords as say } from './words'

/**
 * What `start` offers after its own lines: the skill, for ONE agent that the server found on this computer,
 * the first in the order of the offer that lacks it. It looks at the folders where those agents keep the skill,
 * and writes into one only after a yes that a person typed at a terminal, or with `--connect`. It looks for no
 * program and starts none.
 */

export interface OfferAsked {
  io: Io
  /** The agents as the server listed them; null where it did not, or where it does not run on this computer. */
  agents: AgentList | null
  /** `--connect` (true: a yes without the question), `--no-connect` (false: nothing at this run), or neither. */
  connect: boolean | undefined
  /** The notes of this machine that an installation writes beside the skill (LOCAL.md). */
  local: string
  /** Prints the lines of `start` itself: called before the first word of a question. */
  sayFirst: () => void
}

/** What `--connect` did, for `--json`: the agent, what was done for the skill, and the command that says how its tools are added. */
export type Connected = { agent: null } | { agent: SkillAgent; name: string; skill: 'installed' | 'updated' | 'there' | 'refused'; dir: string; files?: number; said?: string; tools: string }

export interface Offered {
  /** A question was asked, so the lines of `start` itself are on the screen already. */
  asked: boolean
  /** The lines to say under them. */
  lines: string[]
  connected?: Connected
}

const NOTHING: Offered = { asked: false, lines: [] }

/** Whether an installation would write there: the skill is missing or is not the one of this version. */
const lacks = (there: SkillThere): boolean => there.is === 'missing' || there.is === 'changed' || there.is === 'earlier'

/**
 * The name of each agent that takes the skill, as the app's own list of agents has it. Of a server's answer
 * only the ids are taken, and only those of that list: no text of the answer is said.
 */
const NAMES: ReadonlyMap<string, string> = new Map(builtinHarnesses().map(({ id, name }) => [id, name]))
const named = (id: SkillAgent): string => NAMES.get(id) ?? AGENT_KINDS[id].name

/** An agent that the server found, by the app's own name for it, with the folder where it keeps the skill and what stands of the skill there. */
interface Found {
  id: SkillAgent
  name: string
  dir: string
  there: SkillThere
}

/** The agents that the server found installed and that keep skills, in the order of the offer: the one that the chat starts with, then Claude Code, Codex CLI, Kiro CLI. */
async function found(agents: AgentList, source: string, io: Io): Promise<Found[]> {
  const installed = agents.agents.filter((agent) => agent.installed).map((agent) => agent.id)
  const all: Found[] = []
  for (const id of skillAgentsFound(agents.first, installed)) {
    const { dir } = skillDestination(id, io.home, io.cwd)
    all.push({ id, name: named(id), dir, there: await skillThere(source, dir) })
  }
  return all
}

/** The line of the other agents that were found and do not have the skill of this version; none where every other has it. */
function othersSaid(others: readonly Found[]): string[] {
  return others.length === 0 ? [] : [say.others(others.map(({ id, name, there }) => ({ id, name, update: there.is !== 'missing' })))]
}

/**
 * Does what `skill install --target <agent>` does, with what `--force` gives where the skill is there: only
 * where the folder is still as it was looked at. Says what was written, or the one sentence of why nothing was.
 * Where the system refuses a write (a folder that cannot be written, a full disk), it says so in a sentence of
 * the app's own, with the command for later, and nothing of the system's error: `start` then ends as its report says.
 */
async function install(agent: SkillAgent, looked: SkillThere, source: string, dir: string, local: string, home: string): Promise<{ lines: string[]; did: 'installed' | 'updated' | 'refused'; files?: number }> {
  if (JSON.stringify(await skillThere(source, dir)) !== JSON.stringify(looked)) return { lines: [say.notTheSkill(dir)], did: 'refused' }
  try {
    const installed = await installSkill(source, dir, looked.is !== 'missing', local)
    const earlier = [earlierSaid(installed), await earlierPlaceSaid(agent, home)].filter((line) => line !== undefined)
    return { lines: [installedSaid(installed, agent), ...earlier, NEW_SESSION], did: installed.replaced ? 'updated' : 'installed', files: installed.files.length }
  } catch (error) {
    if (error instanceof CliError) return { lines: [error.message.replace(/\s*\n\s*/g, ' ')], did: 'refused' }
    if (typeof (error as NodeJS.ErrnoException).code !== 'string') throw error
    // Something of the skill may stand there by now: the command for later then writes over it.
    const part = (await skillThere(source, dir)).is !== 'missing'
    return { lines: [say.notWritten(dir, agent, part)], did: 'refused' }
  }
}

export async function offerSkill({ io, agents, connect, local, sayFirst }: OfferAsked): Promise<Offered> {
  if (connect === false) return NOTHING
  const source = skillDir()
  const all = agents === null ? [] : await found(agents, source, io)
  // One question a start: for the first found agent that lacks the skill. Where none lacks it, `--connect` speaks of the first found one.
  const agent = all.find(({ there }) => lacks(there)) ?? (connect ? all[0] : undefined)
  if (agent === undefined) return connect ? { asked: false, lines: [say.noAgent], connected: { agent: null } } : NOTHING
  const { id, name, dir, there } = agent
  const others = othersSaid(all.filter((other) => other !== agent && lacks(other.there)))
  const update = there.is !== 'missing'
  const tools = commandOf.tools(id)
  const connected = (skill: Exclude<Connected, { agent: null }>['skill'], more: { files?: number; said?: string } = {}): Connected => ({ agent: id, name, skill, dir, ...more, tools })

  if (!lacks(there)) {
    return there.is === 'current' ? { asked: false, lines: [say.alreadyThere(name, dir)], connected: connected('there') } : { asked: false, lines: [say.notTheSkill(dir)], connected: connected('refused', { said: say.notTheSkill(dir) }) }
  }

  let asked = false
  if (!connect) {
    if (saidNo(io.home, 'skill')) return NOTHING
    // A line that a pipe hands is nobody's yes, and a question is asked only where a person reads it.
    if (io.inIsTerminal !== true || io.errIsTerminal !== true) return { asked, lines: [say.noTerminal(name, id, update)] }
    const files = (await listFiles(source)).length + [LOCAL_FILE].length
    sayFirst()
    io.err(['', ...say.question(name, there, dir, files)].join('\n'))
    asked = true
    if ((await typedLine()).trim().toLowerCase() !== 'y') {
      const kept = keepNo(io.home, 'skill')
      return { asked, lines: [say.saidNo(id, update, kept), say.tools(id), ...others] }
    }
  }
  const { lines, did, files } = await install(id, there, source, dir, local, io.home)
  return { asked, lines: [...lines, say.tools(id), ...others], connected: connected(did, did === 'refused' ? { said: lines[0] } : { files }) }
}
