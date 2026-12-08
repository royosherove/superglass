import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { TECH } from './name.mjs'

/**
 * A variable of the environment that a person sets is read by the one reader (src/api/variables.mjs), under
 * today's technical word and under every earlier one. Held by the sources: a file that read such a variable by
 * its letters would hear one word alone, and a setting under another word would be passed over in silence.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const READER = 'src/api/variables.mjs'
const SOURCE = /^(?:src|server|cli|mcp)\/.*\.[cm]?[jt]sx?$/
const TEST = /\.test\.[cm]?[jt]sx?$/

/** The programs that read a variable by its letters, each with what it is: only tests and checks run them. */
const READ_BY_LETTERS: Record<string, string> = {
  'mcp/built.mjs': 'the check of the built tools',
  'mcp/smoke.mjs': 'the check of the tools as the sources have them',
  'server/agent/fake-harness.mjs': 'the stand-in agent of the tests: the switches that a test sets for it',
}

/** A variable read by its letters: a head of the declaration right behind a dot, or behind a bracket and a quotation mark. */
const BY_LETTERS = new RegExp(`(?:\\.|\\[['"\`])(?:${TECH.variable.read.join('|')})`)

/**
 * The sources of the app, the server, the command line and the MCP process that are no unit test, each with its
 * text: by git's own list, with the files that git does not hold yet and does not leave out.
 */
function sources(): [file: string, text: string][] {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src', 'server', 'cli', 'mcp'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const files = listed.split('\0').filter((file) => SOURCE.test(file) && !TEST.test(file) && existsSync(join(ROOT, file)))
  return files.sort().map((file) => [file, readFileSync(join(ROOT, file), 'utf8')])
}

describe('who reads a variable of the product', () => {
  const SOURCES = sources()

  it('no file of the command line, of the MCP process, of the server or of the app reads a variable of the product by its letters, the unit tests apart: each asks the one reader, but three programs that only tests and checks run', () => {
    // Reading nothing is no pass: the walk holds the reader itself.
    expect(SOURCES.map(([file]) => file)).toContain(READER)
    expect(SOURCES.filter(([, text]) => BY_LETTERS.test(text)).map(([file]) => file)).toEqual(Object.keys(READ_BY_LETTERS))
  })

  it('no file but the reader asks the declaration for the head of a variable', () => {
    expect(SOURCES.filter(([, text]) => /\bTECH\.variable\b/.test(text)).map(([file]) => file)).toEqual([READER])
  })
})
