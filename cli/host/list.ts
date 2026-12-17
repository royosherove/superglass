import { commandLine, entryForms, mcpEntry } from '../../src/api/connect'
import type { MCP_FILES, McpFileAgent } from '../../src/api/connect'
import { NAME, TECH } from '../../src/name.mjs'
import { plural } from '../format'
import { isPath } from '../pathSaid'

/**
 * The agents found on a computer, as the questions of `start`: one question for each agent that something can
 * be set up for, which says in plain words what a yes does for its skill and for its tools (MCP), with the
 * whole path or command. Plain values in, words out: nothing here reads a file, looks for a program or asks
 * anything, so the same values give the same words on every system. The wizard (wizard.ts) shows them.
 */

/** The most letters of an agent's name. */
const NAME_MOST = 40

/** Said in the place of a name that is longer, or is no line of plain letters. */
const NO_NAME = 'an agent whose name cannot be shown'

export type Part = 'skill' | 'tools'

/** One thing that a yes can set up: the skill or the tools of one agent, by the agent's id. */
export interface Thing {
  agent: string
  part: Part
}

/** A thing that a yes can set up. `saidNo`: a no to it was kept at an earlier start, so it has no number. */
interface Offered {
  saidNo?: boolean
}

/**
 * What stands of an agent's skill: `current`, this version; `missing`; `changed`, another version in `folder`;
 * `earlier`, another version under an earlier name in the folder `copy`, which a yes renames to `folder`;
 * `other`, something that is not the skill stands in its place. `files`: how many files a yes writes.
 */
export type SkillListed =
  | { is: 'current' | 'other' }
  | ({ is: 'missing' | 'changed'; folder: string; files: number } & Offered)
  | ({ is: 'earlier'; copy: string; folder: string; files: number } & Offered)

/**
 * What stands of an agent's tools: `there`, the entry is in the agent's file; `missing`, with the `file` that a
 * yes adds it to, or makes (`made`, with the `folder` of the file where that is made too); `unknown`, nothing
 * of the agent's settings is read, and a yes starts its `program` where one was found; `itsOwn`, the agent said
 * that it has a server of the app's name already, and what that runs is not known; `readOnly`, `untold` and
 * `other`, a file that is left as it is; `moved`, the variable that moves the agent's folder is set; `noFolder`,
 * the agent has no folder in the home.
 */
export type ToolsListed =
  | { is: 'there' | 'itsOwn' | 'readOnly' | 'untold' | 'other' | 'noFolder' }
  | ({ is: 'missing'; file: string; made?: { folder?: string } } & Offered)
  | ({ is: 'unknown'; program?: string } & Offered)
  | { is: 'moved'; by: (typeof MCP_FILES)[McpFileAgent]['moved'] }

/** An agent that was found: its id, its name as the app's own list has it, and its two things. */
export interface ListedAgent {
  id: string
  name: string
  skill: SkillListed
  tools: ToolsListed
}

/** One thing that a yes sets up, as its question says it: what the yes does, and under it the whole path or command. */
export interface Offer {
  thing: Thing
  does: string
  under: readonly string[]
}

/** The question of one agent: its name, and what a yes sets up for it, the skill before the tools. */
export interface Question {
  name: string
  offers: Offer[]
}

/** A thing that no question offers, with why: it is there, it cannot be set up, or a no to it was kept. */
export interface NotOffered {
  thing: Thing
  name: string
  why: string
}

/**
 * The list: the `questions` in the order of the agents, the things that they offer in that order (`numbered`),
 * and the things that none offers (`notOffered`). Where nothing can be set up there is no question.
 */
export interface Listed {
  questions: Question[]
  numbered: Thing[]
  notOffered: NotOffered[]
}

/** A number as a list writes it: the first thing is 1. */
export const numberSaid = (place: number): string => String(place + 1)

/** A thing as a sentence names it: "Claude Code skill", "Kiro CLI tools (MCP)". */
export const thingSaid = (name: string, part: Part): string => `${name} ${LABEL[part]}`

/** What a yes does to a thing, or the command that a person runs themselves (`byHand`). */
interface Can {
  /** What a yes does, in a sentence that ends where the path or the command begins. */
  does: string
  /** The lines under it: a path or a command whole, and the words between two of them. */
  under: readonly string[]
  /** Every path among those lines: where one cannot be shown whole, the thing is not offered and none of these lines is shown. */
  paths: readonly string[]
  byHand?: true
  saidNo?: boolean
}

/** A thing as it stands: there or not to be set up (`why`), or what a yes does. */
type Said = { why: string } | Can

function skillSaid(skill: SkillListed, name: string): Said {
  const teach = `that teach ${name} to use ${NAME.display}`
  switch (skill.is) {
    case 'current':
      return { why: 'it is there, in this version' }
    case 'other':
      return { why: 'something else is in its place' }
    case 'missing':
      return { does: `Skill: copy ${plural(skill.files, 'small file')} ${teach}, into this folder:`, under: [skill.folder], paths: [skill.folder], saidNo: skill.saidNo }
    case 'changed':
      return { does: `Skill: update the ${plural(skill.files, 'small file')} ${teach}, in this folder:`, under: [skill.folder], paths: [skill.folder], saidNo: skill.saidNo }
    case 'earlier':
      return { does: `Skill: rename the folder of the ${plural(skill.files, 'small file')} ${teach}, and update them. From:`, under: [skill.copy, 'to:', skill.folder], paths: [skill.copy, skill.folder], saidNo: skill.saidNo }
  }
}

/** A program at the head of a command: bare where a shell takes it so, between marks where it does not. */
const programSaid = (program: string): string => (/^[\w@%+=:,./-]+$/.test(program) ? program : JSON.stringify(program))

/** What the entry runs, as a shell takes it. */
function entryRuns(script: string): string {
  const [, ...rest] = Object.values(mcpEntry(script).mcpServers).flatMap(({ args }) => args)
  return [commandLine(script), ...rest].join(' ')
}

function toolsSaid(tools: ToolsListed, name: string, script: string): Said {
  const sothat = `so that ${name} can open and change your diagrams`
  switch (tools.is) {
    case 'there':
      return { why: 'they are there' }
    case 'itsOwn':
      return { why: `it has its own server named ${TECH.mcpKey.written}` }
    case 'readOnly':
      return { why: 'its file is read-only and was left as it is' }
    case 'untold':
      return { why: 'its file cannot be added to safely' }
    case 'other':
      return { why: 'the entry there runs another command' }
    case 'noFolder':
      return { why: 'this agent has no folder in your home' }
    case 'moved':
      return { why: `its folder is moved by ${tools.by}` }
    case 'missing': {
      const folder = tools.made?.folder
      const made = folder === undefined ? [] : ['in a new folder:', folder]
      const runs = [`The entry is named ${TECH.mcpKey.written} and runs:`, entryRuns(script)]
      const does = tools.made === undefined ? `Tools (MCP): add one entry to its settings file, ${sothat}:` : `Tools (MCP): make its settings file with one entry, ${sothat}:`
      return { does, under: [tools.file, ...made, ...runs], paths: [tools.file, ...made.slice(1), script], saidNo: tools.saidNo }
    }
    case 'unknown': {
      const own = entryForms(mcpEntry(script), 'user').claude
      if (tools.program === undefined) return { does: 'by its own command:', under: [own], paths: [script], byHand: true }
      const program = programSaid(tools.program)
      return { does: `Tools (MCP): run its own command once, ${sothat}:`, under: [own.replace(/^\S+/, () => program)], paths: [tools.program, script], saidNo: tools.saidNo }
    }
  }
}

/** Why a thing that a yes could set up is not offered, or nothing where it is. */
function refused(can: Can): string | undefined {
  if (can.saidNo) return 'you said no before'
  if (can.byHand) return `it is added ${can.does} ${can.under.join(' ')}`
  return can.paths.every(isPath) ? undefined : 'a path cannot be shown'
}

const LABEL: Record<Part, string> = { skill: 'skill', tools: 'tools (MCP)' }
const nameSaid = (name: string): string => (name.length <= NAME_MOST && isPath(name) ? name : NO_NAME)

/**
 * The list of these agents, in the order they are handed in. `script`: the path of the command that the entry
 * of the tools runs. A thing is offered only where every path of its lines can be shown whole, and nothing of a
 * path that cannot is said.
 */
export function listOf(agents: readonly ListedAgent[], script: string): Listed {
  const listed: Listed = { questions: [], numbered: [], notOffered: [] }
  for (const agent of agents) {
    const name = nameSaid(agent.name)
    const offers: Offer[] = []
    for (const [part, said] of [['skill', skillSaid(agent.skill, name)], ['tools', toolsSaid(agent.tools, name, script)]] as const) {
      const thing: Thing = { agent: agent.id, part }
      const why = 'why' in said ? said.why : refused(said)
      if (why !== undefined) {
        listed.notOffered.push({ thing, name, why })
        continue
      }
      if ('why' in said) continue
      offers.push({ thing, does: said.does, under: said.under })
      listed.numbered.push(thing)
    }
    if (offers.length > 0) listed.questions.push({ name, offers })
  }
  return listed
}
