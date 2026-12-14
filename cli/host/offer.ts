import { builtinHarnesses } from '../../server/agent/harnesses'
import { AGENT_KINDS, hasMcpFile, MCP_FILES, SKILL_AGENTS, skillAgentsFound } from '../../src/api/connect'
import type { McpEntry, McpFileAgent, SkillAgent } from '../../src/api/connect'
import { CliError } from '../errors'
import { isHome } from '../io'
import type { Io } from '../io'
import { addMcpEntry, entryLines, mcpEntryThere } from '../mcpFile'
import type { Added, EntryLeft, EntryMissing, EntryOther, EntryThere, Left } from '../mcpFile'
import { cliScript, skillDir } from '../paths'
import { earlierPlaceSaid, earlierSaid, installedSaid, installSkill, NEW_SESSION, skillDestination } from '../skill'
import { listFiles, LOCAL_FILE, skillThere } from '../skillFiles'
import type { SkillThere } from '../skillFiles'
import { answerTyped, typedBefore } from './answer'
import type { AgentList } from './checks'
import { choiceOf } from './choice'
import { ADD_WITHIN_MS, addToClaude, findClaude } from './claudeAdds'
import type { Looked as Where } from './claudeAdds'
import { listOf, NOT_CHOSEN, numberSaid } from './list'
import type { Listed, ListedAgent, SkillListed, Thing, ToolsListed } from './list'
import { changeNoes, keepOfClaude, keptOfClaude, saidNo, settingsFile } from './saidNo'
import type { OfClaude, Question } from './saidNo'
import { commandOf, offerWords as say } from './words'

/**
 * What `start` offers after its own lines, for the agents that the server found on this computer and that keep
 * skills. At a terminal: one list of them, each with its skill and its tools (MCP), what stands of each and
 * what a yes writes and where; then ONE typed line sets up every numbered thing, or those whose numbers it
 * names. What a line leaves out is kept as a no, and a no that was kept for a thing that the line picks is
 * taken away; where nobody answered, nothing is written and nothing kept. A thing with a kept no has no number,
 * unless `--ask` is given. The list comes only while a thing has a number. With `--connect`, without a question: the skill for one
 * agent and the entry of the tools for each agent that keeps its MCP servers in a file of the home
 * (`MCP_FILES`: Kiro CLI, Codex CLI). Through a pipe: one line. It looks at the folders where those agents
 * keep the skill and at that one file. Of Claude Code's configuration it reads and writes nothing: Claude
 * Code's own command adds its tools. Only for the list is the program of Claude Code looked for, on the PATH of
 * the terminal, and only a line typed at the list that picks its number starts it, once (`addToClaude`); else
 * the command is said, to copy. With `--connect`, through a pipe and with `--json` no program is looked for
 * and none is started.
 */

export interface OfferAsked {
  io: Io
  /** The agents as the server listed them; null where it did not, or where it does not run on this computer. */
  agents: AgentList | null
  /** `--connect` (true: a yes without the question), `--no-connect` (false: nothing at this run), or neither. */
  connect: boolean | undefined
  /** `--ask`: at a terminal this start reads no kept no, so the list numbers every thing that can be set up. */
  ask: boolean
  /** `start` as the person typed it, with their folder and the port of the app: the line after a no names it with `--ask`. */
  again: string
  /** The notes of this machine that an installation writes beside the skill (LOCAL.md). */
  local: string
  /** The entry of this installation's MCP server, as an agent's own configuration takes it. */
  entry: McpEntry
  /** Prints the lines of `start` itself: called before the first word of the list. */
  sayFirst: () => void
  /** The address of the app, where no browser was opened: named again above the question of the list. */
  address?: string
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
  /** The list was shown, so the lines of `start` itself are on the screen already. */
  asked: boolean
  /** The lines to say under them. */
  lines: string[]
  connected?: Connected
}

const NOTHING: Offered = { asked: false, lines: [] }

/** Whether a person reads both streams and types at the keyboard: only there is anything asked, since a line that a pipe hands is nobody's yes. */
const atTerminal = (io: Io): boolean => io.inIsTerminal === true && io.errIsTerminal === true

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
 * where the folder is still as it was looked at. Says what was written (for the agent `as` the list names it,
 * under a list), or the one sentence of why nothing was.
 * Where the system refuses a write (a folder that cannot be written, a full disk), it says so in a sentence of
 * the app's own, with the command for later, and nothing of the system's error: `start` then ends as its report says.
 */
async function install(agent: SkillAgent, looked: SkillThere, source: string, dir: string, local: string, home: string, as?: string): Promise<{ lines: string[]; did: 'installed' | 'updated' | 'refused'; files?: number }> {
  if (JSON.stringify(await skillThere(source, dir)) !== JSON.stringify(looked)) return { lines: [say.notTheSkill(dir)], did: 'refused' }
  try {
    const installed = await installSkill(source, dir, looked.is !== 'missing', local)
    const earlier = [earlierSaid(installed), await earlierPlaceSaid(agent, home)].filter((line) => line !== undefined)
    return { lines: [installedSaid(installed, agent, as), ...earlier], did: installed.replaced ? 'updated' : 'installed', files: installed.files.length }
  } catch (error) {
    if (error instanceof CliError) return { lines: [error.message.replace(/\s*\n\s*/g, ' ')], did: 'refused' }
    if (typeof (error as NodeJS.ErrnoException).code !== 'string') throw error
    // Something of the skill may stand there by now: the command for later then writes over it.
    const part = (await skillThere(source, dir)).is !== 'missing'
    return { lines: [say.notWritten(dir, agent, part)], did: 'refused' }
  }
}

/** The skill half of what `--connect` does, and the one line through a pipe. `toolsFollow`: the agents of whose tools the other half speaks, so the line of the tools is not said for them here. */
async function offerSkill({ io, connect, local }: OfferAsked, all: readonly Found[], toolsFollow: ReadonlySet<string>): Promise<Offered> {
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

  // With nobody to ask: what is missing and the two commands.
  if (!connect) return { asked: false, lines: [say.noTerminal(name, id, update)] }
  const { lines, did, files } = await install(id, there, source, dir, local, io.home)
  return { asked: false, lines: [...lines, ...(did === 'refused' ? [] : [NEW_SESSION]), ...toolsLine, ...others], connected: connected(did, did === 'refused' ? { said: lines[0] } : { files }) }
}

/** Whether a no that was kept for a thing holds at this start: with `--ask` none does. Every line that reads a kept no for a terminal asks here. */
const noHolds = (home: string, ask: boolean, question: Question): boolean => !ask && saidNo(home, question)

/** A found agent of whose tools something is said at this start, with what the look found: the entry is missing from its file, the file is left as it is, or an entry under the app's key runs another command. */
interface Tools {
  id: McpFileAgent
  name: string
  there: EntryMissing | EntryLeft | EntryOther
}

/**
 * The found agents of whose tools something is said: those that keep their MCP servers in a file of the home,
 * where the look says missing, left or other, and only with `--connect` or at a terminal with no kept no that
 * holds for that agent. At a terminal they are said where the list does not come.
 */
async function toolsToSay(all: readonly Found[], { io, connect, ask }: OfferAsked): Promise<Tools[]> {
  const read = atTerminal(io)
  const said: Tools[] = []
  for (const { id, name } of all) {
    if (!hasMcpFile(id) || !(connect || (read && !noHolds(io.home, ask, { tools: id })))) continue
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
async function addTools(agent: Tools, shown: EntryMissing, { io, entry, connect }: OfferAsked): Promise<Pick<ToolsDone, 'tools' | 'said'> & { line: string }> {
  let did: Added | 'refused'
  try {
    did = await addMcpEntry(agent.id, io.home, io.env, entry, shown)
  } catch (error) {
    if (typeof (error as NodeJS.ErrnoException).code !== 'string') throw error
    did = 'refused'
  }
  if (did === 'added') return { tools: 'added', line: connect ? say.toolsAdded(agent.name, shown.file) : say.entryAdded(shown.file) }
  if (typeof did === 'object') return { tools: 'refused', said: say.toolsBusy(shown.file, did.busy), line: say.toolsBusy(shown.file, did.busy) }
  const { tools, said = '' } = did === 'changed' || did === 'refused' ? { tools: 'refused' as const, said: say.toolsNotAdded(shown.file, agent.id, did) } : leftSaid(agent, shown.file, did)
  return { tools, said, line: said }
}

/**
 * The tools half where no list is shown, under what the skill half said: for each agent of `tools` in turn,
 * the line of a file that is left or of an entry under the app's key that runs another command; and with
 * `--connect` the entry is added where it is missing. Without `--connect` an entry is added from the list alone.
 */
async function offerTools(asked: OfferAsked, skill: Offered, tools: readonly Tools[]): Promise<Offered> {
  const lines = [...skill.lines]
  const done: ToolsDone[] = []
  for (const agent of tools) {
    const { id, there } = agent
    if (there.is !== 'missing') {
      // The file is left as it is, or the entry under the app's key is not the app's and is never written over.
      const left = there.is === 'left' ? leftSaid(agent, there.file, there.why) : { tools: 'left' as const, said: say.toolsOther(there.file, there.key, id) }
      lines.push(left.said ?? '')
      done.push({ agent: id, file: there.file, ...left })
      continue
    }
    if (!asked.connect) continue
    const { line, ...did } = await addTools(agent, there, asked)
    lines.push(line)
    done.push({ agent: id, file: there.file, ...did })
  }
  const connected = skill.connected?.agent != null && done.length > 0 ? { ...skill.connected, mcp: done } : skill.connected
  return { asked: false, lines, ...(connected ? { connected } : {}) }
}

/** The program that a yes starts, as the look found it, with what the look was handed: the start looks again with that very value. */
interface Starts {
  program: string
  where: Where
}

/**
 * A found agent with what stands of its tools: where it keeps its MCP servers in a file of the home, what
 * stands of the entry there (`tools`); else (Claude Code, whose own command adds them) what an earlier start
 * kept of that command (`kept`), or the program that a yes starts, where one is found (`starts`).
 */
interface Seen extends Found {
  tools?: EntryThere
  kept?: OfClaude
  starts?: Starts
}

/**
 * What the list knows of the tools of Claude Code. Of Claude Code's settings nothing is read: what an earlier
 * start kept of its command, else one look for its program in the folders of the PATH of this terminal and in
 * no other folder. The server says which agents are installed; this look speaks only for the program that a
 * yes starts.
 */
async function ofClaude({ home, env, cwd }: Io): Promise<Pick<Seen, 'kept' | 'starts'>> {
  const kept = keptOfClaude(home)
  if (kept !== undefined) return { kept }
  const where: Where = { path: env.PATH ?? '', usual: [], start: cwd, home, windows: process.platform === 'win32' }
  const program = await findClaude(where)
  return program === null ? {} : { starts: { program, where } }
}

/** What stands of an agent's tools, as the list takes it. */
function toolsListed({ id, tools, kept, starts }: Seen, { home, env }: Io, ask: boolean): ToolsListed {
  if (kept !== undefined) return { is: kept === 'added' ? 'there' : 'itsOwn' }
  if (starts !== undefined) return { is: 'unknown', program: starts.program, saidNo: noHolds(home, ask, { tools: id }) }
  if (tools === undefined || !hasMcpFile(id)) return { is: 'unknown' }
  switch (tools.is) {
    case 'there':
    case 'other':
      return { is: tools.is }
    case 'left':
      return { is: tools.why === 'readOnly' ? 'readOnly' : 'untold' }
    case 'missing':
      return { is: 'missing', file: tools.file, ...(tools.seen === null ? { made: tools.folder === undefined ? {} : { folder: tools.folder } } : {}), saidNo: noHolds(home, ask, { tools: id }) }
    case 'none': {
      // The list is made only where a home is known: the agent's folder is moved, or is not there.
      const { moved } = MCP_FILES[id]
      return (env[moved] ?? '') === '' ? { is: 'noFolder' } : { is: 'moved', by: moved }
    }
  }
}

/** A found agent as the list takes it, from the looks of today. `files`: how many files an installation writes. */
function listed(agent: Seen, io: Io, files: number, ask: boolean): ListedAgent {
  const { id, name, dir: folder, there } = agent
  const no = { files, saidNo: noHolds(io.home, ask, { skill: id }) }
  const skill: SkillListed = there.is === 'earlier' ? { is: there.is, copy: there.copy, folder, ...no } : there.is === 'missing' || there.is === 'changed' ? { is: there.is, folder, ...no } : { is: there.is }
  return { id, name, skill, tools: toolsListed(agent, io, ask) }
}

/** A thing of the list that has a number: the skill of a found agent, the tools of one whose file lacks the entry, or the tools of one whose own program adds them, each with the very look that its line was made from. */
type Numbered = { number: string } & ({ part: 'skill'; agent: Found } | { part: 'tools'; agent: Tools & { there: EntryMissing } } | { part: 'tools'; agent: Found; starts: Starts })

/** Each numbered thing of a list by the thing that the list handed out. */
function numberedOf(list: Listed, seen: readonly Seen[]): Map<Thing, Numbered> {
  const numbered = new Map<Thing, Numbered>()
  list.numbered.forEach((thing, place) => {
    const number = numberSaid(place)
    for (const agent of seen) {
      if (agent.id !== thing.agent) continue
      if (thing.part === 'skill') numbered.set(thing, { number, part: thing.part, agent })
      else if (hasMcpFile(agent.id) && agent.tools?.is === 'missing') numbered.set(thing, { number, part: thing.part, agent: { id: agent.id, name: agent.name, there: agent.tools } })
      else if (agent.starts !== undefined) numbered.set(thing, { number, part: thing.part, agent, starts: agent.starts })
    }
  })
  return numbered
}

/** A numbered thing as a no to it is kept: the one place that makes it. */
const questionOf = (thing: Numbered): Question => (thing.part === 'skill' ? { skill: thing.agent.id } : { tools: thing.agent.id })

/** Keeps a no to each of these things and takes the no to each thing that was picked away, by one write of the file, and says whether the noes are kept. */
function keepNoes(home: string, things: readonly Numbered[], picked: readonly Numbered[] = []): boolean {
  return changeNoes(home, things.map(questionOf), picked.map(questionOf))
}

/**
 * Starts the command of Claude Code that adds its tools, once, and says in one line how it ended. The wait is
 * said first, where the question stood. Nothing that the program says is shown or kept. That it added them, or
 * that it has a server of that name already, is kept the moment it ended, so that it stands where the start is
 * ended before the other things are done; after every other end nothing is kept, and the number comes again.
 * Where it could not be kept, one more line says so and names the file.
 */
async function addByClaude({ id, name }: Found, { program, where }: Starts, { io }: OfferAsked): Promise<{ lines: string[]; wrote: boolean }> {
  io.err(say.claudeStarts(name, ADD_WITHIN_MS))
  const end = await addToClaude({ shown: program, where, env: io.env, script: cliScript() })
  const kept = (end.is !== 'added' && end.is !== 'alreadyThere') || keepOfClaude(io.home, end.is)
  return { lines: [say.claudeEnded(name, id, end, ADD_WITHIN_MS), ...(kept ? [] : [say.claudeNotKept(settingsFile(io.home))])], wrote: end.is === 'added' }
}

/** Sets one numbered thing up by the writer of today, which looks again right before its write, or by the agent's own command: the lines to say, and whether it was set up. */
async function setUp(thing: Numbered, asked: OfferAsked): Promise<{ lines: string[]; wrote: boolean }> {
  if ('starts' in thing) return addByClaude(thing.agent, thing.starts, asked)
  if (thing.part === 'tools') {
    const { line, tools } = await addTools(thing.agent, thing.agent.there, asked)
    return { lines: [line], wrote: tools === 'added' }
  }
  const { id, name, dir, there } = thing.agent
  const { lines, did } = await install(id, there, skillDir(), dir, asked.local, asked.io.home, name)
  return { lines, wrote: did !== 'refused' }
}

/**
 * The list at a terminal, and what the one typed line under it does. Nothing where no thing has a number: the
 * list is not shown then. The agents stand in one fixed order (`SKILL_AGENTS`). The things and the question go
 * to standard error, as a question does; what the line did is said on standard output. What was typed before
 * the list stood, and a line that came sooner than a person answers, are not read: one line says so. A line
 * that is no answer, and no line at all, write nothing, start nothing and keep nothing. Each chosen thing is
 * set up by itself, in the order of the numbers: one that is refused stops no other and keeps no no. After them one
 * write keeps the noes of what the line left out and takes away the no that was kept for a thing that it picked.
 */
async function fromList(asked: OfferAsked, all: readonly Found[]): Promise<Offered | undefined> {
  const { io, sayFirst, address, again } = asked
  const seen: Seen[] = []
  for (const agent of SKILL_AGENTS.flatMap((id) => all.filter((one) => one.id === id))) seen.push(hasMcpFile(agent.id) ? { ...agent, tools: await mcpEntryThere(agent.id, io.home, io.env) } : { ...agent, ...(await ofClaude(io)) })
  const files = (await listFiles(skillDir())).length + [LOCAL_FILE].length
  const list = listOf(seen.map((agent) => listed(agent, io, files, asked.ask)), cliScript())
  const numbered = numberedOf(list, seen)
  if (numbered.size === 0) return undefined
  const things = (of: readonly Thing[]): Numbered[] => of.flatMap((thing) => numbered.get(thing) ?? [])
  // The lines of start come first: a start that is not in the foreground of its terminal stops at the next line,
  // and has then said its address. What was typed before the list is read away before the list is shown, so that
  // a line above the question can say so.
  sayFirst()
  const notRead = (await typedBefore()) ? [say.typedBefore] : []
  io.err(['', ...list.things, '', ...(address === undefined ? [] : [say.address(address)]), ...notRead, ...list.question].join('\n'))
  const answer = await answerTyped(undefined, () => io.err(say.tooSoon))
  if (answer === null) return { asked: true, lines: [say.nobody] }
  const choice = choiceOf(answer, list.numbered)
  if (choice.is === 'nothing') return { asked: true, lines: [NOT_CHOSEN] }
  if (choice.is === 'no') return { asked: true, lines: [say.nothingSetUp(things(list.numbered), keepNoes(io.home, things(list.numbered)), again)] }
  const lines: string[] = []
  const written: Numbered[] = []
  for (const thing of things(choice.chosen)) {
    const done = await setUp(thing, asked)
    lines.push(...done.lines)
    if (done.wrote) written.push(thing)
  }
  if (written.length > 0) lines.push(say.newSession([...new Set(written.map(({ agent }) => agent.name))], written.length))
  const left = things(choice.leftOut)
  const kept = keepNoes(io.home, left, things(choice.chosen))
  if (left.length > 0) lines.push(say.leftOut(left, kept, again))
  return { asked: true, lines }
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

/** The offer of `start`: the list at a terminal; else, and where the list has nothing to set up, the skill, then the tools. Nothing with `--no-connect`. */
export async function offer(asked: OfferAsked): Promise<Offered> {
  const { io, agents, connect } = asked
  if (connect === false) return NOTHING
  if (!isHome(io.home)) return withoutHome(asked)
  const all = agents === null ? [] : await found(agents, skillDir(), io)
  const read = !connect && atTerminal(io)
  const fromIt = read ? await fromList(asked, all) : undefined
  if (fromIt !== undefined) return fromIt
  const tools = await toolsToSay(all, asked)
  // At a terminal with no list nothing is said of a skill: only the line of a file of tools that is left.
  return offerTools(asked, read ? NOTHING : await offerSkill(asked, all, new Set(tools.map(({ id }) => id))), tools)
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
