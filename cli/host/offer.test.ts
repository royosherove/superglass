import { execFileSync } from 'node:child_process'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { closeSync, constants, openSync } from 'node:fs'
import { appendFile, chmod, link, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../../server'
import { entryForms, MCP_FILES } from '../../src/api/connect'
import type { McpFileAgent } from '../../src/api/connect'
import { NAME, TECH } from '../../src/name.mjs'
import { mcpConfig } from '../commands/running'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { entryLines } from '../mcpFile'
import { cliScript, packageRoot, skillDir } from '../paths'
import { earlierPlaceSaid, installedSaid, listFiles, NEW_SESSION, SKILL_TARGETS } from '../skill'
import { answerTyped, typedBefore } from './answer'
import { commandName } from './installed'
import { listOf, NOT_CHOSEN } from './list'
import type { ListedAgent } from './list'
import { offer } from './offer'
import { keepNo, saidNo, settingsFile } from './saidNo'
import { arch3d, homeOf, testServer } from './testing'
import { offerWords as say, startAgain, startWords } from './words'
import type { NotSetUp } from './words'

/**
 * What `superglass start` says and offers after its own lines: that an agent drives the app, and, at a terminal,
 * one list of the agents that the server found, with the skill and the tools (MCP) of each. Every row has a home
 * of its own; the agents are stand-ins.
 */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))
vi.mock('./answer', () => ({ answerTyped: vi.fn(async () => ''), typedBefore: vi.fn(async () => false) }))

const SKILL = TECH.skill.written
const EARLIER = TECH.skill.read.find((name) => name !== SKILL) ?? ''
/** The entry of this installation's MCP server, as `start` hands it to the offer. */
const ENTRY = mcpConfig(packageRoot())

let root: string
let made = 0
/** How many files an installation writes: the skill's own and the notes of this machine. */
let files: number
const servers: RunningServer[] = []

interface App {
  server: RunningServer
  dir: string
}

/** An app on a workspace of its own whose server finds the stand-ins of `found`; the chat starts with `first`. */
async function appWith(found: string[], first?: string): Promise<App> {
  const base = path.join(root, `app-${made++}`)
  const dir = path.join(base, 'diagrams')
  const server = await testServer(base, dir, { found, first })
  servers.push(server)
  return { server, dir }
}

/** A person: the root of a home of their own, which is there and holds nothing. */
async function person(): Promise<string> {
  const own = path.join(root, `person-${made++}`)
  await mkdir(homeOf(own), { recursive: true })
  return own
}

/** `start` on the app's own workspace, at a terminal unless `terminal` is false. */
function start(own: string, app: App, more: string[] = [], terminal = true): ReturnType<typeof arch3d> {
  return arch3d(own, ['start', '--dir', app.dir, ...more], { env: { SUPERGLASS_PORT: String(app.server.port) }, terminal })
}

const answers = (line: string): void => void vi.mocked(answerTyped).mockResolvedValueOnce(line)
/** Nobody answers the list: the input ended (Ctrl+D, a terminal that closed), or what came was thrown away as typed before the list stood. */
const noAnswer = (): void => void vi.mocked(answerTyped).mockResolvedValueOnce(null)
const skillOf = (own: string, agent = 'claude'): string => path.join(homeOf(own), SKILL_TARGETS[agent as 'claude'].folder, SKILL)
const install = (own: string, more: string[] = []): ReturnType<typeof arch3d> => arch3d(own, ['skill', 'install', '--target', 'claude', ...more])
const fileOf = (own: string, agent: McpFileAgent): string => path.join(homeOf(own), ...MCP_FILES[agent].file)
const NAMES = { claude: 'Claude Code', codex: 'Codex CLI', kiro: 'Kiro CLI' } as const
const SETTINGS = path.dirname(TECH.homeSettings.written)
/** What a start says last where it has nothing to offer: the one line, under an empty line. */
const NOTHING_SAID = ['', startWords.agentNative]
/** The noes that a home keeps. */
const declined = async (own: string): Promise<unknown> => JSON.parse(await readFile(settingsFile(homeOf(own)), 'utf8'))

/** The line of a skill that the list set up, with the agent by the name of the list. */
const installed = (own: string, agent: keyof typeof NAMES, replaced = false): string => installedSaid({ dir: skillOf(own, agent), files: Array.from({ length: files }, () => ''), replaced }, agent, NAMES[agent])

/** An agent as the list takes it for a home that holds nothing of it: its skill is missing, and its tools are its own command to copy (Claude Code) or lack its folder in the home. `more`: what stands otherwise. */
const listed = (own: string, id: keyof typeof NAMES, more: Partial<Pick<ListedAgent, 'skill' | 'tools'>> = {}): ListedAgent => ({
  id,
  name: NAMES[id],
  skill: { is: 'missing', folder: skillOf(own, id), files },
  tools: id === 'claude' ? { is: 'unknown' } : { is: 'noFolder' },
  ...more,
})

/** What standard error shows of a list: under an empty line the things, an empty line, the address of the `app` (no row opens a browser) and the question. */
function shown(agents: ListedAgent[], app?: App): string {
  const { things, question } = listOf(agents, cliScript())
  return ['', ...things, '', ...(app ? [say.address(`http://127.0.0.1:${app.server.port}`)] : []), ...question].join('\n')
}

/** A thing as the line of what was not set up names it. */
const notSetUp = (number: string): NotSetUp => ({ number })
/** What the line after a no ends in where the no was kept: the start of the row again, on the app's folder, with the option that shows the whole list. */
const listAgain = (app: App): string => `To see the whole list again: ${startAgain(app.dir)} --ask`

/** A person in whose home Codex CLI and Kiro CLI each have a folder that holds nothing. */
async function withFolders(): Promise<string> {
  const own = await person()
  for (const folder of ['.codex', '.kiro']) await mkdir(path.join(homeOf(own), folder))
  return own
}

/** The three agents of the list for such a home: five things, each with a number. */
const allMissing = (own: string): ListedAgent[] => [
  listed(own, 'claude'),
  listed(own, 'codex', { tools: { is: 'missing', file: fileOf(own, 'codex'), made: {} } }),
  listed(own, 'kiro', { tools: { is: 'missing', file: fileOf(own, 'kiro'), made: { folder: path.dirname(fileOf(own, 'kiro')) } } }),
]

/** Every file of a folder with its bytes, by its path under the folder. */
async function bytesOf(folder: string): Promise<Record<string, string>> {
  const held: Record<string, string> = {}
  for (const file of await listFiles(folder)) held[file] = (await readFile(path.join(folder, file))).toString('base64')
  return held
}

let claude: App
let none: App
/** An app that finds Claude Code, Codex CLI and Kiro CLI. */
let three: App
/** What `start` writes to standard error at a terminal before its lines, and how it ends on these servers: the same with an offer and without. */
let banner: string
let usual: number

/** What a run wrote to standard error after the lines of the start of every run: the offer's question, or nothing. */
const asks = (ran: { err: string }): string => (ran.err === banner ? '' : ran.err.startsWith(`${banner}\n`) ? ran.err.slice(banner.length + 1) : ran.err)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'start-offer-'))
  files = (await listFiles(skillDir())).length + 1
  claude = await appWith(['claude'])
  none = await appWith([])
  three = await appWith(['claude', 'codex', 'kiro'])
  const plain = await start(await person(), none, ['--no-connect'])
  banner = plain.err
  usual = plain.code
})

beforeEach(() => {
  // An answer that a row laid and did not use is no answer of the next row.
  vi.mocked(answerTyped).mockReset().mockResolvedValue('')
  // Nothing was typed before a list unless a row says so.
  vi.mocked(typedBefore).mockReset().mockResolvedValue(false)
})

afterAll(async () => {
  for (const server of servers) await server.close()
  await rm(root, { recursive: true, force: true })
})

describe('start says that an agent drives the app', () => {
  it('in one line under its own lines and an empty line, where no agent is found: nothing is asked and the home stays as it was', async () => {
    const own = await person()
    const ran = await start(own, none)
    expect(ran.code).toBe(usual)
    const lines = ran.out.split('\n')
    expect(lines.slice(-3)).toEqual([expect.stringMatching(/^Reached from: /), '', startWords.agentNative])
    expect(startWords.agentNative).toBe(`Superglass is agent-native: an agent drives it by the command line, the MCP server or the skill. To connect yours: ${commandName()} connect-agent`)
    expect(asks(ran)).toBe('')
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it('in the two refusals too, which offer nothing: another folder than the app shows, and another port for the workspace that runs', async () => {
    const own = await person()
    for (const args of [['start', '--dir', path.join(root, 'another-folder')], ['start', '--dir', claude.dir, '--port', '0']]) {
      const ran = await arch3d(own, args, { env: { SUPERGLASS_PORT: String(claude.server.port) }, terminal: true })
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
      expect(asks(ran)).toBe('')
    }
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it('never with --json: nothing is asked at a terminal and nothing is written, and the object of today gains what the offer found', async () => {
    const own = await person()
    const ran = await start(own, claude, ['--json'])
    expect(Object.keys(ran.json()).sort()).toEqual(['app', 'offer', 'opened', 'report', 'started', 'url', 'workspace'])
    expect(ran.json().offer).toEqual([{ agent: 'claude', name: 'Claude Code', skill: { is: 'missing', dir: skillOf(own), files } }])
    expect(ran.out).not.toContain(startWords.agentNative)
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })
})

describe('start shows one list of the agents it finds, at a terminal', () => {
  const cmd = commandName()

  it('under every line of its own, on standard error: each agent found with its skill and its tools (MCP), what a yes writes and where, the command of Claude Code to copy with no number where its program is not on the PATH, what an entry runs, the address of the app and the question for the 4 things with a number', async () => {
    const own = await withFolders()
    for (const agent of ['codex', 'kiro']) expect((await arch3d(own, ['skill', 'install', '--target', agent])).code).toBe(EXIT.ok)
    await appendFile(path.join(skillOf(own, 'kiro'), 'reference.md'), '\nA line of my own.')
    await mkdir(path.dirname(fileOf(own, 'kiro')))
    await writeFile(fileOf(own, 'kiro'), '{}')
    const ran = await start(own, three)
    const block = [
      '',
      'Superglass is agent-native: an agent drives it by the',
      'command line, the MCP server or the skill. Found here:',
      '',
      '  Claude Code',
      `    1   skill: missing. A yes copies ${files} files to`,
      `        ${skillOf(own)}`,
      '    --  tools (MCP): by its own command:',
      `        claude mcp add --scope user superglass -- node ${JSON.stringify(cliScript())} mcp`,
      '  Codex CLI',
      '    ok  skill: this version',
      '    2   tools (MCP): missing. A yes makes this file:',
      `        ${fileOf(own, 'codex')}`,
      '  Kiro CLI',
      `    3   skill: other version. A yes updates ${files} files in`,
      `        ${skillOf(own, 'kiro')}`,
      '    4   tools (MCP): missing. A yes adds one entry to',
      `        ${fileOf(own, 'kiro')}`,
      'Each entry is named superglass and runs:',
      `        node ${JSON.stringify(cliScript())} mcp`,
      '',
      `The app is at http://127.0.0.1:${three.server.port}`,
      'Set up all 4? Type y and Enter.',
      'Only some: type their numbers and Enter.',
      'Enter alone or n: none, and start does not ask again.',
      'It also does not ask again about numbers you leave out.',
      'Any other line: nothing is set up, nothing is remembered.',
    ].join('\n')
    expect(asks(ran)).toBe(block)
    const [before, after] = ran.all.split(block)
    // The head of the list says what the one line says elsewhere, so that line is not above it.
    expect(before.split('\n').slice(-2)).toEqual([expect.stringMatching(/^Reached from: /), ''])
    expect(before).toContain('is already running at')
    expect(ran.all).not.toContain(startWords.agentNative)
    // Enter alone: what the typed line did is said on standard output, and nothing of the list is.
    expect(after).toBe(`\n${say.nothingSetUp(['1', '2', '3', '4'].map(notSetUp), true, startAgain(three.dir))}`)
    expect(ran.out).not.toContain('Found here:')
    expect(answerTyped).toHaveBeenCalledTimes(1)
    expect(ran.code).toBe(usual)
  })

  it('names the agents in one order, Claude Code, Codex CLI, Kiro CLI, whichever agent the chat starts with and in whatever order the server lists them', async () => {
    const own = await withFolders()
    for (const app of [await appWith(['kiro', 'codex', 'claude'], 'kiro'), await appWith(['codex', 'kiro', 'claude'], 'gemini')]) {
      noAnswer()
      expect(asks(await start(own, app))).toBe(shown(allMissing(own), app))
    }
    expect(shown(allMissing(own)).match(/^ {2}\S.*$/gm)).toEqual(['  Claude Code', '  Codex CLI', '  Kiro CLI'])
  })

  it('with one thing to set up the question is "Set it up?" and the line after Enter alone calls it "it"; with two, "Set up both?"', async () => {
    const own = await person()
    const ran = await start(own, claude)
    expect(asks(ran)).toBe(shown([listed(own, 'claude')], claude))
    expect(asks(ran).split('\n').slice(-3)).toEqual(['Set it up? Type y and Enter.', 'Enter alone or n: no, and start does not ask again.', 'Any other line: nothing is set up, nothing is remembered.'])
    expect(ran.out.split('\n').at(-1)).toBe(`Nothing was set up. Start does not offer it again. To see the whole list again: ${cmd} start --dir ${claude.dir} --ask`)
    expect(await declined(own)).toEqual({ declined: { 'skill-claude': true } })
    const two = await appWith(['claude', 'kiro'])
    expect(asks(await start(await person(), two)).split('\n').slice(-5)).toEqual(['Set up both? Type y and Enter.', 'Only some: type their numbers and Enter.', 'Enter alone or n: none, and start does not ask again.', 'It also does not ask again about numbers you leave out.', 'Any other line: nothing is set up, nothing is remembered.'])
  })

  it.each([' Y ', 'yes'])('the line "%s" sets up every thing with a number: three skills, each to the byte what "skill install" writes, and the two entries, each to the byte what --connect adds; one line for each on standard output and one sentence on a new session; nothing is kept, and the next start shows no list', async (line) => {
    const [own, other] = [await withFolders(), await withFolders()]
    answers(line)
    const ran = await start(own, three)
    expect(ran.code).toBe(usual)
    expect(asks(ran)).toBe(shown(allMissing(own), three))
    for (const agent of ['claude', 'codex', 'kiro'] as const) {
      expect((await arch3d(other, ['skill', 'install', '--target', agent])).code).toBe(EXIT.ok)
      expect(await bytesOf(skillOf(own, agent))).toEqual(await bytesOf(skillOf(other, agent)))
      expect(Object.keys(await bytesOf(skillOf(own, agent)))).toHaveLength(files)
    }
    await start(other, three, ['--connect'], false)
    for (const agent of ['codex', 'kiro'] as const) expect(await readFile(fileOf(own, agent), 'utf8')).toBe(await readFile(fileOf(other, agent), 'utf8'))
    expect(ran.out.split('\n').slice(-6)).toEqual([installed(own, 'claude'), installed(own, 'codex'), say.entryAdded(fileOf(own, 'codex')), installed(own, 'kiro'), say.entryAdded(fileOf(own, 'kiro')), 'A new session of each agent picks these up.'])
    expect(installed(own, 'kiro')).toBe(`Installed the Superglass skill for Kiro CLI in ${skillOf(own, 'kiro')} (${files} files)`)
    expect(installed(own, 'codex')).toBe(`Installed the Superglass skill for Codex CLI in ${skillOf(own, 'codex')} (${files} files)`)
    expect(say.entryAdded(fileOf(own, 'kiro'))).toBe(`Added the entry to ${fileOf(own, 'kiro')}`)
    expect(ran.out).not.toContain(NEW_SESSION)
    expect(ran.out).not.toContain('Found here:')
    // A yes keeps nothing: what stands on the disk says it.
    expect((await readdir(homeOf(own))).sort()).toEqual(['.agents', '.claude', '.codex', '.kiro'])
    const again = await start(own, three)
    expect(asks(again)).toBe('')
    expect(again.out.split('\n').slice(-2)).toEqual(NOTHING_SAID)
    expect(answerTyped).toHaveBeenCalledTimes(1)
  })

  it('numbers set up those things alone and keep a no for each of the others: "1, 3" writes the first and the third, one line "Left out:" names the rest and the command that shows the whole list again, and the next start shows no list', async () => {
    const own = await withFolders()
    answers('1, 3')
    const ran = await start(own, three)
    const left = `Left out: 2, 4, 5. Start does not offer them again. ${listAgain(three)}`
    expect(ran.out.split('\n').slice(-4)).toEqual([installed(own, 'claude'), say.entryAdded(fileOf(own, 'codex')), 'A new session of each agent picks these up.', left])
    expect(await declined(own)).toEqual({ declined: { 'skill-codex': true, 'skill-kiro': true, 'tools-kiro': true } })
    expect((await readdir(homeOf(own))).sort()).toEqual(['.claude', '.codex', '.kiro', SETTINGS])
    expect([await readdir(path.join(homeOf(own), '.codex')), await readdir(path.join(homeOf(own), '.kiro'))]).toEqual([['config.toml'], []])
    const again = await start(own, three)
    expect(asks(again)).toBe('')
    expect(again.out.split('\n').slice(-2)).toEqual(NOTHING_SAID)

    // One number left out is "it".
    const most = await withFolders()
    answers('1 2 3 5')
    expect((await start(most, three)).out.split('\n').slice(-2)).toEqual(['A new session of each agent picks these up.', `Left out: 4. Start does not offer it again. ${listAgain(three)}`])
    expect(await declined(most)).toEqual({ declined: { 'skill-kiro': true } })
    expect(answerTyped).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['Enter alone', ''],
    ['the letter n', 'n'],
    ['the word no, in capitals and between blanks', ' NO '],
  ])('%s is a no to every thing with a number: nothing is written for an agent, each no is kept, one line says so with the command that shows the whole list again, and no plain start shows the list again', async (_, line) => {
    const own = await withFolders()
    answers(line)
    const ran = await start(own, three)
    expect(ran.code).toBe(usual)
    expect(ran.out.split('\n').at(-1)).toBe(`Nothing was set up. Start does not offer these again. ${listAgain(three)}`)
    expect(listAgain(three)).toBe(`To see the whole list again: ${cmd} start --dir ${three.dir} --ask`)
    expect(await declined(own)).toEqual({ declined: { 'skill-claude': true, 'skill-codex': true, 'tools-codex': true, 'skill-kiro': true, 'tools-kiro': true } })
    expect((await readdir(homeOf(own))).sort()).toEqual(['.codex', '.kiro', SETTINGS])
    expect([await readdir(path.join(homeOf(own), '.codex')), await readdir(path.join(homeOf(own), '.kiro'))]).toEqual([[], []])
    const again = await start(own, three)
    expect(asks(again)).toBe('')
    expect(again.out.split('\n').slice(-2)).toEqual(NOTHING_SAID)
    expect(answerTyped).toHaveBeenCalledTimes(1)
    // Through a pipe the kept noes hold the one line back as well.
    expect((await start(own, three, [], false)).out.split('\n').slice(-2)).toEqual(NOTHING_SAID)
  })

  it.each(['maybe', '9', '0', 'y 1', '1-3'])('the line "%s" is no answer: nothing is written, nothing is kept, one line says so and says nothing of what was typed, and the next start shows the same list', async (line) => {
    const own = await withFolders()
    answers(line)
    const ran = await start(own, three)
    expect(ran.code).toBe(usual)
    expect(ran.all.split(shown(allMissing(own), three))[1]).toBe(`\n${NOT_CHOSEN}`)
    expect(NOT_CHOSEN).toBe('Not y or a number of the list: nothing was written.')
    expect(await readdir(homeOf(own))).toEqual(['.codex', '.kiro'])
    expect([await readdir(path.join(homeOf(own), '.codex')), await readdir(path.join(homeOf(own), '.kiro'))]).toEqual([[], []])
    noAnswer()
    expect(asks(await start(own, three))).toBe(shown(allMissing(own), three))
  })

  it('where nobody answered (the input ended, or what came was typed before the list stood) nothing is written and nothing is kept: one line says so, and the next start shows the same list', async () => {
    const own = await withFolders()
    noAnswer()
    const ran = await start(own, three)
    expect(ran.code).toBe(usual)
    expect(ran.all.split(shown(allMissing(own), three))[1]).toBe('\nNo answer came, so nothing was written.')
    expect(await readdir(homeOf(own))).toEqual(['.codex', '.kiro'])
    expect([await readdir(path.join(homeOf(own), '.codex')), await readdir(path.join(homeOf(own), '.kiro'))]).toEqual([[], []])
    noAnswer()
    expect(asks(await start(own, three))).toBe(shown(allMissing(own), three))
    expect(answerTyped).toHaveBeenCalledTimes(2)
  })

  it('where something was typed before the list was shown, one line right above the question says that it was not read; Enter alone then is the no that the question says: nothing is set up, each no is kept, and the next start shows no list', async () => {
    const own = await withFolders()
    vi.mocked(typedBefore).mockResolvedValueOnce(true)
    const ran = await start(own, three)
    const { things, question } = listOf(allMissing(own), cliScript())
    expect(say.typedBefore).toBe('What you typed before this list was shown was not read.')
    expect(asks(ran)).toBe(['', ...things, '', say.address(`http://127.0.0.1:${three.server.port}`), say.typedBefore, ...question].join('\n'))
    expect(question.slice(-3)).toEqual(['Enter alone or n: none, and start does not ask again.', 'It also does not ask again about numbers you leave out.', 'Any other line: nothing is set up, nothing is remembered.'])
    expect(ran.out.split('\n').at(-1)).toMatch(/^Nothing was set up\. Start does not offer these again\. /)
    expect(await declined(own)).toEqual({ declined: { 'skill-claude': true, 'skill-codex': true, 'tools-codex': true, 'skill-kiro': true, 'tools-kiro': true } })
    expect((await readdir(homeOf(own))).sort()).toEqual(['.codex', '.kiro', SETTINGS])
    expect(typedBefore).toHaveBeenCalledTimes(1)
    expect(asks(await start(own, three))).toBe('')
    // Where nothing was typed before it, the list says nothing of it; and nothing is looked for where no list is shown.
    const other = await withFolders()
    noAnswer()
    expect(asks(await start(other, three))).toBe(shown(allMissing(other), three))
    expect(typedBefore).toHaveBeenCalledTimes(2)
    for (const more of [[], ['--connect'], ['--json']]) await start(await withFolders(), three, more, false)
    await start(await withFolders(), three, ['--json'])
    await start(await withFolders(), three, ['--connect'])
    await start(await withFolders(), three, ['--no-connect'])
    expect(typedBefore).toHaveBeenCalledTimes(2)
  })

  it('a line that came sooner after the list than a person answers is said to be not read, in one line under the question, each time; the question waits on, and the line typed then is the answer', async () => {
    const own = await withFolders()
    vi.mocked(answerTyped).mockImplementationOnce(async (_clock, tooSoon) => {
      tooSoon?.()
      tooSoon?.()
      return '1'
    })
    const ran = await start(own, three)
    expect(say.tooSoon).toBe('That line came too soon after the list and was not read.')
    expect(asks(ran)).toBe([shown(allMissing(own), three), say.tooSoon, say.tooSoon].join('\n'))
    expect(ran.out.split('\n').slice(-3, -1)).toEqual([installed(own, 'claude'), 'A new session of Claude Code picks it up.'])
    // Where no line came too soon, nothing is said under the question.
    const other = await withFolders()
    answers('1')
    expect(asks(await start(other, three))).toBe(shown(allMissing(other), three))
  })

  it('a folder of a skill and a file of tools that changed between the list and the typed line get nothing, each with its line; the other things are written all the same, and no no is kept for what was refused', async () => {
    const own = await withFolders()
    await mkdir(path.dirname(fileOf(own, 'kiro')))
    await writeFile(fileOf(own, 'kiro'), '{}')
    const edited = '{"mcpServers": {"mine": {}}}'
    vi.mocked(answerTyped).mockImplementationOnce(async () => {
      await mkdir(skillOf(own), { recursive: true })
      await writeFile(path.join(skillOf(own), 'README.md'), 'came while the list stood')
      await writeFile(fileOf(own, 'kiro'), edited)
      return 'y'
    })
    const ran = await start(own, three)
    expect(ran.code).toBe(usual)
    expect(ran.out.split('\n').slice(-6)).toEqual([
      say.notTheSkill(skillOf(own)),
      installed(own, 'codex'),
      say.entryAdded(fileOf(own, 'codex')),
      installed(own, 'kiro'),
      say.toolsNotAdded(fileOf(own, 'kiro'), 'kiro', 'changed'),
      'A new session of each agent picks these up.',
    ])
    expect(await readdir(skillOf(own))).toEqual(['README.md'])
    expect(await readFile(fileOf(own, 'kiro'), 'utf8')).toBe(edited)
    expect((await readdir(homeOf(own))).sort()).toEqual(['.agents', '.claude', '.codex', '.kiro'])
    // The entry that was refused has its number again; the skill's place now holds something else.
    noAnswer()
    const next = [listed(own, 'claude', { skill: { is: 'other' } }), listed(own, 'codex', { skill: { is: 'current' }, tools: { is: 'there' } }), listed(own, 'kiro', { skill: { is: 'current' }, tools: { is: 'missing', file: fileOf(own, 'kiro') } })]
    expect(asks(await start(own, three))).toBe(shown(next, three))
  })

  it('where KIRO_HOME or CODEX_HOME is set the list gives the skill of that agent its number and shows its tools with "--" and the variable: a y installs the skill in the home and adds no entry, and --connect adds none either', async () => {
    const own = await withFolders()
    const elsewhere = path.join(root, `elsewhere-${made++}`)
    const env = { SUPERGLASS_PORT: String(three.server.port), KIRO_HOME: elsewhere, CODEX_HOME: elsewhere }
    answers('y')
    const ran = await arch3d(own, ['start', '--dir', three.dir], { env, terminal: true })
    expect(asks(ran).match(/^ {4}\S.*$/gm)).toEqual([
      `    1   skill: missing. A yes copies ${files} files to`,
      '    --  tools (MCP): by its own command:',
      `    2   skill: missing. A yes copies ${files} files to`,
      '    --  tools (MCP): its folder is moved by CODEX_HOME',
      `    3   skill: missing. A yes copies ${files} files to`,
      '    --  tools (MCP): its folder is moved by KIRO_HOME',
    ])
    expect(ran.out.split('\n').slice(-4)).toEqual([installed(own, 'claude'), installed(own, 'codex'), installed(own, 'kiro'), 'A new session of each agent picks these up.'])
    expect(skillOf(own, 'kiro')).toBe(path.join(homeOf(own), '.kiro', 'skills', SKILL))
    expect(skillOf(own, 'codex')).toBe(path.join(homeOf(own), '.agents', 'skills', SKILL))
    expect([await readdir(path.join(homeOf(own), '.codex')), await readdir(path.join(homeOf(own), '.kiro'))]).toEqual([[], ['skills']])
    // --connect: the skill for the first agent that lacks it, and no entry for an agent whose folder is moved.
    const other = await withFolders()
    const connected = await arch3d(other, ['start', '--dir', three.dir, '--connect'], { env })
    expect(connected.out).toContain(installedSaid({ dir: skillOf(other), files: Array.from({ length: files }, () => ''), replaced: false }, 'claude'))
    expect([await readdir(path.join(homeOf(other), '.codex')), await readdir(path.join(homeOf(other), '.kiro'))]).toEqual([[], []])
    await expect(stat(elsewhere)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('a thing with a kept no has "--" and no number, and the numbers of the others close up', async () => {
    const own = await withFolders()
    expect(keepNo(homeOf(own), { skill: 'codex' }, { tools: 'kiro' })).toBe(true)
    noAnswer()
    const ran = await start(own, three)
    expect(asks(ran).match(/^ {4}\S.*$/gm)).toEqual([
      `    1   skill: missing. A yes copies ${files} files to`,
      '    --  tools (MCP): by its own command:',
      '    --  skill: missing; you said no before',
      '    2   tools (MCP): missing. A yes makes this file:',
      `    3   skill: missing. A yes copies ${files} files to`,
      '    --  tools (MCP): missing; you said no before',
    ])
    expect(asks(ran)).toContain('\nSet up all 3? Type y and Enter.\n')
  })

  it.each<[string, (own: string) => Promise<unknown>, (own: string) => string[], NodeJS.ProcessEnv?]>([
    ['a read-only file of tools', async (own) => (await mkdir(path.dirname(fileOf(own, 'kiro')), { recursive: true }), writeFile(fileOf(own, 'kiro'), '{}', { mode: 0o444 })), () => ['    --  tools (MCP): read-only file, left as it is']],
    ['a file of tools that cannot be told', async (own) => (await mkdir(path.dirname(fileOf(own, 'kiro')), { recursive: true }), writeFile(fileOf(own, 'kiro'), '{"mcpServers": {')), () => ['    --  tools (MCP): its file cannot be added to safely']],
    [
      'an entry there that runs another command',
      async (own) => (await mkdir(path.dirname(fileOf(own, 'kiro')), { recursive: true }), writeFile(fileOf(own, 'kiro'), JSON.stringify({ mcpServers: { [TECH.mcpKey.written]: { command: 'theirs' } } }))),
      () => ['    --  tools (MCP): the entry there runs another command'],
    ],
    ['a folder moved by KIRO_HOME', (own) => mkdir(path.join(homeOf(own), '.kiro')), () => ['    --  tools (MCP): its folder is moved by KIRO_HOME'], { KIRO_HOME: '/elsewhere' }],
    ['no folder of the agent in the home', async () => undefined, () => ['  Kiro CLI', `    3   skill: missing. A yes copies ${files} files to`, expect.any(String), '    --  tools (MCP): no folder of this agent in your home']],
    [
      'something else in the place of the skill',
      async (own) => (await mkdir(skillOf(own, 'kiro'), { recursive: true }), writeFile(path.join(skillOf(own, 'kiro'), 'README.md'), 'not the skill')),
      (own) => ['    --  skill: something else is in its place', '    3   tools (MCP): missing. A yes makes this file:', `        ${fileOf(own, 'kiro')}`, '        and its folder:', `        ${path.dirname(fileOf(own, 'kiro'))}`],
    ],
    [
      'an earlier copy of the skill',
      async (own) => {
        const copy = path.join(path.dirname(skillOf(own, 'kiro')), EARLIER)
        expect((await arch3d(own, ['skill', 'install', '--target', copy])).code).toBe(EXIT.ok)
        await rename(skillOf(own, 'kiro'), copy)
      },
      (own) => ['    3   skill: other version. A yes renames this folder', `        ${path.join(path.dirname(skillOf(own, 'kiro')), EARLIER)}`, `        to this one and updates ${files} files in it:`, `        ${skillOf(own, 'kiro')}`],
    ],
    [
      'a skill and an entry that are there',
      async (own) => {
        expect((await arch3d(own, ['skill', 'install', '--target', 'kiro'])).code).toBe(EXIT.ok)
        await mkdir(path.dirname(fileOf(own, 'kiro')), { recursive: true })
        await writeFile(fileOf(own, 'kiro'), JSON.stringify(ENTRY))
      },
      () => ['    ok  skill: this version', '    ok  tools (MCP): added'],
    ],
  ])('says %s by its line of the list, and no line more under it', async (_, lay, lines, env = {}) => {
    const own = await person()
    await lay(own)
    noAnswer()
    const ran = await arch3d(own, ['start', '--dir', three.dir], { env: { SUPERGLASS_PORT: String(three.server.port), ...env }, terminal: true })
    const said = asks(ran).split('\n')
    const from = said.indexOf(lines(own).find((line) => typeof line === 'string') ?? '')
    expect(said.slice(from, from + lines(own).length)).toEqual(lines(own))
    expect(ran.out.split('\n').at(-1)).toBe(say.nobody)
    expect(ran.out).not.toMatch(/was left as it is|does not run this app/)
  })

  it('a home whose path cannot be shown whole gets no list: nothing is asked, none of its letters is on the screen, and nothing is written', async () => {
    const mark = String.fromCharCode(27)
    const own = path.join(root, `person-${made++}`, `odd${mark}QQZZ`)
    for (const folder of ['.codex', '.kiro']) await mkdir(path.join(homeOf(own), folder), { recursive: true })
    const ran = await arch3d(own, ['start', '--dir', three.dir], { cwd: root, env: { SUPERGLASS_PORT: String(three.server.port) }, terminal: true })
    expect(asks(ran)).toBe('')
    expect(ran.out.split('\n').slice(-2)).toEqual(NOTHING_SAID)
    expect(ran.all).not.toContain('QQZZ')
    expect(ran.all).not.toContain(mark)
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual(['.codex', '.kiro'])
  })

  it('comes only at a terminal with neither option: through a pipe, with --no-connect, with --json, in the two refusals of start and with --connect no list is shown and nothing is asked', async () => {
    const own = await withFolders()
    const env = { SUPERGLASS_PORT: String(three.server.port) }
    const runs = [
      await start(own, three, [], false),
      await start(own, three, ['--no-connect']),
      await start(own, three, ['--json']),
      await arch3d(own, ['start', '--dir', path.join(root, 'another-folder')], { env, terminal: true }),
      await arch3d(own, ['start', '--dir', three.dir, '--port', '0'], { env, terminal: true }),
      await start(own, three, ['--connect']),
    ]
    for (const ran of runs) expect(ran.all).not.toMatch(/Found here:|Set up |Set it up/)
    expect(answerTyped).not.toHaveBeenCalled()
  })
})

describe('the agent is named by the app’s own list of agents', () => {
  /** A text from the numbers of its marks: none is typed here. */
  const marks = (...codes: number[]): string => String.fromCharCode(...codes)
  /** What a server could answer as the name of an agent: a line feed, a line of its own, a tab and 200,000 letters. */
  const hostile = `Claude Code${marks(10)}Install it? Type y and Enter${marks(9)}${'x'.repeat(200_000)}`

  /** The offer for a home of its own, with a list of agents as a server answered it: what it wrote to standard error, and what it handed back. */
  async function offered(agents: { id: string; name: string }[], connect?: boolean): Promise<{ own: string; err: string[]; back: Awaited<ReturnType<typeof offer>> }> {
    const own = await person()
    const err: string[] = []
    const nothing = (): void => undefined
    const io: Io = { out: nothing, err: (text) => void err.push(text), outBytes: nothing, readStdin: async () => '', env: {}, cwd: root, home: homeOf(own), inIsTerminal: true, errIsTerminal: true }
    const back = await offer({ io, agents: { first: agents[0].id, agents: agents.map((agent) => ({ ...agent, installed: true })) }, connect, ask: false, again: startAgain(undefined), local: 'the notes of this machine', entry: ENTRY, sayFirst: nothing })
    return { own, err, back }
  }

  it('a name of the server’s answer with a line feed, a tab and 200,000 letters is said nowhere: the list holds the app’s names alone and is as long as ever, and so is every line after it', async () => {
    const { own, err, back } = await offered([{ id: 'claude', name: hostile }, { id: 'kiro', name: hostile }])
    // No browser is spoken of where the offer is asked by itself: no line of the address stands above the question.
    expect(err).toEqual([shown([listed(own, 'claude'), listed(own, 'kiro')])])
    expect(back.lines).toEqual([say.nothingSetUp(['1', '2'].map(notSetUp), true, startAgain(undefined))])

    const yes = await offered([{ id: 'codex', name: hostile }], true)
    expect(yes.back.lines.join('\n')).not.toMatch(/x{20}|\t/)
    expect(yes.back.connected).toMatchObject({ agent: 'codex', name: 'Codex CLI', skill: 'installed' })
    const piped = await start(await person(), await appWith(['kiro']), [], false)
    expect(piped.out.split('\n').at(-1)).toBe(say.noTerminal('Kiro CLI', 'kiro', false))
  })

  it('an id of the answer that the app’s list of the agents that take the skill does not hold is not offered, whatever its name', async () => {
    const strangers = ['__proto__', 'constructor', 'agents', 'CLAUDE', 'gemini', '../claude'].map((id) => ({ id, name: 'Claude Code' }))
    const { own, err, back } = await offered(strangers)
    expect(err).toEqual([])
    expect(back).toEqual({ asked: false, lines: [] })
    expect((await offered(strangers, true)).back).toEqual({ asked: false, lines: [say.noAgent], connected: { agent: null } })
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })
})

describe('the first agent found that lacks the skill', () => {
  /** A person for whom Claude Code has the skill of this version, and an app that finds Claude Code, Codex CLI and Kiro CLI. */
  async function claudeHasIt(): Promise<{ own: string; all: App }> {
    const own = await person()
    expect((await install(own)).code).toBe(EXIT.ok)
    return { own, all: await appWith(['claude', 'codex', 'kiro']) }
  }

  it('through a pipe the one line names that agent, and --connect installs for it; where every agent has the skill of this version --connect says so of the first and writes nothing', async () => {
    const { own, all } = await claudeHasIt()
    const piped = await start(own, all, [], false)
    expect(piped.out.split('\n').at(-1)).toBe(say.noTerminal('Codex CLI', 'codex', false))

    const json = (await start(own, all, ['--connect', '--json'], false)).json()
    expect(json.connect).toMatchObject({ agent: 'codex', name: 'Codex CLI', skill: 'installed', dir: skillOf(own, 'codex') })
    expect((await start(own, all, ['--connect', '--json'], false)).json().connect).toMatchObject({ agent: 'kiro', skill: 'installed' })
    // The skill that --connect installed for Kiro CLI made its folder in the home: the next --connect adds its tools there.
    const whole = await start(own, all, ['--connect'], false)
    expect(whole.out.split('\n').slice(-3)).toEqual(['', say.alreadyThere('Claude Code', skillOf(own)), say.toolsAdded('Kiro CLI', path.join(homeOf(own), ...MCP_FILES.kiro.file))])
    expect(answerTyped).not.toHaveBeenCalled()
  })
})

describe('a no to the skill is kept for that one agent', () => {
  const CODEX = { name: 'Codex CLI', id: 'codex', update: false }
  const KIRO = { name: 'Kiro CLI', id: 'kiro', update: false }
  const file = (own: string): string => settingsFile(homeOf(own))
  /** An app that finds Claude Code, Codex CLI and Kiro CLI. */
  let all: App

  beforeAll(async () => {
    all = await appWith(['claude', 'codex', 'kiro'])
  })

  it('through a pipe the one line names the first agent with no kept no, and no line is said where each agent has one', async () => {
    const own = await person()
    const piped = async (): Promise<string[]> => (await start(own, all, [], false)).out.split('\n').slice(-2)
    expect(await piped()).toEqual(['', say.noTerminal('Claude Code', 'claude', false)])
    expect(keepNo(homeOf(own), { skill: 'claude' })).toBe(true)
    expect(await piped()).toEqual(['', say.noTerminal('Codex CLI', 'codex', false)])
    expect(keepNo(homeOf(own), { skill: 'codex' }, { skill: 'kiro' })).toBe(true)
    expect(await piped()).toEqual(NOTHING_SAID)
    expect(answerTyped).not.toHaveBeenCalled()
  })

  it('--connect passes over every kept no: it installs for Claude Code and names the others, as where no no is kept, and the file of the noes stays as it is', async () => {
    const [own, fresh] = [await person(), await person()]
    expect(keepNo(homeOf(own), { skill: 'claude' }, { skill: 'codex' }, { skill: 'kiro' })).toBe(true)
    const before = await readFile(file(own), 'utf8')
    const ran = await start(own, all, ['--connect'], false)
    expect(ran.out.replaceAll(homeOf(own), '~')).toBe((await start(fresh, all, ['--connect'], false)).out.replaceAll(homeOf(fresh), '~'))
    expect(ran.out.split('\n').at(-1)).toBe(say.others([CODEX, KIRO]))
    expect(await readFile(file(own), 'utf8')).toBe(before)
  })

  it('the no that was kept before each agent had a key of its own holds for every agent: no start asks for a skill, through a pipe no line names one, and the file stays byte for byte', async () => {
    const own = await person()
    await mkdir(path.dirname(file(own)))
    await writeFile(file(own), '{"declined":{"skill":true}}')
    const before = await lstat(file(own))
    const [typed, piped] = [await start(own, all), await start(own, all, [], false)]
    expect(asks(typed)).toBe('')
    for (const ran of [typed, piped]) expect(ran.out.split('\n').slice(-2)).toEqual(NOTHING_SAID)
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readFile(file(own), 'utf8')).toBe('{"declined":{"skill":true}}')
    const after = await lstat(file(own))
    expect([after.ino, after.mtimeMs]).toEqual([before.ino, before.mtimeMs])
  })
})

describe('with nobody to ask, start asks nothing and writes nothing', () => {
  it('through a pipe one line under an empty line says what is missing and the two commands', async () => {
    const own = await person()
    const ran = await start(own, claude, [], false)
    expect(ran.code).toBe(usual)
    expect(ran.out.split('\n').slice(-4)).toEqual(['', startWords.agentNative, '', say.noTerminal('Claude Code', 'claude', false)])
    expect(say.noTerminal('Claude Code', 'claude', false)).toBe(
      `Claude Code does not have the Superglass skill. To install it: ${commandName()} skill install --target claude. For its tools (MCP): ${commandName()} connect-agent --kind claude`,
    )
    // Standard error holds what it holds where no agent is found: no question.
    expect(ran.err).toBe((await start(await person(), none, [], false)).err)
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it('--no-connect at a terminal asks nothing, says nothing of the skill, writes nothing and keeps nothing', async () => {
    const own = await person()
    const ran = await start(own, claude, ['--no-connect'])
    expect(ran.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
    expect(asks(ran)).toBe('')
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it.each([
    ['--connect --no-connect', ['--connect', '--no-connect']],
    ['--no-connect --connect', ['--no-connect', '--connect']],
    ['--connect --no-connect --connect', ['--connect', '--no-connect', '--connect']],
  ])('%s: --no-connect wins wherever it stands: nothing is asked and nothing is written, at a terminal, through a pipe and with --json', async (_, both) => {
    const own = await person()
    for (const terminal of [true, false]) {
      const ran = await start(own, claude, both, terminal)
      expect(ran.code).toBe(usual)
      expect(ran.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
      if (terminal) expect(asks(ran)).toBe('')
    }
    expect(Object.keys((await start(own, claude, [...both, '--json'], false)).json())).not.toContain('connect')
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it('where the server does not say its agents, or does not run on this computer, nothing is offered', async () => {
    const said = vi.fn()
    const io: Io = { out: said, err: said, outBytes: said, readStdin: async () => '', env: {}, cwd: root, home: homeOf(await person()), inIsTerminal: true, errIsTerminal: true }
    expect(await offer({ io, agents: null, connect: undefined, ask: false, again: startAgain(undefined), local: '', entry: ENTRY, sayFirst: said })).toEqual({ asked: false, lines: [] })
    expect(said).not.toHaveBeenCalled()
    expect(answerTyped).not.toHaveBeenCalled()
  })
})

describe('--connect says yes without the question', () => {
  it('through a pipe it installs and says the lines of a yes; a kept no does not hold it back; --json gains the field "connect"', async () => {
    const own = await person()
    answers('n')
    await start(own, claude)
    const ran = await start(own, claude, ['--connect'], false)
    expect(ran.code).toBe(usual)
    const done = installedSaid({ dir: skillOf(own), files: Array.from({ length: files }, () => ''), replaced: false }, 'claude')
    expect(ran.out.split('\n').slice(-5)).toEqual([startWords.agentNative, '', done, NEW_SESSION, say.tools('claude')])
    expect(answerTyped).toHaveBeenCalledTimes(1)

    const there = await start(own, claude, ['--connect'], false)
    expect(there.out.split('\n').slice(-2)).toEqual(['', say.alreadyThere('Claude Code', skillOf(own))])

    const fresh = await person()
    const json = (await start(fresh, claude, ['--connect', '--json'], false)).json()
    expect(json.connect).toEqual({ agent: 'claude', name: 'Claude Code', skill: 'installed', dir: skillOf(fresh), files, tools: `${commandName()} connect-agent --kind claude` })
    expect((await start(fresh, claude, ['--connect', '--json'], false)).json().connect).toMatchObject({ agent: 'claude', skill: 'there' })
  })

  it('where no agent that takes the skill is found it says so in one line and writes nothing', async () => {
    const own = await person()
    const ran = await start(own, none, ['--connect'], false)
    expect(ran.out.split('\n').slice(-2)).toEqual(['', say.noAgent])
    expect((await start(own, none, ['--connect', '--json'], false)).json().connect).toEqual({ agent: null })
    expect(await readdir(homeOf(own))).toEqual([])
  })
})

describe('where the skill is there', () => {
  it('of this version: nothing is asked, nothing is said and no file of the copy is written', async () => {
    const own = await person()
    await install(own)
    await writeFile(path.join(skillOf(own), 'my-notes.md'), 'mine')
    const written = async (): Promise<number[]> => Promise.all((await listFiles(skillOf(own))).map(async (file) => (await stat(path.join(skillOf(own), file))).mtimeMs))
    const before = await written()
    const ran = await start(own, claude)
    expect(ran.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
    expect(asks(ran)).toBe('')
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await written()).toEqual(before)
  })

  it('with a file that differs or is missing the list offers an update: a no leaves every byte, a yes writes this version over the skill’s files and a file of the person stays', async () => {
    const [own, whole] = [await person(), await person()]
    await install(own)
    await install(whole)
    await appendFile(path.join(skillOf(own), 'reference.md'), '\nA line of my own.')
    await rename(path.join(skillOf(own), 'connect.md'), path.join(homeOf(own), 'moved-away.md'))
    await writeFile(path.join(skillOf(own), 'my-notes.md'), 'mine')
    const changed = await bytesOf(skillOf(own))

    answers('')
    const no = await start(own, claude)
    expect(asks(no)).toBe(shown([listed(own, 'claude', { skill: { is: 'changed', folder: skillOf(own), files } })], claude))
    expect(asks(no)).toContain(`\n    1   skill: other version. A yes updates ${files} files in\n        ${skillOf(own)}\n`)
    expect(no.out.split('\n').at(-1)).toBe(`Nothing was set up. Start does not offer it again. ${listAgain(claude)}`)
    expect(await bytesOf(skillOf(own))).toEqual(changed)

    // The no is kept: the yes of this row is the option's.
    const yes = await start(own, claude, ['--connect'])
    expect(yes.out.split('\n').slice(-3)).toEqual([installedSaid({ dir: skillOf(own), files: Array.from({ length: files }, () => ''), replaced: true }, 'claude'), NEW_SESSION, say.tools('claude')])
    expect(await bytesOf(skillOf(own))).toEqual({ ...(await bytesOf(skillOf(whole))), 'my-notes.md': Buffer.from('mine').toString('base64') })
  })

  it('under an earlier name beside a folder that holds nothing the list offers the update with the rename, and a yes renames and writes over; beside the skill of this version it asks nothing', async () => {
    const own = await person()
    const copy = path.join(path.dirname(skillOf(own)), EARLIER)
    expect((await arch3d(own, ['skill', 'install', '--target', copy])).code).toBe(EXIT.ok)
    await rename(skillOf(own), copy)
    await writeFile(path.join(copy, 'my-notes.md'), 'mine')
    answers('y')
    const ran = await start(own, claude)
    expect(asks(ran)).toBe(shown([listed(own, 'claude', { skill: { is: 'earlier', copy, folder: skillOf(own), files } })], claude))
    expect(ran.out.split('\n').slice(-3)).toEqual([installed(own, 'claude', true), `Renamed ${copy} to ${SKILL}. Nothing in it was deleted.`, 'A new session of Claude Code picks it up.'])
    expect(await readdir(path.dirname(copy))).toEqual([SKILL])
    expect(await readFile(path.join(skillOf(own), 'my-notes.md'), 'utf8')).toBe('mine')

    const beside = await person()
    await install(beside)
    expect((await arch3d(beside, ['skill', 'install', '--target', path.join(homeOf(beside), 'elsewhere', EARLIER)])).code).toBe(EXIT.ok)
    await rename(path.join(homeOf(beside), 'elsewhere', SKILL), path.join(path.dirname(skillOf(beside)), EARLIER))
    const quiet = await start(beside, claude)
    expect(asks(quiet)).toBe('')
    expect(quiet.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
  })

  it('and is something else, or a link: nothing is asked, nothing is said and nothing is written, with --connect too, which says so', async () => {
    const own = await person()
    await mkdir(skillOf(own), { recursive: true })
    await writeFile(path.join(skillOf(own), 'README.md'), 'not the skill')
    const linked = await person()
    await mkdir(path.join(homeOf(linked), 'kept'), { recursive: true })
    await mkdir(path.dirname(skillOf(linked)), { recursive: true })
    await symlink(path.join(homeOf(linked), 'kept'), skillOf(linked))
    for (const who of [own, linked]) {
      const ran = await start(who, claude)
      expect(asks(ran)).toBe('')
      expect(ran.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
      const told = await start(who, claude, ['--connect'])
      expect(told.out.split('\n').slice(-2)).toEqual(['', say.notTheSkill(skillOf(who))])
    }
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readdir(skillOf(own))).toEqual(['README.md'])
    expect(await readdir(path.join(homeOf(linked), 'kept'))).toEqual([])
  })

  it.each([
    ['LOCAL.md a link to a file outside', 'LOCAL.md'],
    ['a file of the skill that shares its bytes with a file outside (a hard link)', 'reference.md'],
  ])('with %s: after a yes the file outside is unchanged, and the skill holds a file of its own', async (_, name) => {
    const own = await person()
    await install(own)
    const outside = path.join(homeOf(own), 'mine.txt')
    await writeFile(outside, 'a file of my own, outside the skill')
    await rename(path.join(skillOf(own), name), path.join(homeOf(own), 'put-away'))
    if (name === 'LOCAL.md') {
      await symlink(outside, path.join(skillOf(own), name))
      // The notes are not looked at: a file of the skill differs, so that an update is offered.
      await appendFile(path.join(skillOf(own), 'connect.md'), '\nA line of my own.')
    } else await link(outside, path.join(skillOf(own), name))
    answers('y')
    const ran = await start(own, claude)
    expect(asks(ran)).toBe(shown([listed(own, 'claude', { skill: { is: 'changed', folder: skillOf(own), files } })], claude))
    expect(ran.out).toContain(installed(own, 'claude', true))
    expect(await readFile(outside, 'utf8')).toBe('a file of my own, outside the skill')
    expect((await lstat(path.join(skillOf(own), name))).isFile()).toBe(true)
    expect(await readFile(path.join(skillOf(own), name), 'utf8')).not.toBe('a file of my own, outside the skill')
  })

  it('with a named pipe at LOCAL.md: after a yes the notes stand there as a file, and start ends', async () => {
    const own = await person()
    await install(own)
    const notes = path.join(skillOf(own), 'LOCAL.md')
    await rename(notes, path.join(homeOf(own), 'put-away'))
    execFileSync('mkfifo', [notes])
    await appendFile(path.join(skillOf(own), 'connect.md'), '\nA line of my own.')
    answers('y')
    // The race only shows that start does not wait at the pipe for ever: twenty seconds leave room for a slow shared runner.
    const ran = await Promise.race([start(own, claude), new Promise<null>((resolve) => setTimeout(resolve, 20_000, null))])
    try {
      expect(ran?.code).toBe(usual)
      expect((await lstat(notes)).isFile()).toBe(true)
    } finally {
      // A writer that waits at the pipe is let go: a reader comes and leaves.
      if ((await lstat(notes)).isFIFO()) closeSync(openSync(notes, constants.O_RDONLY | constants.O_NONBLOCK))
    }
  })

  it('and changes between the list and the yes: nothing is written, and start says that the folder is not as it was shown', async () => {
    const own = await person()
    vi.mocked(answerTyped).mockImplementationOnce(async () => {
      await mkdir(skillOf(own), { recursive: true })
      await writeFile(path.join(skillOf(own), 'README.md'), 'came while the question stood')
      return 'y'
    })
    const ran = await start(own, claude)
    expect(ran.code).toBe(usual)
    expect(ran.out.split('\n').at(-1)).toBe(say.notTheSkill(skillOf(own)))
    expect(await readdir(skillOf(own))).toEqual(['README.md'])
  })
})

describe('after a yes that cannot be written', () => {
  it('where the agent’s folder cannot be written, start says in one line of its own that nothing was written and names the command for later; it says no line of the system and ends as its report says', async () => {
    const own = await person()
    const folder = path.join(homeOf(own), '.claude')
    await mkdir(folder)
    await chmod(folder, 0o555)
    try {
      answers('y')
      const ran = await start(own, claude)
      expect(ran.code).toBe(usual)
      const line = say.notWritten(skillOf(own), 'claude', false)
      expect(line).toBe(`Could not write to ${skillOf(own)}, so nothing was written. To install it later: ${commandName()} skill install --target claude`)
      expect(ran.out.split('\n').at(-1)).toBe(line)
      expect(ran.all).not.toMatch(/EACCES|permission denied|mkdir/)
      expect(await readdir(folder)).toEqual([])

      const json = (await start(own, claude, ['--connect', '--json'], false)).json()
      expect(json.connect).toMatchObject({ agent: 'claude', skill: 'refused', said: line })
      expect(json.connect.files).toBeUndefined()
    } finally {
      await chmod(folder, 0o755)
    }
  })

  it('where the skill is there and its folder cannot be written, the line says that the skill there may be incomplete and names the command that writes it again', async () => {
    const own = await person()
    await install(own)
    await appendFile(path.join(skillOf(own), 'reference.md'), '\nA line of my own.')
    const before = await bytesOf(skillOf(own))
    await chmod(skillOf(own), 0o555)
    try {
      answers('y')
      const ran = await start(own, claude)
      expect(ran.code).toBe(usual)
      const line = say.notWritten(skillOf(own), 'claude', true)
      expect(line).toBe(`Could not write every file to ${skillOf(own)}, so the skill there may be incomplete. To write it again later: ${commandName()} skill install --target claude --force`)
      expect(ran.out.split('\n').at(-1)).toBe(line)
      expect(ran.all).not.toMatch(/EACCES|permission denied/)
      expect(await bytesOf(skillOf(own))).toEqual(before)
    } finally {
      await chmod(skillOf(own), 0o755)
    }
  })
})

describe('the skill for Codex CLI', () => {
  const before = (own: string): string => path.join(homeOf(own), '.codex', 'skills', SKILL)

  it('"skill install --target codex" writes it where Codex CLI reads a person’s skills, ~/.agents/skills, and says that it stands for the other agents that read that folder too; "--target agents" then finds it there', async () => {
    const own = await person()
    const ran = await arch3d(own, ['skill', 'install', '--target', 'codex'])
    expect(ran.code).toBe(EXIT.ok)
    const dir = path.join(homeOf(own), '.agents', 'skills', SKILL)
    expect(ran.out.split('\n')[0]).toBe(`Installed the Superglass skill for Codex and harnesses that read ~/.agents/skills in ${dir} (${files} files)`)
    expect(await readdir(homeOf(own))).toEqual(['.agents'])
    const again = await arch3d(own, ['skill', 'install', '--target', 'agents'])
    expect(again.code).toBe(EXIT.refused)
    expect(again.err).toContain('already installed')
    expect((await arch3d(own, ['skill', 'install', '--target', 'agents', '--force'])).out.split('\n')[0]).toBe(`Updated the Superglass skill for Codex and harnesses that read ~/.agents/skills in ${dir} (${files} files)`)
    expect(await earlierPlaceSaid('codex', homeOf(own))).toBeUndefined()
    expect(await earlierPlaceSaid('claude', homeOf(own))).toBeUndefined()
  })

  it('a copy in the folder that was written for Codex before does not count and is left as it is: the list offers the skill, a yes installs where Codex CLI reads, and one line says that the person can delete the earlier folder', async () => {
    const own = await person()
    expect((await arch3d(own, ['skill', 'install', '--target', path.dirname(before(own))])).code).toBe(EXIT.ok)
    const earlier = await bytesOf(before(own))
    answers('y')
    const app = await appWith(['codex'])
    const ran = await start(own, app)
    // The earlier copy stands in the folder of Codex CLI in the home, where its file of MCP servers would stand: the list offers that entry too.
    const file = path.join(homeOf(own), ...MCP_FILES.codex.file)
    expect(asks(ran)).toBe(shown([listed(own, 'codex', { tools: { is: 'missing', file, made: {} } })], app))
    expect(skillOf(own, 'codex')).toBe(path.join(homeOf(own), '.agents', 'skills', SKILL))
    const left = `Codex reads its skills from ~/.agents/skills. The earlier copy in ${before(own)} is left as it is: you can delete that folder yourself.`
    expect(await earlierPlaceSaid('codex', homeOf(own))).toBe(left)
    expect(ran.out.split('\n').slice(-4)).toEqual([installed(own, 'codex'), left, say.entryAdded(file), 'A new session of Codex CLI picks these up.'])
    expect(await bytesOf(before(own))).toEqual(earlier)
    expect(Object.keys(await bytesOf(skillOf(own, 'codex')))).toHaveLength(files)
    // The command says the same line.
    expect((await arch3d(own, ['skill', 'install', '--target', 'codex', '--force'])).out).toContain(`\n${left}\n`)
  })
})

describe('the file that keeps a no', () => {
  const kept = (own: string): string => settingsFile(homeOf(own))
  /** The sentence of the line after a no that is said only where the no was kept. */
  const NOT_AGAIN = 'Start does not offer it again.'
  const said = (isKept: boolean): string => say.nothingSetUp([notSetUp('1')], isKept, startAgain(claude.dir))

  /** A no at the list, with the file as `lay` left it: the line says that start does not offer the thing again only where the no `isKept`. Then whether the next start shows the list. */
  async function noOver(lay: (file: string) => Promise<void>, isKept: boolean): Promise<{ own: string; asksAgain: boolean }> {
    const own = await person()
    await mkdir(path.dirname(kept(own)), { recursive: true })
    await lay(kept(own))
    answers('n')
    const first = await start(own, claude)
    expect(first.code).toBe(usual)
    expect(first.out.split('\n').at(-1)).toBe(said(isKept))
    expect(first.out.includes(NOT_AGAIN)).toBe(isKept)
    const next = await start(own, claude)
    expect(next.code).toBe(usual)
    return { own, asksAgain: asks(next) !== '' }
  }

  it('is settings.json in a folder of the app in the home, named by the technical word after a dot', async () => {
    expect(settingsFile('/home/ada')).toBe(`/home/ada/${TECH.homeSettings.written}`)
    expect(TECH.homeSettings.written).toBe(`.${TECH.word}/settings.json`)
  })

  it('keeps every key that this piece does not know, beside its own and inside it', async () => {
    const { own, asksAgain } = await noOver((file) => writeFile(file, JSON.stringify({ theme: 'dark', declined: { tools: true } })), true)
    expect(asksAgain).toBe(false)
    expect(JSON.parse(await readFile(kept(own), 'utf8'))).toEqual({ theme: 'dark', declined: { tools: true, 'skill-claude': true } })
  })

  it.each([
    ['is not JSON', (file: string) => writeFile(file, '{ not json')],
    ['holds a list and no object', (file: string) => writeFile(file, '[]')],
    ['is larger than 4,096 bytes', (file: string) => writeFile(file, JSON.stringify({ filler: 'x'.repeat(5000) }))],
  ])('a file that %s is left as it is: nothing is kept, the line does not say that start does not offer the thing again, and the next start shows the list again', async (_, lay) => {
    let before = ''
    const { own, asksAgain } = await noOver(async (file) => {
      await lay(file)
      before = await readFile(file, 'utf8')
    }, false)
    expect(asksAgain).toBe(true)
    expect(await readFile(kept(own), 'utf8')).toBe(before)
  })

  it('a file that the person made read-only is not replaced: nothing is kept, the line does not say that start does not offer the thing again, and the next start shows the list again', async () => {
    const text = JSON.stringify({ theme: 'dark' })
    const { own, asksAgain } = await noOver(async (file) => {
      await writeFile(file, text)
      await chmod(file, 0o444)
    }, false)
    expect(asksAgain).toBe(true)
    expect(await readFile(kept(own), 'utf8')).toBe(text)
    expect((await stat(kept(own))).mode & 0o777).toBe(0o444)
  })

  it('a link at the file or at its folder is not read and not written through', async () => {
    const elsewhere = path.join(root, `elsewhere-${made++}.json`)
    await writeFile(elsewhere, JSON.stringify({ declined: { skill: true } }))
    const atFile = await noOver((file) => symlink(elsewhere, file), false)
    expect(atFile.asksAgain).toBe(true)
    expect(JSON.parse(await readFile(elsewhere, 'utf8'))).toEqual({ declined: { skill: true } })

    const own = await person()
    const folder = path.join(root, `folder-elsewhere-${made++}`)
    await mkdir(folder)
    await symlink(folder, path.dirname(kept(own)))
    answers('n')
    const first = await start(own, claude)
    expect(first.out.split('\n').at(-1)).toBe(said(false))
    expect(first.out).not.toContain(NOT_AGAIN)
    expect(await readdir(folder)).toEqual([])
    expect(asks(await start(own, claude))).not.toBe('')
  })

  it('a home that cannot be written keeps nothing: the line ends after its first sentence, and start ends as it would', async () => {
    const own = await person()
    await chmod(homeOf(own), 0o555)
    try {
      answers('n')
      const ran = await start(own, claude)
      expect(ran.code).toBe(usual)
      expect(ran.out.split('\n').at(-1)).toBe(said(false))
      expect(said(false)).toBe('Nothing was set up.')
      expect(await readdir(homeOf(own))).toEqual([])
      expect(asks(await start(own, claude))).not.toBe('')
    } finally {
      await chmod(homeOf(own), 0o755)
    }
  })
})

describe('the commands that the lines give', () => {
  it('are taken by the command line as they are printed: the installation, the update and the tools of Codex CLI and Kiro CLI; for Claude Code the line of the tools gives its own command for every folder, which is not run', async () => {
    const own = await person()
    const typed = (line: string): string[] => {
      const from = line.indexOf(`${commandName()} `)
      expect(from).toBeGreaterThanOrEqual(0)
      return line
        .slice(from + commandName().length + 1)
        .replace(/[.)]?$/, '')
        .split(' ')
    }
    const env = { SUPERGLASS_PORT: String(claude.server.port) }
    for (const agent of ['claude', 'codex', 'kiro']) {
      const later = say.notWritten(skillOf(own, agent), agent, false)
      expect(typed(later)).toEqual(['skill', 'install', '--target', agent])
      expect((await arch3d(own, typed(later))).code).toBe(EXIT.ok)
      expect((await arch3d(own, typed(say.notWritten(skillOf(own, agent), agent, true)))).code).toBe(EXIT.ok)
      if (agent !== 'claude') expect((await arch3d(own, typed(say.tools(agent)), { env })).code).toBe(EXIT.ok)
    }
    expect(say.tools('claude')).toBe(`For its tools (MCP), run: claude mcp add --scope user superglass -- node ${JSON.stringify(cliScript())} mcp`)
    expect(say.tools('claude')).toBe(`For its tools (MCP), run: ${entryForms(ENTRY, 'user').claude}`)
    expect((await arch3d(own, typed(startWords.agentNative), { env })).code).toBe(EXIT.ok)
  })

  it('the help of start and the page of the command line say that --connect installs with a terminal and without one, and SECURITY.md says what the server reads of the home and when start writes there', async () => {
    const page = async (file: string): Promise<string> => (await readFile(new URL(`../../${file}`, import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    const help = (await arch3d(root, ['start', '--help'])).out.replace(/\s+/g, ' ')
    expect(help).toContain('With --connect it installs the skill without a question, at a terminal and without one.')
    expect(help).toContain('--connect install or update the skill for the first agent found that lacks it, without a question, at a terminal and without one')
    expect(await page('docs/cli.md')).toContain('`--connect` installs the skill without a question, at a terminal and without one (a pipe, a script)')
    const security = await page('SECURITY.md')
    expect(security).toContain('the server looks into the folders where Claude Code, Codex and Kiro keep skills (`~/.claude/skills`, `~/.agents/skills`, `~/.kiro/skills`): it reads the names there and the files of the Superglass skill, and writes nothing.')
    expect(security).toContain('`superglass start` writes the skill there only where you pick it from the list it shows at a terminal (`y` and Enter for everything with a number, or the numbers you want), or with `--connect`. Enter alone writes nothing.')
  })

  it('the help of start names both forms of the option, says that --no-connect wins over --connect, and says that the offer follows its lines', async () => {
    const help = (await arch3d(root, ['start', '--help'])).out
    expect(help).toContain('[--connect | --no-connect]')
    expect(help).toMatch(/^ {2}--connect {2,}\S/m)
    expect(help).toMatch(/^ {2}--no-connect {2,}\S.*; it wins over --connect$/m)
    expect((await arch3d(root, ['serve', '--connect'])).code).toBe(EXIT.usage)
  })
})

describe('the tools for Kiro CLI and Codex CLI, at a terminal', () => {
  let kiro: App
  let codex: App

  beforeAll(async () => {
    kiro = await appWith(['kiro'])
    codex = await appWith(['codex'])
  })

  type Agent = 'kiro' | 'codex'
  /** The list of one agent that has the skill of this version and whose file lacks the entry; `made`: the file is not there. */
  const toolsAsked = (own: string, agent: Agent, made = false): string => shown([listed(own, agent, { skill: { is: 'current' }, tools: { is: 'missing', file: fileOf(own, agent), ...(made ? { made: {} } : {}) } })], agent === 'kiro' ? kiro : codex)
  const later = (agent: Agent): string => `${commandName()} connect-agent --kind ${agent}`

  /** A person whose agent has the skill of this version, so that only the tools are left to offer: the folder of the agent is in their home, and its file of MCP servers where `text` is given. */
  async function has(agent: Agent, text?: string | Buffer): Promise<string> {
    const own = await person()
    expect((await arch3d(own, ['skill', 'install', '--target', agent])).code).toBe(EXIT.ok)
    await mkdir(text === undefined ? path.join(homeOf(own), MCP_FILES[agent].file[0]) : path.dirname(fileOf(own, agent)), { recursive: true })
    if (text !== undefined) await writeFile(fileOf(own, agent), text)
    return own
  }

  /** What `start` says where it has nothing to offer: its own lines end with the line of the agents, nothing is asked. */
  function saysAsToday(ran: Awaited<ReturnType<typeof start>>): void {
    expect(asks(ran)).toBe('')
    expect(ran.out.split('\n').at(-1)).toBe(startWords.agentNative)
    expect(ran.code).toBe(usual)
  }

  it('for Kiro CLI whose file lacks the entry: the list names the file by its whole path and what the entry runs; a yes adds the one entry, every other key stands in its order, nothing is kept, and the next start shows no list', async () => {
    const text = JSON.stringify({ identityProvider: { url: 'https://example.test' }, mcpServers: { zeta: { command: 'z' }, alpha: { command: 'a' } } }, null, 2)
    const own = await has('kiro', text)
    const file = fileOf(own, 'kiro')
    answers('y')
    const ran = await start(own, kiro)
    const asked = toolsAsked(own, 'kiro')
    expect(asks(ran)).toBe(asked)
    expect(asked).toContain(`\n  Kiro CLI\n    ok  skill: this version\n    1   tools (MCP): missing. A yes adds one entry to\n        ${file}\nEach entry is named superglass and runs:\n        node ${JSON.stringify(cliScript())} mcp\n\n`)
    expect(asked.split('\n').slice(-3)).toEqual(['Set it up? Type y and Enter.', 'Enter alone or n: no, and start does not ask again.', 'Any other line: nothing is set up, nothing is remembered.'])
    expect(ran.all.split(asked)[1]).toBe(`\nAdded the entry to ${file}\nA new session of Kiro CLI picks it up.`)
    expect(ran.code).toBe(usual)
    const held = JSON.parse(await readFile(file, 'utf8'))
    expect(Object.keys(held)).toEqual(['identityProvider', 'mcpServers'])
    expect(Object.keys(held.mcpServers)).toEqual(['zeta', 'alpha', 'superglass'])
    expect(held).toEqual({ ...JSON.parse(text), mcpServers: { ...JSON.parse(text).mcpServers, ...ENTRY.mcpServers } })
    expect(await readdir(homeOf(own))).toEqual(['.kiro'])
    saysAsToday(await start(own, kiro))
    expect(answerTyped).toHaveBeenCalledTimes(1)
  })

  it('for Codex CLI: a yes adds the three lines of the table at the end: the bytes that stood are the head of the bytes that stand', async () => {
    const text = '# mine\nmodel = "o3"\n\n[mcp_servers.docs]\ncommand = "npx"\n'
    const own = await has('codex', text)
    const file = fileOf(own, 'codex')
    answers('y')
    const ran = await start(own, codex)
    expect(asks(ran)).toBe(toolsAsked(own, 'codex'))
    expect(ran.out.split('\n').slice(-2)).toEqual([`Added the entry to ${file}`, 'A new session of Codex CLI picks it up.'])
    expect(await readFile(file, 'utf8')).toBe(`${text}\n${entryLines('codex', ENTRY).join('\n')}\n`)
    saysAsToday(await start(own, codex))
  })

  it.each([
    ['Enter alone', ''],
    ['n', 'n'],
  ])('a no (%s) writes no byte of the agent, names the command that shows the list again, and is kept for that agent: no later start shows the list, and --connect adds all the same', async (_, answer) => {
    const own = await has('kiro', '{}')
    answers(answer)
    const ran = await start(own, kiro)
    expect(asks(ran)).toBe(toolsAsked(own, 'kiro'))
    expect(ran.out.split('\n').at(-1)).toBe(`Nothing was set up. Start does not offer it again. ${listAgain(kiro)}`)
    expect(await readFile(fileOf(own, 'kiro'), 'utf8')).toBe('{}')
    expect(await declined(own)).toEqual({ declined: { 'tools-kiro': true } })
    saysAsToday(await start(own, kiro))
    expect(answerTyped).toHaveBeenCalledTimes(1)
    const connected = await start(own, kiro, ['--connect'])
    expect(connected.out.split('\n').at(-1)).toBe(say.toolsAdded('Kiro CLI', fileOf(own, 'kiro')))
    expect(JSON.parse(await readFile(fileOf(own, 'kiro'), 'utf8'))).toEqual(ENTRY)
    expect(await declined(own)).toEqual({ declined: { 'tools-kiro': true } })
  })

  it('a no that cannot be kept says no word of it, and the list comes again', async () => {
    const own = await has('kiro', '{}')
    await mkdir(path.dirname(settingsFile(homeOf(own))))
    await symlink(path.join(root, 'elsewhere.json'), settingsFile(homeOf(own)))
    for (let time = 1; time <= 2; time++) {
      const ran = await start(own, kiro)
      expect(asks(ran)).toBe(toolsAsked(own, 'kiro'))
      expect(ran.out.split('\n').at(-1)).toBe('Nothing was set up.')
    }
  })

  it.each([TECH.mcpKey.written, TECH.mcpKey.read.at(-1) ?? ''])('where the entry is there under the key %s, for either agent, start asks nothing and says what it says today', async (key) => {
    const forKiro = JSON.stringify({ mcpServers: { [key]: { command: 'node', args: ['/srv/another copy/cli/bin.js', 'mcp', '--server', 'http://127.0.0.1:4317'] } } })
    const forCodex = `[mcp_servers.${key}]\ncommand = "node"\nargs = ["/srv/another copy/cli/bin.js", "mcp"]\n`
    const own = await has('kiro', forKiro)
    saysAsToday(await start(own, kiro))
    const other = await has('codex', forCodex)
    saysAsToday(await start(other, codex))
    expect(answerTyped).not.toHaveBeenCalled()
    expect([await readFile(fileOf(own, 'kiro'), 'utf8'), await readFile(fileOf(other, 'codex'), 'utf8')]).toEqual([forKiro, forCodex])
  })

  it.each([TECH.mcpKey.written, TECH.mcpKey.read.at(-1) ?? ''])('an entry under the key %s that does not run the app’s command is not called the app’s, for either agent: nothing is asked, one line under an empty line names the file and the key, and no byte is written; --connect says the same line, and --json says other', async (key) => {
    const texts = { kiro: JSON.stringify({ mcpServers: { [key]: { command: 'theirs', args: [cliScript(), 'mcp'] } } }), codex: `[mcp_servers.${key}]\ncommand = "theirs"\nargs = [${JSON.stringify(cliScript())}, "mcp"]\n` }
    for (const [agent, app] of [['kiro', kiro], ['codex', codex]] as const) {
      const own = await has(agent, texts[agent])
      const file = fileOf(own, agent)
      const line = `${file} has an entry ${key} that does not run this app’s command; it was left as it is. To see this app’s entry: ${later(agent)}`.replaceAll('’', "'")
      const ran = await start(own, app)
      expect(asks(ran)).toBe('')
      expect(ran.out.split('\n').slice(-3)).toEqual([startWords.agentNative, '', line])
      expect(ran.code).toBe(usual)
      const connected = await start(own, app, ['--connect'], false)
      expect(connected.out.split('\n').at(-1)).toBe(line)
      expect((await start(own, app, ['--connect', '--json'], false)).json().connect.mcp).toEqual([{ agent, file, tools: 'left', said: line }])
      expect((await start(own, app, ['--json'])).json().offer[0].tools).toEqual({ is: 'other', file, key })
      expect(await readFile(file, 'utf8')).toBe(texts[agent])
      expect(await readdir(path.dirname(file))).toEqual([path.basename(file)])
    }
    expect(answerTyped).not.toHaveBeenCalled()
  })

  it('a key that only looks like ours is another server: the list offers the entry, and a yes leaves that key as it was', async () => {
    const theirs = `${TECH.mcpKey.written}${String.fromCharCode(0x200b)}`
    const own = await has('kiro', JSON.stringify({ mcpServers: { [theirs]: { command: 'theirs' } } }))
    answers('y')
    const ran = await start(own, kiro)
    expect(asks(ran)).toBe(toolsAsked(own, 'kiro'))
    expect(JSON.parse(await readFile(fileOf(own, 'kiro'), 'utf8'))).toEqual({ mcpServers: { [theirs]: { command: 'theirs' }, ...ENTRY.mcpServers } })
  })

  it.each([
    ['is no JSON', 'this command cannot tell where its MCP servers are set', async (file: string) => writeFile(file, '{"mcpServers": {')],
    ['holds mcpServers that is no object', 'this command cannot tell where its MCP servers are set', async (file: string) => writeFile(file, '{"mcpServers": []}')],
    ['is a link', 'it is not a plain file of your own', async (file: string) => symlink(path.join(root, 'elsewhere.json'), file)],
    ['is a named pipe', 'it is not a plain file of your own', async (file: string) => void execFileSync('mkfifo', [file])],
    ['is larger than 1 MiB', 'it is larger than 1 MiB', async (file: string) => writeFile(file, `{"pad": "${'x'.repeat(1024 * 1024)}"}`)],
    ['is read-only', 'it is read-only', async (file: string) => writeFile(file, '{}', { mode: 0o444 })],
  ])('a file that %s is left as it is: nothing is asked, and one line under an empty line says why and the command for later', async (_, why, lay) => {
    const own = await has('kiro')
    const file = fileOf(own, 'kiro')
    await mkdir(path.dirname(file))
    await lay(file)
    const was = await lstat(file)
    const ran = await start(own, kiro)
    expect(asks(ran)).toBe('')
    expect(ran.out.split('\n').slice(-3)).toEqual([startWords.agentNative, '', `${file} was left as it is: ${why}. To see how to add the tools (MCP) of Kiro CLI: ${later('kiro')}`])
    expect(ran.code).toBe(usual)
    expect(answerTyped).not.toHaveBeenCalled()
    const now = await lstat(file)
    expect([now.ino, now.size, now.mtimeMs]).toEqual([was.ino, was.size, was.mtimeMs])
    expect(await readdir(homeOf(own))).toEqual(['.kiro'])
  })

  it('a read-only file of either agent is left with --connect too: one line each says so, --json says left with the line, and no byte and no mode changes', async () => {
    const own = await person()
    const texts = { codex: 'model = "o3"\n', kiro: '{}' }
    for (const agent of ['codex', 'kiro'] as const) {
      await mkdir(path.dirname(fileOf(own, agent)), { recursive: true })
      await writeFile(fileOf(own, agent), texts[agent], { mode: 0o444 })
    }
    const lines = (['codex', 'kiro'] as const).map((agent) => `${fileOf(own, agent)} was left as it is: it is read-only. To see how to add the tools (MCP) of ${NAMES[agent]}: ${later(agent)}`)
    const said = await start(own, three, ['--connect'], false)
    expect(said.out.split('\n').slice(-2)).toEqual(lines)
    const json = (await start(own, three, ['--connect', '--json'], false)).json()
    expect(json.connect.mcp).toEqual((['codex', 'kiro'] as const).map((agent, at) => ({ agent, file: fileOf(own, agent), tools: 'left', said: lines[at] })))
    expect((await start(own, three, ['--json'])).json().offer.map((agent: { tools?: unknown }) => agent.tools)).toEqual([undefined, { is: 'left', file: fileOf(own, 'codex'), why: 'readOnly' }, { is: 'left', file: fileOf(own, 'kiro'), why: 'readOnly' }])
    for (const agent of ['codex', 'kiro'] as const) {
      expect(await readFile(fileOf(own, agent), 'utf8')).toBe(texts[agent])
      expect((await stat(fileOf(own, agent))).mode & 0o777).toBe(0o444)
      expect(await readdir(path.dirname(fileOf(own, agent)))).toEqual([path.basename(fileOf(own, agent))])
    }
  })

  it('a file that changed between the list and the yes gets nothing, and one line says that it is not as it was shown', async () => {
    const own = await has('kiro', '{}')
    const file = fileOf(own, 'kiro')
    const edited = '{"mcpServers": {"mine": {}}}'
    vi.mocked(answerTyped).mockImplementationOnce(async () => {
      await writeFile(file, edited)
      return 'y'
    })
    const ran = await start(own, kiro)
    expect(ran.out.split('\n').at(-1)).toBe(`${file} is not as it was shown. Nothing was written. To see how to add the entry: ${later('kiro')}`)
    expect(await readFile(file, 'utf8')).toBe(edited)
    expect(ran.code).toBe(usual)
  })

  it('while another start adds in the folder of the agent, a yes writes nothing: one line names the file that says so and what to do where no other start runs; --connect says the same, and --json carries the line', async () => {
    const own = await has('codex', 'model = "o3"\n')
    const file = fileOf(own, 'codex')
    const mark = path.join(path.dirname(file), `${process.ppid}.${NAME.command}-adds`)
    await writeFile(mark, '')
    const line = `Nothing was written to ${file}: another start may be adding to it right now, as ${mark} is there. If no other start is running, delete that file and start again.`
    answers('y')
    const ran = await start(own, codex)
    expect(ran.out.split('\n').at(-1)).toBe(line)
    expect(ran.code).toBe(usual)
    expect((await start(own, codex, ['--connect'], false)).out.split('\n').at(-1)).toBe(line)
    expect((await start(own, codex, ['--connect', '--json'], false)).json().connect.mcp).toEqual([{ agent: 'codex', file, tools: 'refused', said: line }])
    expect(await readFile(file, 'utf8')).toBe('model = "o3"\n')
    expect((await readdir(path.dirname(file))).sort()).toEqual([path.basename(mark), 'config.toml'].sort())
  })

  it('where the system refuses the write, one line of the app’s own says so with the command for later, and start ends as ever', async () => {
    const own = await has('codex', 'model = "o3"\n')
    const folder = path.dirname(fileOf(own, 'codex'))
    await chmod(folder, 0o500)
    answers('y')
    try {
      const ran = await start(own, codex)
      expect(ran.out.split('\n').at(-1)).toBe(`Could not write to ${fileOf(own, 'codex')}, so nothing was written. To see how to add the entry: ${later('codex')}`)
      expect(ran.code).toBe(usual)
    } finally {
      await chmod(folder, 0o700)
    }
    expect(await readFile(fileOf(own, 'codex'), 'utf8')).toBe('model = "o3"\n')
  })

  it('a file that is not there beside the folder of the agent would be made: the list says so, and a yes makes it with the one entry', async () => {
    const own = await has('kiro')
    const file = fileOf(own, 'kiro')
    answers('y')
    const ran = await start(own, kiro)
    expect(asks(ran)).toBe(shown([listed(own, 'kiro', { skill: { is: 'current' }, tools: { is: 'missing', file, made: { folder: path.dirname(file) } } })], kiro))
    expect(asks(ran)).toContain(`\n    1   tools (MCP): missing. A yes makes this file:\n        ${file}\n        and its folder:\n        ${path.dirname(file)}\n`)
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(ENTRY)
  })

  it('where the agent has no folder in the home, and where the variable that moves its folder is set, nothing is asked and nothing is written', async () => {
    const none = await person()
    expect((await arch3d(none, ['skill', 'install', '--target', 'codex'])).code).toBe(EXIT.ok)
    saysAsToday(await start(none, codex))
    expect(await readdir(homeOf(none))).toEqual(['.agents'])
    const moved = await has('kiro', '{}')
    saysAsToday(await arch3d(moved, ['start', '--dir', kiro.dir], { env: { SUPERGLASS_PORT: String(kiro.server.port), KIRO_HOME: path.join(root, 'elsewhere') }, terminal: true }))
    expect(await readFile(fileOf(moved, 'kiro'), 'utf8')).toBe('{}')
    expect(answerTyped).not.toHaveBeenCalled()
  })

  it('with nobody to ask (a pipe) and with --no-connect nothing is asked, nothing is written and nothing is kept: start says what it says today', async () => {
    const own = await has('kiro', '{}')
    const piped = await start(own, kiro, [], false)
    expect(piped.all).not.toContain('Add it?')
    expect([piped.out.split('\n').at(-1), piped.code]).toEqual([startWords.agentNative, usual])
    saysAsToday(await start(own, kiro, ['--no-connect']))
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readFile(fileOf(own, 'kiro'), 'utf8')).toBe('{}')
    expect(await readdir(homeOf(own))).toEqual(['.kiro'])
  })

  it('--connect adds the entry for each agent without a question, through a pipe too, says the same lines, and --json says what was done for the tools', async () => {
    const own = await person()
    await mkdir(path.join(homeOf(own), '.kiro'))
    await mkdir(path.join(homeOf(own), '.codex'))
    const json = (await start(own, three, ['--connect', '--json'], false)).json()
    expect(json.connect).toMatchObject({ agent: 'claude', skill: 'installed' })
    expect(json.connect.mcp).toEqual([
      { agent: 'codex', file: fileOf(own, 'codex'), tools: 'added' },
      { agent: 'kiro', file: fileOf(own, 'kiro'), tools: 'added' },
    ])
    expect(json.offer).toBeUndefined()
    expect(JSON.parse(await readFile(fileOf(own, 'kiro'), 'utf8'))).toEqual(ENTRY)
    expect(await readFile(fileOf(own, 'codex'), 'utf8')).toBe(`${entryLines('codex', ENTRY).join('\n')}\n`)

    const other = await person()
    await mkdir(path.join(homeOf(other), '.kiro'))
    const said = await start(other, three, ['--connect'], false)
    expect(said.out.split('\n').slice(-2)).toEqual([say.others([{ name: 'Codex CLI', id: 'codex', update: false }, { name: 'Kiro CLI', id: 'kiro', update: false }]), say.toolsAdded('Kiro CLI', fileOf(other, 'kiro'))])
    expect(said.out).toContain(`\n${say.tools('claude')}\n`)
    expect(answerTyped).not.toHaveBeenCalled()
  })

  it('--json alone asks nothing and writes nothing, at a terminal too: the object gains offer, which says for each agent found what stands of the skill and of the tools and what a yes would write and where', async () => {
    const own = await has('kiro', '{}')
    const json = (await start(own, kiro, ['--json'])).json()
    expect(json.offer).toEqual([{ agent: 'kiro', name: 'Kiro CLI', skill: { is: 'current', dir: skillOf(own, 'kiro') }, tools: { is: 'missing', file: fileOf(own, 'kiro'), entry: entryLines('kiro', ENTRY) } }])
    expect(json.connect).toBeUndefined()
    const all = await person()
    await mkdir(path.dirname(fileOf(all, 'codex')), { recursive: true })
    await writeFile(fileOf(all, 'codex'), 'mcp_servers = {}\n')
    expect((await start(all, three, ['--json'])).json().offer).toEqual([
      { agent: 'claude', name: 'Claude Code', skill: { is: 'missing', dir: skillOf(all), files } },
      { agent: 'codex', name: 'Codex CLI', skill: { is: 'missing', dir: skillOf(all, 'codex'), files }, tools: { is: 'left', file: fileOf(all, 'codex'), why: 'form' } },
      { agent: 'kiro', name: 'Kiro CLI', skill: { is: 'missing', dir: skillOf(all, 'kiro'), files } },
    ])
    expect((await start(own, kiro, ['--json', '--no-connect'])).json().offer).toBeUndefined()
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readFile(fileOf(own, 'kiro'), 'utf8')).toBe('{}')
    expect(await readdir(homeOf(all))).toEqual(['.codex'])
  })

  it('in the two refusals of start nothing is asked for the tools and nothing is written', async () => {
    const own = await has('kiro', '{}')
    for (const args of [['start', '--dir', path.join(root, 'another-folder')], ['start', '--dir', kiro.dir, '--port', '0']]) {
      const ran = await arch3d(own, args, { env: { SUPERGLASS_PORT: String(kiro.server.port) }, terminal: true })
      expect(ran.code).toBe(EXIT.refused)
      expect(asks(ran)).toBe('')
    }
    expect(answerTyped).not.toHaveBeenCalled()
    expect(await readFile(fileOf(own, 'kiro'), 'utf8')).toBe('{}')
  })

  it('the help of start, the page of the command line and SECURITY.md say what the list shows of the tools, the two files, that a write is picked from the list, and what the list does for Claude Code', async () => {
    const page = async (file: string): Promise<string> => (await readFile(new URL(`../../${file}`, import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    const help = (await arch3d(root, ['start', '--help'])).out.replace(/\s+/g, ' ')
    expect(help).toContain("A line with a number says what a yes writes or runs, and where: the files of the skill, one entry in that agent's own file of MCP servers (~/.kiro/settings/mcp.json, ~/.codex/config.toml), or the command of Claude Code that adds its tools.")
    expect(help).toContain('For Claude Code the list has that number where "start" finds the program on your PATH, and a yes runs the command once; else the list shows the command for you to copy.')
    expect(help).toContain('--no-connect do not offer the skill or the tools at this run; it wins over --connect')
    const cli = await page('docs/cli.md')
    expect(cli).toContain('Kiro CLI keeps its MCP servers in `~/.kiro/settings/mcp.json`, Codex CLI in `~/.codex/config.toml`.')
    expect(cli).toContain('The list shows the file and what the entry runs. A yes adds that one entry (`mcpServers.superglass` for Kiro CLI, `[mcp_servers.superglass]` for Codex CLI). Every other entry in the file stays as it is, in its order; blanks inside an empty `{}` of `mcp.json` may go.')
    expect(cli).not.toContain('everything else in the file')
    expect(cli).toContain('For Claude Code `start` writes nothing: Claude Code adds the tools itself, for every folder, with `claude mcp add` and `--scope user`. At a terminal the list gives that command a number where `start` finds `claude` on your `PATH`. A yes runs it once, and one line says how it ended. Where `claude` is not found, the command stands under Claude Code with `--`, for you to copy. `--connect` starts nothing and prints the command.')
    const security = await page('SECURITY.md')
    expect(security).toContain('`superglass start` adds one entry, for the Superglass tools, to such a file only where you pick it from that list, or with `--connect`.')
    expect(security).toContain('the server reads the file where Kiro CLI and Codex CLI keep their MCP servers (`~/.kiro/settings/mcp.json`, `~/.codex/config.toml`). It says yes or no and writes nothing.')
    expect(security).toContain('It reads and writes nothing of Claude Code\'s settings. Claude Code writes them itself, when `start` runs its command.')
    expect(security).toContain('| `superglass start`, when you pick the tools (MCP) of Claude Code from its list | Claude Code, once, to add the Superglass tools for every folder: `claude mcp add` with `--scope user`, in your home folder. Start finds it on the `PATH` of your terminal. It gets no input and has 30 seconds.')
    expect(security).toContain('Start shows nothing of what it prints. With `--connect` or with no terminal it is not started. |')
    expect(security).toContain('Superglass asks for no more, and it starts no other program.')
  })
})

describe('the pages on the tools for Kiro CLI and Codex CLI', () => {
  const page = async (file: string): Promise<string> => (await readFile(new URL(`../../${file}`, import.meta.url), 'utf8')).replace(/\s+/g, ' ')
  /** How the pages say the name of the small file that an addition keeps: the number of its process, then a word that ends so. */
  const MARK_NAMED = 'its name begins with a number and ends in `-adds`'

  it('the small file is named as the pages say', async () => {
    const own = await person()
    const folder = path.join(homeOf(own), '.codex')
    await mkdir(folder)
    await writeFile(path.join(folder, 'config.toml'), '')
    const mark = path.join(folder, `${process.ppid}.${NAME.command}-adds`)
    await writeFile(mark, '')
    const codex = await appWith(['codex'])
    expect((await start(own, codex, ['--connect'], false)).out.split('\n').at(-1)).toBe(say.toolsBusy(path.join(folder, 'config.toml'), mark))
    expect(path.basename(mark)).toMatch(/^[1-9][0-9]*\..*-adds$/)
  })

  it('SECURITY.md says what a yes makes, that --connect shows nothing first, the short-lived files, which files are left, and where nothing is offered', async () => {
    const security = await page('SECURITY.md')
    for (const sentence of [
      'At a terminal the list shows every file and folder first, says where a yes makes a file, and says what the entry runs; `--connect` writes without showing them.',
      'Where the file is not there, it is made, and for Kiro CLI the folder `~/.kiro/settings` with it.',
      `While it adds the entry, \`start\` keeps a small file of its own in that agent's folder (\`~/.kiro\` or \`~/.codex\`; ${MARK_NAMED}). For Kiro CLI it writes the new text to a second file beside \`mcp.json\` (\`mcp.json.<letters>.new\`), which then takes its place. Both are gone when it is done.`,
      "It leaves a file as it is, and says so in one line, where the file is not a plain file of your own (a link, say), is read-only, is larger than 1 MiB, sets its MCP servers in a way that `start` cannot tell, or already holds, under the key of that entry, something that does not run this app's command.",
      'Where `KIRO_HOME` or `CODEX_HOME` is set, `start` offers no tools (MCP) for that agent and adds no entry, and the server says nothing of its tools. Its skill is still offered, in `~/.kiro/skills` or `~/.agents/skills`.',
      'Where no home folder is known (`HOME` is empty or is not a full path), `start` and the server look at none of these files and folders of an agent, and `start` writes none.',
      'A question that nobody answered (Ctrl+D, a closed terminal) is not kept as a no.',
    ]) {
      expect(security).toContain(sentence)
    }
    expect(security).not.toContain('It shows the file and the entry first, and')
    expect(security).toContain('`--connect` writes without showing them. Every other entry in the file stays as it is, in its order; blanks inside an empty `{}` of `mcp.json` may go.')
    expect(security).not.toContain('everything else in the file')
  })

  it('the page of the command line says the same, and when the line of a file that was left comes', async () => {
    const cli = await page('docs/cli.md')
    for (const sentence of [
      'Where the file is not there, the list says that a yes makes it; for Kiro CLI a yes makes the folder `~/.kiro/settings` too.',
      'Here too, a list that nobody answered (Ctrl+D, a closed terminal) is not a no.',
      `While it adds, \`start\` keeps a small file of its own in the agent's folder (\`~/.kiro\` or \`~/.codex\`; ${MARK_NAMED}), and for Kiro CLI it writes the new text to a second file beside \`mcp.json\` (\`mcp.json.<letters>.new\`), which then takes its place. Both are gone when it is done.`,
      'A file that it cannot add to safely stays as it is: a link, a read-only file, a file larger than 1 MiB, or a file where it cannot tell how the MCP servers are set (an `mcp.json` that is not JSON, say).',
      "So does a file that already has an entry under that key that does not run this app's command.",
      'The list shows such a file with `--` and the reason. Where no list is shown, one line says so and gives the command that shows the entry. That line comes at every such start, at a terminal and with `--connect`, until the file is put right; at a terminal it does not come once you have said no for that agent.',
      'Where `KIRO_HOME` or `CODEX_HOME` is set, `start` offers no tools (MCP) for that agent: the list shows them with `--` and names the variable, and `--connect` adds no entry. The skill of that agent is still offered, in `~/.kiro/skills` or `~/.agents/skills`.',
      '`--connect` adds the entries without a question and without showing them first: the lines it prints name each file.',
    ]) {
      expect(cli).toContain(sentence)
    }
  })

  it('SECURITY.md and the page of the command line say that start too has the server ask each agent program it finds for its version', async () => {
    const security = await page('SECURITY.md')
    expect(security).toContain('| The page, `superglass start` or `superglass doctor` asks which agents are installed | `<program> --version` for each of `claude`, `kiro-cli`, `codex` and `gemini` that is found, and `kiro-cli whoami`.')
    expect(security).toContain('who is signed in, when the page, `superglass start` or `superglass doctor` asks which agents are installed, and again at each chat message.')
    expect(await page('docs/cli.md')).toContain('`superglass start` asks the server the same three questions, and to answer which agents are installed the server runs each agent program it finds with `--version` ([Programs it starts](../SECURITY.md#programs-it-starts)).')
  })

  it('the pages and the help of start say the list, that what you leave out of it is kept and not offered again, and that --ask shows the whole list again, and that a list that nobody answered keeps nothing', async () => {
    const cli = await page('docs/cli.md')
    for (const sentence of [
      'At a terminal, after all of these lines, `start` lists the coding agents that it finds on this computer: Claude Code, Codex CLI and Kiro CLI, in that order. Under each agent it shows the Superglass skill and the Superglass tools (MCP), each with `ok` if it is there, a number if `start` can set it up, or `--` and the reason if it cannot. Every line with a number says what a yes writes or runs and gives the whole path.',
      'Type `y` and Enter to set up everything with a number, or type the numbers you want and Enter. Enter alone or `n` sets up nothing. Any other line sets up nothing and keeps nothing. One line for each thing you picked says what was done, or why nothing was.',
      'What you leave out is kept in `~/.superglass/settings.json` and is not offered again: the numbers you did not type, or every number after Enter alone or `n`. One line names the command that shows the whole list again: `superglass start --ask`. It gives a number to everything that can be set up, also to what you said no to. What you pick there is no longer kept as a no. Where it cannot write that file, the list comes again at the next start. A list that nobody answered is not a no: after Ctrl+D or a closed terminal nothing is kept, and the list comes again at the next start. The list comes only while something has a number. Where no browser was opened, one line above the question gives the address of the app.',
      'Where `start` shows the list below, the first lines of the list say this instead.',
      '`--no-connect` skips the offer for that run, and wins where both are given. `--ask` changes nothing through a pipe, with `--connect`, with `--no-connect` or with `--json`.',
      '`superglass start [--dir <folder>] [--port <n>] [--no-open] [--ask] [--connect \\| --no-connect]',
      'What you typed before the list was shown is not read, and one line above the question says so. A line typed sooner than a person can read the list is not read either: one line under the question says so, and the question waits for your answer.',
    ]) {
      expect(cli).toContain(sentence)
    }
    expect(await page('SECURITY.md')).toContain('It holds one line for each thing you said no to when `start` offered it (the skill of an agent, the tools of an agent), so that you are not asked for that thing again; one line where Claude Code added the tools or said that it already has a server under their name; and nothing else. A question that nobody answered (Ctrl+D, a closed terminal) is not kept as a no. `superglass start --ask` lists the things you said no to again, and what you pick there is taken out of the file.')
    expect(await page('README.md')).toContain('At a terminal, `superglass start` lists the agents it finds on your computer with what it can set up for each, the skill and the tools (MCP): type `y`, or the numbers you want.')
    const help = (await arch3d(root, ['start', '--help'])).out.replace(/\s+/g, ' ')
    expect(help).toContain('Where Claude Code, Codex CLI or Kiro CLI is on this computer, "start" then lists them at a terminal. Under each agent stand the Superglass skill and the Superglass tools (MCP), each with "ok" if it is there, a number if "start" can set it up, or "--" and the reason if it cannot.')
    expect(help).toContain('Type y and Enter to set up everything with a number, or type the numbers you want and Enter. Enter alone or n sets up nothing; any other line sets up nothing and keeps nothing.')
    expect(help).toContain('What you leave out is kept in your home (the file ~/.superglass/settings.json) and is not offered again; where nobody answers, nothing is kept. The list comes only while something has a number.')
    expect(help).toContain('where the list of agents is shown, its first lines say it instead.')
    expect(help).toContain('--ask at a terminal, list everything that can be set up again, also what you said no to')
    expect(await page('README.md')).not.toContain('--ask')
  })

  it('start asks the server the three questions of doctor, which agents are installed among them, and nothing else', async () => {
    const asked: string[] = []
    // A door in front of the app's server: it hands every request on and keeps what was asked.
    const door = createServer((req, res) => {
      asked.push(`${req.method} ${req.url}`)
      const on = request({ host: '127.0.0.1', port: claude.server.port, method: req.method, path: req.url, headers: { ...req.headers, host: `127.0.0.1:${claude.server.port}` } }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(res)
      })
      req.pipe(on)
    })
    await new Promise<void>((resolve) => door.listen(0, '127.0.0.1', resolve))
    try {
      const ran = await arch3d(await person(), ['start', '--dir', claude.dir, '--no-connect'], { env: { SUPERGLASS_PORT: String((door.address() as AddressInfo).port) } })
      expect(ran.code).toBe(usual)
      expect([...new Set(asked)].sort()).toEqual(['GET /api/agent/harnesses', 'GET /api/connect', 'GET /api/health'])
    } finally {
      door.closeAllConnections()
      door.close()
    }
  })

  it('the line of a file that was left comes at every start at a terminal and with --connect, and no longer at a terminal once a no is kept for that agent', async () => {
    const kiro = await appWith(['kiro'])
    const own = await person()
    expect((await arch3d(own, ['skill', 'install', '--target', 'kiro'])).code).toBe(EXIT.ok)
    const file = path.join(homeOf(own), ...MCP_FILES.kiro.file)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, 'no JSON')
    const line = say.toolsLeft('Kiro CLI', 'kiro', file, 'form')
    for (const more of [[], [], ['--connect']]) expect((await start(own, kiro, more)).out.split('\n').at(-1)).toBe(line)
    expect(keepNo(homeOf(own), { tools: 'kiro' })).toBe(true)
    expect((await start(own, kiro)).out.split('\n').at(-1)).toBe(startWords.agentNative)
    expect((await start(own, kiro, ['--connect'])).out.split('\n').at(-1)).toBe(line)
    expect(await readFile(file, 'utf8')).toBe('no JSON')
  })
})

describe('where no home folder is known', () => {
  let three: App

  beforeAll(async () => {
    three = await appWith(['claude', 'codex', 'kiro'])
  })

  /** A person whose home is named by a path from the folder that the rows run in, as a home that is no whole path is; the folders of Kiro CLI and Codex CLI stand there. */
  async function nowhere(): Promise<{ own: string; named: string }> {
    const own = await person()
    await mkdir(path.join(homeOf(own), '.kiro'))
    await mkdir(path.join(homeOf(own), '.codex'))
    return { own, named: path.relative(process.cwd(), own) }
  }

  const started = (own: string, named: string, more: string[] = [], terminal = true): ReturnType<typeof arch3d> =>
    arch3d(named, ['start', '--dir', three.dir, ...more], { cwd: own, env: { SUPERGLASS_PORT: String(three.server.port) }, terminal })

  /** What stands in the home: the two folders of the agents, and nothing in them. */
  async function untouched(own: string): Promise<void> {
    expect(await readdir(homeOf(own))).toEqual(['.codex', '.kiro'])
    expect([await readdir(path.join(homeOf(own), '.codex')), await readdir(path.join(homeOf(own), '.kiro'))]).toEqual([[], []])
  }

  it('start says so in one line under its own lines: at a terminal nothing is asked, through a pipe and with --connect nothing is written, and the home stays as it was', async () => {
    const { own, named } = await nowhere()
    expect(say.noHome).toBe('No home folder is known (HOME is empty or is not a full path), so nothing was looked at or written for an agent.')
    for (const [more, terminal] of [[[], true], [[], false], [['--connect'], true], [['--connect'], false]] as const) {
      const ran = await started(own, named, [...more], terminal)
      expect(ran.out.split('\n').slice(-3)).toEqual([startWords.agentNative, '', say.noHome])
      expect(ran.all).not.toContain('Type y and Enter')
      expect(ran.code).toBe(usual)
      await untouched(own)
    }
    expect(answerTyped).not.toHaveBeenCalled()
  })

  it('--json alone says no offer, and with --connect it says that no agent was written for, with the line', async () => {
    const { own, named } = await nowhere()
    const looked = (await started(own, named, ['--json'])).json()
    expect(looked.offer).toBeUndefined()
    expect(looked.connect).toBeUndefined()
    expect((await started(own, named, ['--json', '--connect'], false)).json().connect).toEqual({ agent: null, said: say.noHome })
    await untouched(own)
  })

  it('where no agent is found, or --no-connect is given, start says no line of it', async () => {
    const { own, named } = await nowhere()
    for (const ran of [await arch3d(named, ['start', '--dir', none.dir], { cwd: own, env: { SUPERGLASS_PORT: String(none.server.port) }, terminal: true }), await started(own, named, ['--no-connect'])]) {
      expect(ran.out.split('\n').at(-1)).toBe(startWords.agentNative)
      expect(asks(ran)).toBe('')
    }
    await untouched(own)
  })

  it('"skill install" for an agent by its name writes nothing and says how to name a folder', async () => {
    const { own, named } = await nowhere()
    const ran = await arch3d(named, ['skill', 'install', '--target', 'kiro'], { cwd: own })
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.err).toContain('No home folder is known (HOME is empty or is not a full path), so there is no folder to install the skill into. Name one: --target <folder>')
    await untouched(own)
  })

  it('no is neither kept nor read as kept', async () => {
    const { own, named } = await nowhere()
    expect(keepNo(homeOf(named), { skill: 'claude' })).toBe(false)
    await untouched(own)
    expect(keepNo(homeOf(own), { skill: 'claude' })).toBe(true)
    expect([saidNo(homeOf(own), { skill: 'claude' }), saidNo(homeOf(named), { skill: 'claude' })]).toEqual([true, false])
  })
})
