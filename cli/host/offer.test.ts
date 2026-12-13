import { execFileSync } from 'node:child_process'
import { closeSync, constants, openSync } from 'node:fs'
import { appendFile, chmod, link, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../../server'
import { TECH } from '../../src/name.mjs'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { skillDir } from '../paths'
import { earlierPlaceSaid, installedSaid, listFiles, NEW_SESSION, SKILL_TARGETS } from '../skill'
import type { SkillThere } from '../skillFiles'
import { commandName } from './installed'
import { offerSkill } from './offer'
import { settingsFile } from './saidNo'
import { arch3d, homeOf, testServer } from './testing'
import { offerWords as say, startWords } from './words'

/**
 * What `superglass start` says and offers after its own lines: that an agent drives the app, and, at a terminal,
 * the skill for the agent that the server found. Every row has a home of its own; the agents are stand-ins.
 */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))

const SKILL = TECH.skill.written
const EARLIER = TECH.skill.read.find((name) => name !== SKILL) ?? ''
const MISSING: SkillThere = { is: 'missing' }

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

const answers = (line: string): void => void vi.mocked(typedLine).mockResolvedValueOnce(line)
const skillOf = (own: string, agent = 'claude'): string => path.join(homeOf(own), SKILL_TARGETS[agent as 'claude'].folder, SKILL)
const question = (name: string, there: SkillThere, folder: string): string => ['', ...say.question(name, there, folder, files)].join('\n')
const install = (own: string, more: string[] = []): ReturnType<typeof arch3d> => arch3d(own, ['skill', 'install', '--target', 'claude', ...more])

/** Every file of a folder with its bytes, by its path under the folder. */
async function bytesOf(folder: string): Promise<Record<string, string>> {
  const held: Record<string, string> = {}
  for (const file of await listFiles(folder)) held[file] = (await readFile(path.join(folder, file))).toString('base64')
  return held
}

let claude: App
let none: App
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
  const plain = await start(await person(), none, ['--no-connect'])
  banner = plain.err
  usual = plain.code
})

beforeEach(() => {
  // An answer that a row laid and did not use is no answer of the next row.
  vi.mocked(typedLine).mockReset().mockResolvedValue('')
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
    expect(typedLine).not.toHaveBeenCalled()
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
    expect(typedLine).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it('never with --json: the object is the one of today, nothing is asked at a terminal and nothing is written', async () => {
    const own = await person()
    const ran = await start(own, claude, ['--json'])
    expect(Object.keys(ran.json()).sort()).toEqual(['app', 'opened', 'report', 'started', 'url', 'workspace'])
    expect(ran.out).not.toContain(startWords.agentNative)
    expect(typedLine).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })
})

describe('start offers the skill for the agent it finds, at a terminal', () => {
  it('after every line of its own: the agent by the app’s own name for it, how many files go where, and one question on standard error', async () => {
    const own = await person()
    const ran = await start(own, claude)
    const asked = question('Claude Code', MISSING, skillOf(own))
    expect(asks(ran)).toBe(asked)
    expect(asked).toBe(
      `\nClaude Code is on this computer and does not have the Superglass skill, which teaches it to draw here.\nIt would copy ${files} files to ${skillOf(own)}.\nInstall it? Type y and Enter (anything else: nothing is written).`,
    )
    const [before, after] = ran.all.split(asked)
    expect(before.split('\n').slice(-4)).toEqual([expect.stringMatching(/^Reached from: /), '', startWords.agentNative, ''])
    expect(before).toContain('is already running at')
    expect(after.split('\n')).toEqual(['', say.saidNo('claude', false, true), say.tools('claude')])
    expect(typedLine).toHaveBeenCalledTimes(1)
  })

  it('y and Enter, in capitals and with blanks too, writes what "skill install --target claude" writes, to the byte, and says its first line and that a new session picks it up; the next start asks nothing', async () => {
    const [own, other] = [await person(), await person()]
    answers(' Y ')
    const ran = await start(own, claude)
    expect(ran.code).toBe(usual)
    expect((await install(other)).code).toBe(EXIT.ok)
    expect(await bytesOf(skillOf(own))).toEqual(await bytesOf(skillOf(other)))
    expect(Object.keys(await bytesOf(skillOf(own)))).toHaveLength(files)
    const done = installedSaid({ dir: skillOf(own), files: Array.from({ length: files }, () => ''), replaced: false }, 'claude')
    expect(ran.out.split('\n').slice(-3)).toEqual([done, NEW_SESSION, say.tools('claude')])
    // A yes keeps nothing: what stands on the disk says it.
    expect(await readdir(homeOf(own))).toEqual(['.claude'])

    const again = await start(own, claude)
    expect(again.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
    expect(asks(again)).toBe('')
    expect(typedLine).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['Enter alone, as the end of input is read', ''],
    ['the letter n', 'n'],
    ['a line that is not y', 'yes'],
  ])('%s is a no: nothing is written for the agent, one line names the command for later, and no start asks again, whichever workspace it starts', async (_, line) => {
    const own = await person()
    answers(line)
    const ran = await start(own, claude)
    expect(ran.code).toBe(usual)
    expect(ran.out.split('\n').slice(-2)).toEqual([say.saidNo('claude', false, true), say.tools('claude')])
    expect(say.saidNo('claude', false, true)).toBe(`Nothing was written. To install it later: ${commandName()} skill install --target claude. This question will not come again.`)
    expect(await readdir(homeOf(own))).toEqual([path.dirname(TECH.homeSettings.written)])
    expect(JSON.parse(await readFile(settingsFile(homeOf(own)), 'utf8'))).toEqual({ declined: { skill: true } })

    for (const app of [claude, await appWith(['claude', 'kiro'])]) {
      const again = await start(own, app)
      expect(again.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
      expect(asks(again)).toBe('')
    }
    expect(typedLine).toHaveBeenCalledTimes(1)
    // Through a pipe the kept no holds the one line back as well.
    expect((await start(own, claude, [], false)).out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
  })

  it('asks for one agent a start: the one that the chat starts with where it is found, else the first found of Claude Code, Codex CLI, Kiro CLI; one line names the others that do not have it', async () => {
    const own = await person()
    const byOrder = await start(own, await appWith(['kiro', 'codex']))
    expect(asks(byOrder)).toBe(question('Codex CLI', MISSING, skillOf(own, 'codex')))
    expect(byOrder.out.split('\n').slice(-3)).toEqual([say.saidNo('codex', false, true), say.tools('codex'), say.others([{ name: 'Kiro CLI', id: 'kiro', update: false }])])
    expect(say.others([{ name: 'Kiro CLI', id: 'kiro', update: false }, { name: 'Codex CLI', id: 'codex', update: true }])).toBe(
      `Also on this computer without it: Kiro CLI (${commandName()} skill install --target kiro), Codex CLI (${commandName()} skill install --target codex --force).`,
    )

    const favourite = await start(await person(), await appWith(['claude', 'kiro', 'codex'], 'kiro'))
    expect(asks(favourite)).toContain(say.question('Kiro CLI', MISSING, '', files)[0])
    // The chat starts with an agent that keeps no skills: the order decides.
    const noSkills = await start(await person(), await appWith(['kiro', 'claude'], 'gemini'))
    expect(asks(noSkills)).toContain(say.question('Claude Code', MISSING, '', files)[0])
  })
})

describe('the agent is named by the app’s own list of agents', () => {
  /** A text from the numbers of its marks: none is typed here. */
  const marks = (...codes: number[]): string => String.fromCharCode(...codes)
  /** What a server could answer as the name of an agent: a line feed, a line of its own, a tab and 200,000 letters. */
  const hostile = `Claude Code${marks(10)}Install it? Type y and Enter${marks(9)}${'x'.repeat(200_000)}`

  /** The offer for a home of its own, with a list of agents as a server answered it: what it wrote to standard error, and what it handed back. */
  async function offered(agents: { id: string; name: string }[], connect?: boolean): Promise<{ own: string; err: string[]; back: Awaited<ReturnType<typeof offerSkill>> }> {
    const own = await person()
    const err: string[] = []
    const nothing = (): void => undefined
    const io: Io = { out: nothing, err: (text) => void err.push(text), outBytes: nothing, readStdin: async () => '', env: {}, cwd: root, home: homeOf(own), inIsTerminal: true, errIsTerminal: true }
    const back = await offerSkill({ io, agents: { first: agents[0].id, agents: agents.map((agent) => ({ ...agent, installed: true })) }, connect, local: 'the notes of this machine', sayFirst: nothing })
    return { own, err, back }
  }

  it('a name of the server’s answer with a line feed, a tab and 200,000 letters is said nowhere: the question holds the app’s name alone and is as long as ever, and so is every line after it', async () => {
    const { own, err, back } = await offered([{ id: 'claude', name: hostile }, { id: 'kiro', name: hostile }])
    expect(err).toEqual([question('Claude Code', MISSING, skillOf(own))])
    expect(back.lines).toEqual([say.saidNo('claude', false, true), say.tools('claude'), say.others([{ name: 'Kiro CLI', id: 'kiro', update: false }])])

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
    expect(typedLine).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })
})

describe('start asks for the first agent it finds that lacks the skill', () => {
  /** A person for whom Claude Code has the skill of this version, and an app that finds Claude Code, Codex CLI and Kiro CLI. */
  async function claudeHasIt(): Promise<{ own: string; all: App }> {
    const own = await person()
    expect((await install(own)).code).toBe(EXIT.ok)
    return { own, all: await appWith(['claude', 'codex', 'kiro']) }
  }

  it('where the first has the skill of this version the next is asked for: one question, for Codex CLI, and one line names Kiro CLI, which lacks it too', async () => {
    const { own, all } = await claudeHasIt()
    const ran = await start(own, all)
    expect(asks(ran)).toBe(question('Codex CLI', MISSING, skillOf(own, 'codex')))
    expect(ran.out.split('\n').slice(-3)).toEqual([say.saidNo('codex', false, true), say.tools('codex'), say.others([{ name: 'Kiro CLI', id: 'kiro', update: false }])])
    expect(typedLine).toHaveBeenCalledTimes(1)
  })

  it('a yes installs for that agent and no other; where the last one lacks it alone, that one is asked for', async () => {
    const { own, all } = await claudeHasIt()
    answers('y')
    const ran = await start(own, all)
    expect(ran.out).toContain(installedSaid({ dir: skillOf(own, 'codex'), files: Array.from({ length: files }, () => ''), replaced: false }, 'codex'))
    expect((await readdir(homeOf(own))).sort()).toEqual(['.agents', '.claude'])

    // The yes kept nothing: the next start asks for the one that still lacks it.
    const next = await start(own, all)
    expect(asks(next)).toBe(question('Kiro CLI', MISSING, skillOf(own, 'kiro')))
    expect(next.out.split('\n').slice(-2)).toEqual([say.saidNo('kiro', false, true), say.tools('kiro')])
    expect(typedLine).toHaveBeenCalledTimes(2)
  })

  it('a folder that holds something else than the skill is passed over as well, and the agent that the chat starts with is still looked at first', async () => {
    const own = await person()
    await mkdir(skillOf(own), { recursive: true })
    await writeFile(path.join(skillOf(own), 'README.md'), 'not the skill')
    const ran = await start(own, await appWith(['claude', 'kiro']))
    expect(asks(ran)).toBe(question('Kiro CLI', MISSING, skillOf(own, 'kiro')))
    expect(await readdir(skillOf(own))).toEqual(['README.md'])

    const { own: second } = await claudeHasIt()
    expect(asks(await start(second, await appWith(['claude', 'codex', 'kiro'], 'kiro')))).toBe(question('Kiro CLI', MISSING, skillOf(second, 'kiro')))
  })

  it('through a pipe the one line names that agent, and --connect installs for it; where every agent has the skill of this version --connect says so of the first and writes nothing', async () => {
    const { own, all } = await claudeHasIt()
    const piped = await start(own, all, [], false)
    expect(piped.out.split('\n').at(-1)).toBe(say.noTerminal('Codex CLI', 'codex', false))

    const json = (await start(own, all, ['--connect', '--json'], false)).json()
    expect(json.connect).toMatchObject({ agent: 'codex', name: 'Codex CLI', skill: 'installed', dir: skillOf(own, 'codex') })
    expect((await start(own, all, ['--connect', '--json'], false)).json().connect).toMatchObject({ agent: 'kiro', skill: 'installed' })
    const whole = await start(own, all, ['--connect'], false)
    expect(whole.out.split('\n').slice(-2)).toEqual(['', say.alreadyThere('Claude Code', skillOf(own))])
    expect(typedLine).not.toHaveBeenCalled()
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
    expect(typedLine).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it('--no-connect at a terminal asks nothing, says nothing of the skill, writes nothing and keeps nothing', async () => {
    const own = await person()
    const ran = await start(own, claude, ['--no-connect'])
    expect(ran.out.split('\n').slice(-2)).toEqual(['', startWords.agentNative])
    expect(asks(ran)).toBe('')
    expect(typedLine).not.toHaveBeenCalled()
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
    expect(typedLine).not.toHaveBeenCalled()
    expect(await readdir(homeOf(own))).toEqual([])
  })

  it('where the server does not say its agents, or does not run on this computer, nothing is offered', async () => {
    const said = vi.fn()
    const io: Io = { out: said, err: said, outBytes: said, readStdin: async () => '', env: {}, cwd: root, home: homeOf(await person()), inIsTerminal: true, errIsTerminal: true }
    expect(await offerSkill({ io, agents: null, connect: undefined, local: '', sayFirst: said })).toEqual({ asked: false, lines: [] })
    expect(said).not.toHaveBeenCalled()
    expect(typedLine).not.toHaveBeenCalled()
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
    expect(typedLine).toHaveBeenCalledTimes(1)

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
    expect(typedLine).not.toHaveBeenCalled()
    expect(await written()).toEqual(before)
  })

  it('with a file that differs or is missing it offers an update: a no leaves every byte, a yes writes this version over the skill’s files and a file of the person stays', async () => {
    const [own, whole] = [await person(), await person()]
    await install(own)
    await install(whole)
    await appendFile(path.join(skillOf(own), 'reference.md'), '\nA line of my own.')
    await rename(path.join(skillOf(own), 'connect.md'), path.join(homeOf(own), 'moved-away.md'))
    await writeFile(path.join(skillOf(own), 'my-notes.md'), 'mine')
    const changed = await bytesOf(skillOf(own))

    answers('')
    const no = await start(own, claude)
    expect(asks(no)).toBe(question('Claude Code', { is: 'changed' }, skillOf(own)))
    expect(say.question('Claude Code', { is: 'changed' }, '/home/ada/.claude/skills/superglass', 12)).toEqual([
      'Claude Code is on this computer, and the Superglass skill in /home/ada/.claude/skills/superglass is not the one of this version.',
      "It would write the 12 files of this version over the skill's files there. A file of your own there stays, and nothing is deleted.",
      'Update it? Type y and Enter (anything else: nothing is written).',
    ])
    expect(no.out.split('\n').slice(-2)).toEqual([say.saidNo('claude', true, true), say.tools('claude')])
    expect(say.saidNo('claude', true, true)).toContain(`To update it later: ${commandName()} skill install --target claude --force.`)
    expect(await bytesOf(skillOf(own))).toEqual(changed)

    // The no is kept: the yes of this row is the option's.
    const yes = await start(own, claude, ['--connect'])
    expect(yes.out.split('\n').slice(-3)).toEqual([installedSaid({ dir: skillOf(own), files: Array.from({ length: files }, () => ''), replaced: true }, 'claude'), NEW_SESSION, say.tools('claude')])
    expect(await bytesOf(skillOf(own))).toEqual({ ...(await bytesOf(skillOf(whole))), 'my-notes.md': Buffer.from('mine').toString('base64') })
  })

  it('under an earlier name beside a folder that holds nothing it offers the update with the rename, and a yes renames and writes over; beside the skill of this version it asks nothing', async () => {
    const own = await person()
    const copy = path.join(path.dirname(skillOf(own)), EARLIER)
    expect((await arch3d(own, ['skill', 'install', '--target', copy])).code).toBe(EXIT.ok)
    await rename(skillOf(own), copy)
    await writeFile(path.join(copy, 'my-notes.md'), 'mine')
    answers('y')
    const ran = await start(own, claude)
    expect(asks(ran)).toBe(question('Claude Code', { is: 'earlier', copy }, skillOf(own)))
    expect(say.question('Claude Code', { is: 'earlier', copy: `/home/ada/.claude/skills/${EARLIER}` }, '/home/ada/.claude/skills/superglass', 12).slice(0, 2)).toEqual([
      `Claude Code is on this computer and has the Superglass skill under an earlier name, in /home/ada/.claude/skills/${EARLIER}: it is not the one of this version.`,
      "It would rename that folder to superglass and write the 12 files of this version over the skill's files in it. A file of your own there stays, and nothing is deleted.",
    ])
    expect(ran.out).toContain(`Renamed ${copy} to ${SKILL}. Nothing in it was deleted.`)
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
    expect(typedLine).not.toHaveBeenCalled()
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
    expect(asks(ran)).toBe(question('Claude Code', { is: 'changed' }, skillOf(own)))
    expect(ran.out).toContain(installedSaid({ dir: skillOf(own), files: Array.from({ length: files }, () => ''), replaced: true }, 'claude'))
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
    const ran = await Promise.race([start(own, claude), new Promise<null>((resolve) => setTimeout(resolve, 3000, null))])
    try {
      expect(ran?.code).toBe(usual)
      expect((await lstat(notes)).isFile()).toBe(true)
    } finally {
      // A writer that waits at the pipe is let go: a reader comes and leaves.
      if ((await lstat(notes)).isFIFO()) closeSync(openSync(notes, constants.O_RDONLY | constants.O_NONBLOCK))
    }
  })

  it('and changes between the question and the yes: nothing is written, and start says that the folder is not as it was shown', async () => {
    const own = await person()
    vi.mocked(typedLine).mockImplementationOnce(async () => {
      await mkdir(skillOf(own), { recursive: true })
      await writeFile(path.join(skillOf(own), 'README.md'), 'came while the question stood')
      return 'y'
    })
    const ran = await start(own, claude)
    expect(ran.code).toBe(usual)
    expect(ran.out.split('\n').slice(-2)).toEqual([say.notTheSkill(skillOf(own)), say.tools('claude')])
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
      expect(ran.out.split('\n').slice(-2)).toEqual([line, say.tools('claude')])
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
      expect(ran.out.split('\n').slice(-2)).toEqual([line, say.tools('claude')])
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

  it('a copy in the folder that was written for Codex before does not count and is left as it is: the offer asks, a yes installs where Codex CLI reads, and one line says that the person can delete the earlier folder', async () => {
    const own = await person()
    expect((await arch3d(own, ['skill', 'install', '--target', path.dirname(before(own))])).code).toBe(EXIT.ok)
    const earlier = await bytesOf(before(own))
    answers('y')
    const ran = await start(own, await appWith(['codex']))
    expect(asks(ran)).toBe(question('Codex CLI', MISSING, skillOf(own, 'codex')))
    expect(skillOf(own, 'codex')).toBe(path.join(homeOf(own), '.agents', 'skills', SKILL))
    const left = `Codex reads its skills from ~/.agents/skills. The earlier copy in ${before(own)} is left as it is: you can delete that folder yourself.`
    expect(await earlierPlaceSaid('codex', homeOf(own))).toBe(left)
    expect(ran.out.split('\n').slice(-4)).toEqual([installedSaid({ dir: skillOf(own, 'codex'), files: Array.from({ length: files }, () => ''), replaced: false }, 'codex'), left, NEW_SESSION, say.tools('codex')])
    expect(await bytesOf(before(own))).toEqual(earlier)
    expect(Object.keys(await bytesOf(skillOf(own, 'codex')))).toHaveLength(files)
    // The command says the same line.
    expect((await arch3d(own, ['skill', 'install', '--target', 'codex', '--force'])).out).toContain(`\n${left}\n`)
  })
})

describe('the file that keeps a no', () => {
  const kept = (own: string): string => settingsFile(homeOf(own))
  /** The sentence that ends the line after a no where the no was kept. */
  const NOT_AGAIN = 'This question will not come again.'

  /** A no at the question, with the file as `lay` left it: the line says that the question will not come again only where the no `isKept`. Then whether the next start asks. */
  async function noOver(lay: (file: string) => Promise<void>, isKept: boolean): Promise<{ own: string; asksAgain: boolean }> {
    const own = await person()
    await mkdir(path.dirname(kept(own)), { recursive: true })
    await lay(kept(own))
    answers('n')
    const first = await start(own, claude)
    expect(first.code).toBe(usual)
    expect(first.out.split('\n').slice(-2)).toEqual([say.saidNo('claude', false, isKept), say.tools('claude')])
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
    expect(JSON.parse(await readFile(kept(own), 'utf8'))).toEqual({ theme: 'dark', declined: { tools: true, skill: true } })
  })

  it.each([
    ['is not JSON', (file: string) => writeFile(file, '{ not json')],
    ['holds a list and no object', (file: string) => writeFile(file, '[]')],
    ['is larger than 4,096 bytes', (file: string) => writeFile(file, JSON.stringify({ filler: 'x'.repeat(5000) }))],
  ])('a file that %s is left as it is: nothing is kept, the line does not say that the question will not come again, and the person is asked again', async (_, lay) => {
    let before = ''
    const { own, asksAgain } = await noOver(async (file) => {
      await lay(file)
      before = await readFile(file, 'utf8')
    }, false)
    expect(asksAgain).toBe(true)
    expect(await readFile(kept(own), 'utf8')).toBe(before)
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
    expect(first.out.split('\n').slice(-2)).toEqual([say.saidNo('claude', false, false), say.tools('claude')])
    expect(first.out).not.toContain(NOT_AGAIN)
    expect(await readdir(folder)).toEqual([])
    expect(asks(await start(own, claude))).not.toBe('')
  })

  it('a home that cannot be written keeps nothing: the line ends with the command for later and does not say that the question will not come again, and start ends as it would', async () => {
    const own = await person()
    await chmod(homeOf(own), 0o555)
    try {
      answers('n')
      const ran = await start(own, claude)
      expect(ran.code).toBe(usual)
      expect(ran.out.split('\n').slice(-2)).toEqual([say.saidNo('claude', false, false), say.tools('claude')])
      expect(say.saidNo('claude', false, false)).toBe(`Nothing was written. To install it later: ${commandName()} skill install --target claude`)
      expect(await readdir(homeOf(own))).toEqual([])
      expect(asks(await start(own, claude))).not.toBe('')
    } finally {
      await chmod(homeOf(own), 0o755)
    }
  })
})

describe('the commands that the lines give', () => {
  it('are taken by the command line as they are printed: the installation, the update and the tools of each agent', async () => {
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
      const later = say.saidNo(agent, false, true).split('. ')[1]
      expect(typed(later)).toEqual(['skill', 'install', '--target', agent])
      expect((await arch3d(own, typed(later))).code).toBe(EXIT.ok)
      expect((await arch3d(own, typed(say.saidNo(agent, true, true).split('. ')[1]))).code).toBe(EXIT.ok)
      expect((await arch3d(own, typed(say.tools(agent)), { env })).code).toBe(EXIT.ok)
    }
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
    expect(security).toContain('`superglass start` writes the skill there only after you type `y` and Enter, or with `--connect`.')
  })

  it('the help of start names both forms of the option, says that --no-connect wins over --connect, and says that the offer follows its lines', async () => {
    const help = (await arch3d(root, ['start', '--help'])).out
    expect(help).toContain('[--connect | --no-connect]')
    expect(help).toMatch(/^ {2}--connect {2,}\S/m)
    expect(help).toMatch(/^ {2}--no-connect {2,}\S.*; it wins over --connect$/m)
    expect((await arch3d(root, ['serve', '--connect'])).code).toBe(EXIT.usage)
  })
})
