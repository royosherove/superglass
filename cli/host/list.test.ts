import { describe, expect, it } from 'vitest'
import { builtinHarnesses } from '../../server/agent/harnesses'
import { TECH } from '../../src/name.mjs'
import { importsOf } from '../../src/testing/imports'
import { LINE_MOST, NOT_CHOSEN, listOf } from './list'
import type { Listed, ListedAgent, SkillListed, ToolsListed } from './list'
import { startWords } from './words'

const HOME = '/Users/ada'
const SCRIPT = `${HOME}/superglass/cli/bin.js`
const PROGRAM = '/opt/homebrew/bin/claude'
/** The folder of the skill under an earlier name. */
const EARLIER = `${HOME}/.kiro/skills/${TECH.skill.read.find((name) => name !== TECH.skill.written) ?? ''}`

const skillIn = (home: string, agent: string): string => `${home}/.${agent}/skills/superglass`
const claude = (tools: ToolsListed, home = HOME): ListedAgent => ({ id: 'claude', name: 'Claude Code', skill: { is: 'missing', folder: skillIn(home, 'claude'), files: 12 }, tools })
const codex = (home = HOME): ListedAgent => ({ id: 'codex', name: 'Codex CLI', skill: { is: 'current' }, tools: { is: 'missing', file: `${home}/.codex/config.toml`, made: {} } })
const kiro = (home = HOME): ListedAgent => ({ id: 'kiro', name: 'Kiro CLI', skill: { is: 'changed', folder: skillIn(home, 'kiro'), files: 12 }, tools: { is: 'missing', file: `${home}/.kiro/settings/mcp.json` } })
/** One agent with one thing to look at, and beside it a thing that says one short line. */
const withSkill = (skill: SkillListed): ListedAgent => ({ id: 'kiro', name: 'Kiro CLI', skill, tools: { is: 'there' } })
const withTools = (tools: ToolsListed, name = 'Claude Code'): ListedAgent => ({ id: 'claude', name, skill: { is: 'current' }, tools })

/** The whole of a list as a terminal is handed it: an empty line stands between the things and the question. */
const block = ({ things, question }: Listed): string[] => [...things, '', ...question]
/** The lines as a terminal of that width shows them: a longer line is cut at the width, and nothing is added. */
const folded = (lines: readonly string[], width: number): string[] => lines.flatMap((line) => line.match(new RegExp(`.{1,${width}}`, 'gu')) ?? [''])
/** A line that is a path or a command alone, after its eight blanks. */
const alone = (line: string): boolean => /^ {8}(?:\/|"|claude |node )/.test(line)
/** A control character, or a mark that turns the order of a line. */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what must not be there
const NOT_A_LETTER = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/
/** The marks of the lines of things, in their order. */
const marks = (lines: readonly string[]): string[] => lines.flatMap((line) => /^ {4}(\S+) +(?:skill|tools \(MCP\)):/.exec(line)?.[1] ?? [])

const AT_80 = `Superglass is agent-native: an agent drives it by the
command line, the MCP server or the skill. Found here:

  Claude Code
    1   skill: missing. A yes copies 12 files to
        /Users/ada/.claude/skills/superglass
    2   tools (MCP): not known. A yes runs this command:
        /opt/homebrew/bin/claude mcp add --scope user superglass -- node "/Users
/ada/superglass/cli/bin.js" mcp
  Codex CLI
    ok  skill: this version
    3   tools (MCP): missing. A yes makes this file:
        /Users/ada/.codex/config.toml
  Kiro CLI
    4   skill: other version. A yes updates 12 files in
        /Users/ada/.kiro/skills/superglass
    5   tools (MCP): missing. A yes adds one entry to
        /Users/ada/.kiro/settings/mcp.json
Each entry is named superglass and runs:
        node "/Users/ada/superglass/cli/bin.js" mcp

Set up all 5? Type y and Enter.
Only some: type their numbers and Enter.
2 starts Claude Code.
Enter alone or n: none, and start does not ask again.
It also does not ask again about numbers you leave out.
Any other line: nothing is set up, nothing is remembered.`.split('\n')

describe('the list of the agents found', () => {
  it('draws the list of three agents found to the letter, at 80 and at 60 columns', () => {
    const lines = block(listOf([claude({ is: 'unknown', program: PROGRAM }), codex(), kiro()], SCRIPT))
    expect(folded(lines, 80)).toEqual(AT_80)
    // The command of Claude Code is the one line that a terminal folds, at either width.
    const at60 = [...AT_80.slice(0, 7), '        /opt/homebrew/bin/claude mcp add --scope user superg', 'lass -- node "/Users/ada/superglass/cli/bin.js" mcp', ...AT_80.slice(9)]
    expect(folded(lines, 60)).toEqual(at60)
    expect(lines).toHaveLength(AT_80.length - 1)
  })

  it('gives no number to the tools of Claude Code while nothing starts its program', () => {
    const { things, question, numbered } = listOf([claude({ is: 'unknown' }), codex(), kiro()], SCRIPT)
    expect(things.slice(6, 8)).toEqual(['    --  tools (MCP): by its own command:', '        claude mcp add --scope user superglass -- node "/Users/ada/superglass/cli/bin.js" mcp'])
    expect(marks(things)).toEqual(['1', '--', 'ok', '2', '3', '4'])
    expect(numbered).toEqual([
      { agent: 'claude', part: 'skill' },
      { agent: 'codex', part: 'tools' },
      { agent: 'kiro', part: 'skill' },
      { agent: 'kiro', part: 'tools' },
    ])
    expect(question).toEqual(['Set up all 4? Type y and Enter.', 'Only some: type their numbers and Enter.', 'Enter alone or n: none, and start does not ask again.', 'It also does not ask again about numbers you leave out.', 'Any other line: nothing is set up, nothing is remembered.'])
  })

  it('says at its head what the line of every start says', () => {
    const [first, second, empty] = listOf([codex()], SCRIPT).things
    const sentence = startWords.agentNative.slice(0, startWords.agentNative.indexOf('.') + 1)
    expect(`${first} ${second}`).toBe(`${sentence} Found here:`)
    expect(empty).toBe('')
  })

  it('keeps every line within 58 letters, but a path or a command alone', () => {
    expect(LINE_MOST).toBe(58)
    const longest = builtinHarnesses()
      .map(({ name }) => name)
      .reduce((long, name) => (name.length > long.length ? name : long))
    const folder = skillIn(HOME, 'kiro')
    const file = `${HOME}/.kiro/settings/mcp.json`
    const skills: SkillListed[] = [{ is: 'current' }, { is: 'other' }]
    for (const files of [1, 12, 200]) {
      for (const saidNo of [false, true]) skills.push({ is: 'missing', folder, files, saidNo }, { is: 'changed', folder, files, saidNo }, { is: 'earlier', copy: EARLIER, folder, files, saidNo })
      skills.push({ is: 'changed', folder: `${folder}\n`, files })
    }
    const tools: ToolsListed[] = [{ is: 'there' }, { is: 'itsOwn' }, { is: 'readOnly' }, { is: 'untold' }, { is: 'other' }, { is: 'noFolder' }, { is: 'moved', by: 'KIRO_HOME' }, { is: 'moved', by: 'CODEX_HOME' }, { is: 'unknown' }, { is: 'unknown', program: `${PROGRAM}\n` }]
    for (const saidNo of [false, true]) tools.push({ is: 'missing', file, saidNo }, { is: 'missing', file, made: {}, saidNo }, { is: 'missing', file, made: { folder: `${HOME}/.kiro/settings` }, saidNo }, { is: 'unknown', program: PROGRAM, saidNo })
    const all = [...skills.map(withSkill), ...tools.map((thing) => withTools(thing, longest))]
    const lists = [all, [withTools({ is: 'unknown', program: PROGRAM }, longest)], [withSkill(skills[2])], all.slice(0, 4), [codex(), kiro()]].map((agents) => listOf(agents, SCRIPT))
    // The thing that starts a program has a number of two digits in the long list, and every form of the question is asked.
    expect(lists[0].question[2]).toMatch(/^\d\d starts /)
    expect(lists.map(({ question }) => question[0])).toEqual([`Set up all ${lists[0].numbered.length}? Type y and Enter.`, 'Set it up? Type y and Enter.', 'Set it up? Type y and Enter.', 'Set up both? Type y and Enter.', 'Set up all 3? Type y and Enter.'])
    const said = [...lists.flatMap(block), NOT_CHOSEN]
    expect(said.filter((line) => line.length > LINE_MOST && !alone(line))).toEqual([])
    // The longest of them is one letter short of the most.
    expect(Math.max(...said.filter((line) => !alone(line)).map((line) => line.length))).toBe(LINE_MOST - 1)
  })

  it('numbers from 1 with no gap, in the order of the lines', () => {
    const agents = [withSkill({ is: 'other' }), claude({ is: 'unknown', program: PROGRAM }), withTools({ is: 'readOnly' }), kiro(), codex(), withSkill({ is: 'missing', folder: skillIn(HOME, 'kiro'), files: 1, saidNo: true })]
    const { things, numbered } = listOf(agents, SCRIPT)
    expect(marks(things)).toEqual(['--', 'ok', '1', '2', 'ok', '--', '3', '4', 'ok', '5', '--', 'ok'])
    expect(numbered).toEqual([
      { agent: 'claude', part: 'skill' },
      { agent: 'claude', part: 'tools' },
      { agent: 'kiro', part: 'skill' },
      { agent: 'kiro', part: 'tools' },
      { agent: 'codex', part: 'tools' },
    ])
  })

  it('gives no number to a thing whose path cannot be shown whole, and prints nothing of that path', () => {
    const cut = [`${HOME}/hidden\nfolder`, `/${'hidden'.repeat(700)}`]
    for (const path of cut) {
      const things: ListedAgent[] = [
        withSkill({ is: 'missing', folder: path, files: 12 }),
        withSkill({ is: 'earlier', copy: path, folder: skillIn(HOME, 'kiro'), files: 12 }),
        withSkill({ is: 'earlier', copy: skillIn(HOME, 'kiro'), folder: path, files: 12 }),
        withTools({ is: 'missing', file: path }),
        withTools({ is: 'missing', file: `${HOME}/.kiro/settings/mcp.json`, made: { folder: path } }),
        withTools({ is: 'unknown', program: path }),
      ]
      const listed = listOf(things, SCRIPT)
      expect(listed.numbered).toEqual([])
      expect(listed.question).toEqual([])
      expect(marks(listed.things).filter((mark) => mark === '--')).toHaveLength(things.length)
      expect(block(listed).join('\n')).not.toContain('hidden')
    }
    expect(listOf([withSkill({ is: 'changed', folder: cut[0], files: 12 })], SCRIPT).things[4]).toBe('    --  skill: other version; a path cannot be shown')
  })

  it('numbers no thing of the entry where its script cannot be shown whole', () => {
    const script = `${HOME}/hidden\u001b[31m/cli/bin.js`
    const listed = listOf([claude({ is: 'unknown', program: PROGRAM }), claude({ is: 'unknown' }), codex(), kiro()], script)
    expect(listed.numbered).toEqual([
      { agent: 'claude', part: 'skill' },
      { agent: 'claude', part: 'skill' },
      { agent: 'kiro', part: 'skill' },
    ])
    expect(marks(listed.things)).toEqual(['1', '--', '2', '--', 'ok', '--', '3', '--'])
    expect(listed.things.filter((line) => line.includes('tools (MCP)'))).toEqual(['    --  tools (MCP): not known; a path cannot be shown', '    --  tools (MCP): not known; a path cannot be shown', '    --  tools (MCP): missing; a path cannot be shown', '    --  tools (MCP): missing; a path cannot be shown'])
    expect(block(listed).join('\n')).not.toMatch(/hidden|Each entry/)
  })

  it('shows a path whole, however long and whatever its letters', () => {
    const homes = [`/Users/${'a'.repeat(300)}`, '/Users/ada lovelace', "/Users/ada's", '/Users/\u0430\u0434\u0430', 'C:\\Users\\ada']
    for (const home of homes) {
      const script = `${home}/superglass/cli/bin.js`
      const program = `${home}/bin/claude`
      const { things, numbered } = listOf([claude({ is: 'unknown', program }, home), codex(home), kiro(home)], script)
      expect(numbered).toHaveLength(5)
      for (const whole of [skillIn(home, 'claude'), `${home}/.codex/config.toml`, skillIn(home, 'kiro'), `${home}/.kiro/settings/mcp.json`, `node ${JSON.stringify(script)} mcp`]) expect(things).toContain(`        ${whole}`)
      // The program stands bare where a shell takes it so, and between marks where it does not.
      const head = /^[\w/]+$/.test(program) ? program : JSON.stringify(program)
      expect(things[7]).toBe(`        ${head} mcp add --scope user superglass -- node ${JSON.stringify(script)} mcp`)
    }
  })

  it('writes each line as one line of plain letters, whatever a home, a name or a program holds', () => {
    // An escape, a bell, a control of the second set, a mark that turns a line, a carriage return, a line break, a NUL.
    for (const mark of [27, 7, 155, 0x202e, 13, 10, 0].map((number) => String.fromCharCode(number))) {
      const hostile = `x${mark}Forged line: Add it?`
      const home = `/Users/${hostile}`
      const lists = [
        listOf([claude({ is: 'unknown', program: PROGRAM }, home), codex(home), kiro(home)], `${home}/cli/bin.js`),
        listOf([{ ...claude({ is: 'unknown', program: PROGRAM }), name: hostile }, { ...kiro(), name: hostile }], SCRIPT),
        listOf([claude({ is: 'unknown', program: `${PROGRAM}${hostile}` }), claude({ is: 'unknown' })], SCRIPT),
      ]
      const lines = lists.flatMap(block)
      expect(lines.filter((line) => NOT_A_LETTER.test(line))).toEqual([])
      expect(lines.join('\n')).not.toContain('Forged')
    }
    const named = listOf([{ ...claude({ is: 'unknown', program: PROGRAM }), name: 'x\nForged' }], SCRIPT)
    expect(named.things[3]).toBe('  an agent whose name cannot be shown')
    expect(named.question[2]).toBe('2 starts an agent whose name cannot be shown.')
    expect(named.question.slice(3)).toEqual(['Enter alone or n: none, and start does not ask again.', 'It also does not ask again about numbers you leave out.', 'Any other line: nothing is set up, nothing is remembered.'])
    expect(listOf([{ ...codex(), name: 'a'.repeat(41) }], SCRIPT).things[3]).toBe('  an agent whose name cannot be shown')
  })

  it('asks of one thing, of several, says which number starts a program, and says before the line is typed what Enter alone, n and any other line do', () => {
    const one = listOf([withSkill({ is: 'missing', folder: skillIn(HOME, 'kiro'), files: 1 })], SCRIPT)
    expect(one.things.slice(4, 6)).toEqual(['    1   skill: missing. A yes copies 1 file to', '        /Users/ada/.kiro/skills/superglass'])
    expect(one.question).toEqual(['Set it up? Type y and Enter.', 'Enter alone or n: no, and start does not ask again.', 'Any other line: nothing is set up, nothing is remembered.'])
    expect(listOf([withTools({ is: 'unknown', program: PROGRAM })], SCRIPT).question).toEqual(['Set it up? Type y and Enter.', 'It starts Claude Code.', 'Enter alone or n: no, and start does not ask again.', 'Any other line: nothing is set up, nothing is remembered.'])
    expect(listOf([claude({ is: 'unknown', program: PROGRAM })], SCRIPT).question).toEqual(['Set up both? Type y and Enter.', 'Only some: type their numbers and Enter.', '2 starts Claude Code.', 'Enter alone or n: none, and start does not ask again.', 'It also does not ask again about numbers you leave out.', 'Any other line: nothing is set up, nothing is remembered.'])
    expect(listOf([kiro(), codex()], SCRIPT).question).toEqual(['Set up all 3? Type y and Enter.', 'Only some: type their numbers and Enter.', 'Enter alone or n: none, and start does not ask again.', 'It also does not ask again about numbers you leave out.', 'Any other line: nothing is set up, nothing is remembered.'])
  })

  it('asks nothing where no thing has a number', () => {
    const listed = listOf([withSkill({ is: 'current' }), withTools({ is: 'unknown' }), withSkill({ is: 'other' })], SCRIPT)
    expect(listed.question).toEqual([])
    expect(listed.numbered).toEqual([])
    expect(listOf([], SCRIPT)).toEqual({ things: listed.things.slice(0, 3), question: [], numbered: [] })
  })

  it('says what a yes does to an earlier copy of the skill and to a file made with its folder', () => {
    const earlier = listOf([withSkill({ is: 'earlier', copy: EARLIER, folder: skillIn(HOME, 'kiro'), files: 12 })], SCRIPT)
    expect(earlier.things.slice(4, 8)).toEqual([
      '    1   skill: other version. A yes renames this folder',
      `        ${EARLIER}`,
      '        to this one and updates 12 files in it:',
      '        /Users/ada/.kiro/skills/superglass',
    ])
    const made = listOf([withTools({ is: 'missing', file: `${HOME}/.kiro/settings/mcp.json`, made: { folder: `${HOME}/.kiro/settings` } })], SCRIPT)
    expect(made.things.slice(5)).toEqual([
      '    1   tools (MCP): missing. A yes makes this file:',
      '        /Users/ada/.kiro/settings/mcp.json',
      '        and its folder:',
      '        /Users/ada/.kiro/settings',
      'Each entry is named superglass and runs:',
      '        node "/Users/ada/superglass/cli/bin.js" mcp',
    ])
  })

  it('says in one line why a thing cannot be set up', () => {
    const skill = (thing: SkillListed): string => listOf([withSkill(thing)], SCRIPT).things[4]
    const tools = (thing: ToolsListed): string => listOf([withTools(thing)], SCRIPT).things[5]
    const folder = skillIn(HOME, 'kiro')
    expect(skill({ is: 'other' })).toBe('    --  skill: something else is in its place')
    expect(skill({ is: 'missing', folder, files: 12, saidNo: true })).toBe('    --  skill: missing; you said no before')
    expect(skill({ is: 'changed', folder, files: 12, saidNo: true })).toBe('    --  skill: other version; you said no before')
    expect(tools({ is: 'readOnly' })).toBe('    --  tools (MCP): read-only file, left as it is')
    expect(tools({ is: 'untold' })).toBe('    --  tools (MCP): its file cannot be added to safely')
    expect(tools({ is: 'other' })).toBe('    --  tools (MCP): the entry there runs another command')
    expect(tools({ is: 'moved', by: 'KIRO_HOME' })).toBe('    --  tools (MCP): its folder is moved by KIRO_HOME')
    expect(tools({ is: 'moved', by: 'CODEX_HOME' })).toBe('    --  tools (MCP): its folder is moved by CODEX_HOME')
    expect(tools({ is: 'noFolder' })).toBe('    --  tools (MCP): no folder of this agent in your home')
    expect(tools({ is: 'missing', file: `${HOME}/.codex/config.toml`, saidNo: true })).toBe('    --  tools (MCP): missing; you said no before')
    expect(tools({ is: 'unknown', program: PROGRAM, saidNo: true })).toBe('    --  tools (MCP): not known; you said no before')
    expect(tools({ is: 'there' })).toBe('    ok  tools (MCP): added')
    expect(tools({ is: 'itsOwn' })).toBe('    --  tools (MCP): has its own server named superglass')
    // A thing with no number has one line, and no path under it.
    expect(listOf([withSkill({ is: 'missing', folder, files: 12, saidNo: true })], SCRIPT).things).toHaveLength(6)
  })

  it('gives no number to tools for which the agent has a server of the same name of its own, and never says added of them', () => {
    const { things, question, numbered } = listOf([withTools({ is: 'itsOwn' })], SCRIPT)
    expect(marks(things)).toEqual(['ok', '--'])
    expect(things.join('\n')).not.toContain('added')
    expect([question, numbered]).toEqual([[], []])
  })

  it('says in one line that a typed line was no answer', () => {
    expect(NOT_CHOSEN).toBe('Not y or a number of the list: nothing was written.')
  })

  it('takes in only what it is given', () => {
    const taken = importsOf('cli/host/list.ts').map(({ from, takes }) => `${from} ${takes}`)
    expect(taken.sort()).toEqual(['../../src/api/connect { MCP_FILES, McpFileAgent }', '../../src/api/connect { commandLine, entryForms, mcpEntry }', '../../src/name.mjs { NAME, TECH }', '../format { plural }', '../pathSaid { isPath }'])
  })
})
