import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CHECKS_VARIABLES, VARIABLES } from './api/variables.mjs'
import { TECH } from './name.mjs'

/**
 * A variable of the product is read by the one reader (src/api/variables.mjs), under today's technical word and
 * under every earlier one. Held by the sources: a file that read such a variable by its letters would hear one
 * word alone, and a setting under another word would be passed over in silence.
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
})
