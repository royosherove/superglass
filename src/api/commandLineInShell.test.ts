import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TECH } from '../name.mjs'
import { commandLine, connectSteps, entryForms, mcpEntry } from './connect'
import { ADDRESS, connectFacts, SCRIPT } from './testing/connectFacts'

/**
 * The lines to copy as the shells of this computer read them: the path of the installation, the address of the
 * server and each word of the MCP entry come back as the one word that was written, whatever marks it holds,
 * and no part of any is run.
 */

const mark = (point: number): string => String.fromCodePoint(point)

/** The 95 marks of plain ASCII that are printed, the blank first. */
const PRINTED = Array.from({ length: 95 }, (_, at) => mark(0x20 + at))

const DOLLAR = mark(0x24)
const BACKTICK = mark(0x60)
const SEMICOLON = mark(0x3b)
const AMPERSAND = mark(0x26)
const BAR = mark(0x7c)
const QUOTE = mark(0x22)
const SINGLE = mark(0x27)
const BACKSLASH = mark(0x5c)

/** The file that stands in the folder of a row where a shell ran a part of a path. */
const RAN = 'RAN'

/** Made-up folders of an installation: each would leave the file where a shell took a part of it for a command. */
const WOULD_RUN = [
  `${DOLLAR}(touch ${RAN})`,
  `${BACKTICK}touch ${RAN}${BACKTICK}`,
  `a${SEMICOLON} touch ${RAN}${SEMICOLON} b`,
  `a ${AMPERSAND}${AMPERSAND} touch ${RAN}`,
  `a ${BAR}${BAR} touch ${RAN}`,
  `a${QUOTE}${SEMICOLON} touch ${RAN}${SEMICOLON} ${QUOTE}b`,
  `a${SINGLE}${SEMICOLON} touch ${RAN}${SEMICOLON} ${SINGLE}b`,
  `a${SINGLE}${DOLLAR}(touch ${RAN})${SINGLE}b`,
  `a${BACKSLASH}${DOLLAR}(touch ${RAN})`,
  `a${BACKSLASH}${SINGLE}${SEMICOLON} touch ${RAN}${SEMICOLON} ${SINGLE}`,
  `a${BACKSLASH}`,
]

const scriptIn = (folder: string): string => `/opt/${folder}/cli/bin.js`

const SHELLS = ['/bin/sh', '/bin/bash', '/bin/dash', '/bin/zsh'].filter((shell) => existsSync(shell))

describe.skipIf(process.platform === 'win32' || SHELLS.length === 0)('the line of the command, read by a shell', () => {
  let standing = ''
  beforeAll(async () => {
    standing = await mkdtemp(path.join(tmpdir(), 'command-line-in-shell-'))
  })
  afterAll(() => rm(standing, { recursive: true, force: true }))

  /** The words that a shell makes of a line, handed to `printf`, which every shell has in itself. */
  function wordsOf(shell: string, line: string): string[] {
    const said = execFileSync(shell, ['-c', `printf '%s\\0' ${line}`], {
      cwd: standing,
      env: { HOME: standing, PATH: '/usr/bin:/bin' },
      timeout: 10_000,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return said.toString('utf8').split('\0').slice(0, -1)
  }

  /** The paths that a shell does not hand on as `node` and the path alone. */
  const changedBy = (shell: string, scripts: readonly string[]): string[] =>
    scripts.filter((script) => JSON.stringify(wordsOf(shell, commandLine(script))) !== JSON.stringify(['node', script]))

  it.each(SHELLS)('%s hands on a path with any printed mark of ASCII as it is written', (shell) => {
    expect(PRINTED).toHaveLength(95)
    expect(changedBy(shell, PRINTED.map((one) => scriptIn(`a${one}true${one}b`)))).toEqual([])
  })

  it.each(SHELLS)('%s runs no part of a path, and hands it on as it is written', async (shell) => {
    expect(changedBy(shell, WOULD_RUN.map(scriptIn))).toEqual([])
    expect(await readdir(standing)).toEqual([])
  })

  it.each(SHELLS)('%s hands on the address of the server as one word of the line of the skill and of the command, and runs no part of it', async (shell) => {
    for (const part of WOULD_RUN) {
      const address = `${ADDRESS}/${part}`
      const [skill, , command] = connectSteps(connectFacts({ address }), 'agents')
      expect(wordsOf(shell, skill.line), part).toEqual(['node', SCRIPT, 'skill', 'install', '--target', 'agents', '--server', address])
      expect(wordsOf(shell, command.line), part).toEqual(['node', SCRIPT, 'status', '--server', address])
    }
    expect(await readdir(standing)).toEqual([])
  })

  it.each(SHELLS)('%s hands on each word of the MCP entry as one word of the line that adds it, and runs no part of any', async (shell) => {
    for (const part of WOULD_RUN) {
      const [script, dir, server] = [scriptIn(part), `/srv/${part}`, `${ADDRESS}/${part}`]
      const line = entryForms(mcpEntry(script, { dir, server })).claude
      expect(wordsOf(shell, line), part).toEqual(['claude', 'mcp', 'add', TECH.mcpKey.written, '--', 'node', script, 'mcp', '--dir', dir, '--server', server])
    }
    expect(await readdir(standing)).toEqual([])
  })

  it('a path that a shell would run a part of leaves its file where it stands unquoted: the rows above can fail', async () => {
    const [shell] = SHELLS
    const folder = await mkdtemp(path.join(standing, 'unquoted-'))
    execFileSync(shell, ['-c', `printf '%s' ${scriptIn(WOULD_RUN[0])}`], { cwd: folder, env: { HOME: folder, PATH: '/usr/bin:/bin' }, timeout: 10_000, killSignal: 'SIGKILL', stdio: 'ignore' })
    expect(await readdir(folder)).toEqual([RAN])
    await rm(folder, { recursive: true, force: true })
  })
})
