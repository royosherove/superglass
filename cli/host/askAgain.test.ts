import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../../server'
import { MCP_FILES } from '../../src/api/connect'
import type { McpFileAgent } from '../../src/api/connect'
import { TECH } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { commandName } from './installed'
import { SKILL_TARGETS } from '../skill'
import { answerTyped } from './answer'
import { NOTE_MOST } from './found'
import { NOT_CHOSEN } from './list'
import { keepNo, settingsFile } from './saidNo'
import { arch3d, homeOf, testServer } from './testing'
import { offerWords as say, startWords } from './words'

/**
 * `superglass start --ask`: the list at a terminal with a number at every thing that can be set up, also at what
 * the person said no to before, and what the one typed line then does to the noes that the home keeps. Every
 * row has a home of its own; the agents are stand-ins.
 */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))
vi.mock('./answer', () => ({ answerTyped: vi.fn(async () => ''), typedBefore: vi.fn(async () => false) }))
// The three calls that touch the file of the noes are counted; each still does what it does.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  return { ...fs, readFileSync: vi.fn(fs.readFileSync), writeFileSync: vi.fn(fs.writeFileSync), renameSync: vi.fn(fs.renameSync) }
})

interface App {
  server: RunningServer
  dir: string
}

let root: string
let made = 0
const apps: App[] = []
/** An app that finds Claude Code, Codex CLI and Kiro CLI: five things with a number in a home that holds their empty folders. */
let three: App
/** An app that finds Claude Code alone: its skill is the one thing with a number. */
let one: App

/** An app whose server finds these stand-ins, on a workspace of its own under a folder of this name, or on `dir`. */
async function appWith(found: string[], name = 'app', dir?: string): Promise<App> {
  const base = path.join(root, `${name}-${made++}`)
  const app = { server: await testServer(base, dir ?? path.join(base, 'diagrams'), { found }), dir: dir ?? path.join(base, 'diagrams') }
  apps.push(app)
  return app
}

/** A person: the root of a home of their own, in which Codex CLI and Kiro CLI each have a folder that holds nothing. */
async function person(): Promise<string> {
  const own = path.join(root, `person-${made++}`)
  for (const folder of ['.codex', '.kiro']) await mkdir(path.join(homeOf(own), folder), { recursive: true })
  return own
}

/** `start` on the app's own workspace, at a terminal unless `terminal` is false. */
function start(own: string, more: string[] = [], terminal = true, app = three): ReturnType<typeof arch3d> {
  return arch3d(own, ['start', '--dir', app.dir, ...more], { env: { SUPERGLASS_PORT: String(app.server.port) }, terminal })
}

const answers = (line: string): void => void vi.mocked(answerTyped).mockResolvedValueOnce(line)
/** Nobody answers the list: the input ended. */
const noAnswer = (): void => void vi.mocked(answerTyped).mockResolvedValueOnce(null)
const skillOf = (own: string, agent: keyof typeof SKILL_TARGETS = 'claude'): string => path.join(homeOf(own), SKILL_TARGETS[agent].folder, TECH.skill.written)
const fileOf = (own: string, agent: McpFileAgent): string => path.join(homeOf(own), ...MCP_FILES[agent].file)
const kept = (own: string): string => settingsFile(homeOf(own))
const noes = async (own: string): Promise<unknown> => JSON.parse(await readFile(kept(own), 'utf8'))

/** A no to each of the five things, beside keys that are not this piece's. */
const EVERY_NO = { 'skill-claude': true, 'skill-codex': true, 'tools-codex': true, 'skill-kiro': true, 'tools-kiro': true }
const OTHER_KEYS = { theme: 'dark', declined: { other: 'kept' } }

/** Lays the file of the noes with this text. */
async function lay(own: string, text: string): Promise<void> {
  await mkdir(path.dirname(kept(own)), { recursive: true })
  await writeFile(kept(own), text)
}

/** A person whose home keeps a no to each of the five things. */
async function refusedAll(): Promise<string> {
  const own = await person()
  await lay(own, JSON.stringify({ ...OTHER_KEYS, declined: { ...OTHER_KEYS.declined, ...EVERY_NO } }))
  return own
}

/** Everything under a folder, no link followed: each path with its kind and mode, and the bytes of each plain file. */
async function standing(folder: string): Promise<Record<string, string>> {
  const all: Record<string, string> = {}
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    const at = path.join(entry.parentPath, entry.name)
    const is = await lstat(at)
    all[path.relative(folder, at)] = [is.mode, is.isFile() ? (await readFile(at)).toString('base64') : ''].join(' ')
  }
  return all
}

/** How often the file of the noes was read, a new file was written beside it, and a file took its place. Where Claude Code is found, the list reads the file once for what is kept of its tools; a write reads it once more. */
function touched(own: string): number[] {
  const file = kept(own)
  return [
    vi.mocked(readFileSync).mock.calls.filter(([read]) => read === file).length,
    vi.mocked(writeFileSync).mock.calls.filter(([written]) => String(written).startsWith(`${file}.`)).length,
    vi.mocked(renameSync).mock.calls.filter(([, to]) => to === file).length,
  ]
}

/** The lines of the list that begin a thing: its number, "ok" or "--", and what stands. */
const things = (ran: { err: string }): string[] => ran.err.match(/^ {4}\S.*$/gm) ?? []

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'start-ask-'))
  three = await appWith(['claude', 'codex', 'kiro'])
  one = await appWith(['claude'])
})

beforeEach(() => {
  vi.clearAllMocks()
  // An answer that a row laid and did not use is no answer of the next row.
  vi.mocked(answerTyped).mockReset().mockResolvedValue('')
})

afterAll(async () => {
  for (const { server } of apps) await server.close()
  await rm(root, { recursive: true, force: true })
})

describe('start --ask shows the list again', () => {
  it('after kept noes a plain start shows "--" and "you said no before" at those things; with --ask the list is that of a home that keeps no no, to the letter, with the question for all five', async () => {
    const own = await person()
    noAnswer()
    const first = await start(own)
    expect(first.err).toContain('\nSet up all 5? Type y and Enter.\n')
    expect(keepNo(homeOf(own), { skill: 'codex' }, { tools: 'kiro' })).toBe(true)
    const before = await standing(homeOf(own))

    noAnswer()
    const plain = await start(own)
    expect(things(plain).filter((line) => line.startsWith('    --  ') && line.endsWith('you said no before'))).toEqual(['    --  skill: missing; you said no before', '    --  tools (MCP): missing; you said no before'])
    expect(plain.err).toContain('\nSet up all 3? Type y and Enter.\n')

    noAnswer()
    const again = await start(own, ['--ask'])
    expect(again.err).toBe(first.err)
    expect(again.err).not.toContain('you said no before')
    expect([again.code, again.out]).toEqual([first.code, first.out])
    expect(again.out.split('\n').at(-1)).toBe(say.nobody)
    // Nobody answered: nothing is written, nothing is kept and nothing is taken away.
    expect(await standing(homeOf(own))).toEqual(before)
    // The negative form is a start without the option.
    noAnswer()
    expect((await start(own, ['--no-ask'])).err).toBe(plain.err)
  })

  it.each([' Y ', 'yes'])('the line "%s" at --ask sets up every thing, each file to the byte what a start writes in a home that keeps no no, and the no to each is gone from the file while every other key stays', async (line) => {
    const [own, twin] = [await refusedAll(), await person()]
    answers(line)
    const ran = await start(own, ['--ask'])
    answers('y')
    const plain = await start(twin)
    expect(ran.out.replaceAll(homeOf(own), homeOf(twin))).toBe(plain.out)
    expect(ran.out.split('\n').at(-1)).toBe('A new session of each agent picks these up.')
    expect(ran.code).toBe(plain.code)
    for (const folder of ['.claude', '.agents', '.codex', '.kiro']) expect(await standing(path.join(homeOf(own), folder))).toEqual(await standing(path.join(homeOf(twin), folder)))
    expect(Object.keys(await standing(skillOf(own, 'kiro'))).length).toBeGreaterThan(1)
    expect(await noes(own)).toEqual(OTHER_KEYS)
    expect(touched(own)).toEqual([2, 1, 1])
    // Every thing is there now: no start shows a list.
    expect((await start(own)).err).toBe((await start(twin)).err)
    expect(answerTyped).toHaveBeenCalledTimes(2)
  })

  it('numbers at --ask set up those things alone: their noes go and the noes of the others are kept, in one write of the file: one read, one new file and one rename, after the one read of the list', async () => {
    const own = await refusedAll()
    answers('1, 3')
    const ran = await start(own, ['--ask'])
    expect(touched(own)).toEqual([2, 1, 1])
    expect(await noes(own)).toEqual({ ...OTHER_KEYS, declined: { ...OTHER_KEYS.declined, 'skill-codex': true, 'skill-kiro': true, 'tools-kiro': true } })
    expect(ran.out.split('\n').at(-1)).toMatch(/^Left out: 2, 4, 5\. Start does not offer them again\. /)
    expect([await readdir(skillOf(own)), await readdir(path.join(homeOf(own), '.codex')), await readdir(path.join(homeOf(own), '.kiro'))]).toEqual([expect.arrayContaining(['SKILL.md']), ['config.toml'], []])
    // A plain start then has nothing to offer: what was set up is there, and the rest has its no.
    const next = await start(own)
    expect(next.err).not.toContain('Type y and Enter')
    expect(next.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
    expect(answerTyped).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['Enter alone', ''],
    ['the letter n', 'n'],
    ['the word no, in capitals and between blanks', ' NO '],
  ])('%s at --ask is a no to every thing with a number: each no is kept, none is taken away, and nothing is written for an agent', async (_, line) => {
    const own = await person()
    await lay(own, JSON.stringify({ ...OTHER_KEYS, declined: { ...OTHER_KEYS.declined, 'skill-codex': true, 'tools-kiro': true } }))
    answers(line)
    const ran = await start(own, ['--ask'])
    expect(ran.out.split('\n').at(-1)).toMatch(/^Nothing was set up\. Start does not offer these again\. /)
    expect(await noes(own)).toEqual({ ...OTHER_KEYS, declined: { ...OTHER_KEYS.declined, ...EVERY_NO } })
    expect(touched(own)).toEqual([2, 1, 1])
    expect((await readdir(homeOf(own))).sort()).toEqual(['.codex', '.kiro', path.dirname(TECH.homeSettings.written)])
    expect([await readdir(path.join(homeOf(own), '.codex')), await readdir(path.join(homeOf(own), '.kiro'))]).toEqual([[], []])

    // Where each no stands already, no key would change: nothing is written.
    vi.clearAllMocks()
    const before = await stat(kept(own))
    answers(line)
    expect((await start(own, ['--ask'])).out.split('\n').at(-1)).toBe(ran.out.split('\n').at(-1))
    expect(touched(own)).toEqual([2, 0, 0])
    expect([(await stat(kept(own))).ino, (await stat(kept(own))).mtimeMs]).toEqual([before.ino, before.mtimeMs])
  })

  it.each([
    ['a word', 'maybe', NOT_CHOSEN],
    ['a number that was not shown', '9', NOT_CHOSEN],
    ['no answer', null, say.nobody],
  ])('%s at --ask writes nothing, keeps nothing and takes nothing away: the home stays byte for byte', async (_, line, said) => {
    const own = await refusedAll()
    const before = await standing(homeOf(own))
    const file = await stat(kept(own))
    vi.mocked(answerTyped).mockResolvedValueOnce(line)
    const ran = await start(own, ['--ask'])
    expect(ran.err).toContain('\nSet up all 5? Type y and Enter.\n')
    expect(ran.out.split('\n').at(-1)).toBe(said)
    expect(await standing(homeOf(own))).toEqual(before)
    expect([(await stat(kept(own))).ino, (await stat(kept(own))).mtimeMs]).toEqual([file.ino, file.mtimeMs])
    expect(touched(own)).toEqual([1, 0, 0])
  })

  it('a thing that was picked at --ask and whose file changed between the list and the typed line is not written, its no is gone all the same, and the next plain start gives it its number', async () => {
    const own = await person()
    await mkdir(path.dirname(fileOf(own, 'kiro')))
    await writeFile(fileOf(own, 'kiro'), '{}')
    expect(keepNo(homeOf(own), { tools: 'kiro' }, { skill: 'kiro' })).toBe(true)
    const edited = '{"mcpServers": {"mine": {}}}'
    vi.mocked(answerTyped).mockImplementationOnce(async () => {
      await writeFile(fileOf(own, 'kiro'), edited)
      return '5'
    })
    const ran = await start(own, ['--ask'])
    expect(ran.out.split('\n').slice(-2)).toEqual([say.toolsNotAdded(fileOf(own, 'kiro'), 'kiro', 'changed'), expect.stringMatching(/^Left out: 1, 2, 3, 4\. /)])
    expect(await readFile(fileOf(own, 'kiro'), 'utf8')).toBe(edited)
    expect(await noes(own)).toEqual({ declined: { 'skill-claude': true, 'skill-codex': true, 'tools-codex': true, 'skill-kiro': true } })
    noAnswer()
    const next = await start(own)
    expect(things(next).filter((thing) => /^ {4}\d/.test(thing))).toEqual(['    1   tools (MCP): missing. A yes adds one entry to'])
  })

  it('a yes where no no is kept writes no file and makes no folder for the noes', async () => {
    const own = await person()
    answers('y')
    await start(own, ['--ask'])
    expect((await readdir(homeOf(own))).sort()).toEqual(['.agents', '.claude', '.codex', '.kiro'])
    expect(touched(own)).toEqual([0, 0, 0])
  })

  it('a no to the skill from before each agent had a key of its own: the skill for one agent is picked, that key goes, and each other agent keeps its no under its own key, found on this computer or not; the tools of none', async () => {
    const own = await person()
    await lay(own, JSON.stringify({ declined: { skill: true } }))
    expect((await start(own, [], true, one)).err).not.toContain('Type y and Enter')
    vi.clearAllMocks()
    answers('y')
    const ran = await start(own, ['--ask'], true, one)
    expect(ran.err).toContain('\nSet it up? Type y and Enter.\n')
    expect(await readdir(skillOf(own))).toContain('SKILL.md')
    expect(await noes(own)).toEqual({ declined: { 'skill-codex': true, 'skill-kiro': true } })
    expect(touched(own)).toEqual([2, 1, 1])
  })

  it.each<[string, (file: string) => Promise<void>]>([
    ['the person made read-only', (file) => chmod(file, 0o444)],
    ['is a link', async (file) => (await writeFile(`${file}.elsewhere`, await readFile(file)), await rm(file), symlink(`${file}.elsewhere`, file))],
    ['is larger than its bound', async (file) => writeFile(file, (await readFile(file, 'utf8')).padEnd(NOTE_MOST + 1))],
  ])('a file of the noes that %s is left byte for byte at --ask: the thing that was picked is set up, and start ends as ever', async (_, turn) => {
    const [own, twin] = [await person(), await person()]
    await lay(own, JSON.stringify({ declined: { 'skill-claude': true } }))
    await turn(kept(own))
    const before = await standing(path.dirname(kept(own)))
    answers('y')
    const ran = await start(own, ['--ask'], true, one)
    answers('y')
    const plain = await start(twin, [], true, one)
    expect([ran.code, ran.out.replaceAll(homeOf(own), homeOf(twin))]).toEqual([plain.code, plain.out])
    expect(await standing(skillOf(own))).toEqual(await standing(skillOf(twin)))
    expect(await standing(path.dirname(kept(own)))).toEqual(before)
    expect(touched(own).slice(1)).toEqual([0, 0])
  })

  it('where no thing has a number --ask shows no list and asks nothing: start says what it says in a home that keeps no no, also the line of a file of tools that was left where a no is kept for those tools', async () => {
    const own = await person()
    answers('y')
    await start(own)
    const whole = await start(own)
    const again = await start(own, ['--ask'])
    expect([again.code, again.out, again.err]).toEqual([whole.code, whole.out, whole.err])
    expect(again.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])

    await writeFile(fileOf(own, 'kiro'), 'no JSON')
    const line = say.toolsLeft('Kiro CLI', 'kiro', fileOf(own, 'kiro'), 'form')
    expect((await start(own)).out.split('\n').at(-1)).toBe(line)
    expect(keepNo(homeOf(own), { tools: 'kiro' })).toBe(true)
    const before = await standing(homeOf(own))
    expect((await start(own)).out.split('\n').at(-1)).toBe(startWords.agentNative)
    const asked = await start(own, ['--ask'])
    expect(asked.out.split('\n').slice(-3)).toEqual([startWords.agentNative, '', line])
    expect(asked.err).toBe(whole.err)
    expect(await standing(homeOf(own))).toEqual(before)
    expect(answerTyped).toHaveBeenCalledTimes(1)
  })
})

describe('--ask does something only where the list can come', () => {
  /** Two people whose homes are laid the same, with two kept noes. */
  async function twins(): Promise<[string, string]> {
    const both: [string, string] = [await person(), await person()]
    for (const own of both) await lay(own, JSON.stringify({ declined: { 'skill-codex': true, 'tools-kiro': true } }))
    return both
  }

  it.each<[string, string[], boolean]>([
    ['through a pipe', [], false],
    ['with --connect through a pipe', ['--connect'], false],
    ['with --connect at a terminal', ['--connect'], true],
    ['with --no-connect', ['--no-connect'], true],
    ['with --json', ['--json'], true],
    ['with --json and --connect', ['--json', '--connect'], true],
    ['where another port is asked for the workspace that runs', ['--port', '0'], true],
  ])('%s it is ignored: each stream, the home and how start ends are those of the same start without it', async (_, more, terminal) => {
    const [own, twin] = await twins()
    const without = await start(own, more, terminal)
    const withIt = await start(twin, [...more, '--ask'], terminal)
    const same = (said: string): string => said.replaceAll(homeOf(twin), homeOf(own))
    expect([withIt.code, same(withIt.out), same(withIt.err)]).toEqual([without.code, without.out, without.err])
    expect(await standing(homeOf(twin))).toEqual(await standing(homeOf(own)))
    expect(withIt.all).not.toContain('Type y and Enter')
    expect(answerTyped).not.toHaveBeenCalled()
  })

  it('where the app shows another folder than was asked for, and where no home folder is known, it is ignored as well', async () => {
    const [own, twin] = await twins()
    const env = { SUPERGLASS_PORT: String(three.server.port) }
    const elsewhere = ['start', '--dir', path.join(root, 'another-folder')]
    const refused = [await arch3d(own, elsewhere, { env, terminal: true }), await arch3d(twin, [...elsewhere, '--ask'], { env, terminal: true })]
    expect(refused[0].code).toBe(EXIT.refused)
    expect([refused[1].code, refused[1].out, refused[1].err]).toEqual([refused[0].code, refused[0].out, refused[0].err])

    const named = [own, twin].map((person) => path.relative(process.cwd(), person))
    const nowhere = [await arch3d(named[0], ['start', '--dir', three.dir], { cwd: own, env, terminal: true }), await arch3d(named[1], ['start', '--dir', three.dir, '--ask'], { cwd: twin, env, terminal: true })]
    expect(nowhere[0].out.split('\n').at(-1)).toBe(say.noHome)
    expect([nowhere[1].code, nowhere[1].out, nowhere[1].err]).toEqual([nowhere[0].code, nowhere[0].out, nowhere[0].err])
    expect(await standing(homeOf(twin))).toEqual(await standing(homeOf(own)))
    expect(answerTyped).not.toHaveBeenCalled()
  })

  it('is an option of start alone, and the help of start says it in its usage and in one line under Options', async () => {
    expect((await arch3d(root, ['serve', '--ask'])).code).toBe(EXIT.usage)
    const help = (await arch3d(root, ['start', '--help'])).out
    expect(help).toContain('[--no-open] [--ask] [--connect | --no-connect]')
    expect(help).toMatch(/^ {2}--ask {2,}at a terminal, list everything that can be set up again, also what you said no to\n {2}--connect /m)
  })
})

describe('the line after a no names the one command that shows the whole list again', () => {
  const cmd = commandName()
  const numbered = (...numbers: string[]): { number: string }[] => numbers.map((number) => ({ number }))
  /** The words of the command that a line ends in, as a shell takes them: a word between single quotes is one word. */
  function typed(line: string): string[] {
    const from = line.indexOf(`${cmd} `)
    expect(from).toBeGreaterThanOrEqual(0)
    return [...line.slice(from + cmd.length + 1).matchAll(/'([^']*)'|(\S+)/g)].map(([, inQuotes, bare]) => inQuotes ?? bare)
  }

  it('to the letter, for one thing and for several; where the noes were not kept the line ends after its first sentence', () => {
    const again = `${cmd} start`
    expect(say.nothingSetUp(numbered('1'), true, again)).toBe(`Nothing was set up. Start does not offer it again. To see the whole list again: ${cmd} start --ask`)
    expect(say.nothingSetUp(numbered('1', '2'), true, again)).toBe(`Nothing was set up. Start does not offer these again. To see the whole list again: ${cmd} start --ask`)
    expect(say.leftOut(numbered('4'), true, again)).toBe(`Left out: 4. Start does not offer it again. To see the whole list again: ${cmd} start --ask`)
    expect(say.leftOut(numbered('2', '4'), true, again)).toBe(`Left out: 2, 4. Start does not offer them again. To see the whole list again: ${cmd} start --ask`)
    expect([say.nothingSetUp(numbered('1'), false, again), say.nothingSetUp(numbered('1', '2'), false, again)]).toEqual(['Nothing was set up.', 'Nothing was set up.'])
    expect([say.leftOut(numbered('4'), false, again), say.leftOut(numbered('2', '4'), false, again)]).toEqual(['Left out: 4.', 'Left out: 2, 4.'])
  })

  it('a start with no --dir on the usual port is named bare; the line, typed as it stands, shows the whole list', async () => {
    const own = await person()
    const home = await appWith(['claude', 'codex', 'kiro'], 'home', path.join(homeOf(own), TECH.homeFolder.written))
    const env = { SUPERGLASS_PORT: String(home.server.port) }
    answers('n')
    const ran = await arch3d(own, ['start'], { env, terminal: true })
    const line = ran.out.split('\n').at(-1) ?? ''
    expect(line).toBe(`Nothing was set up. Start does not offer these again. To see the whole list again: ${cmd} start --ask`)
    expect(typed(line)).toEqual(['start', '--ask'])
    noAnswer()
    const again = await arch3d(own, typed(line), { env, terminal: true })
    expect(again.err).toContain('\nSet up all 5? Type y and Enter.\n')
    expect(again.err).not.toContain('you said no before')
  })

  it('a start that was given --dir and found the app on another port is named with both: the line, typed as it stands, reaches the same app and shows the whole list', async () => {
    const own = await person()
    const port = String(three.server.port)
    answers('1')
    const ran = await arch3d(own, ['start', '--dir', three.dir, '--port', port], { terminal: true })
    const line = ran.out.split('\n').at(-1) ?? ''
    expect(line).toBe(`Left out: 2, 3, 4, 5. Start does not offer them again. To see the whole list again: ${cmd} start --dir ${three.dir} --port ${port} --ask`)
    expect(typed(line)).toEqual(['start', '--dir', three.dir, '--port', port, '--ask'])
    noAnswer()
    const again = await arch3d(own, typed(line), { terminal: true })
    expect(again.err).toContain('\nSet up all 4? Type y and Enter.\n')
    expect(again.err).not.toContain('you said no before')
  })

  it('a folder with a blank is quoted for the shell: the line, typed as it stands, shows the list of that app', async () => {
    const own = await person()
    const blank = await appWith(['claude'], 'my diagrams')
    answers('')
    const ran = await start(own, [], true, blank)
    const line = ran.out.split('\n').at(-1) ?? ''
    expect(line).toBe(`Nothing was set up. Start does not offer it again. To see the whole list again: ${cmd} start --dir '${blank.dir}' --ask`)
    expect(typed(line)).toEqual(['start', '--dir', blank.dir, '--ask'])
    noAnswer()
    const again = await arch3d(own, typed(line), { env: { SUPERGLASS_PORT: String(blank.server.port) }, terminal: true })
    expect(again.err).toContain('\nSet it up? Type y and Enter.\n')
  })
})
