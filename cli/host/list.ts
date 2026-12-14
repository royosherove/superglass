import { commandLine, entryForms, mcpEntry } from '../../src/api/connect'
import type { MCP_FILES, McpFileAgent } from '../../src/api/connect'
import { NAME, TECH } from '../../src/name.mjs'
import { plural } from '../format'
import { isPath } from '../pathSaid'

/**
 * The one list of the agents found on a computer, as lines: under each agent its skill and its tools (MCP),
 * each with what stands there and, where a yes can set it up, a number, what the yes does and the whole path
 * or command. Then the question that one typed line answers. Plain values in, lines out: nothing here reads a
 * file, looks for a program or asks anything, so the same values give the same lines on every system.
 */

/** The most letters of a line. A line that is a path or a command alone is never cut: a terminal folds it, and a copy of it is whole. */
export const LINE_MOST = 58

/** The most letters of an agent's name. */
const NAME_MOST = 40

/** Said in the place of a name that is longer, or is no line of plain letters. */
const NO_NAME = 'an agent whose name cannot be shown'

/** Said after a typed line that is no answer to the question. Nothing of the line is said back. */
export const NOT_CHOSEN = 'Not y or a number of the list: nothing was written.'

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

/**
 * The list: the lines of the `things`, the lines of the `question`, and the `numbered` things in the order of
 * their numbers. An empty line belongs between the two blocks of lines. Where no thing has a number there is
 * no question.
 */
export interface Listed {
  things: string[]
  question: string[]
  numbered: Thing[]
}

/** A number as the list writes it: the first thing that a yes can set up is 1. */
export const numberSaid = (place: number): string => String(place + 1)

/** What a yes does to a thing, or the command that a person runs themselves (`byHand`). */
interface Can {
  /** What stands, in a word. */
  state: string
  /** What a yes does, on the thing's own line. */
  does: string
  /** The lines under it: a path or a command whole, and the words between two of them. */
  under: readonly string[]
  /** Every path among those lines: where one cannot be shown whole, the thing has no number and none of these lines. */
  paths: readonly string[]
  byHand?: true
  /** A yes writes the entry into a file. */
  entry?: true
  /** A yes starts a program. */
  starts?: true
  saidNo?: boolean
}

/** A thing as its lines say it: there (`ok`), not to be set up (`--`), or what a yes does. */
type Said = { mark: 'ok' | '--'; words: string } | Can

function skillSaid(skill: SkillListed): Said {
  switch (skill.is) {
    case 'current':
      return { mark: 'ok', words: 'this version' }
    case 'other':
      return { mark: '--', words: 'something else is in its place' }
    case 'missing':
      return { state: 'missing', does: `A yes copies ${plural(skill.files, 'file')} to`, under: [skill.folder], paths: [skill.folder], saidNo: skill.saidNo }
    case 'changed':
      return { state: 'other version', does: `A yes updates ${plural(skill.files, 'file')} in`, under: [skill.folder], paths: [skill.folder], saidNo: skill.saidNo }
    case 'earlier':
      return { state: 'other version', does: 'A yes renames this folder', under: [skill.copy, `to this one and updates ${plural(skill.files, 'file')} in it:`, skill.folder], paths: [skill.copy, skill.folder], saidNo: skill.saidNo }
  }
}

/** A program at the head of a command: bare where a shell takes it so, between marks where it does not. */
const programSaid = (program: string): string => (/^[\w@%+=:,./-]+$/.test(program) ? program : JSON.stringify(program))

function toolsSaid(tools: ToolsListed, script: string): Said {
  switch (tools.is) {
    case 'there':
      return { mark: 'ok', words: 'added' }
    case 'itsOwn':
      return { mark: '--', words: `has its own server named ${TECH.mcpKey.written}` }
    case 'readOnly':
      return { mark: '--', words: 'read-only file, left as it is' }
    case 'untold':
      return { mark: '--', words: 'its file cannot be added to safely' }
    case 'other':
      return { mark: '--', words: 'the entry there runs another command' }
    case 'noFolder':
      return { mark: '--', words: 'no folder of this agent in your home' }
    case 'moved':
      return { mark: '--', words: `its folder is moved by ${tools.by}` }
    case 'missing': {
      const folder = tools.made?.folder
      const made = folder === undefined ? [] : ['and its folder:', folder]
      const yes = tools.made === undefined ? { does: 'A yes adds one entry to', under: [tools.file] } : { does: 'A yes makes this file:', under: [tools.file, ...made] }
      return { state: 'missing', ...yes, paths: [tools.file, ...made.slice(1), script], entry: true, saidNo: tools.saidNo }
    }
    case 'unknown': {
      const own = entryForms(mcpEntry(script), 'user').claude
      if (tools.program === undefined) return { state: 'not known', does: 'by its own command:', under: [own], paths: [script], byHand: true }
      const program = programSaid(tools.program)
      return { state: 'not known', does: 'A yes runs this command:', under: [own.replace(/^\S+/, () => program)], paths: [tools.program, script], starts: true, saidNo: tools.saidNo }
    }
  }
}

/** Why a thing that a yes could set up has no number, or nothing where it has one. */
function refused(can: Can): string | undefined {
  if (can.saidNo) return 'you said no before'
  return can.paths.every(isPath) ? undefined : 'a path cannot be shown'
}

const LABEL: Record<Part, string> = { skill: 'skill', tools: 'tools (MCP)' }
/** The line of a thing: its mark in four columns, which of the two it is, and what stands. */
const thingLine = (mark: string, part: Part, words: string): string => `    ${mark.padEnd(4)}${LABEL[part]}: ${words}`
const underLine = (whole: string): string => `        ${whole}`
const nameSaid = (name: string): string => (name.length <= NAME_MOST && isPath(name) ? name : NO_NAME)

/** What the entry runs, as a shell takes it. */
function entryRuns(script: string): string {
  const [, ...rest] = Object.values(mcpEntry(script).mcpServers).flatMap(({ args }) => args)
  return [commandLine(script), ...rest].join(' ')
}

/** The head of the list: what every start says of the ways an agent drives the app, on two lines. */
const HEAD = [`${NAME.display} is agent-native: an agent drives it by the`, 'command line, the MCP server or the skill. Found here:']

/** Under the question, for a line that is no answer: nothing of it is set up, and no no is kept. */
const NO_ANSWER = 'Any other line: nothing is set up, nothing is remembered.'

/**
 * The question under the things, which says what every answer does before one is typed: how many a y sets up,
 * that numbers choose some, which number starts a program, that Enter alone or n is a no that is kept, as it
 * is for the numbers a line leaves out, and that any other line keeps nothing.
 */
function questionOf(numbered: number, starters: readonly { place: number; name: string }[]): string[] {
  if (numbered === 0) return []
  const one = numbered === 1
  const asks = one ? ['Set it up? Type y and Enter.'] : [`Set up ${numbered === 2 ? 'both' : `all ${numbered}`}? Type y and Enter.`, 'Only some: type their numbers and Enter.']
  const starts = starters.map(({ place, name }) => `${one ? 'It' : numberSaid(place)} starts ${name}.`)
  const kept = one ? ['Enter alone or n: no, and start does not ask again.'] : ['Enter alone or n: none, and start does not ask again.', 'It also does not ask again about numbers you leave out.']
  return [...asks, ...starts, ...kept, NO_ANSWER]
}

/**
 * The list of these agents, in the order they are handed in. `script`: the path of the command that the entry
 * of the tools runs. A thing has a number only where every path of its lines can be shown whole, and nothing
 * of a path that cannot is printed.
 */
export function listOf(agents: readonly ListedAgent[], script: string): Listed {
  const things = [...HEAD, '']
  const numbered: Thing[] = []
  const starters: { place: number; name: string }[] = []
  let entry = false
  for (const agent of agents) {
    const name = nameSaid(agent.name)
    things.push(`  ${name}`)
    for (const [part, said] of [['skill', skillSaid(agent.skill)], ['tools', toolsSaid(agent.tools, script)]] as const) {
      if ('mark' in said) {
        things.push(thingLine(said.mark, part, said.words))
        continue
      }
      const why = refused(said)
      if (why !== undefined) {
        things.push(thingLine('--', part, `${said.state}; ${why}`))
        continue
      }
      const under = said.under.map(underLine)
      if (said.byHand) {
        things.push(thingLine('--', part, said.does), ...under)
        continue
      }
      things.push(thingLine(numberSaid(numbered.length), part, `${said.state}. ${said.does}`), ...under)
      if (said.starts) starters.push({ place: numbered.length, name })
      entry ||= said.entry === true
      numbered.push({ agent: agent.id, part })
    }
  }
  if (entry) things.push(`Each entry is named ${TECH.mcpKey.written} and runs:`, underLine(entryRuns(script)))
  return { things, question: questionOf(numbered.length, starters), numbered }
}
