import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { variableWritten } from '../../src/api/variables.mjs'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { WHO_ADDS, ways } from '../../src/extend/ways'
import { NAME } from '../../src/name.mjs'
import { importsOf } from '../../src/testing/imports'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { commandHelp, COMMANDS, run, topHelp } from '../run'

/** `superglass extend`: what can be added to the app, said at a terminal from the one table of the ways. */

/** Where the skill is looked for: the package's own folder, or the folder a row names in its place. */
const skill = vi.hoisted(() => ({ dir: undefined as string | undefined }))

vi.mock('../paths', async (original) => {
  const real = await original<typeof import('../paths')>()
  return { ...real, skillDir: () => skill.dir ?? real.skillDir() }
})

const PAGE = 'extend.md'
const SHIPPED = path.resolve(__dirname, '../../skills', NAME.command, PAGE)

/** An empty folder: the one the command runs in, and its home. */
let empty: string

beforeAll(async () => {
  registerBuiltInKinds()
  empty = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-ways-'))
})

afterAll(async () => {
  await rm(empty, { recursive: true, force: true })
})

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

/** One command line in the empty folder, where the address of a server is one that nothing answers at. */
async function line(...args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { [variableWritten('PORT')]: '1' }, cwd: empty, home: empty }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

describe('extend with no option', () => {
  it('prints every row of the table: its name, what it is, who makes it, its check and where its steps are', async () => {
    const ran = await line('extend')
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    const rows = ways()
    expect(rows.length).toBeGreaterThan(3)
    for (const row of rows) {
      const from = ran.out.indexOf(`\n${row.name}\n`.slice(row === rows[0] ? 1 : 0))
      expect(from, row.name).toBeGreaterThanOrEqual(0)
      const [, about, who, check, steps] = ran.out.slice(from).trimStart().split('\n')
      expect(about).toBe(`  ${row.about}`)
      expect(who).toMatch(row.whoMakes === 'chat' ? /^ {2}Who makes it: +the agent of the chat/ : /^ {2}Who makes it: +an agent of your own that has a terminal, or you by hand$/)
      expect(check.replace(/ +/g, ' ')).toBe(` The check: ${row.check}`)
      expect(steps.replace(/ +/g, ' ')).toBe(` The steps: ${row.page.file}, "${row.page.heading}"`)
    }
  })

  it('says once, after the rows, who installs and adds, and then where the pages are', async () => {
    const { out } = await line('extend')
    expect(out.split(WHO_ADDS)).toHaveLength(2)
    const [, after] = out.split(WHO_ADDS)
    expect(after).toContain(`${NAME.command} extend --page`)
    expect(after).toContain(`${NAME.command} skill path`)
    for (const row of ways()) expect(after, row.name).not.toContain(row.about)
  })

  it('says of the chat only what the table says: the row of the pack names no chat', async () => {
    const { out } = await line('extend')
    const pack = out.slice(0, out.indexOf(`\n${ways()[1].name}\n`))
    expect(pack).not.toMatch(/chat/i)
  })
})

describe('extend --json', () => {
  it('answers the rows as data, with the examples of each by name', async () => {
    const ran = await line('extend', '--json')
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    const { rows, whoAdds, page } = ran.json()
    expect([whoAdds, page]).toEqual([WHO_ADDS, PAGE])
    const expected = await Promise.all(ways().map(async ({ examples, ...row }) => ({ ...row, examples: await examples() })))
    expect(rows).toEqual(expected)
    expect(rows.every((row: { examples: unknown[] }) => row.examples.length > 0 && row.examples.every((name) => typeof name === 'string'))).toBe(true)
  })
})

describe('extend --page', () => {
  it('prints the page of the skill as it ships, to the letter', async () => {
    const ran = await line('extend', '--page')
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    expect(`${ran.out}\n`).toBe(await readFile(SHIPPED, 'utf8'))
  })

  it('answers with --json the name of the file and its text', async () => {
    const ran = await line('extend', '--page', '--json')
    expect(ran.json()).toEqual({ file: PAGE, text: await readFile(SHIPPED, 'utf8') })
  })

  it('says so where a copy of the app has no such page, and prints nothing of a page', async () => {
    skill.dir = empty
    try {
      const ran = await line('extend', '--page')
      expect([ran.code, ran.out]).toEqual([EXIT.unavailable, ''])
      expect(ran.err).toContain(`${PAGE} is not in this copy of ${NAME.display}`)
    } finally {
      skill.dir = undefined
    }
  })

  it('prints the rows all the same where a copy has no such page: they are read from no file', async () => {
    skill.dir = empty
    try {
      expect((await line('extend')).code).toBe(EXIT.ok)
    } finally {
      skill.dir = undefined
    }
  })
})

describe('extend, what it reaches and what it refuses', () => {
  it('writes nothing: the folder it runs in, which is its home too, stays empty', async () => {
    for (const args of [[], ['--page'], ['--json'], ['--page', '--json'], ['--help']]) await line('extend', ...args)
    expect(await readdir(empty)).toEqual([])
  })

  it('asks no server and no workspace: its file imports neither the client nor the reader of where a command works', () => {
    const imports = importsOf('cli/commands/waysToExtend.ts').map(({ from }) => from)
    expect(imports.filter((from) => /(^|\/)(client|where|newDiagram)$|\/server(\/|$)/.test(from))).toEqual([])
    expect(imports).toContain('../../src/extend/ways')
  })

  it('refuses an option it does not have and an argument, as every command does', async () => {
    const option = await line('extend', '--pages')
    expect([option.code, option.out]).toEqual([EXIT.usage, ''])
    expect(option.err).toContain('"extend" has no option "--pages". Did you mean "--page"?')
    const argument = await line('extend', 'pack')
    expect([argument.code, argument.out]).toEqual([EXIT.usage, ''])
    expect(argument.err).toContain('"extend" takes no arguments')
  })

  it('stands beside extension in the list of commands, and its help names both options', async () => {
    const extend = COMMANDS.find((command) => command.name === 'extend')
    const extension = COMMANDS.find((command) => command.name === 'extension')
    expect(extend?.group).toBe(extension?.group)
    expect(topHelp()).toMatch(new RegExp(`\\n {2}extend +${extend?.summary}\\n`))
    const help = (await line('extend', '--help')).out
    expect(help).toBe(commandHelp(extend!))
    expect(help.split('\n')[0]).toBe(`${NAME.command} extend [--page] [--json]`)
    for (const option of ['--page', '--json', '--help']) expect(help, option).toMatch(new RegExp(`\\n {2}(-h, )?${option} `))
    expect(help).not.toMatch(/--yes|--accept/)
  })
})
