import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { placesOf } from '../scripts/name-guard.mjs'
import { CHECKS_VARIABLES, variableDefault, variableNames, VARIABLES, variableWritten } from './api/variables.mjs'
import { TECH } from './name.mjs'

/**
 * A variable of the product is read by the one reader (src/api/variables.mjs), under today's technical word and
 * under every earlier one. Held by the sources: a file that read such a variable by its letters would hear one
 * word alone, and a setting under another word would be passed over in silence. And the name of one is said by
 * the reader: a help or a sentence that typed it would go on saying a word that the declaration has left.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const READER = 'src/api/variables.mjs'
const CONFIGS = ['playwright.config.ts', 'vite.config.ts']
const SOURCE = /^(?:src|server|cli|mcp|scripts|e2e)\/.*\.[cm]?[jt]sx?$/
const TEST = /\.test\.[cm]?[jt]sx?$/

/** The heads of a variable's names, as a pattern takes them. */
const HEADS = `(?:${TECH.variable.read.join('|')})`
/** A variable read by its letters: a head of the declaration right behind a dot, or behind a bracket and a quotation mark. */
const BY_LETTERS = new RegExp(`(?:\\.|\\[['"\`])${HEADS}`)
/** A variable of the checks read by its letters. */
const A_CHECKS_BY_LETTERS = new RegExp(`${BY_LETTERS.source}(?:${CHECKS_VARIABLES.join('|')})\\b`)
/** A call of the reader that types the variable's name between quotation marks: the name. */
const ASKED_BY_NAME = /\bvariable(?:Names|Set|Value|Default)\((?:[^,()'"`]+,\s*)?['"`]([^'"`]*)['"`]/g

/**
 * The places of a file where code that runs types the name of a variable, by the guard's own reading: one of
 * the technical words in capitals, with no underscore before it and an underscore and a capital or a digit
 * behind it. A comment, a test's own file and a program that only the checks run keep their letters.
 */
const typedNames = (file: string, text: string) =>
  placesOf(file, text).filter(({ kind, word, index }) => kind === 'code that runs' && word === word.toUpperCase() && text[index - 1] !== '_' && /^_[A-Z0-9]/.test(text.slice(index + word.length)))

/**
 * The sources of the app, the server, the command line, the MCP process, the scripts and the browser cases, and
 * the two configs, each with its text: by git's own list, with the files that git does not hold yet and does not
 * leave out.
 */
function sources(): [file: string, text: string][] {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src', 'server', 'cli', 'mcp', 'scripts', 'e2e', ...CONFIGS], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const files = listed.split('\0').filter((file) => (SOURCE.test(file) || CONFIGS.includes(file)) && existsSync(join(ROOT, file)))
  return files.sort().map((file) => [file, readFileSync(join(ROOT, file), 'utf8')])
}

describe('who reads a variable of the product', () => {
  const WALKED = sources()
  const SOURCES = WALKED.filter(([file]) => !TEST.test(file))
  const UNIT_TESTS = WALKED.filter(([file]) => TEST.test(file))

  it('no file of the app, the server, the command line, the MCP process, the scripts and the browser cases, and neither config, reads a variable of the product by its letters, the unit tests apart: each asks the one reader', () => {
    // Reading nothing is no pass: the walk holds the reader itself, a script, a browser case and both configs.
    expect(SOURCES.map(([file]) => file)).toEqual(expect.arrayContaining([READER, 'scripts/lib/harness.mjs', 'e2e/stage-room.spec.ts', ...CONFIGS]))
    expect(SOURCES.filter(([, text]) => BY_LETTERS.test(text)).map(([file]) => file)).toEqual([])
  })

  it('every name that a file asks the reader for is a variable of one of its two lists', () => {
    const listed = new Set<string>([...VARIABLES, ...CHECKS_VARIABLES])
    const asked = SOURCES.flatMap(([file, text]) => [...text.matchAll(ASKED_BY_NAME)].map(([, name]) => ({ file, name })))
    // Reading nothing is no pass: the sources ask for a variable of each list by its name.
    expect(asked.map(({ name }) => name)).toEqual(expect.arrayContaining([VARIABLES[0], CHECKS_VARIABLES[0]]))
    expect(asked.filter(({ name }) => !listed.has(name))).toEqual([])
  })

  it('no unit test reads a variable of the checks by its letters: a unit test types the name only of a variable that a person sets, for the code under test', () => {
    expect(UNIT_TESTS.length).toBeGreaterThan(0)
    expect(UNIT_TESTS.filter(([, text]) => A_CHECKS_BY_LETTERS.test(text)).map(([file]) => file)).toEqual([])
  })

  it('no file but the reader asks the declaration for the head of a variable', () => {
    expect(SOURCES.filter(([, text]) => /\bTECH\.variable\b/.test(text)).map(([file]) => file)).toEqual([READER])
  })

  it('no running code of the app, the server, the command line, the MCP process and the scripts, and neither config, types the name of a variable of the product: a help and a sentence ask the one reader for it', () => {
    // Reading nothing is no pass: the guard's reading finds each name that code types, and none in a comment.
    expect(variableNames('PORT').map((name) => typedNames('cli/made-up.ts', `const said = '${name}'`).length)).toEqual(variableNames('PORT').map(() => 1))
    expect(typedNames('cli/made-up.ts', `// ${variableNames('PORT').join(', ')}`)).toEqual([])
    // The guard is asked only of a file that holds a head, and a comment of the command line still names a variable.
    const holding = SOURCES.filter(([, text]) => TECH.variable.read.some((head) => text.includes(head)))
    expect(holding.map(([file]) => file)).toContain('cli/where.ts')
    expect(holding.filter(([file, text]) => typedNames(file, text).length > 0).map(([file]) => file)).toEqual([])
  })

  it('the server’s own program says the line of two names before it starts a server: held by the text of its file, which starts a server where it is loaded', () => {
    const text = readFileSync(join(ROOT, 'server/main.ts'), 'utf8')
    const said = text.indexOf('setTwiceSaid(process.env)')
    expect(said).toBeGreaterThan(-1)
    expect(text.indexOf('startServer(')).toBeGreaterThan(said)
  })

  it('a variable is said, and a default is laid, under today’s word: the name that is written is the first of the names that are read, and no default is laid where an earlier name is set', () => {
    for (const name of [...VARIABLES, ...CHECKS_VARIABLES]) expect(variableWritten(name), name).toBe(variableNames(name)[0])
    // A default in objects of the row's own: this process sets no name.
    const [todays, earlier] = variableNames('AGENT')
    const none: Record<string, string> = {}
    variableDefault(none, 'AGENT', 'a-session')
    expect(none).toEqual({ [todays]: 'a-session' })
    const held = { [earlier]: 'theirs' }
    variableDefault(held, 'AGENT', 'a-session')
    expect(held).toEqual({ [earlier]: 'theirs' })
  })

  it('the check of the built tools hands the caller’s file of agents on, to the server that it starts, under every name of its variable, and types no name of it: held by the text of its file, which starts the built tools where it is loaded', () => {
    const text = readFileSync(join(ROOT, 'mcp/built.mjs'), 'utf8')
    expect(text).toMatch(/Object\.fromEntries\(variableNames\('AGENT_CONFIG'\)\.map\(/)
    // A name that is typed there is one word's alone: a built copy that reads another word would start without the caller's file.
    expect(variableNames('AGENT_CONFIG').filter((name) => text.includes(name))).toEqual([])
  })

  it('the scripts’ shared harness, started by itself, takes the renderer from its variable under today’s name before the earlier one and under the earlier one where it alone is set, and refuses a word under the name that was set', () => {
    // The harness by itself, in an environment of the row's own: this process sets no name.
    const harness = pathToFileURL(join(ROOT, 'scripts/lib/harness.mjs')).href
    const started = (env: Record<string, string>) => spawnSync(process.execPath, ['--input-type=module', '-e', 'process.stdout.write((await import(process.argv[1])).CHROMIUM_ARGS[0])', harness], { env, encoding: 'utf8' })
    const [todays, earlier] = variableNames('ANGLE')
    expect(started({ [earlier]: 'gl-egl' })).toMatchObject({ status: 0, stdout: '--use-angle=gl-egl' })
    expect(started({ [earlier]: 'gl-egl', [todays]: 'vulkan' })).toMatchObject({ status: 0, stdout: '--use-angle=vulkan' })
    const refused = started({ [earlier]: 'no!' })
    expect(refused.status).not.toBe(0)
    expect(refused.stderr).toContain(`${earlier} is "no!"`)
  })
})
