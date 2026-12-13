import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NAME, NPM_PACKAGE, TECH } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { arch3d, homeOf, testServer } from '../host/testing'
import type { Io } from '../io'
import { packageVersion } from '../paths'
import { topHelp } from '../run'
import { drawn, forms, greet, sayVersion, splash, versionLine } from './version'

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

  it('prints the version of the package, and with --json the name of the command, the package’s name at npm and how this copy came here beside it', async () => {
    expect((await arch3d(root, ['version'])).out).toBe(packageVersion())
    const said = await arch3d(root, ['version', '--json'])
    expect(said.json()).toEqual({ name: NAME.command, package: NPM_PACKAGE, version: packageVersion(), installed: 'source' })
    expect(Object.keys(said.json() as object)).toEqual(['name', 'package', 'version', 'installed'])
    expect(NPM_PACKAGE).toBe('@inceptionstack/superglass')
  })

  it('says in its help which of the two names is given to npm, and the six words of how a copy came here', async () => {
    const help = (await arch3d(root, ['version', '--help'])).out.replace(/\n +/g, ' ')
    expect(help).toContain('print { name, package, version, installed } as JSON: "package" is the name to give npm, "name" is the command, "installed" is how this copy came here: release, source, global, local, npx or other')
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

  it('has a large form and a small one, each at most 9 rows of at most 72 columns and as wide as it says', () => {
    const all = forms(NAME.display)
    expect(all.map((form) => [form.width, form.rows.length])).toEqual([
      [72, 9],
      [60, 5],
    ])
    for (const form of all) expect(Math.max(...form.rows.map((row) => row.length))).toBe(form.width)
  })

  it.each(forms(NAME.display))('holds plain ASCII alone, 32 to 126, so that every terminal and font shows it alike: the form of $width columns', ({ rows }) => {
    for (const row of rows) expect(row).toMatch(/^[\x20-\x7e]*$/)
  })

  it.each(forms(NAME.display))('ends no line with a space: the form of $width columns', ({ rows }) => {
    for (const row of rows) expect(row).toBe(row.trimEnd())
  })

  it('parts two letters of the large form by a free column in every row: no shadow reaches the next letter', () => {
    const [six, gap] = [6, 1]
    for (const row of lines.slice(0, 6)) for (let at = 2 + six; at < row.length; at += six + gap) expect(row[at], row).toBe(' ')
  })

  it('is the large form where nothing bounds it: bold letters that cast a shadow, standing on three sheets', () => {
    expect(lines).toEqual([
      '   ##### ##  ## #####  ###### #####   ##### ##      ####   #####  #####',
      '  ##.... ##. ## ##..## ##.... ##..## ##.... ##.    ##..## ##.... ##....',
      '   ####  ##. ## #####. ####   #####. ##.### ##.    ######  ####   ####',
      '    ..## ##. ## ##.... ##...  ##.##. ##. ## ##.    ##..##   ..##   ..##',
      '  #####.  ####. ##.    ###### ##. ##  ##### ###### ##. ## #####. #####.',
      '   .....   ....  ..     .....  ..  .   ....  .....  ..  .  .....  .....',
      '  /____________________________________________________________________/',
      ' /____________________________________________________________________/',
      '/____________________________________________________________________/',
    ])
  })

  it('is the small form in a terminal that the large one does not fit: the sheets beside thin letters', () => {
    expect(drawn(NAME.display, 72)?.split('\n')).toEqual([
      '   ______   ### #  # ###  #### ###   ### #     ##   ###  ###',
      '  /_____/  #    #  # #  # #    #  # #    #    #  # #    #',
      ' /_____/    ##  #  # ###  ###  ###  # ## #    ####  ##   ##',
      '/_____/       # #  # #    #    # #  #  # #    #  #    #    #',
      '           ###   ##  #    #### #  #  ### #### #  # ###  ###',
    ])
  })

  it('never fills or passes the last column: every row is narrower than the terminal, whatever its width', () => {
    for (let columns = 1; columns <= 200; columns++) for (const row of (drawn(NAME.display, columns) ?? '').split('\n')) expect(row.length, `${columns}`).toBeLessThan(Math.max(columns, 1))
  })

  it.each([
    [73, 72],
    [72, 60],
    [61, 60],
    [60, undefined],
    [1, undefined],
  ])('in a terminal of %i columns is the form of %s columns', (columns, width) => {
    expect(drawn(NAME.display, columns)).toBe(forms(NAME.display).find((form) => form.width === width)?.rows.join('\n'))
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

  it('in a terminal too narrow for a drawing is the version and an empty line, as for a name that cannot be drawn', () => {
    expect(splash(60)).toBe(`${NAME.display} ${packageVersion()}\n\n`)
  })

  it('stands above the version that superglass version prints at a terminal, without the line of the version: the output is as it was', async () => {
    expect(await atATerminal(['version'])).toMatchObject({ code: EXIT.ok, out: packageVersion(), err: drawn(NAME.display) })
  })

  it.each([[['--help', '--json']], [['help', 'start']], [['start', '--help']], [['version', '--json']], [['--version']], [['mcp', '--config']], [['catalogue']]])(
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
  function streams(terminal: boolean, errColumns?: () => number | undefined): { io: Io; err: string[] } {
    const err: string[] = []
    return { io: { out: () => {}, err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: {}, cwd: root, home: root, terminal, errColumns }, err }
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

  it.each([[120], [73], [72], [61], [60], [40]])('is the splash that fits the columns of standard error, at the start and above the list of commands: %i', (columns) => {
    const [started, helped] = [streams(true, () => columns), streams(true, () => columns)]
    sayVersion(started.io, false)
    greet(helped.io, false)
    expect(started.err).toEqual([splash(columns)])
    expect(helped.err).toEqual([splash(columns)])
  })

  it.each([[undefined], [0]])('takes a terminal that says %s columns as 80 wide, the usual width', (columns) => {
    const seen = streams(true, () => columns)
    sayVersion(seen.io, false)
    expect(seen.err).toEqual([splash(80)])
    expect(splash()).toBe(splash(80))
  })

  it('never reads the columns for a pipe: the plain line, whatever the width', () => {
    const piped = streams(false, () => 200)
    sayVersion(piped.io, false)
    expect(piped.err).toEqual([versionLine()])
  })
})
