import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NAME, TECH } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { arch3d, homeOf, testServer } from '../host/testing'
import type { Io } from '../io'
import { packageVersion } from '../paths'
import { topHelp } from '../run'
import { drawn, sayVersion, splash, versionLine } from './version'

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-version-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** One command line where both output streams are a terminal. */
const atATerminal = (args: string[], env?: NodeJS.ProcessEnv): ReturnType<typeof arch3d> => arch3d(root, args, { env, terminal: true })

/** Runs `body` while the app of the home's workspace answers on the usual address, so that `start` finds it and starts nothing. */
async function withTheAppRunning(body: (env: NodeJS.ProcessEnv) => Promise<void>): Promise<void> {
  const server = await testServer(root, path.join(homeOf(root), TECH.homeFolder.written))
  try {
    await body({ SUPERGLASS_PORT: String(server.port) })
  } finally {
    await server.close()
  }
}

describe('superglass version', () => {
  it.each([[[]], [['--json']]])('prints what --version prints, to the byte, with %j', async (options: string[]) => {
    const command = await arch3d(root, ['version', ...options])
    const option = await arch3d(root, ['--version', ...options])
    expect(command).toMatchObject({ code: EXIT.ok, out: option.out, err: '' })
  })

  it('prints the version of the package, and with --json the name of the command beside it', async () => {
    expect((await arch3d(root, ['version'])).out).toBe(packageVersion())
    expect((await arch3d(root, ['version', '--json'])).json()).toEqual({ name: NAME.command, version: packageVersion() })
  })

  it('stands in the list of commands', () => {
    expect(topHelp()).toMatch(/^ {2}version +print the version of Superglass$/m)
  })
})

describe('the name drawn for a terminal', () => {
  const lines = (drawn(NAME.display) ?? '').split('\n')

  it('draws every letter of the name that the product has today', () => {
    expect(drawn(NAME.display)).toBeDefined()
    for (const letter of NAME.display) expect(drawn(letter), letter).toBeDefined()
  })

  it('is made from the name, letter by letter: a longer name is a wider drawing', () => {
    const widest = (name: string): number => Math.max(...(drawn(name) ?? '').split('\n').map((line) => line.length))
    expect(widest(NAME.display)).toBeGreaterThan(widest(NAME.display.slice(1)))
  })

  it('draws nothing for a name with a letter that has no drawing', () => {
    expect(drawn(`${NAME.display} 2`)).toBeUndefined()
  })

  it('is at most 6 lines of at most 60 columns', () => {
    expect(lines.length).toBeLessThanOrEqual(6)
    for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(60)
  })

  it('holds plain ASCII alone, 32 to 126, so that every terminal and font shows it alike', () => {
    for (const line of lines) expect(line).toMatch(/^[\x20-\x7e]*$/)
  })

  it('ends no line with a space', () => {
    for (const line of lines) expect(line).toBe(line.trimEnd())
  })
})

describe('the splash', () => {
  it('is the name drawn, the version under it and an empty line', () => {
    expect(splash()).toBe(`${drawn(NAME.display)}\n${NAME.display} ${packageVersion()}\n\n`)
  })

  it.each([[[]], [['--help']], [['-h']], [['help']]])('stands above the list of commands at a terminal, on standard error, and the list is as it was: %j', async (args: string[]) => {
    expect(await atATerminal(args)).toMatchObject({ code: EXIT.ok, out: topHelp(), err: splash() })
  })

  it.each([[[]], [['--help']], [['help']]])('is not shown in a pipe: %j prints the list of commands and nothing else', async (args: string[]) => {
    expect(await arch3d(root, args)).toMatchObject({ out: topHelp(), err: '' })
  })

  it.each([[['--help', '--json']], [['help', 'start']], [['start', '--help']], [['version']], [['--version']], [['mcp', '--config']], [['catalogue']]])(
    'is not shown at a terminal by a line that asks for JSON, for the help of one command or for anything a script reads: %j',
    async (args: string[]) => {
      expect((await atATerminal(args)).err).toBe('')
    },
  )
})

describe('the version where the app starts', () => {
  it('start shows the splash first at a terminal, and its own lines are as they are in a pipe', async () => {
    await withTheAppRunning(async (env) => {
      const seen = await atATerminal(['start'], env)
      const piped = await arch3d(root, ['start'], { env })
      expect(seen.err).toBe(splash())
      expect(seen.out).toBe(piped.out)
      expect(seen.out.split('\n')[0]).toMatch(/^Superglass is already running at /)
    })
  })

  it('start says the version in one plain line on standard error in a pipe, without the drawing', async () => {
    await withTheAppRunning(async (env) => {
      expect((await arch3d(root, ['start'], { env })).err).toBe(`${NAME.display} ${packageVersion()}`)
    })
  })

  it('start adds nothing with --json, at a terminal or in a pipe', async () => {
    await withTheAppRunning(async (env) => {
      expect((await atATerminal(['start', '--json'], env)).err).toBe('')
      expect((await arch3d(root, ['start', '--json'], { env })).err).toBe('')
    })
  })

  /** Streams that keep what is written to standard error. */
  function streams(terminal: boolean): { io: Io; err: string[] } {
    const err: string[] = []
    return { io: { out: () => {}, err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: {}, cwd: root, home: root, terminal }, err }
  }

  it('is said once on one command line, however many of its commands start the app', () => {
    const piped = streams(false)
    sayVersion(piped.io, false)
    sayVersion(piped.io, false)
    expect(piped.err).toEqual([versionLine()])
  })

  it('stays unsaid on a command line that asked for JSON, also by a command that it runs without --json', () => {
    const piped = streams(false)
    sayVersion(piped.io, true)
    sayVersion(piped.io, false)
    expect(piped.err).toEqual([])
  })

  it('is the splash at a terminal and the plain line elsewhere', () => {
    const seen = streams(true)
    sayVersion(seen.io, false)
    expect(seen.err).toEqual([splash()])
  })
})
