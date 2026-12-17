import { describe, expect, it } from 'vitest'
import { TECH } from '../../src/name.mjs'
import { importsOf } from '../../src/testing/imports'
import { listOf, thingSaid } from './list'
import type { ListedAgent, SkillListed, ToolsListed } from './list'

const HOME = '/Users/ada'
const SCRIPT = `${HOME}/superglass/cli/bin.js`
const PROGRAM = '/opt/homebrew/bin/claude'
/** The folder of the skill under an earlier name. */
const EARLIER = `${HOME}/.kiro/skills/${TECH.skill.read.find((name) => name !== TECH.skill.written) ?? ''}`

const skillIn = (home: string, agent: string): string => `${home}/.${agent}/skills/superglass`
const claude = (tools: ToolsListed, home = HOME): ListedAgent => ({ id: 'claude', name: 'Claude Code', skill: { is: 'missing', folder: skillIn(home, 'claude'), files: 12 }, tools })
const codex = (home = HOME): ListedAgent => ({ id: 'codex', name: 'Codex CLI', skill: { is: 'current' }, tools: { is: 'missing', file: `${home}/.codex/config.toml`, made: {} } })
const kiro = (home = HOME): ListedAgent => ({ id: 'kiro', name: 'Kiro CLI', skill: { is: 'changed', folder: skillIn(home, 'kiro'), files: 12 }, tools: { is: 'missing', file: `${home}/.kiro/settings/mcp.json` } })
/** One agent with one thing to look at, and beside it a thing that is there. */
const withSkill = (skill: SkillListed): ListedAgent => ({ id: 'kiro', name: 'Kiro CLI', skill, tools: { is: 'there' } })
const withTools = (tools: ToolsListed, name = 'Claude Code'): ListedAgent => ({ id: 'claude', name, skill: { is: 'current' }, tools })
const RUNS = [`The entry is named superglass and runs:`, `node "${SCRIPT}" mcp`]

describe('the questions for the agents found', () => {
  it('asks one question for each agent that something can be set up for, and says in plain words what a yes does and where, to the letter', () => {
    const { questions, numbered, notOffered } = listOf([claude({ is: 'unknown', program: PROGRAM }), codex(), kiro()], SCRIPT)
    expect(questions).toEqual([
      {
        name: 'Claude Code',
        offers: [
          { thing: { agent: 'claude', part: 'skill' }, does: 'Skill: copy 12 small files that teach Claude Code to use Superglass, into this folder:', under: [skillIn(HOME, 'claude')] },
          { thing: { agent: 'claude', part: 'tools' }, does: 'Tools (MCP): run its own command once, so that Claude Code can open and change your diagrams:', under: [`${PROGRAM} mcp add --scope user superglass -- node "${SCRIPT}" mcp`] },
        ],
      },
      { name: 'Codex CLI', offers: [{ thing: { agent: 'codex', part: 'tools' }, does: 'Tools (MCP): make its settings file with one entry, so that Codex CLI can open and change your diagrams:', under: [`${HOME}/.codex/config.toml`, ...RUNS] }] },
      {
        name: 'Kiro CLI',
        offers: [
          { thing: { agent: 'kiro', part: 'skill' }, does: 'Skill: update the 12 small files that teach Kiro CLI to use Superglass, in this folder:', under: [skillIn(HOME, 'kiro')] },
          { thing: { agent: 'kiro', part: 'tools' }, does: 'Tools (MCP): add one entry to its settings file, so that Kiro CLI can open and change your diagrams:', under: [`${HOME}/.kiro/settings/mcp.json`, ...RUNS] },
        ],
      },
    ])
    // The things in the order of the questions, the skill before the tools; what is there is asked about by none.
    expect(numbered).toEqual(questions.flatMap(({ offers }) => offers.map(({ thing }) => thing)))
    expect(notOffered).toEqual([{ thing: { agent: 'codex', part: 'skill' }, name: 'Codex CLI', why: 'it is there, in this version' }])
  })

  it('asks nothing where nothing can be set up', () => {
    expect(listOf([withSkill({ is: 'current' })], SCRIPT)).toMatchObject({ questions: [], numbered: [] })
    expect(listOf([], SCRIPT)).toEqual({ questions: [], numbered: [], notOffered: [] })
  })

  it('says what a yes does to an earlier copy of the skill and to a file made with its folder', () => {
    const earlier = listOf([withSkill({ is: 'earlier', copy: EARLIER, folder: skillIn(HOME, 'kiro'), files: 12 })], SCRIPT)
    expect(earlier.questions[0].offers[0]).toMatchObject({ does: 'Skill: rename the folder of the 12 small files that teach Kiro CLI to use Superglass, and update them. From:', under: [EARLIER, 'to:', skillIn(HOME, 'kiro')] })
    const file = `${HOME}/.kiro/settings/mcp.json`
    const made = listOf([withTools({ is: 'missing', file, made: { folder: `${HOME}/.kiro/settings` } }, 'Kiro CLI')], SCRIPT)
    expect(made.questions[0].offers[0].under).toEqual([file, 'in a new folder:', `${HOME}/.kiro/settings`, ...RUNS])
  })

  it('does not ask about a thing that cannot be set up, that is there, or that a no was kept for, and says why in a few words', () => {
    const skill = (thing: SkillListed): string => listOf([withSkill(thing)], SCRIPT).notOffered[0].why
    const tools = (thing: ToolsListed): string => listOf([withTools(thing)], SCRIPT).notOffered[1].why
    const folder = skillIn(HOME, 'kiro')
    expect([skill({ is: 'current' }), skill({ is: 'other' }), skill({ is: 'missing', folder, files: 12, saidNo: true })]).toEqual(['it is there, in this version', 'something else is in its place', 'you said no before'])
    expect([tools({ is: 'there' }), tools({ is: 'itsOwn' }), tools({ is: 'readOnly' }), tools({ is: 'untold' }), tools({ is: 'other' }), tools({ is: 'noFolder' }), tools({ is: 'moved', by: 'KIRO_HOME' })]).toEqual([
      'they are there',
      'it has its own server named superglass',
      'its file is read-only and was left as it is',
      'its file cannot be added to safely',
      'the entry there runs another command',
      'this agent has no folder in your home',
      'its folder is moved by KIRO_HOME',
    ])
    expect(tools({ is: 'unknown', program: PROGRAM, saidNo: true })).toBe('you said no before')
    // The tools of Claude Code while nothing starts its program: the command to copy.
    expect(tools({ is: 'unknown' })).toBe(`it is added by its own command: claude mcp add --scope user superglass -- node "${SCRIPT}" mcp`)
    expect(listOf([withTools({ is: 'unknown' })], SCRIPT).questions).toEqual([])
  })

  it('does not ask about a thing whose path cannot be shown whole, and says nothing of that path', () => {
    const hostile = `${HOME}/a\nb`
    const listed = listOf([claude({ is: 'unknown', program: PROGRAM }, hostile), codex(hostile)], SCRIPT)
    expect(listed.questions.map(({ name, offers }) => [name, offers.length])).toEqual([['Claude Code', 1]])
    expect(listed.notOffered.map(({ why }) => why)).toEqual(['a path cannot be shown', 'it is there, in this version', 'a path cannot be shown'])
    expect(JSON.stringify(listed)).not.toContain('a\\nb')
    // A script that cannot be shown: no thing whose line holds it is asked about.
    expect(listOf([claude({ is: 'unknown', program: PROGRAM }), kiro()], `${HOME}/a\tb/bin.js`).numbered).toEqual([
      { agent: 'claude', part: 'skill' },
      { agent: 'kiro', part: 'skill' },
    ])
  })

  it('says a name that is too long or is no plain line by a few words of its own', () => {
    for (const name of ['x'.repeat(41), 'Claude\nCode']) expect(listOf([withTools({ is: 'unknown', program: PROGRAM }, name)], SCRIPT).questions[0].name).toBe('an agent whose name cannot be shown')
  })

  it('names a thing in a sentence by its agent and its part', () => {
    expect([thingSaid('Claude Code', 'skill'), thingSaid('Kiro CLI', 'tools')]).toEqual(['Claude Code skill', 'Kiro CLI tools (MCP)'])
  })

  it('reads no file, looks for no program and asks nothing: it takes only words and types', () => {
    expect(importsOf('cli/host/list.ts').map(({ from }) => from).sort()).toEqual(['../../src/api/connect', '../../src/api/connect', '../../src/name.mjs', '../format', '../pathSaid'])
  })
})
