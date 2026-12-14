import { existsSync, readFileSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../../server'
import { isSessionMark } from '../../server/agent/sessionMarks'
import { MCP_FILES } from '../../src/api/connect'
import type { McpFileAgent } from '../../src/api/connect'
import { TECH } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { cliScript, skillDir } from '../paths'
import { installedSaid, listFiles, SKILL_TARGETS } from '../skill'
import { answerTyped, typedBefore } from './answer'
import { ADD_WITHIN_MS, addToClaude, findClaude } from './claudeAdds'
import { changeNoes, settingsFile } from './saidNo'
import { arch3d, homeOf, testServer } from './testing'
import { offerWords as say, startAgain } from './words'

/**
 * The tools (MCP) of Claude Code at the list of `superglass start`: a number where its program stands on the PATH
 * of the terminal, the one command that a typed line starts, and the line of how it ended. The program of every
 * row is a stand-in that the row writes into a folder of its own, and the PATH of the row names that folder alone.
 */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))
vi.mock('./answer', () => ({ answerTyped: vi.fn(async () => ''), typedBefore: vi.fn(async () => false) }))

/** How long the program gets in a row that names a bound: the real start is called with it. */
const bound = vi.hoisted((): { within?: number } => ({}))
// The look and the start are the real ones, counted; a row's bound rides on what the start is handed.
vi.mock('./claudeAdds', async (original) => {
  const real = await original<typeof import('./claudeAdds')>()
  return { ...real, findClaude: vi.fn(real.findClaude), addToClaude: vi.fn((asked: Parameters<typeof real.addToClaude>[0]) => real.addToClaude({ ...asked, ...bound })) }
})
// The one write of the noes of a line is counted; it still writes.
vi.mock('./saidNo', async (original) => {
  const real = await original<typeof import('./saidNo')>()
  return { ...real, changeNoes: vi.fn(real.changeNoes) }
})

/** What the stand-in says beside the sentence that tells how it ended: none of it may reach a line or a file. */
const SAID = 'said-by-the-stand-in'

/**
 * The stand-in for the program: once its input has ended it adds one line to the file `starts` beside itself
 * (what it was started with), and then goes the way that the row named.
 */
const STAND_IN = String.raw`
const fs = process.getBuiltinModule('node:fs')
const path = process.getBuiltinModule('node:path')
const beside = (name) => path.join(path.dirname(process.argv[1]), name)
const ways = {
  added: () => process.stdout.write('Added stdio MCP server superglass with command: node cli/bin.js mcp to user config\n' + SAID + '\n'),
  already: () => { process.stderr.write('MCP server superglass already exists in user config\n' + SAID + '\n'); process.exitCode = 1 },
  fails: () => { process.stderr.write('Error: ' + SAID + '\n'); process.exitCode = 1 },
  failsOverAFileThatExists: () => { process.stderr.write('Error: cannot write user config: backup file already exists\n' + SAID + '\n'); process.exitCode = 1 },
  anotherExistsThenAdded: () => process.stdout.write('Warning: a server named other already exists in project config\nAdded stdio MCP server superglass with command: node cli/bin.js mcp to user config\n' + SAID + '\n'),
  hangs: () => { process.stdout.write(SAID + '\n'); setTimeout(() => undefined, 40000) },
}
let read = 0
process.stdin.on('data', (chunk) => { read += chunk.length })
process.stdin.on('end', () => {
  const started = { args: process.argv.slice(2), folder: process.cwd(), names: Object.keys(process.env).sort(), config: process.env.CLAUDE_CONFIG_DIR, read }
  fs.appendFileSync(beside('starts'), JSON.stringify(started) + '\n')
  ways[WAY]()
})
`

type Way = 'added' | 'already' | 'fails' | 'failsOverAFileThatExists' | 'anotherExistsThenAdded' | 'hangs'

/** What a stand-in wrote of one start. */
interface Started {
  args: string[]
  folder: string
  names: string[]
  config?: string
  read: number
}

const SKILL = TECH.skill.written
const CLAUDE = 'Claude Code'
/** The command that a line gives to run by hand. */
const BY_HAND = `For its tools (MCP), run: claude mcp add --scope user superglass -- node ${JSON.stringify(cliScript())} mcp`
const WAIT = 'Starting Claude Code to add the tools (MCP). This can take up to 30 seconds.'
const ADDED = 'Claude Code added the tools (MCP) for every folder.'

let root: string
let made = 0
let files: number
const servers: RunningServer[] = []

interface App {
  server: RunningServer
  dir: string
}

async function appWith(found: string[]): Promise<App> {
  const base = path.join(root, `app-${made++}`)
  const dir = path.join(base, 'diagrams')
  const server = await testServer(base, dir, { found })
  servers.push(server)
  return { server, dir }
}

/** A person: the root of a home of their own, which is there and holds nothing. */
async function person(): Promise<string> {
  const own = path.join(root, `person-${made++}`)
  await mkdir(homeOf(own), { recursive: true })
  return own
}

/** A person in whose home Claude Code has the skill of this version, so that its tools are the one thing to set up. */
async function withSkill(): Promise<string> {
  const own = await person()
  expect((await arch3d(own, ['skill', 'install', '--target', 'claude'])).code).toBe(EXIT.ok)
  return own
}

/** A stand-in under the name claude in a folder of the person's own, which is the whole PATH of their start. Its first line names the Node that runs the rows. */
async function claudeOn(own: string, way: Way, folder = 'bin'): Promise<{ bin: string; program: string }> {
  const bin = path.join(own, folder)
  await mkdir(bin, { recursive: true })
  const program = path.join(bin, 'claude')
  await writeFile(program, [`#!${process.execPath}`, `const WAY = ${JSON.stringify(way)}`, `const SAID = ${JSON.stringify(SAID)}`, STAND_IN].join('\n'), { mode: 0o755 })
  return { bin, program }
}

/** Each start of the stand-in of a folder, as it wrote it: none where it was never started. */
const starts = (bin: string): Started[] => {
  const file = path.join(bin, 'starts')
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Started) : []
}

/** The arguments that the list shows after the program. */
const SHOWN = ['mcp', 'add', '--scope', 'user', 'superglass', '--', 'node', cliScript(), 'mcp']

/** `start` on the app's own workspace with that PATH, at a terminal unless `terminal` is false. */
function start(own: string, app: App, pathOf: string | undefined, more: string[] = [], terminal = true, env: NodeJS.ProcessEnv = {}): ReturnType<typeof arch3d> {
  return arch3d(own, ['start', '--dir', app.dir, ...more], { env: { SUPERGLASS_PORT: String(app.server.port), ...(pathOf === undefined ? {} : { PATH: pathOf }), ...env }, terminal })
}

const answers = (line: string): void => void vi.mocked(answerTyped).mockResolvedValueOnce(line)
const noAnswer = (): void => void vi.mocked(answerTyped).mockResolvedValueOnce(null)
const skillOf = (own: string, agent: keyof typeof SKILL_TARGETS = 'claude'): string => path.join(homeOf(own), SKILL_TARGETS[agent].folder, SKILL)
const fileOf = (own: string, agent: McpFileAgent): string => path.join(homeOf(own), ...MCP_FILES[agent].file)
/** What the home keeps in the small file of the app; nothing where no such file stands. */
const kept = async (own: string): Promise<unknown> => (existsSync(settingsFile(homeOf(own))) ? JSON.parse(await readFile(settingsFile(homeOf(own)), 'utf8')) : undefined)
/** Every file under a folder with its text. */
async function textsOf(folder: string): Promise<string[]> {
  return Promise.all((await listFiles(folder)).map((file) => readFile(path.join(folder, file), 'utf8')))
}

/** The line of the tools of Claude Code in what a start showed, with the line under it. */
const toolsLines = (ran: { err: string }): string[] => {
  const lines = ran.err.split('\n')
  const at = lines.findIndex((line) => line.includes('tools (MCP):'))
  return at < 0 ? [] : lines.slice(at, at + 2)
}
/** The line with its number, and the command under it with the whole path of the program at its head. */
const numbered = (number: string, program: string): string[] => [`    ${number}   tools (MCP): not known. A yes runs this command:`, `        ${program} mcp add --scope user superglass -- node ${JSON.stringify(cliScript())} mcp`]

let claude: App
let three: App
let usual: number

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'start-claude-'))
  files = (await listFiles(skillDir())).length + 1
  claude = await appWith(['claude'])
  three = await appWith(['claude', 'codex', 'kiro'])
  usual = (await start(await person(), claude, undefined, ['--no-connect'])).code
})

beforeEach(() => {
  vi.mocked(answerTyped).mockReset().mockResolvedValue('')
  vi.mocked(typedBefore).mockReset().mockResolvedValue(false)
  vi.mocked(findClaude).mockClear()
  vi.mocked(addToClaude).mockClear()
  vi.mocked(changeNoes).mockClear()
  delete bound.within
})

afterAll(async () => {
  for (const server of servers) await server.close()
  await rm(root, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('the tools (MCP) of Claude Code at the list of start (passed over on Windows: a script with a first line is no program there)', () => {
  describe('where its program stands in a folder of the PATH of the terminal', () => {
    it('the line of its tools has a number and says that a yes runs the command, with the whole path of the program at its head; the question counts it and says which number starts Claude Code', async () => {
      const own = await person()
      const { bin, program } = await claudeOn(own, 'added')
      noAnswer()
      const ran = await start(own, claude, bin)
      expect(ran.err.split('\n').slice(-13)).toEqual([
        '  Claude Code',
        `    1   skill: missing. A yes copies ${files} files to`,
        `        ${skillOf(own)}`,
        ...numbered('2', program),
        '',
        `The app is at http://127.0.0.1:${claude.server.port}`,
        'Set up both? Type y and Enter.',
        'Only some: type their numbers and Enter.',
        '2 starts Claude Code.',
        'Enter alone or n: none, and start does not ask again.',
        'It also does not ask again about numbers you leave out.',
        'Any other line: nothing is set up, nothing is remembered.',
      ])
      // One look a start; nobody answered, so nothing was started and nothing kept.
      expect(findClaude).toHaveBeenCalledTimes(1)
      expect(vi.mocked(findClaude).mock.calls[0][0]).toEqual({ path: bin, usual: [], start: own, home: homeOf(own), windows: false })
      expect([starts(bin), await kept(own)]).toEqual([[], undefined])
    })

    it('with that one thing to set up the question says "It starts Claude Code."', async () => {
      const own = await withSkill()
      const { bin, program } = await claudeOn(own, 'added')
      noAnswer()
      const ran = await start(own, claude, bin)
      expect(ran.err.split('\n').slice(-9)).toEqual([
        '    ok  skill: this version',
        ...numbered('1', program),
        '',
        `The app is at http://127.0.0.1:${claude.server.port}`,
        'Set it up? Type y and Enter.',
        'It starts Claude Code.',
        'Enter alone or n: no, and start does not ask again.',
        'Any other line: nothing is set up, nothing is remembered.',
      ])
    })

    it('where the PATH does not hold the program the line is the command to copy, with no number, and nothing is started', async () => {
      const own = await withSkill()
      const elsewhere = await claudeOn(own, 'added', 'not-on-the-path')
      const ran = await start(own, claude, path.join(own, 'empty'))
      expect(ran.all).not.toContain('Type y and Enter')
      expect(answerTyped).not.toHaveBeenCalled()
      // With something else to set up the list comes, and the line of the tools is the one to copy.
      const other = await person()
      noAnswer()
      expect(toolsLines(await start(other, claude, path.join(own, 'empty')))).toEqual(['    --  tools (MCP): by its own command:', `        claude mcp add --scope user superglass -- node ${JSON.stringify(cliScript())} mcp`])
      expect(starts(elsewhere.bin)).toEqual([])
    })
  })

  describe.each(['1', 'y'])('the typed line %s', (line) => {
    it('starts the program once, with the arguments that the list showed, in the home, with no input and with neither a key nor a mark of an agent session; one line says that it starts, one that Claude Code added the tools, and it is kept', async () => {
      const own = await withSkill()
      const { bin } = await claudeOn(own, 'added')
      const config = path.join(homeOf(own), 'settings-of-claude')
      answers(line)
      const ran = await start(own, claude, bin, [], true, { HOME: homeOf(own), CLAUDE_CONFIG_DIR: config, ANTHROPIC_API_KEY: 'no-key', ROW_TOKEN: 'no-key', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'of-a-row', AI_AGENT: 'of-a-row' })
      expect(ran.code).toBe(usual)
      expect(addToClaude).toHaveBeenCalledTimes(1)
      const [started, ...more] = starts(bin)
      expect(more).toEqual([])
      expect(started).toMatchObject({ args: SHOWN, folder: homeOf(own), read: 0, config })
      expect(started.names).toEqual(expect.arrayContaining(['HOME', 'PATH', 'CLAUDE_CONFIG_DIR']))
      expect(started.names.filter((name) => /KEY|TOKEN|SECRET/.test(name) || isSessionMark(name))).toEqual([])
      expect(started.names.filter((name) => ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'AI_AGENT'].includes(name))).toEqual([])
      // The wait is said where the question stood, before the line of how it ended; the result is on standard output.
      expect(ran.err.split('\n').at(-1)).toBe(WAIT)
      expect(say.claudeStarts(CLAUDE, ADD_WITHIN_MS)).toBe(WAIT)
      expect(ran.out.split('\n').slice(-2)).toEqual([ADDED, 'A new session of Claude Code picks it up.'])
      expect(ran.all.indexOf(WAIT)).toBeLessThan(ran.all.indexOf(ADDED))
      // Nothing that the program said is in a line or in a file, and start wrote its record under the home.
      expect(ran.all).not.toContain(SAID)
      expect(ran.all).not.toContain('stdio')
      expect(ran.all).not.toContain('could not keep')
      expect((await textsOf(homeOf(own))).filter((text) => text.includes(SAID))).toEqual([])
      expect(await kept(own)).toEqual({ claudeTools: 'added' })
      expect(existsSync(config)).toBe(false)
      // The next start has nothing with a number: no list, no look for more than the record, and no start.
      const next = await start(own, claude, bin)
      expect(next.all).not.toContain('Type y and Enter')
      expect(starts(bin)).toHaveLength(1)
    })
  })

  it('after "added" the next list shows the tools with "ok" and "added"', async () => {
    const own = await person()
    const { bin } = await claudeOn(own, 'added')
    answers('2')
    const ran = await start(own, claude, bin)
    expect(ran.out.split('\n').slice(-3)).toEqual([ADDED, 'A new session of Claude Code picks it up.', say.leftOut([{ number: '1' }], true, startAgain(claude.dir))])
    expect(await kept(own)).toEqual({ declined: { 'skill-claude': true }, claudeTools: 'added' })
    noAnswer()
    expect(toolsLines(await start(own, claude, bin, ['--ask']))[0]).toBe('    ok  tools (MCP): added')
    expect(starts(bin)).toHaveLength(1)
  })

  it('a program that says that the server already exists: one line says that Claude Code has a server of that name and that nothing changed; it is kept as a state of its own, and the next list shows it with "--", no number and never the word added', async () => {
    const own = await person()
    const { bin } = await claudeOn(own, 'already')
    answers('2')
    const ran = await start(own, claude, bin)
    expect(ran.out.split('\n').slice(-2)).toEqual(['Claude Code already has a server named superglass. Start does not know what it runs, and changed nothing.', say.leftOut([{ number: '1' }], true, startAgain(claude.dir))])
    expect(ran.all).not.toContain(SAID)
    expect(ran.all).not.toContain('A new session')
    expect(await kept(own)).toEqual({ declined: { 'skill-claude': true }, claudeTools: 'alreadyThere' })
    noAnswer()
    const next = await start(own, claude, bin, ['--ask'])
    expect(toolsLines(next)[0]).toBe('    --  tools (MCP): has its own server named superglass')
    expect(next.err.split('\n').filter((shown) => shown.includes('added'))).toEqual([])
    expect(next.err).toContain('Set it up? Type y and Enter.')
    expect(next.err).not.toContain('starts Claude Code')
    expect(starts(bin)).toHaveLength(1)
  })

  describe('after an end that added nothing, nothing is kept, no no either, and the number comes again', () => {
    /** The next start of that person shows the number again, and their home keeps nothing. */
    async function comesAgain(own: string, pathOf: string, program: string): Promise<void> {
      expect(await kept(own)).toBeUndefined()
      noAnswer()
      expect(toolsLines(await start(own, claude, pathOf))).toEqual(numbered('1', program))
    }

    it('a program that ends with an error: the sentence of that end, then the command to run by hand', async () => {
      const own = await withSkill()
      const { bin, program } = await claudeOn(own, 'fails')
      answers('y')
      const ran = await start(own, claude, bin)
      expect(ran.out.split('\n').at(-1)).toBe(`Claude Code ended with an error. ${BY_HAND}`)
      expect(say.tools('claude')).toBe(BY_HAND)
      expect(ran.all).not.toContain(SAID)
      expect(ran.code).toBe(usual)
      expect(starts(bin)).toHaveLength(1)
      await comesAgain(own, bin, program)
    })

    it.each<[string, Way, string]>([
      ['ends with an error over a file that already exists', 'failsOverAFileThatExists', 'Claude Code ended with an error.'],
      ['says that a server of another name already exists and then that it added the tools', 'anotherExistsThenAdded', 'Claude Code did not say plainly whether it added the tools (MCP).'],
    ])('a program that %s: no line says that Claude Code has a server named superglass; the sentence of that end, then the command to run by hand', async (_what, way, sentence) => {
      const own = await withSkill()
      const { bin, program } = await claudeOn(own, way)
      answers('y')
      const ran = await start(own, claude, bin)
      expect(ran.out.split('\n').at(-1)).toBe(`${sentence} ${BY_HAND}`)
      expect(ran.all).not.toContain('already has a server')
      expect(ran.all).not.toContain(SAID)
      expect(starts(bin)).toHaveLength(1)
      await comesAgain(own, bin, program)
      noAnswer()
      expect(toolsLines(await start(own, claude, bin, ['--ask']))).toEqual(numbered('1', program))
    })

    it('a program that does not end within its bound is stopped: the line names the 30 seconds that it has', async () => {
      const own = await withSkill()
      const { bin, program } = await claudeOn(own, 'hangs')
      bound.within = 300
      answers('1')
      const ran = await start(own, claude, bin)
      expect(ran.out.split('\n').at(-1)).toBe(`Claude Code did not finish in 30 seconds, so start stopped it. ${BY_HAND}`)
      expect(ADD_WITHIN_MS).toBe(30_000)
      expect(ran.all).not.toContain(SAID)
      expect(starts(bin)).toHaveLength(1)
      await comesAgain(own, bin, program)
    })

    it('a program that was laid in front of the shown one between the list and the typed line: nothing is started, and one line says that Claude Code is no longer where the list showed it', async () => {
      const own = await withSkill()
      const { bin, program } = await claudeOn(own, 'added')
      const front = path.join(own, 'front')
      await mkdir(front)
      const both = [front, bin].join(path.delimiter)
      vi.mocked(answerTyped).mockImplementationOnce(async () => {
        await claudeOn(own, 'added', 'front')
        return 'y'
      })
      const ran = await start(own, claude, both)
      expect(toolsLines(ran)).toEqual(numbered('1', program))
      expect(ran.out.split('\n').at(-1)).toBe(`Claude Code is no longer where the list showed it, so nothing was started. ${BY_HAND}`)
      expect([starts(bin), starts(front)]).toEqual([[], []])
      await comesAgain(own, both, path.join(front, 'claude'))
    })

    it('a program that was taken away between the list and the typed line: the same line, and the next list has the command to copy', async () => {
      const own = await person()
      const { bin, program } = await claudeOn(own, 'added')
      vi.mocked(answerTyped).mockImplementationOnce(async () => {
        await rm(program)
        return '2'
      })
      const ran = await start(own, claude, bin)
      expect(ran.out.split('\n').slice(-2)).toEqual([`Claude Code is no longer where the list showed it, so nothing was started. ${BY_HAND}`, say.leftOut([{ number: '1' }], true, startAgain(claude.dir))])
      expect(await kept(own)).toEqual({ declined: { 'skill-claude': true } })
    })
  })

  describe('a no is kept as for every thing', () => {
    it.each([
      ['Enter alone', '', (app: App) => say.nothingSetUp([{ number: '1' }, { number: '2' }], true, startAgain(app.dir)), { 'skill-claude': true, 'tools-claude': true }],
      ['n', 'n', (app: App) => say.nothingSetUp([{ number: '1' }, { number: '2' }], true, startAgain(app.dir)), { 'skill-claude': true, 'tools-claude': true }],
    ])('%s keeps it in the one write of the other noes and starts nothing; the next list shows "--" and "you said no before"; --ask gives it its number again, and --connect passes over the no and says the command to copy', async (_what, line, said, declined) => {
      const own = await person()
      const { bin, program } = await claudeOn(own, 'added')
      answers(line)
      const ran = await start(own, claude, bin)
      expect(ran.out.split('\n').at(-1)).toBe(said(claude))
      expect(changeNoes).toHaveBeenCalledTimes(1)
      expect(await kept(own)).toEqual({ declined })
      expect(ran.err).not.toContain(WAIT)
      const next = await start(own, claude, bin)
      expect(next.all).not.toContain('Type y and Enter')
      noAnswer()
      expect(toolsLines(await start(own, claude, bin, ['--ask']))).toEqual(numbered('2', program))
      const connected = await start(own, claude, bin, ['--connect'])
      expect(connected.out.split('\n').slice(-1)).toEqual([say.tools('claude')])
      expect(addToClaude).not.toHaveBeenCalled()
      expect(starts(bin)).toEqual([])
    })

    it('numbers that leave it out keep its no with the line "Left out:", and the list of a later start that has another number shows it with "--"', async () => {
      const own = await person()
      await mkdir(path.join(homeOf(own), '.codex'))
      const { bin } = await claudeOn(own, 'added')
      answers('1')
      const ran = await start(own, three, bin)
      expect(ran.out.split('\n').at(-1)).toBe(say.leftOut(['2', '3', '4', '5'].map((number) => ({ number })), true, startAgain(three.dir)))
      expect(changeNoes).toHaveBeenCalledTimes(1)
      expect(await kept(own)).toEqual({ declined: { 'tools-claude': true, 'skill-codex': true, 'tools-codex': true, 'skill-kiro': true } })
      await rm(skillOf(own), { recursive: true })
      noAnswer()
      expect(toolsLines(await start(own, three, bin))[0]).toBe('    --  tools (MCP): not known; you said no before')
      expect(starts(bin)).toEqual([])
    })
  })

  it('a line that is no answer, a line typed before the list and no answer at all start nothing and keep nothing', async () => {
    const own = await withSkill()
    const { bin } = await claudeOn(own, 'added')
    answers('maybe')
    expect((await start(own, claude, bin)).out.split('\n').at(-1)).toBe('Not y or a number of the list: nothing was written.')
    vi.mocked(typedBefore).mockResolvedValueOnce(true)
    noAnswer()
    const ahead = await start(own, claude, bin)
    expect(ahead.err).toContain(say.typedBefore)
    expect(ahead.out.split('\n').at(-1)).toBe(say.nobody)
    noAnswer()
    expect((await start(own, claude, bin)).out.split('\n').at(-1)).toBe(say.nobody)
    expect(addToClaude).not.toHaveBeenCalled()
    expect([starts(bin), await kept(own)]).toEqual([[], undefined])
  })

  it('a thing before it and a thing after it that are refused do not stop it, and it stops none: with y each thing has its line, in the order of the numbers', async () => {
    const own = await person()
    for (const folder of ['.codex', '.kiro']) await mkdir(path.join(homeOf(own), folder))
    const { bin } = await claudeOn(own, 'added')
    vi.mocked(answerTyped).mockImplementationOnce(async () => {
      await mkdir(skillOf(own), { recursive: true })
      await writeFile(path.join(skillOf(own), 'README.md'), 'came while the list stood')
      await writeFile(fileOf(own, 'codex'), '# came while the list stood\n')
      return 'y'
    })
    const ran = await start(own, three, bin)
    const installed = (agent: 'codex' | 'kiro', name: string): string => installedSaid({ dir: skillOf(own, agent), files: Array.from({ length: files }, () => ''), replaced: false }, agent, name)
    expect(ran.out.split('\n').slice(-7)).toEqual([
      say.notTheSkill(skillOf(own)),
      ADDED,
      installed('codex', 'Codex CLI'),
      say.toolsNotAdded(fileOf(own, 'codex'), 'codex', 'changed'),
      installed('kiro', 'Kiro CLI'),
      say.entryAdded(fileOf(own, 'kiro')),
      'A new session of each agent picks these up.',
    ])
    expect(starts(bin)).toHaveLength(1)
    expect(await kept(own)).toEqual({ claudeTools: 'added' })
  })

  it.each<[Way, string[]]>([
    ['added', [ADDED, 'A new session of Claude Code picks it up.']],
    ['already', ['Claude Code already has a server named superglass. Start does not know what it runs, and changed nothing.']],
  ])('where the small file of the home cannot be written (the program: %s) the line of how it ended is said all the same, one line under it says that start could not keep it and names the file, nothing is kept, and the number comes again', async (way, [ended, ...after]) => {
    const own = await withSkill()
    const { bin, program } = await claudeOn(own, way)
    const file = settingsFile(homeOf(own))
    await mkdir(path.dirname(file))
    await writeFile(file, '{}')
    await chmod(file, 0o444)
    answers('y')
    const ran = await start(own, claude, bin)
    const notKept = `Start could not keep this in ${file}, so the list gives the number again at the next start.`
    expect(ran.out.split('\n').slice(-2 - after.length)).toEqual([ended, notKept, ...after])
    expect(say.claudeNotKept(file)).toBe(notKept)
    expect(await kept(own)).toEqual({})
    expect(await readdir(path.dirname(file))).toEqual([path.basename(file)])
    noAnswer()
    expect(toolsLines(await start(own, claude, bin))).toEqual(numbered('1', program))
  })

  /** The text of the small file without the line of that key, and without the comma before it where it was the last line. */
  function withoutTheLine(text: string): string {
    const lines = text.split('\n')
    const at = lines.findIndex((line) => line.includes('"claudeTools"'))
    if (!lines[at].endsWith(',')) lines[at - 1] = lines[at - 1].replace(/,$/, '')
    lines.splice(at, 1)
    return lines.join('\n')
  }

  it('docs/cli.md says that the number does not come again after either end, which line of the small file brings it back, and that one line says where that file cannot be written; with that line taken out, as the first line of the file and as the last, the list gives the number again and a no beside it still stands', async () => {
    const page = (await readFile(fileURLToPath(new URL('../../docs/cli.md', import.meta.url)), 'utf8')).replace(/\s+/g, ' ')
    expect(page).toContain(
      'After Claude Code added the tools, or said that it already has a server under their name, the list gives no number for them again, not with `--ask` either: to get the number back, take the line `"claudeTools"` out of `~/.superglass/settings.json`, and the comma before it if it is the last line.',
    )
    expect(page).toContain('Where `start` cannot write that file, one line says so, and the list gives the number again at the next start.')
    // It is the first line where it is kept before the no; the last where the no stood before it.
    for (const lines of [['2'], ['n', '2']]) {
      const own = await person()
      const { bin, program } = await claudeOn(own, 'added')
      for (const [nth, line] of lines.entries()) {
        answers(line)
        await start(own, claude, bin, nth === 0 ? [] : ['--ask'])
      }
      const file = settingsFile(homeOf(own))
      const text = await readFile(file, 'utf8')
      expect(Object.keys(JSON.parse(text) as object)).toEqual(lines.length === 1 ? ['claudeTools', 'declined'] : ['declined', 'claudeTools'])
      noAnswer()
      expect(toolsLines(await start(own, claude, bin, ['--ask']))[0]).toBe('    ok  tools (MCP): added')
      await writeFile(file, withoutTheLine(text))
      expect(await kept(own)).toEqual({ declined: { 'skill-claude': true } })
      noAnswer()
      expect(toolsLines(await start(own, claude, bin, ['--ask']))).toEqual(numbered('2', program))
      expect(starts(bin)).toHaveLength(1)
    }
  })

  describe('where nothing is asked at the list, no program is looked for and none is started: every line is the one of a start with no such program', () => {
    it.each<[string, string[], boolean]>([
      ['--connect at a terminal', ['--connect'], true],
      ['--connect through a pipe', ['--connect'], false],
      ['a pipe', [], false],
      ['--no-connect', ['--no-connect'], true],
      ['--json', ['--json'], true],
    ])('%s', async (_what, more, terminal) => {
      const [own, plain] = [await person(), await person()]
      for (const each of [own, plain]) for (const folder of ['.codex', '.kiro']) await mkdir(path.join(homeOf(each), folder))
      const { bin } = await claudeOn(own, 'added')
      const ran = await start(own, three, bin, more, terminal)
      const base = await start(plain, three, undefined, more, terminal)
      expect(ran.all.replaceAll(own, plain)).toBe(base.all)
      expect(ran.code).toBe(base.code)
      expect(findClaude).not.toHaveBeenCalled()
      expect(addToClaude).not.toHaveBeenCalled()
      expect(answerTyped).not.toHaveBeenCalled()
      expect(starts(bin)).toEqual([])
      expect(await listFiles(homeOf(own))).toEqual(await listFiles(homeOf(plain)))
    })

    it('where no home folder is known', async () => {
      const own = await person()
      const { bin } = await claudeOn(own, 'added')
      const named = path.relative(process.cwd(), own)
      for (const more of [[], ['--connect']]) {
        const ran = await arch3d(named, ['start', '--dir', claude.dir, ...more], { cwd: own, env: { SUPERGLASS_PORT: String(claude.server.port), PATH: bin }, terminal: true })
        expect(ran.out.split('\n').at(-1)).toBe(say.noHome)
        expect(ran.all).not.toContain('Type y and Enter')
      }
      expect(findClaude).not.toHaveBeenCalled()
      expect(addToClaude).not.toHaveBeenCalled()
      expect([starts(bin), await readdir(homeOf(own))]).toEqual([[], []])
    })
  })
})
