import { builtinHarnesses } from '../../server/agent/harnesses'
import { AGENT_KINDS, hasMcpFile, MCP_FILES, SKILL_AGENTS, skillAgentsFound } from '../../src/api/connect'
import type { McpEntry, McpFileAgent, SkillAgent } from '../../src/api/connect'
import { CliError } from '../errors'
import { atTerminal, isHome } from '../io'
import type { Io } from '../io'
import { addMcpEntry, entryLines, mcpEntryThere } from '../mcpFile'
import type { Added, EntryLeft, EntryMissing, EntryOther, EntryThere, Left } from '../mcpFile'
import { cliScript, skillDir } from '../paths'
import { earlierPlaceSaid, earlierSaid, installedSaid, installSkill, NEW_SESSION, skillDestination } from '../skill'
import { listFiles, LOCAL_FILE, skillThere } from '../skillFiles'
import type { SkillThere } from '../skillFiles'
import type { AgentList } from './checks'
import { ADD_WITHIN_MS, addToClaude, findClaude } from './claudeAdds'
import type { Looked as Where } from './claudeAdds'
import { listOf, thingSaid } from './list'
import type { Listed, ListedAgent, Part, SkillListed, Thing, ToolsListed } from './list'
import { changeNoes, keepOfClaude, keptOfClaude, saidNo, settingsFile } from './saidNo'
import type { OfClaude, Question } from './saidNo'
import { wizardChoice } from './wizard'
import { commandOf, offerWords as say } from './words'

/**
 * What `start` offers BEFORE it starts or shows the app, for the agents found on this computer that keep
 * skills. At a terminal: a wizard (wizard.ts) with one question for each agent that something can be set up
 * for, which says what a yes writes and where for its skill and its tools (MCP), answered with the arrow keys
 * and Enter. Nothing is written before the last answer. What the answers leave out is kept as a no, and a no
 * that was kept for a thing that an answer picks is taken away; where the person left (Ctrl-C), nothing is
 * written and nothing kept, and `start` starts nothing. A thing with a kept no is not asked about, unless
 * `--ask` is given. The wizard comes only while something can be set up, and never where nobody can answer
 * it: through a pipe, in a CI run, or with an option that chooses. With `--set-up`, without a question: the
 * things that it names. With `--connect`, without a question: the skill for one agent and the entry of the
 * tools for each agent that keeps its MCP servers in a file of the home (`MCP_FILES`: Kiro CLI, Codex CLI).
 * With nobody to ask and no option: one line. It looks at the folders where those agents keep the skill and at
 * that one file. Of Claude Code's configuration it reads and writes nothing: Claude Code's own command adds its
 * tools. Only for the wizard and for `--set-up` is the program of Claude Code looked for, on the PATH of the
 * terminal, and only an answer or an option that picks its tools starts it, once (`addToClaude`). With
 * `--connect`, with nobody to ask and with `--json` alone no program is looked for and none is started.
 */

/** What `--set-up` names: every thing that can be set up, or the things of these agents (`part`: one of the two alone). */
export type SetUpAsked = 'all' | readonly { agent: SkillAgent; part?: Part }[]

export interface OfferAsked {
  io: Io
  /** The agents as the server listed them; null where it did not, or where it does not run on this computer. */
  agents: AgentList | null
  /** `--connect` (true: a yes without the question), `--no-connect` (false: nothing at this run), or neither. */
  connect: boolean | undefined
  /** `--set-up`: these things are set up without a question, at a terminal and without one. */
  setUp?: SetUpAsked
  /** `--ask`: at a terminal this start reads no kept no, so the wizard asks about every thing that can be set up. */
  ask: boolean
  /** `start` as the person typed it, with their folder and the port of the app: the line after a no names it with `--ask`. */
  again: string
  /** The notes of this machine that an installation writes beside the skill (LOCAL.md). */
  local: string
  /** The entry of this installation's MCP server, as an agent's own configuration takes it. */
  entry: McpEntry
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

/** What `--set-up` did for one thing that it named: set up, there already as the agent's own program said (nothing changed), refused by the write or the program, or not offered (with the line that says why). */
export interface SetUpDone {
  agent: string
  part: Part
  did: 'setUp' | 'there' | 'refused' | 'notOffered'
  said?: string
}

export interface Offered {
  /** The wizard was shown. */
  asked: boolean
  /** The person left the wizard (Ctrl-C), or its input ended: nothing was written, and `start` starts and opens nothing. */
  left?: true
  /** The lines to say under the lines of `start` itself. */
  lines: string[]
  connected?: Connected
  /** With `--set-up`: what was done for each thing that it named. */
  setUp?: SetUpDone[]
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

/** A run of a CI system, by the variable that such systems set: nobody sits at its terminal. */
const inCi = (env: NodeJS.ProcessEnv): boolean => !['', '0', 'false'].includes((env.CI ?? '').toLowerCase())

/** Whether a person can be asked by the wizard: they type at a terminal and read both streams at one, and this is no CI run. */
export const canAsk = (io: Io): boolean => atTerminal(io) && io.terminal === true && !inCi(io.env)

/**
 * The found agents of whose tools something is said: those that keep their MCP servers in a file of the home,
 * where the look says missing, left or other, and only with `--connect` or where a person can be asked, with no
 * kept no that holds for that agent. There they are said where the wizard does not come.
 */
async function toolsToSay(all: readonly Found[], { io, connect, ask }: OfferAsked): Promise<Tools[]> {
  const read = canAsk(io)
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

/** A thing that a question offers, as a sentence names it (`said`): the skill of a found agent, the tools of one whose file lacks the entry, or the tools of one whose own program adds them, each with the very look that its line was made from. */
type Numbered = { said: string } & ({ part: 'skill'; agent: Found } | { part: 'tools'; agent: Tools & { there: EntryMissing } } | { part: 'tools'; agent: Found; starts: Starts })

/** Each numbered thing of a list by the thing that the list handed out. */
function numberedOf(list: Listed, seen: readonly Seen[]): Map<Thing, Numbered> {
  const numbered = new Map<Thing, Numbered>()
  for (const thing of list.numbered) {
    for (const agent of seen) {
      if (agent.id !== thing.agent) continue
      const said = thingSaid(agent.name, thing.part)
      if (thing.part === 'skill') numbered.set(thing, { said, part: thing.part, agent })
      else if (hasMcpFile(agent.id) && agent.tools?.is === 'missing') numbered.set(thing, { said, part: thing.part, agent: { id: agent.id, name: agent.name, there: agent.tools } })
      else if (agent.starts !== undefined) numbered.set(thing, { said, part: thing.part, agent, starts: agent.starts })
    }
  }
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
async function addByClaude({ id, name }: Found, { program, where }: Starts, { io }: OfferAsked): Promise<{ lines: string[]; wrote: boolean; there?: true }> {
  io.err(say.claudeStarts(name, ADD_WITHIN_MS))
  const end = await addToClaude({ shown: program, where, env: io.env, script: cliScript() })
  const kept = (end.is !== 'added' && end.is !== 'alreadyThere') || keepOfClaude(io.home, end.is)
  return { lines: [say.claudeEnded(name, id, end, ADD_WITHIN_MS), ...(kept ? [] : [say.claudeNotKept(settingsFile(io.home))])], wrote: end.is === 'added', ...(end.is === 'alreadyThere' ? { there: true as const } : {}) }
}

/** Sets one numbered thing up by the writer of today, which looks again right before its write, or by the agent's own command: the lines to say, whether it was set up, and (`there`) that the agent said it has it already. */
async function setUp(thing: Numbered, asked: OfferAsked): Promise<{ lines: string[]; wrote: boolean; there?: true }> {
  if ('starts' in thing) return addByClaude(thing.agent, thing.starts, asked)
  if (thing.part === 'tools') {
    const { line, tools } = await addTools(thing.agent, thing.agent.there, asked)
    return { lines: [line], wrote: tools === 'added' }
  }
  const { id, name, dir, there } = thing.agent
  const { lines, did } = await install(id, there, skillDir(), dir, asked.local, asked.io.home, name)
  return { lines, wrote: did !== 'refused' }
}

/** The found agents as a list takes them, with the things that its questions offer by the thing that the list handed out. `ask`: no kept no is read. */
async function listedOf({ io }: OfferAsked, all: readonly Found[], ask: boolean): Promise<{ list: Listed; numbered: Map<Thing, Numbered> }> {
  const seen: Seen[] = []
  for (const agent of SKILL_AGENTS.flatMap((id) => all.filter((one) => one.id === id))) seen.push(hasMcpFile(agent.id) ? { ...agent, tools: await mcpEntryThere(agent.id, io.home, io.env) } : { ...agent, ...(await ofClaude(io)) })
  const files = (await listFiles(skillDir())).length + [LOCAL_FILE].length
  const list = listOf(seen.map((agent) => listed(agent, io, files, ask)), cliScript())
  return { list, numbered: numberedOf(list, seen) }
}

/**
 * Sets the chosen things up, each by itself and in the order of the questions: one that is refused stops no
 * other. Ctrl-C while they are written is heard and held until the thing in hand is whole, and then stops the
 * rest: nothing is left half written. The lines to say, the things that were set up, and whether it was stopped.
 */
async function setUpAll(chosen: readonly Numbered[], asked: OfferAsked): Promise<{ lines: string[]; written: Numbered[]; there: Numbered[]; refused: Numbered[]; stopped: boolean }> {
  const lines: string[] = []
  const written: Numbered[] = []
  const there: Numbered[] = []
  const refused: Numbered[] = []
  let stopped = false
  const stop = (): void => {
    stopped = true
  }
  process.on('SIGINT', stop)
  try {
    for (const thing of chosen) {
      if (stopped) break
      const done = await setUp(thing, asked)
      lines.push(...done.lines)
      ;(done.wrote ? written : done.there ? there : refused).push(thing)
    }
  } finally {
    process.off('SIGINT', stop)
  }
  if (written.length > 0) lines.push(say.newSession([...new Set(written.map(({ agent }) => agent.name))], written.length))
  return { lines, written, there, refused, stopped }
}

/**
 * The wizard at a terminal, and what its answers do. Nothing where no thing can be set up: no wizard is shown
 * then. The agents stand in one fixed order (`SKILL_AGENTS`). The questions go to standard error, as a question
 * does; what the answers did is said on standard output. Where the person left, nothing is written, started
 * or kept. Each chosen thing is set up by itself: one that is refused stops no other and keeps no no. After
 * them one write keeps the noes of what the answers left out and takes away the no that was kept for a thing
 * that they picked.
 */
async function fromList(asked: OfferAsked, all: readonly Found[]): Promise<Offered | undefined> {
  const { io, again } = asked
  const { list, numbered } = await listedOf(asked, all, asked.ask)
  if (numbered.size === 0) return undefined
  const things = (of: readonly Thing[]): Numbered[] => of.flatMap((thing) => numbered.get(thing) ?? [])
  const choice = await wizardChoice(list)
  if (choice === null) return { asked: true, left: true, lines: [say.left] }
  if (choice.is !== 'setUp') return { asked: true, lines: [say.nothingSetUp(things(list.numbered), keepNoes(io.home, things(list.numbered)), again)] }
  const { lines, stopped } = await setUpAll(things(choice.chosen), asked)
  if (stopped) return { asked: true, left: true, lines: [...lines, say.stopped] }
  const left = things(choice.leftOut)
  const kept = keepNoes(io.home, left, things(choice.chosen))
  if (left.length > 0) lines.push(say.leftOut(left, kept, again))
  return { asked: true, lines }
}

/**
 * What `--set-up` does, with nobody asked: the things that it names are set up as an answer of the wizard sets
 * them up, whatever no was kept for them, and that no is taken away. A thing that it names and that cannot be
 * set up gets one line that says why, and so does an agent that was not found. Nothing is kept for what it
 * leaves out: nobody said no to it.
 */
async function fromNamed(asked: OfferAsked, all: readonly Found[], wanted: SetUpAsked): Promise<Offered> {
  const { list, numbered } = await listedOf(asked, all, true)
  const offered = [...numbered.entries()]
  const lines: string[] = []
  const done: SetUpDone[] = []
  const chosen: Numbered[] = []
  if (wanted === 'all') chosen.push(...numbered.values())
  else {
    for (const { agent, part } of wanted) {
      if (!all.some(({ id }) => id === agent)) {
        const said = say.notFound(named(agent))
        lines.push(said)
        done.push(...(part === undefined ? PARTS : [part]).map((one) => ({ agent, part: one, did: 'notOffered' as const, said })))
        continue
      }
      for (const one of part === undefined ? PARTS : [part]) {
        const thing = offered.find(([{ agent: id, part: its }]) => id === agent && its === one)?.[1]
        if (thing !== undefined) {
          if (!chosen.includes(thing)) chosen.push(thing)
          continue
        }
        const not = list.notOffered.find(({ thing: { agent: id, part: its } }) => id === agent && its === one)
        const said = say.notOffered(thingSaid(not?.name ?? named(agent), one), not?.why ?? 'it cannot be set up')
        lines.push(said)
        done.push({ agent, part: one, did: 'notOffered', said })
      }
    }
  }
  if (wanted === 'all' && chosen.length === 0) lines.push(say.nothingToSetUp)
  const set = await setUpAll(chosen, asked)
  keepNoes(asked.io.home, [], set.written)
  const partOf = (thing: Numbered): { agent: string; part: Part } => ({ agent: thing.agent.id, part: thing.part })
  done.push(...set.written.map((thing) => ({ ...partOf(thing), did: 'setUp' as const })), ...set.there.map((thing) => ({ ...partOf(thing), did: 'there' as const })), ...set.refused.map((thing) => ({ ...partOf(thing), did: 'refused' as const })))
  return { asked: false, lines: [...lines, ...set.lines], setUp: done }
}

const PARTS: readonly Part[] = ['skill', 'tools']

/**
 * In the place of the offer where no home folder is known: one line, where `--connect` asks for a write or an
 * agent that takes the skill was found. Nothing of the home is looked at, nobody is asked and nothing is written.
 */
function withoutHome({ agents, connect }: OfferAsked): Offered {
  if (connect) return { asked: false, lines: [say.noHome], connected: { agent: null, said: say.noHome } }
  const takers = agents === null ? [] : skillAgentsFound(agents.first, agents.agents.filter((agent) => agent.installed).map((agent) => agent.id))
  return takers.length === 0 ? NOTHING : { asked: false, lines: [say.noHome] }
}

/** The offer of `start`: the wizard where a person can be asked; with `--set-up` the things that it names; else, and where the wizard has nothing to set up, the skill, then the tools. Nothing with `--no-connect`. */
export async function offer(asked: OfferAsked): Promise<Offered> {
  const { io, agents, connect } = asked
  if (connect === false) return NOTHING
  if (!isHome(io.home)) return withoutHome(asked)
  const all = agents === null ? [] : await found(agents, skillDir(), io)
  if (asked.setUp !== undefined) return fromNamed(asked, all, asked.setUp)
  const read = !connect && canAsk(io)
  const fromIt = read ? await fromList(asked, all) : undefined
  if (fromIt !== undefined) return fromIt
  const tools = await toolsToSay(all, asked)
  // Where a person can be asked and no wizard comes, nothing is said of a skill: only the line of a file of tools that is left.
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
