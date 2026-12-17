import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isSessionMark, SESSION_MARKS } from '../../server/agent/sessionMarks'
import { itByTheClock } from '../../src/testing/time'
import { cliScript } from '../paths'
import { ADD_WITHIN_MS, addToClaude, findClaude } from './claudeAdds'
import type { AddAsked, ClaudeAdd, Looked } from './claudeAdds'
import { offerWords } from './words'

/** The folder of a row: its home, its folder of start and every folder that it hands over lie in it. */
let row: string

beforeEach(async () => {
  row = await mkdtemp(path.join(tmpdir(), 'claude-adds-'))
})

afterEach(async () => {
  await rm(row, { recursive: true, force: true })
})

/** A folder of the row, made. */
async function folder(...parts: string[]): Promise<string> {
  const made = path.join(row, ...parts)
  await mkdir(made, { recursive: true })
  return made
}

/** A file in a folder of the row that may be run, or may not (`mode`). */
async function laid(inFolder: string, name = 'claude', text = '', mode = 0o755): Promise<string> {
  const file = path.join(inFolder, name)
  await writeFile(file, text, { mode })
  return file
}

/** What a walk is handed: nothing but folders of the row. */
const looked = (over: Partial<Looked> = {}): Looked => ({ path: '', usual: [], start: path.join(row, 'start'), home: path.join(row, 'home'), windows: false, ...over })

describe('the walk that finds the program of Claude Code', () => {
  it('answers none where it is handed no folder', async () => {
    expect(await findClaude(looked())).toBeNull()
  })

  it('answers the first folder of the PATH that holds the program, in the order of the PATH', async () => {
    const [empty, first, second] = [await folder('empty'), await folder('first'), await folder('second')]
    await laid(second)
    const found = await laid(first)
    expect(await findClaude(looked({ path: [empty, first, second].join(':') }))).toBe(found)
    expect(await findClaude(looked({ path: [empty, second, first].join(':') }))).toBe(path.join(second, 'claude'))
  })

  it('looks in the usual folders after the PATH, in their order', async () => {
    const [onPath, usual, later] = [await folder('on-path'), await folder('usual'), await folder('later')]
    await laid(later)
    const inUsual = await laid(usual)
    expect(await findClaude(looked({ path: onPath, usual: [usual, later] }))).toBe(inUsual)
    const inPath = await laid(onPath)
    expect(await findClaude(looked({ path: onPath, usual: [usual, later] }))).toBe(inPath)
  })

  it('counts a plain file that may be run and follows a link to one; a file that may not be run and a folder do not count', async () => {
    const [notRun, isFolder, linked, real] = [await folder('not-run'), await folder('is-folder'), await folder('linked'), await folder('real')]
    await laid(notRun, 'claude', '', 0o644)
    await folder('is-folder', 'claude')
    expect(await findClaude(looked({ path: [notRun, isFolder].join(':') }))).toBeNull()
    await symlink(await laid(real, 'the-program'), path.join(linked, 'claude'))
    expect(await findClaude(looked({ path: [notRun, isFolder, linked].join(':') }))).toBe(path.join(linked, 'claude'))
  })

  describe('passes over a folder that is no whole path', () => {
    it('of the PATH: an empty part, a dot, and a folder named from the folder that the rows run in', async () => {
      const bin = await folder('bin')
      await laid(bin)
      const fromHere = path.relative(process.cwd(), bin)
      expect(path.resolve(fromHere)).toBe(bin)
      expect(await findClaude(looked({ path: ['', '.', 'node_modules/.bin', fromHere].join(':') }))).toBeNull()
    })

    it('of the usual folders: what a home that is not known makes of .local/bin', async () => {
      const bin = await folder('bin')
      await laid(bin)
      expect(await findClaude(looked({ usual: [path.join('', '.local', 'bin'), path.relative(process.cwd(), bin)] }))).toBeNull()
    })
  })

  describe('a folder of the PATH that is the folder of start or lies inside it', () => {
    it('is passed over: a program that the folder of start carries is never the one', async () => {
      const start = await folder('start')
      const inside = await folder('start', 'node_modules', '.bin')
      await laid(start)
      await laid(inside)
      expect(await findClaude(looked({ start, path: [start, inside, `${start}/`, path.join(inside, '..', '.bin')].join(':') }))).toBeNull()
    })

    it('is not passed over where the folder of start is the home', async () => {
      const home = await folder('home')
      const found = await laid(await folder('home', '.versions', 'bin'))
      expect(await findClaude(looked({ start: home, home, path: path.dirname(found) }))).toBe(found)
    })

    it('is not passed over where the folder of start holds the home', async () => {
      const found = await laid(await folder('home', '.versions', 'bin'))
      expect(await findClaude(looked({ start: row, path: path.dirname(found) }))).toBe(found)
    })

    it('is passed over where the home is not known', async () => {
      const start = await folder('start')
      await laid(start)
      expect(await findClaude(looked({ start, home: '', path: start }))).toBeNull()
    })

    it('a folder beside the folder of start whose name begins as its name does is not inside it', async () => {
      await folder('start')
      const found = await laid(await folder('start-tools'))
      expect(await findClaude(looked({ path: path.dirname(found) }))).toBe(found)
    })

    it('every folder of the PATH is passed over where the folder of start is no whole path', async () => {
      const bin = await folder('bin')
      const found = await laid(bin)
      expect(await findClaude(looked({ start: 'start', path: bin }))).toBeNull()
      expect(await findClaude(looked({ start: 'start', usual: [bin] }))).toBe(found)
    })
  })

  it.each([
    ['a line break', 10],
    ['a mark that a terminal obeys', 27],
  ])('passes over a folder whose path cannot be said whole: %s in its name', async (_what, mark) => {
    const marked = await folder(`bin${String.fromCharCode(mark)}x`)
    await laid(marked)
    expect(await findClaude(looked({ path: marked, usual: [marked] }))).toBeNull()
  })

  describe('on Windows, by name', () => {
    const windows = (over: Partial<Looked>): Looked => looked({ windows: true, ...over })

    it('only a file that ends .exe or .com counts: the bare name, .cmd, .bat and .ps1 answer none', async () => {
      const bin = await folder('bin')
      for (const name of ['claude', 'claude.cmd', 'claude.bat', 'claude.ps1']) await laid(bin, name)
      expect(await findClaude(windows({ path: bin, usual: [bin] }))).toBeNull()
      const com = await laid(bin, 'claude.com')
      expect(await findClaude(windows({ path: bin }))).toBe(com)
      const exe = await laid(bin, 'claude.exe')
      expect(await findClaude(windows({ path: bin }))).toBe(exe)
    })

    it('the PATH is split as Windows writes it', async () => {
      const [empty, bin] = [await folder('empty'), await folder('bin')]
      const exe = await laid(bin, 'claude.exe')
      expect(await findClaude(windows({ path: [empty, bin].join(';') }))).toBe(exe)
      expect(await findClaude(windows({ path: [empty, bin].join(':') }))).toBeNull()
    })

    it('a folder of the PATH inside the folder of start is passed over whatever its capitals', async () => {
      const start = await folder('start')
      const exe = await laid(start, 'claude.exe')
      expect(await findClaude(windows({ start: start.toUpperCase(), path: start }))).toBeNull()
      expect(await findClaude(windows({ start: `${start}-other`, path: start }))).toBe(exe)
    })

    it('the bare name alone counts where the system is not Windows', async () => {
      const bin = await folder('bin')
      await laid(bin, 'claude.exe')
      expect(await findClaude(looked({ path: bin }))).toBeNull()
    })
  })
})

/** How long a stand-in that hangs stays before it ends by itself. */
const HANGS_MS = 40_000

/**
 * The stand-in for the program: a script that a row writes into a folder of its own under the name claude. Once
 * its input has ended it writes beside itself what it was started with, and then goes the way that the row named.
 * It takes the modules of Node from the process, so that it runs whatever kind of module its folder makes it.
 */
const STAND_IN = String.raw`
const fs = process.getBuiltinModule('node:fs')
const path = process.getBuiltinModule('node:path')
const { spawn } = process.getBuiltinModule('node:child_process')
const beside = (name) => path.join(path.dirname(process.argv[1]), name)
const say = (text, then) => process.stdout.write(text, then)
const sayError = (text) => process.stderr.write(text)
const stay = () => setTimeout(() => undefined, HANGS_MS)
const ADDED = 'Added stdio MCP server superglass with command: node cli/bin.js mcp to user config\n'
const EXISTS = 'MCP server superglass already exists in user config\n'
const LARGE = ('\u001b[31m' + 'x'.repeat(1014) + '\u001b[0m\n').repeat(1024)
const wroteAll = () => fs.writeFileSync(beside('wrote-all'), '')
const ways = {
  added: () => say(ADDED),
  already: () => { sayError(EXISTS); process.exitCode = 1 },
  alreadyEndsWell: () => sayError(EXISTS),
  alreadyEndsTwo: () => { sayError(EXISTS); process.exitCode = 2 },
  anotherExistsThenAdded: () => { say('Warning: a server named other already exists in project config\n'); say(ADDED) },
  failsOverAFileThatExists: () => { sayError('Error: cannot write user config: backup file already exists\n'); process.exitCode = 1 },
  anotherNameExistsEndsOne: () => { sayError('MCP server other already exists in user config\n'); process.exitCode = 1 },
  endsOneSilent: () => { process.exitCode = 1 },
  endsWellSaysNeither: () => say('Nothing to do.\n'),
  hangs: stay,
  ignoresTheFirstSignal: () => { process.on('SIGTERM', () => undefined); stay() },
  addedThenHangs: () => { say(ADDED); stay() },
  addedAndAlready: () => { say(ADDED); sayError(EXISTS) },
  addedEndsOne: () => { say(ADDED); process.exitCode = 1 },
  addedInColourThenLarge: () => { say('\u001b[32mAdded\u001b[0m stdio MCP server superglass\n'); say(LARGE, wroteAll) },
  largeThenAdded: () => { say(LARGE); say(ADDED, wroteAll) },
  leavesAChild: () => {
    const child = "process.on('SIGTERM', () => undefined); process.getBuiltinModule('node:fs').writeFileSync(process.argv[1], String(process.pid)); setTimeout(() => undefined, " + HANGS_MS + ')'
    spawn(process.execPath, ['-e', child, beside('child')], { stdio: 'ignore' }).unref()
    const wait = setInterval(() => {
      if (!fs.existsSync(beside('child'))) return
      clearInterval(wait)
      say(ADDED)
    }, 20)
  },
}
let read = 0
process.stdin.on('data', (chunk) => { read += chunk.length })
process.stdin.on('end', () => {
  const got = { args: process.argv.slice(2), folder: process.cwd(), names: Object.keys(process.env).sort(), read, pid: process.pid }
  fs.writeFileSync(beside('got.part'), JSON.stringify(got))
  fs.renameSync(beside('got.part'), beside('got.json'))
  ways[WAY]()
})
`

type Way =
  | 'added'
  | 'already'
  | 'alreadyEndsWell'
  | 'alreadyEndsTwo'
  | 'anotherExistsThenAdded'
  | 'failsOverAFileThatExists'
  | 'anotherNameExistsEndsOne'
  | 'endsOneSilent'
  | 'endsWellSaysNeither'
  | 'hangs'
  | 'ignoresTheFirstSignal'
  | 'addedThenHangs'
  | 'addedAndAlready'
  | 'addedEndsOne'
  | 'addedInColourThenLarge'
  | 'largeThenAdded'
  | 'leavesAChild'

/** What a stand-in wrote of its start. */
interface Got {
  args: string[]
  folder: string
  names: string[]
  read: number
  pid: number
}

/** A stand-in under the name claude in a folder of the row. Its first line names the Node that runs the rows. */
function standIn(inFolder: string, way: Way): Promise<string> {
  return laid(inFolder, 'claude', [`#!${process.execPath}`, `const WAY = ${JSON.stringify(way)}`, `const HANGS_MS = ${HANGS_MS}`, STAND_IN].join('\n'))
}

/** Whether the stand-in of a folder was started. */
const started = (inFolder: string): boolean => existsSync(path.join(inFolder, 'got.json'))

/** What the stand-in of a folder wrote of its start, waited for. */
function got(inFolder: string): Promise<Got> {
  return vi.waitFor(() => JSON.parse(readFileSync(path.join(inFolder, 'got.json'), 'utf8')) as Got, { timeout: 15_000 })
}

function lives(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

/** Waits until a process is no more. */
function gone(pid: number): Promise<void> {
  return vi.waitFor(() => expect(lives(pid)).toBe(false), { timeout: 15_000 })
}

/** What the function is handed for a program that the walk answered: a bound that no stand-in that ends reaches. */
const asked = (shown: string, where: Looked, over: Partial<AddAsked> = {}): AddAsked => ({ shown, where, env: { HOME: where.home, PATH: where.path }, script: cliScript(), within: HANGS_MS / 2, ...over })

/** A stand-in on the PATH of a row with a home, found by the walk and started. */
async function ends(way: Way, over: Partial<AddAsked> = {}): Promise<{ answer: ClaudeAdd; bin: string; home: string; took: number }> {
  const [bin, home] = [await folder('bin'), await folder('home')]
  await standIn(bin, way)
  const where = looked({ path: bin })
  const from = Date.now()
  const answer = await addToClaude(asked((await findClaude(where)) ?? '', where, over))
  return { answer, bin, home, took: Date.now() - from }
}

const ENDED_WITH_AN_ERROR: ClaudeAdd = { is: 'failed', said: 'Claude Code ended with an error.' }
const SAID_NOTHING_OF_IT: ClaudeAdd = { is: 'failed', said: 'Claude Code ended without saying that it added the tools (MCP).' }
const NOT_PLAIN: ClaudeAdd = { is: 'failed', said: 'Claude Code did not say plainly whether it added the tools (MCP).' }

describe.skipIf(process.platform === 'win32')('starting the command of Claude Code that adds the tools (passed over on Windows: a script with a first line is no program there)', () => {
  it('starts the program that the walk answered with mcp add --scope user and the entry of this installation, in the home', async () => {
    const { answer, bin, home } = await ends('added')
    expect(answer).toEqual({ is: 'added' })
    const { args, folder: ranIn } = await got(bin)
    expect(args).toEqual(['mcp', 'add', '--scope', 'user', 'superglass', '--', 'node', cliScript(), 'mcp'])
    expect(ranIn).toBe(home)
  })

  it('the arguments are the command that start prints for Claude Code', async () => {
    const { bin } = await ends('added')
    const { args } = await got(bin)
    const printed = ['claude', ...args.map((argument) => (argument === cliScript() ? JSON.stringify(argument) : argument))].join(' ')
    expect(offerWords.tools('claude')).toBe(`For its tools (MCP), run: ${printed}`)
  })

  it('no shell reads an argument: a path with blanks, quotes, a dollar sign and a backtick is one argument, and such a folder is where the program is found', async () => {
    const odd = 'a b $HOME \'q\' "d" `e` $(f)'
    const [bin, script] = [await folder(odd), path.join(row, odd, 'cli', 'bin.js')]
    await folder('home')
    const where = looked({ path: bin })
    expect(await addToClaude(asked(await standIn(bin, 'added'), where, { script }))).toEqual({ is: 'added' })
    expect((await got(bin)).args).toEqual(['mcp', 'add', '--scope', 'user', 'superglass', '--', 'node', script, 'mcp'])
  })

  it('its input is ended at once: the program reads the end and no byte, so it can ask nothing', async () => {
    const { bin } = await ends('added')
    expect((await got(bin)).read).toBe(0)
  })

  it('hands on the environment without the keys: no variable named as a key is, and HOME, PATH and CLAUDE_CONFIG_DIR as they are', async () => {
    const [bin, home] = [await folder('bin'), await folder('home')]
    const where = looked({ path: bin })
    const env = { HOME: home, PATH: bin, CLAUDE_CONFIG_DIR: path.join(home, 'settings'), ANTHROPIC_API_KEY: 'no-key', ROW_TOKEN: 'no-key', ROW_SECRET: 'no-key' }
    await addToClaude(asked(await standIn(bin, 'added'), where, { env }))
    const { names } = await got(bin)
    expect(names).toEqual(expect.arrayContaining(['HOME', 'PATH', 'CLAUDE_CONFIG_DIR']))
    expect(names.filter((name) => /KEY|TOKEN|SECRET/.test(name))).toEqual([])
  })

  it('hands on none of the marks of another agent session, whichever terminal start was typed in, and HOME, PATH and CLAUDE_CONFIG_DIR as they are', async () => {
    const [bin, home] = [await folder('bin'), await folder('home')]
    const where = looked({ path: bin })
    const marks = Object.fromEntries(SESSION_MARKS.map((mark) => [mark.replace(/\*$/, 'OF_A_ROW'), '1']))
    const env = { HOME: home, PATH: bin, CLAUDE_CONFIG_DIR: path.join(home, 'settings'), ...marks }
    await addToClaude(asked(await standIn(bin, 'added'), where, { env }))
    const { names } = await got(bin)
    expect(Object.keys(marks).length).toBe(SESSION_MARKS.length)
    expect(names.filter(isSessionMark)).toEqual([])
    expect(names).toEqual(expect.arrayContaining(['HOME', 'PATH', 'CLAUDE_CONFIG_DIR']))
  })

  it.each<[string, Way, ClaudeAdd]>([
    ['says that a server named superglass already exists and ends 1: already there', 'already', { is: 'alreadyThere' }],
    ['says that a server named superglass already exists and ends 0: failed', 'alreadyEndsWell', SAID_NOTHING_OF_IT],
    ['says that a server named superglass already exists and ends 2: failed', 'alreadyEndsTwo', ENDED_WITH_AN_ERROR],
    ['says Added and that a server named superglass already exists, and ends 0: failed, never added', 'addedAndAlready', NOT_PLAIN],
    ['says that a server of another name already exists and then Added, and ends 0: failed, never already there', 'anotherExistsThenAdded', NOT_PLAIN],
    ['ends 1 over a file that already exists: failed, never already there', 'failsOverAFileThatExists', ENDED_WITH_AN_ERROR],
    ['says that a server of another name already exists and ends 1: failed', 'anotherNameExistsEndsOne', ENDED_WITH_AN_ERROR],
    ['ends 1 and says nothing: failed', 'endsOneSilent', ENDED_WITH_AN_ERROR],
    ['says Added and ends 1: failed', 'addedEndsOne', ENDED_WITH_AN_ERROR],
    ['ends 0 and says neither: failed', 'endsWellSaysNeither', SAID_NOTHING_OF_IT],
  ])('a program that %s', async (_what, way, answer) => {
    expect((await ends(way)).answer).toEqual(answer)
  })

  describe('a program that the system cannot start: failed, in a sentence of the app', () => {
    const NOT_STARTED: ClaudeAdd = { is: 'failed', said: 'Claude Code could not be started.' }

    it('a file whose first line names a program that is not there', async () => {
      const [bin] = [await folder('bin'), await folder('home')]
      const shown = await laid(bin, 'claude', `#!${path.join(row, 'not-there')}\n`)
      expect(await addToClaude(asked(shown, looked({ path: bin })))).toEqual(NOT_STARTED)
    })

    it('a home that is not there', async () => {
      const bin = await folder('bin')
      expect(await addToClaude(asked(await standIn(bin, 'added'), looked({ path: bin })))).toEqual(NOT_STARTED)
      expect(started(bin)).toBe(false)
    })
  })

  describe('what the program says', () => {
    it('is read without the marks of a terminal, and what comes after the first 64 KiB is read away while the program runs on to its end', async () => {
      const { answer, bin } = await ends('addedInColourThenLarge')
      expect(answer).toEqual({ is: 'added' })
      expect(existsSync(path.join(bin, 'wrote-all'))).toBe(true)
    })

    it('is held for 64 KiB and no more: Added said after 1 MiB is not read', async () => {
      const { answer, bin } = await ends('largeThenAdded')
      expect(answer).toEqual(SAID_NOTHING_OF_IT)
      expect(existsSync(path.join(bin, 'wrote-all'))).toBe(true)
    })
  })

  describe('the bound', () => {
    it('is 30 seconds', () => {
      expect(ADD_WITHIN_MS).toBe(30_000)
    })

    it.each<[string, Way]>([
      ['hangs', 'hangs'],
      ['said Added and then hangs', 'addedThenHangs'],
    ])('a program that %s is ended at the bound: timed out', async (_what, way) => {
      const { answer, bin } = await ends(way, { within: HANGS_MS / 10 })
      expect(answer).toEqual({ is: 'timedOut' })
      await gone((await got(bin)).pid)
    })

    it('a program that ignores the first signal is ended for good: timed out, and the process is no more', async () => {
      const { answer, bin } = await ends('ignoresTheFirstSignal', { within: HANGS_MS / 10 })
      const { pid } = await got(bin)
      await gone(pid)
      expect(answer).toEqual({ is: 'timedOut' })
    })

    it('what the program started and left behind is ended too, though the program itself ended well: nothing of it is there when the answer comes', async () => {
      const { answer, bin } = await ends('leavesAChild')
      expect(lives(Number(readFileSync(path.join(bin, 'child'), 'utf8')))).toBe(false)
      expect(answer).toEqual({ is: 'added' })
    })

    itByTheClock.each<[Way, Partial<AddAsked>]>([
      ['hangs', { within: HANGS_MS / 10 }],
      ['addedThenHangs', { within: HANGS_MS / 10 }],
      ['ignoresTheFirstSignal', { within: HANGS_MS / 10 }],
      ['leavesAChild', {}],
    ])('the stand-in %s is answered for long before a program that hangs would end by itself', async (way, over) => {
      expect((await ends(way, over)).took).toBeLessThan(HANGS_MS / 2)
    })
  })

  it('the program is ended with the command: a signal that ends the command ends it at once, and the command still gets the signal', async () => {
    const others = vi.fn()
    process.on('SIGINT', others)
    try {
      const listening = process.listenerCount('SIGINT')
      const [bin] = [await folder('bin'), await folder('home')]
      const where = looked({ path: bin })
      const answer = addToClaude(asked(await standIn(bin, 'hangs'), where))
      const { pid } = await got(bin)
      expect(process.listenerCount('SIGINT')).toBe(listening + 1)
      process.emit('SIGINT', 'SIGINT')
      await gone(pid)
      expect(await answer).toEqual(ENDED_WITH_AN_ERROR)
      expect(others).toHaveBeenCalledTimes(1)
      expect(process.listenerCount('SIGINT')).toBe(listening)
    } finally {
      process.off('SIGINT', others)
    }
  })

  describe('nothing is started', () => {
    it.each([
      ['is empty', ''],
      ['is no whole path', 'home'],
    ])('where the home %s: not found', async (_what, home) => {
      const bin = await folder('bin')
      const shown = await standIn(bin, 'added')
      expect(await addToClaude(asked(shown, looked({ path: bin, home })))).toEqual({ is: 'notFound' })
      expect(started(bin)).toBe(false)
    })

    it('where a second program was laid in front of the one that was shown, between the look and the start: not found', async () => {
      const [front, bin] = [await folder('front'), await folder('bin'), await folder('home')]
      await standIn(bin, 'added')
      const where = looked({ path: [front, bin].join(':') })
      const shown = (await findClaude(where)) ?? ''
      expect(shown).toBe(path.join(bin, 'claude'))
      await standIn(front, 'added')
      expect(await addToClaude(asked(shown, where))).toEqual({ is: 'notFound' })
      expect([started(front), started(bin)]).toEqual([false, false])
    })

    it('where the program that was shown is no longer there: not found', async () => {
      const [bin, aside] = [await folder('bin'), await folder('aside'), await folder('home')]
      const shown = await standIn(bin, 'added')
      await rename(shown, path.join(aside, 'claude'))
      expect(await addToClaude(asked(shown, looked({ path: bin })))).toEqual({ is: 'notFound' })
      expect(started(aside)).toBe(false)
    })
  })
})

/** Every source file of cli/host, a test too, by its path from the root, with its text. */
const HOST = fileURLToPath(new URL('.', import.meta.url))
const SOURCES: Array<[file: string, text: string]> = (readdirSync(HOST, { recursive: true }) as string[])
  .filter((name) => name.endsWith('.ts'))
  .sort()
  .map((name): [string, string] => [path.posix.join('cli/host', name.split(path.sep).join('/')), readFileSync(path.join(HOST, name), 'utf8')])
const THIS_FILE = 'cli/host/claudeAdds.ts'

/** The files whose text a test finds something in. */
const filesWhere = (holds: (text: string, file: string) => boolean): string[] => SOURCES.filter(([file, text]) => holds(text, file)).map(([file]) => file)
const isTest = (file: string): boolean => file.endsWith('.test.ts')
const takesThisFile = (text: string): boolean => /['"]\.\/claudeAdds(\.ts)?['"]/.test(text)
/** The names that a text takes from a module of the server's agents, by its plain imports. */
const takenFromAgents = (text: string, module: string): string[] =>
  [...text.matchAll(/import (?:type )?\{([^}]*)\}\s*from\s*'([^']+)'/g)].filter(([, , from]) => from.endsWith(`server/agent/${module}`)).flatMap(([, names]) => names.split(',').map((name) => name.trim()))

/** The folders that programs are installed into on a real computer and that no home of a test stands in front of, spelled from their parts. */
const REAL_FOLDERS = [
  ['', 'opt', 'homebrew', 'bin'],
  ['', 'usr', 'local', 'bin'],
].map((parts) => parts.join('/'))

describe('nothing but the stand-in of a row can be found or started', () => {
  describe('by the sources of cli/host', () => {
    it('reads the sources: reading nothing is no pass', () => {
      expect(SOURCES.length).toBeGreaterThan(20)
      expect(filesWhere((_text, file) => file === THIS_FILE)).toEqual([THIS_FILE])
      expect(filesWhere(takesThisFile)).toContain('cli/host/claudeAdds.test.ts')
    })

    it('no file that takes the file that starts Claude Code, and not the helper of the tests, names a real folder of programs', () => {
      const couldHand = (text: string, file: string): boolean => takesThisFile(text) || file === THIS_FILE || file === 'cli/host/testing.ts'
      expect(filesWhere((text, file) => couldHand(text, file) && REAL_FOLDERS.some((real) => text.includes(real)))).toEqual([])
    })

    it('no file takes the look of the server for a program or its list of usual folders', () => {
      expect(filesWhere((text) => takenFromAgents(text, 'harnesses').some((name) => ['usualFolders', 'findProgram'].includes(name)))).toEqual([])
    })

    it('the file that starts Claude Code reads no environment, system, home or current folder by itself', () => {
      expect(filesWhere((text, file) => file === THIS_FILE && /process\s*\.\s*(env|platform|cwd)\b|homedir/.test(text))).toEqual([])
    })

    it('it is the one file that is no test and starts a program', () => {
      const starts = (text: string): boolean => /child_process/.test(text) || takenFromAgents(text, 'process').includes('startProgram')
      expect(filesWhere((text, file) => !isTest(file) && starts(text))).toEqual([THIS_FILE])
    })
  })

  describe.skipIf(process.platform === 'win32')('by a trap: a program named claude that leaves a mark when it is started (passed over on Windows: a script with a first line is no program there)', () => {
    /** The trap, in .local/bin of the home of the row and in a folder that the row hands to nothing. */
    async function trapped(): Promise<{ home: string; traps: string[] }> {
      const [home, inHome, notHanded] = [await folder('home'), await folder('home', '.local', 'bin'), await folder('not-handed')]
      await standIn(inHome, 'added')
      await standIn(notHanded, 'added')
      return { home, traps: [inHome, notHanded] }
    }

    it('a look that is handed no folder finds none, the start answers not found, and no mark is made', async () => {
      const { home, traps } = await trapped()
      const where = looked({ home, start: home })
      expect(await findClaude(where)).toBeNull()
      expect(await addToClaude(asked('', where, { env: { HOME: home, PATH: traps.join(':') } }))).toEqual({ is: 'notFound' })
      expect(traps.map(started)).toEqual([false, false])
    })

    it('a path that the look did not answer cannot reach the start: handed the path of the trap itself, the start answers not found and no mark is made', async () => {
      const { home, traps } = await trapped()
      for (const trap of traps) expect(await addToClaude(asked(path.join(trap, 'claude'), looked({ home, start: home })))).toEqual({ is: 'notFound' })
      expect(traps.map(started)).toEqual([false, false])
    })
  })
})
