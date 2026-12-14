import { execFileSync } from 'node:child_process'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MCP_FILES, SKILL_AGENTS } from '../../src/api/connect'
import type { McpFileAgent } from '../../src/api/connect'
import { NOTE_MOST } from './found'
import { changeNoes, keepNo, keepOfClaude, keptOfClaude, saidNo, settingsFile } from './saidNo'
import type { Question } from './saidNo'

/** The reader and the writer of the file in the home that keeps a no. Every row has a home of its own. */

// The three calls that touch the file are counted; each still does what it does.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  return { ...fs, readFileSync: vi.fn(fs.readFileSync), writeFileSync: vi.fn(fs.writeFileSync), renameSync: vi.fn(fs.renameSync) }
})

let root: string
let made = 0

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'said-no-'))
})

beforeEach(() => {
  vi.clearAllMocks()
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A home of its own, which is there and holds nothing. */
async function home(): Promise<string> {
  const own = path.join(root, `home-${made++}`)
  await mkdir(own)
  return own
}

/** A home whose file of the app holds this text. */
async function homeWith(text: string): Promise<string> {
  const own = await home()
  await mkdir(path.dirname(settingsFile(own)))
  await writeFile(settingsFile(own), text)
  return own
}

const held = async (own: string): Promise<unknown> => JSON.parse(await readFile(settingsFile(own), 'utf8'))

/** Everything under a folder as it stands, no link followed and no pipe opened: each name with what the system says of it, and the bytes of each plain file. */
async function standing(folder: string): Promise<Record<string, string>> {
  const all: Record<string, string> = {}
  for (const name of await readdir(folder)) {
    const at = path.join(folder, name)
    const is = await lstat(at)
    all[name] = [is.ino, is.mode, is.size, is.mtimeMs, is.isFile() ? (await readFile(at)).toString('base64') : ''].join(' ')
    if (is.isDirectory()) for (const [inner, said] of Object.entries(await standing(at))) all[`${name}/${inner}`] = said
  }
  return all
}

/** Each thing that a no is kept for. */
const EVERY: Question[] = [...SKILL_AGENTS.map((skill) => ({ skill })), ...(Object.keys(MCP_FILES) as McpFileAgent[]).map((tools) => ({ tools }))]
const CLAUDE_NO = JSON.stringify({ declined: { 'skill-claude': true } })

describe('a no is kept for each thing', () => {
  it('under a key of its own: skill-<agent> for the skill for each agent, tools-<agent> for the tools of Kiro CLI and Codex CLI', async () => {
    const own = await home()
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([])
    expect(keepNo(own, { skill: 'codex' })).toBe(true)
    expect(await held(own)).toEqual({ declined: { 'skill-codex': true } })
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([{ skill: 'codex' }])

    for (const thing of EVERY) expect(keepNo(own, thing)).toBe(true)
    expect(await held(own)).toEqual({ declined: { 'skill-claude': true, 'skill-codex': true, 'skill-kiro': true, 'tools-kiro': true, 'tools-codex': true } })
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual(EVERY)
    // A file that only the person reads, and nothing beside it.
    expect((await stat(settingsFile(own))).mode & 0o777).toBe(0o600)
    expect(await readdir(path.dirname(settingsFile(own)))).toEqual([path.basename(settingsFile(own))])
  })

  it('several noes in one call are one write: one read, one new file and one rename, and the file holds them all beside every key that stood', async () => {
    const own = await homeWith(JSON.stringify({ theme: 'dark', declined: { other: 'kept', 'tools-kiro': true } }))
    expect(keepNo(own, { skill: 'claude' }, { skill: 'kiro' }, { tools: 'codex' })).toBe(true)
    expect([readFileSync, writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([1, 1, 1])
    expect(vi.mocked(renameSync).mock.calls[0]).toEqual([vi.mocked(writeFileSync).mock.calls[0][0], settingsFile(own)])
    expect(await held(own)).toEqual({ theme: 'dark', declined: { other: 'kept', 'tools-kiro': true, 'skill-claude': true, 'skill-kiro': true, 'tools-codex': true } })
    expect(await readdir(path.dirname(settingsFile(own)))).toEqual([path.basename(settingsFile(own))])
  })

  it('a call whose write is refused keeps none of its noes and says so: the file stays as it is', async () => {
    const own = await homeWith(CLAUDE_NO)
    const folder = path.dirname(settingsFile(own))
    await chmod(folder, 0o555)
    try {
      const before = await standing(own)
      expect(keepNo(own, { skill: 'codex' }, { tools: 'kiro' })).toBe(false)
      expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([{ skill: 'claude' }])
      expect(await standing(own)).toEqual(before)
    } finally {
      await chmod(folder, 0o755)
    }
  })

  it('where declined is no object it is laid anew with the no, and every other key of the file stays', async () => {
    const own = await homeWith(JSON.stringify({ theme: 'dark', declined: ['skill-claude'] }))
    expect(saidNo(own, { skill: 'claude' })).toBe(false)
    expect(keepNo(own, { skill: 'claude' })).toBe(true)
    expect(await held(own)).toEqual({ theme: 'dark', declined: { 'skill-claude': true } })
  })

  it.each(['"true"', '1', '{}', 'null', '[true]'])('a value under a key that is not true (%s) is no kept no', async (value) => {
    const own = await homeWith(`{"declined":{"skill":${value},"skill-claude":${value},"tools-kiro":${value}}}`)
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([])
  })

  it('keys of declined that are named as parts of every object are kept as they are written, and are nobody’s no', async () => {
    const own = await homeWith('{"declined":{"__proto__":{"skill-claude":true},"constructor":true}}')
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([])
    expect(keepNo(own, { tools: 'kiro' })).toBe(true)
    expect(await readFile(settingsFile(own), 'utf8')).toBe(`${JSON.stringify(JSON.parse('{"declined":{"__proto__":{"skill-claude":true},"constructor":true,"tools-kiro":true}}'), null, 2)}\n`)
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([{ tools: 'kiro' }])
  })
})

describe('the tools of Claude Code, which its own command adds', () => {
  it('a no to them is kept under tools-claude, in the one write of the other noes of a line, and is taken away as every no is', async () => {
    const own = await home()
    expect(keepNo(own, { skill: 'kiro' }, { tools: 'claude' })).toBe(true)
    expect([writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([1, 1])
    expect(await held(own)).toEqual({ declined: { 'skill-kiro': true, 'tools-claude': true } })
    expect([saidNo(own, { tools: 'claude' }), saidNo(own, { skill: 'claude' })]).toEqual([true, false])
    expect(changeNoes(own, [], [{ tools: 'claude' }])).toBe(true)
    expect(saidNo(own, { tools: 'claude' })).toBe(false)
  })

  it.each(['added', 'alreadyThere'] as const)('that Claude Code said "%s" is kept under one key of its own beside the noes, by one read, one new file and one rename, and every other key stays', async (how) => {
    const own = await homeWith(JSON.stringify({ theme: 'dark', declined: { 'skill-kiro': true } }))
    expect(keptOfClaude(own)).toBeUndefined()
    vi.clearAllMocks()
    expect(keepOfClaude(own, how)).toBe(true)
    expect([readFileSync, writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([1, 1, 1])
    expect(await held(own)).toEqual({ theme: 'dark', declined: { 'skill-kiro': true }, claudeTools: how })
    expect(keptOfClaude(own)).toBe(how)
    expect((await stat(settingsFile(own))).mode & 0o777).toBe(0o600)
    expect(await readdir(path.dirname(settingsFile(own)))).toEqual([path.basename(settingsFile(own))])
    // The noes of a later line are written beside it, and it is no no.
    expect(keepNo(own, { tools: 'claude' })).toBe(true)
    expect(await held(own)).toEqual({ theme: 'dark', declined: { 'skill-kiro': true, 'tools-claude': true }, claudeTools: how })
  })

  it('in a home that holds no file the file is made with that key alone; what stands there already is not written again', async () => {
    const own = await home()
    keepOfClaude(own, 'alreadyThere')
    expect(await held(own)).toEqual({ claudeTools: 'alreadyThere' })
    const before = await standing(own)
    vi.clearAllMocks()
    // It says that it is kept where it stood there already, with no write.
    expect(keepOfClaude(own, 'alreadyThere')).toBe(true)
    expect([writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([0, 0])
    expect(await standing(own)).toEqual(before)
    expect(keepOfClaude(own, 'added')).toBe(true)
    expect(keptOfClaude(own)).toBe('added')
  })

  it('a value there that is neither of the two is read as nothing kept', async () => {
    for (const value of [true, 'yes', 'Added', 1, null, ['added'], { added: true }]) expect(keptOfClaude(await homeWith(JSON.stringify({ claudeTools: value })))).toBeUndefined()
  })

  it('a file that is not the app’s own to write is left as it is and nothing is kept: read-only, a link, over the bound; and nothing is read or written where no home folder is known', async () => {
    const readOnly = await homeWith(CLAUDE_NO)
    await chmod(settingsFile(readOnly), 0o444)
    const elsewhere = await homeWith(CLAUDE_NO)
    const linked = await home()
    await mkdir(path.dirname(settingsFile(linked)))
    await symlink(settingsFile(elsewhere), settingsFile(linked))
    const large = await homeWith(JSON.stringify({ claudeTools: 'added' }).padEnd(NOTE_MOST + 1))
    const before = await standing(root)
    vi.clearAllMocks()
    for (const own of [readOnly, linked, large]) {
      expect(keepOfClaude(own, 'added')).toBe(false)
      expect(keptOfClaude(own)).toBeUndefined()
    }
    expect(await standing(root)).toEqual(before)
    expect([writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([0, 0])
    vi.clearAllMocks()
    expect(keepOfClaude('', 'added')).toBe(false)
    expect(keptOfClaude('')).toBeUndefined()
    expect([readFileSync, writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([0, 0, 0])
  })
})

describe('the no to the skill that was kept before each agent had a key of its own', () => {
  const BEFORE = JSON.stringify({ declined: { skill: true } })

  it('is read as a no to the skill for every agent and to the tools of none, and reading writes nothing', async () => {
    const own = await homeWith(BEFORE)
    const before = await standing(own)
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual(SKILL_AGENTS.map((skill) => ({ skill })))
    expect(await standing(own)).toEqual(before)
  })

  it('stays where a no is kept: a new no stands beside it', async () => {
    const own = await homeWith(BEFORE)
    expect(keepNo(own, { tools: 'kiro' }, { skill: 'codex' })).toBe(true)
    expect(await held(own)).toEqual({ declined: { skill: true, 'tools-kiro': true, 'skill-codex': true } })
  })

  it('goes where the no to the skill for one agent is taken away: each other agent keeps its no under a key of its own, and the tools of none', async () => {
    const own = await homeWith(JSON.stringify({ theme: 'dark', declined: { skill: true, other: 'kept' } }))
    expect(changeNoes(own, [], [{ skill: 'codex' }])).toBe(true)
    expect([readFileSync, writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([1, 1, 1])
    expect(await held(own)).toEqual({ theme: 'dark', declined: { other: 'kept', 'skill-claude': true, 'skill-kiro': true } })
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([{ skill: 'claude' }, { skill: 'kiro' }])
  })

  it('goes once where the noes to several skills are taken away, and a no that the same line keeps stands under its own key', async () => {
    const own = await homeWith(BEFORE)
    expect(changeNoes(own, [{ skill: 'kiro' }, { tools: 'codex' }], [{ skill: 'claude' }, { skill: 'codex' }, { tools: 'kiro' }])).toBe(true)
    expect(await held(own)).toEqual({ declined: { 'skill-kiro': true, 'tools-codex': true } })
  })

  it('stays where only the no to the tools of an agent is taken away, and where its value is not true', async () => {
    const own = await homeWith(JSON.stringify({ declined: { skill: true, 'tools-kiro': true } }))
    expect(changeNoes(own, [], [{ tools: 'kiro' }])).toBe(true)
    expect(await held(own)).toEqual({ declined: { skill: true } })
    const other = await homeWith(JSON.stringify({ declined: { skill: 'yes', 'skill-codex': true } }))
    expect(changeNoes(other, [], [{ skill: 'codex' }])).toBe(true)
    expect(await held(other)).toEqual({ declined: { skill: 'yes' } })
  })
})

describe('a yes takes the no to a thing away', () => {
  it('in the write that keeps the noes of what was left out: one read, one new file and one rename, and every other key of the file and of declined stays', async () => {
    const own = await homeWith(JSON.stringify({ theme: 'dark', declined: { other: 'kept', 'tools-kiro': true, 'skill-claude': true, 'skill-codex': true } }))
    expect(changeNoes(own, [{ skill: 'kiro' }, { skill: 'codex' }], [{ skill: 'claude' }, { tools: 'kiro' }, { tools: 'codex' }])).toBe(true)
    expect([readFileSync, writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([1, 1, 1])
    expect(vi.mocked(renameSync).mock.calls[0]).toEqual([vi.mocked(writeFileSync).mock.calls[0][0], settingsFile(own)])
    expect(await held(own)).toEqual({ theme: 'dark', declined: { other: 'kept', 'skill-codex': true, 'skill-kiro': true } })
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([{ skill: 'codex' }, { skill: 'kiro' }])
    expect((await stat(settingsFile(own))).mode & 0o777).toBe(0o600)
    expect(await readdir(path.dirname(settingsFile(own)))).toEqual([path.basename(settingsFile(own))])
  })

  it('where no key would change nothing is written: a home that keeps no no gets no file and no folder, and a file that stands keeps every byte and its time', async () => {
    const empty = await home()
    expect(changeNoes(empty, [], EVERY)).toBe(true)
    expect(await readdir(empty)).toEqual([])

    for (const text of [JSON.stringify({ theme: 'dark' }), JSON.stringify({ declined: ['skill-claude'] }), JSON.stringify({ declined: { 'skill-kiro': true } })]) {
      const own = await homeWith(text)
      const before = await standing(own)
      expect(changeNoes(own, text.includes('kiro') ? [{ skill: 'kiro' }] : [], [{ skill: 'claude' }, { tools: 'codex' }])).toBe(true)
      expect(await standing(own)).toEqual(before)
    }
    expect([writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([0, 0])
  })

  it('a no that is taken away is asked again, and one that was never kept stays away', async () => {
    const own = await home()
    expect(keepNo(own, ...(EVERY as [Question, ...Question[]]))).toBe(true)
    expect(changeNoes(own, [], [{ skill: 'kiro' }, { tools: 'kiro' }])).toBe(true)
    expect(EVERY.filter((thing) => !saidNo(own, thing))).toEqual([{ skill: 'kiro' }, { tools: 'kiro' }])
  })

  it('a file that the person made read-only keeps every no: nothing is taken away, no byte changes, and the answer says whether the noes of what was left out stand there', async () => {
    const own = await homeWith(JSON.stringify({ declined: { 'skill-claude': true, 'skill-codex': true } }))
    await chmod(settingsFile(own), 0o444)
    const before = await standing(own)
    expect(changeNoes(own, [{ skill: 'codex' }], [{ skill: 'claude' }])).toBe(true)
    expect(changeNoes(own, [{ skill: 'kiro' }], [{ skill: 'claude' }])).toBe(false)
    expect(await standing(own)).toEqual(before)
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([{ skill: 'claude' }, { skill: 'codex' }])
  })

  it('a link at the file and a file over the bound are left as they are: nothing is read from them and nothing is written', async () => {
    const elsewhere = await homeWith(CLAUDE_NO)
    const linked = await home()
    await mkdir(path.dirname(settingsFile(linked)))
    await symlink(settingsFile(elsewhere), settingsFile(linked))
    const large = await homeWith(CLAUDE_NO.padEnd(NOTE_MOST + 1))
    const before = await standing(root)
    for (const own of [linked, large]) expect(changeNoes(own, [{ skill: 'kiro' }], [{ skill: 'claude' }])).toBe(false)
    expect(await standing(root)).toEqual(before)
    expect([writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([0, 0])
  })

  it('where no home folder is known nothing is read and nothing is written', async () => {
    expect(changeNoes('', [{ skill: 'kiro' }], [{ skill: 'claude' }])).toBe(false)
    expect([readFileSync, writeFileSync, renameSync].map((call) => vi.mocked(call).mock.calls.length)).toEqual([0, 0, 0])
  })
})

describe('a file that is not the app’s own is left as it is', () => {
  /** A home in which `lay` put something at the place of the file; its folder is there. */
  async function homeOver(lay: (file: string) => Promise<void>): Promise<string> {
    const own = await home()
    await mkdir(path.dirname(settingsFile(own)))
    await lay(settingsFile(own))
    return own
  }

  /** No no is read from the home, none is kept, and nothing that stood under `whole` changed by a byte, a mode or a name. */
  async function left(own: string, whole = own): Promise<void> {
    const before = await standing(whole)
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([])
    expect(keepNo(own, { skill: 'claude' }, { tools: 'kiro' })).toBe(false)
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([])
    expect(await standing(whole)).toEqual(before)
  }

  it.each([
    ['is no JSON', (file: string) => writeFile(file, '{ "declined": { "skill-claude": true }')],
    ['holds a list and no object', (file: string) => writeFile(file, `[${CLAUDE_NO}]`)],
    ['is one byte over the bound', (file: string) => writeFile(file, CLAUDE_NO.padEnd(NOTE_MOST + 1))],
    ['is a folder', (file: string) => mkdir(file)],
    ['is a named pipe, which is not waited for', async (file: string) => void execFileSync('mkfifo', [file])],
  ])('a file that %s', async (_, lay) => {
    await left(await homeOver(lay))
  })

  it('a file of 1 MiB, which is never read', async () => {
    await left(await homeOver((file) => writeFile(file, CLAUDE_NO.padEnd(1024 * 1024))))
    expect(readFileSync).not.toHaveBeenCalled()
  })

  it('and a file of exactly the bound is the app’s own', async () => {
    const own = await homeOver((file) => writeFile(file, CLAUDE_NO.padEnd(NOTE_MOST)))
    expect(saidNo(own, { skill: 'claude' })).toBe(true)
    expect(keepNo(own, { skill: 'kiro' })).toBe(true)
  })

  it('a link at the file: what it leads to is not read and not written', async () => {
    const elsewhere = await homeWith(CLAUDE_NO)
    const own = await homeOver((file) => symlink(settingsFile(elsewhere), file))
    await left(own, root)
  })

  it('a link at the folder of the file: nothing is read or made where it leads', async () => {
    const elsewhere = await homeWith(CLAUDE_NO)
    const own = await home()
    await symlink(path.dirname(settingsFile(elsewhere)), path.dirname(settingsFile(own)))
    await left(own, root)
  })

  it('a file that the person made read-only is read, so a no in it holds, and is not written: a new no is not kept', async () => {
    const own = await homeWith(CLAUDE_NO)
    await chmod(settingsFile(own), 0o444)
    const before = await standing(own)
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([{ skill: 'claude' }])
    expect(keepNo(own, { skill: 'codex' })).toBe(false)
    expect(EVERY.filter((thing) => saidNo(own, thing))).toEqual([{ skill: 'claude' }])
    expect(await standing(own)).toEqual(before)
  })

  it('a file and a folder of another owner, where the system says whose a file is: nothing is read, and nothing is written or made there', async () => {
    const own = await homeWith(CLAUDE_NO)
    const empty = await home()
    await mkdir(path.dirname(settingsFile(empty)))
    // Another owner stands in for the user of this process: every file here is then somebody else's.
    const other = vi.spyOn(process as { getuid: () => number }, 'getuid').mockReturnValue((await stat(own)).uid + 1)
    try {
      await left(own)
      await left(empty)
    } finally {
      other.mockRestore()
    }
    expect(saidNo(own, { skill: 'claude' })).toBe(true)
  })
})
