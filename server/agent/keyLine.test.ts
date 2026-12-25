import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadConfig } from './harnesses'
import type { AgentConfig, HarnessRecipe } from './harnesses'
import { createSetup } from './setup'

/**
 * The line that sets a recipe's key, which a person copies from the list into a terminal. Its one text that
 * is not the app's own is the variable's name, from a config file: the line is made only for a name that is
 * a variable's name and nothing else, where the line is made, and a real shell holds that here.
 */

/** Every character of ASCII. */
const ASCII = Array.from({ length: 128 }, (_, code) => String.fromCharCode(code))
/** A name of each kind: every character of ASCII after a letter and before one, the name a shell keeps for itself, and the longest name. */
const NAMES = [...ASCII.map((one) => `A${one}`), ...ASCII.map((one) => `${one}A`), '_', `Z9_${'aB0_'.repeat(50)}`.slice(0, 200), 'N'.repeat(201)]
const isLetter = (one: string): boolean => (one >= 'A' && one <= 'Z') || (one >= 'a' && one <= 'z') || one === '_'
const isDigit = (one: string): boolean => one >= '0' && one <= '9'

/** Where a bash stands on this machine, if one does: it is started by its place, never looked for by its name. */
const BASH = ['/bin/bash', '/usr/bin/bash', '/usr/local/bin/bash', '/opt/homebrew/bin/bash'].find((place) => existsSync(place))

/** The key's line that the list hands for a recipe with this variable, however the recipe came to be in force. */
function keyLineOf(keyEnv: string): string | undefined {
  const recipe: HarnessRecipe = { id: 'mine', name: 'Mine', program: 'mine', args: ['{prompt}'], output: 'text', keyEnv }
  const settings: AgentConfig = { default: 'mine', harnesses: [recipe], limits: {} as AgentConfig['limits'], written: ['mine'] }
  const { how } = createSetup({ config: async () => settings, thisComputerOnly: true }).fields(settings, [{ id: 'mine', name: 'Mine', installed: false }]).harnesses[0]
  return 'key' in how ? how.key : undefined
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the line to copy that sets a key', () => {
  it('is made for a name of letters, digits and "_" that begins with no digit, and for no other name: not for "_" alone, not for a longer name than 200', () => {
    vi.stubEnv('SUPERGLASS_HOSTED', '')
    const made = NAMES.filter((name) => keyLineOf(name) !== undefined)
    expect(made).toEqual([...ASCII.filter((one) => isLetter(one) || isDigit(one)).map((one) => `A${one}`), ...ASCII.filter(isLetter).map((one) => `${one}A`), NAMES.at(-2)])
    // 63 after a letter (52 letters, "_", ten digits), 53 before one, and the longest name.
    expect(made).toHaveLength(63 + 53 + 1)
    for (const name of made) expect(keyLineOf(name)).toBe(`${process.platform === 'win32' ? 'set' : 'export'} ${name}=<your key>`)
  })

  it.skipIf(BASH === undefined || process.platform === 'win32')('sets that one variable and does nothing else, in a real shell, with one letter in the key\'s place (passed over where the machine has no bash)', async () => {
    vi.stubEnv('SUPERGLASS_HOSTED', '')
    const folder = await mkdtemp(path.join(tmpdir(), 'arch3d-key-line-'))
    try {
      // The shell finds no program: its PATH is an empty folder of this case, and it stands in another.
      const [empty, stands] = [path.join(folder, 'path'), path.join(folder, 'stands')]
      await Promise.all([mkdir(empty), mkdir(stands)])
      const lines = NAMES.flatMap((name) => keyLineOf(name) ?? [])
      // Each line in a shell of its own, then every variable that shell hands on; a record separator closes each.
      const script = lines.map((line) => `( ${line.replace('<your key>', 'x')}\nexport -p ); printf '\\036'`)
      await writeFile(path.join(folder, 'pasted.sh'), `export -p; printf '\\036'\n${script.join('\n')}\n`)
      const said = execFileSync(BASH as string, ['--noprofile', '--norc', path.join(folder, 'pasted.sh')], { cwd: stands, env: { PATH: empty }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      const [before, ...after] = said.split('\u001e').slice(0, -1).map((rows) => rows.split('\n').filter((row) => row !== ''))
      expect(after).toHaveLength(lines.length)
      const gained = after.map((rows) => rows.filter((row) => !before.includes(row)))
      expect(gained).toEqual(lines.map((line) => [`declare -x ${line.slice('export '.length, -'=<your key>'.length)}="x"`]))
      expect(await readdir(stands)).toEqual([])
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })
})

describe('the lines to copy of a program', () => {
  const named = async (recipes: unknown[]): Promise<Record<string, unknown>> => {
    const folder = await mkdtemp(path.join(tmpdir(), 'arch3d-lines-'))
    try {
      const file = path.join(folder, 'named.json')
      await writeFile(file, JSON.stringify({ harnesses: recipes }))
      const settings = await loadConfig(file, '--agent-config')
      expect(settings.error).toBeUndefined()
      const listed = settings.harnesses.map((recipe) => ({ id: recipe.id, name: recipe.name, installed: false }))
      return Object.fromEntries(createSetup({ config: async () => settings, thisComputerOnly: true }).fields(settings, listed).harnesses.map((row) => [row.id, row.how]))
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }

  it('are said of the app\'s own recipe, and not of one that a config file wrote under its id: also where that one starts a program of the same name', async () => {
    vi.stubEnv('SUPERGLASS_HOSTED', '')
    const how = await named([{ id: 'kiro', program: 'kiro-cli', args: ['{prompt}'] }, { id: 'codex', program: 'codex', args: ['{prompt}'], keyEnv: 'MY_CODEX_KEY' }, { id: 'gemini', program: 'gemini', args: ['{prompt}'] }])
    expect(how.kiro).toEqual({})
    expect(how.gemini).toEqual({})
    // What the file itself says stays: the line that sets the variable it names.
    expect(how.codex).toEqual({ key: `${process.platform === 'win32' ? 'set' : 'export'} MY_CODEX_KEY=<your key>` })
    // The built-in recipe that no file replaced keeps the app's lines.
    expect(how.claude).toMatchObject({ install: 'npm install -g @anthropic-ai/claude-code', login: 'claude' })
  })
})
