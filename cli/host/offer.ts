import { builtinHarnesses } from '../../server/agent/harnesses'
import { AGENT_KINDS, hasMcpFile, skillAgentsFound } from '../../src/api/connect'
import type { McpEntry, McpFileAgent, SkillAgent } from '../../src/api/connect'
import { inputEnded } from '../ask'
import { CliError } from '../errors'
import { isHome } from '../io'
import type { Io } from '../io'
import { addMcpEntry, entryLines, mcpEntryThere } from '../mcpFile'
import type { Added, EntryLeft, EntryMissing, EntryOther, Left } from '../mcpFile'
import { skillDir } from '../paths'
import { earlierPlaceSaid, earlierSaid, installedSaid, installSkill, NEW_SESSION, skillDestination } from '../skill'
import { listFiles, LOCAL_FILE, skillThere } from '../skillFiles'
import type { SkillThere } from '../skillFiles'
import { answerTyped } from './answer'
import type { AgentList } from './checks'
import { keepNo, saidNo } from './saidNo'
import { commandOf, offerWords as say } from './words'

/**
 * What `start` offers after its own lines. First the skill, for ONE agent that the server found on this
 * computer: the first in the order of the offer that lacks it and has no kept no. Then the tools, for each
 * found agent that keeps its MCP servers in a file of the home (`MCP_FILES`: Kiro CLI, Codex CLI) and lacks
 * the entry of this app there: one question each. It looks at the folders where those agents keep the skill
 * and at that one file, and writes only after a yes that a person typed at a terminal, or with `--connect`.
 * It looks for no program and starts none, and of Claude Code's configuration it reads and writes nothing:
 * it says the command to run.
 */

export interface OfferAsked {
  io: Io
  /** The agents as the server listed them; null where it did not, or where it does not run on this computer. */
  agents: AgentList | null
  /** `--connect` (true: a yes without the question), `--no-connect` (false: nothing at this run), or neither. */
  connect: boolean | undefined
  /** The notes of this machine that an installation writes beside the skill (LOCAL.md). */
  local: string
  /** The entry of this installation's MCP server, as an agent's own configuration takes it. */
  entry: McpEntry
  /** Prints the lines of `start` itself: called before the first word of a question. */
  sayFirst: () => void
}

/** What `--connect` did for the tools of one agent: the entry was added to its file, the file was left as it is (also where an entry under the app's key runs another command), or the write was refused; with the line that says why nothing was added. */
export interface ToolsDone {
  agent: McpFileAgent
  file: string
  tools: 'added' | 'left' | 'refused'
  said?: string
}

/** What `--connect` did, for `--json`: no agent (with the line that says why, where no home folder is known), or the agent, what was done for the skill, the command that says how its tools are added, and (`mcp`) what was done for the tools of each agent that was written to or left. */
export type Connected = { agent: null; said?: string } | { agent: SkillAgent; name: string; skill: 'installed' | 'updated' | 'there' | 'refused'; dir: string; files?: number; said?: string; tools: string; mcp?: ToolsDone[] }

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

/** The skill half of the offer. `toolsFollow`: the agents of whose tools the other half speaks, so the line of the tools is not said for them here. */
async function offerSkill({ io, connect, local, sayFirst }: OfferAsked, all: readonly Found[], toolsFollow: ReadonlySet<string>): Promise<Offered> {
  const source = skillDir()
  // A no that was kept for an agent leaves that agent out, and is read before the terminal is looked at. `--connect` passes over every kept no.
  const open = connect ? all : all.filter(({ id }) => !saidNo(io.home, { skill: id }))
  // One question a start: for the first of them that lacks the skill. Where none lacks it, `--connect` speaks of the first found one.
  const agent = open.find(({ there }) => lacks(there)) ?? (connect ? all[0] : undefined)
  if (agent === undefined) return connect ? { asked: false, lines: [say.noAgent], connected: { agent: null } } : NOTHING
  const { id, name, dir, there } = agent
  const others = othersSaid(open.filter((other) => other !== agent && lacks(other.there)))
  const update = there.is !== 'missing'
  const tools = commandOf.tools(id)
  const toolsLine = toolsFollow.has(id) ? [] : [say.tools(id)]
  const connected = (skill: Exclude<Connected, { agent: null }>['skill'], more: { files?: number; said?: string } = {}): Connected => ({ agent: id, name, skill, dir, ...more, tools })

  if (!lacks(there)) {
    return there.is === 'current' ? { asked: false, lines: [say.alreadyThere(name, dir)], connected: connected('there') } : { asked: false, lines: [say.notTheSkill(dir)], connected: connected('refused', { said: say.notTheSkill(dir) }) }
  }

  let asked = false
  if (!connect) {
    // A line that a pipe hands is nobody's yes, and a question is asked only where a person reads it.
    if (io.inIsTerminal !== true || io.errIsTerminal !== true) return { asked, lines: [say.noTerminal(name, id, update)] }
    const files = (await listFiles(source)).length + [LOCAL_FILE].length
    sayFirst()
    io.err(['', ...say.question(name, there, dir, files)].join('\n'))
    asked = true
    const answer = await answerTyped()
    if (answer?.trim().toLowerCase() !== 'y') {
      // Only a line that a person typed at the question is a no that is kept: where nobody answered, the next start asks again.
      const kept = answer !== null && keepNo(io.home, { skill: id })
      return { asked, lines: [say.saidNo(id, update, kept), ...toolsLine, ...others] }
    }
  }
  const { lines, did, files } = await install(id, there, source, dir, local, io.home)
  return { asked, lines: [...lines, ...toolsLine, ...others], connected: connected(did, did === 'refused' ? { said: lines[0] } : { files }) }
}

/** A found agent of whose tools something is said at this start, with what the look found: the entry is missing from its file, the file is left as it is, or an entry under the app's key runs another command. */
interface Tools {
  id: McpFileAgent
  name: string
  there: EntryMissing | EntryLeft | EntryOther
}

/**
 * The found agents of whose tools something is said: those that keep their MCP servers in a file of the home,
 * where the look says missing, left or other, and only where somebody can be asked (a terminal, and no kept no for
 * that agent) or `--connect` answers.
 */
async function toolsToSay(all: readonly Found[], { io, connect }: OfferAsked): Promise<Tools[]> {
  const read = io.inIsTerminal === true && io.errIsTerminal === true
  const said: Tools[] = []
  for (const { id, name } of all) {
    if (!hasMcpFile(id) || !(connect || (read && !saidNo(io.home, { tools: id })))) continue
    const there = await mcpEntryThere(id, io.home, io.env)
    if (there.is === 'missing' || there.is === 'left' || there.is === 'other') said.push({ id, name, there })
  }
  return said
}

const leftSaid = (agent: Tools, file: string, why: Left): Pick<ToolsDone, 'tools' | 'said'> => ({ tools: 'left', said: say.toolsLeft(agent.name, agent.id, file, why) })

/**
 * Adds the entry to the agent's file and says what happened. Where the system refuses a write, it says so in a
 * sentence of the app's own, with the command for later, and nothing of the system's error.
 */
async function addTools(agent: Tools, shown: EntryMissing, { io, entry }: OfferAsked): Promise<Pick<ToolsDone, 'tools' | 'said'> & { line: string }> {
  let did: Added | 'refused'
  try {
    did = await addMcpEntry(agent.id, io.home, io.env, entry, shown)
  } catch (error) {
    if (typeof (error as NodeJS.ErrnoException).code !== 'string') throw error
    did = 'refused'
  }
  if (did === 'added') return { tools: 'added', line: say.toolsAdded(agent.name, shown.file) }
  if (typeof did === 'object') return { tools: 'refused', said: say.toolsBusy(shown.file, did.busy), line: say.toolsBusy(shown.file, did.busy) }
  const { tools, said = '' } = did === 'changed' || did === 'refused' ? { tools: 'refused' as const, said: say.toolsNotAdded(shown.file, agent.id, did) } : leftSaid(agent, shown.file, did)
  return { tools, said, line: said }
}

/**
 * The tools half of the offer, under what the skill half said: for each agent of `tools` in turn, the line of
 * a file that is left or of an entry under the app's key that runs another command, or the question and what
 * the answer did. What stands so far is on the screen before a
 * question is asked. A no that a person typed is kept for that agent alone; a question that nobody answered
 * keeps nothing. `--connect` adds without a question.
 */
async function offerTools(asked: OfferAsked, skill: Offered, tools: readonly Tools[]): Promise<Offered> {
  const { io, connect, entry, sayFirst } = asked
  let { asked: questioned } = skill
  let lines = [...skill.lines]
  const done: ToolsDone[] = []
  for (const agent of tools) {
    const { id, name, there } = agent
    if (there.is !== 'missing') {
      // Nothing to ask: the file is left as it is, or the entry under the app's key is not the app's and is never written over.
      const left = there.is === 'left' ? leftSaid(agent, there.file, there.why) : { tools: 'left' as const, said: say.toolsOther(there.file, there.key, id) }
      lines.push(left.said ?? '')
      done.push({ agent: id, file: there.file, ...left })
      continue
    }
    if (!connect) {
      // The input ended at an earlier question (Ctrl+D): nobody can answer, so no further question is put.
      if (inputEnded()) {
        lines.push(say.noMoreAsked)
        break
      }
      // The lines of `start` itself where no question was asked yet, then what was answered to the one before.
      if (!questioned) sayFirst()
      if (lines.length > 0) io.out([...(questioned ? [] : ['']), ...lines].join('\n'))
      lines = []
      io.err(['', ...say.toolsQuestion(name, there.file, entryLines(id, entry), there.seen === null)].join('\n'))
      questioned = true
      const answer = await answerTyped()
      if (answer?.trim().toLowerCase() !== 'y') {
        lines.push(say.toolsSaidNo(id, answer !== null && keepNo(io.home, { tools: id })))
        continue
      }
    }
    const { line, ...did } = await addTools(agent, there, asked)
    lines.push(line)
    done.push({ agent: id, file: there.file, ...did })
  }
  const connected = skill.connected?.agent != null && done.length > 0 ? { ...skill.connected, mcp: done } : skill.connected
  return { asked: questioned, lines, ...(connected ? { connected } : {}) }
}

/**
 * In the place of the offer where no home folder is known: one line, where `--connect` asks for a write or an
 * agent that takes the skill was found. Nothing of the home is looked at, nobody is asked and nothing is written.
 */
function withoutHome({ agents, connect }: OfferAsked): Offered {
  if (connect) return { asked: false, lines: [say.noHome], connected: { agent: null, said: say.noHome } }
  const takers = agents === null ? [] : skillAgentsFound(agents.first, agents.agents.filter((agent) => agent.installed).map((agent) => agent.id))
  return takers.length === 0 ? NOTHING : { asked: false, lines: [say.noHome] }
}

/** The offer of `start`: the skill, then the tools. Nothing with `--no-connect`. */
export async function offer(asked: OfferAsked): Promise<Offered> {
  const { io, agents, connect } = asked
  if (connect === false) return NOTHING
  if (!isHome(io.home)) return withoutHome(asked)
  const all = agents === null ? [] : await found(agents, skillDir(), io)
  const tools = await toolsToSay(all, asked)
  return offerTools(asked, await offerSkill(asked, all, new Set(tools.map(({ id }) => id))), tools)
}

/** What `start --json` says of one agent found: what stands of the skill and of the tools, and what a yes would write and where. */
export interface Looked {
  agent: SkillAgent
  name: string
  /** `files`: how many files a yes would write into `dir`. */
  skill: { is: SkillThere['is']; dir: string; files?: number }
  /** Only for an agent that keeps its MCP servers in a file of this home. `entry`: the lines that a yes would add to `file`. */
  tools?: { is: 'there' } | { is: 'missing'; file: string; entry: string[] } | { is: 'left'; file: string; why: Left } | { is: 'other'; file: string; key: string }
}

/** What the offer finds, for `--json` alone: it looks, asks nothing and writes nothing. Undefined where the server did not say its agents, and where no home folder is known. */
export async function offerLooked({ io, agents, entry }: Pick<OfferAsked, 'io' | 'agents' | 'entry'>): Promise<Looked[] | undefined> {
  if (agents === null || !isHome(io.home)) return undefined
  const source = skillDir()
  const files = (await listFiles(source)).length + [LOCAL_FILE].length
  const looked: Looked[] = []
  for (const { id, name, dir, there } of await found(agents, source, io)) {
    const tools = hasMcpFile(id) ? await mcpEntryThere(id, io.home, io.env) : { is: 'none' as const }
    looked.push({
      agent: id,
      name,
      skill: { is: there.is, dir, ...(lacks(there) ? { files } : {}) },
      ...(tools.is === 'none' ? {} : { tools: tools.is === 'missing' && hasMcpFile(id) ? { is: tools.is, file: tools.file, entry: entryLines(id, entry) } : tools.is === 'left' ? { is: tools.is, file: tools.file, why: tools.why } : tools.is === 'other' ? tools : { is: 'there' as const } }),
    })
  }
  return looked
}
