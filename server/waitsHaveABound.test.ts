import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SLOW_RUNNER } from './testing/slowRunner'

/**
 * Every wait of the tests of the server, the command line and the MCP process says how long it waits, held by the
 * text of the sources: a wait that names no bound gives up after one second, which another process can need on a
 * slow machine.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** Where a wait of the runner begins. No line of this file reads as one: its made-up lines put the name and the bracket together. */
const WAIT = /\bvi\.wait(?:For|Until)\(/g

/** A test, or a file that only tests read. */
const isTestSource = (file: string): boolean => file.endsWith('.test.ts') || file.split('/').slice(0, -1).includes('testing') || file === 'cli/host/testing.ts'

const SOURCES: Array<[file: string, text: string]> = ['server', 'cli', 'mcp'].flatMap((folder) =>
  (readdirSync(path.join(ROOT, folder), { recursive: true }) as string[])
    .map((name) => path.posix.join(folder, name.split(path.sep).join('/')))
    .filter(isTestSource)
    .sort()
    .map((file): [string, string] => [file, readFileSync(path.join(ROOT, file), 'utf8')]),
)

const CONFIGURATION = readFileSync(path.join(ROOT, 'server/vitest.config.ts'), 'utf8')

/** The arguments of the call whose opening bracket stands at `open`, cut at the commas that stand in no inner bracket, string or comment. */
function argumentsOf(text: string, open: number): string[] {
  const parts: string[] = []
  let depth = 0
  let quote = ''
  let from = open + 1
  for (let at = open; at < text.length; at++) {
    const letter = text[at]
    if (quote) {
      if (letter === '\\') at++
      else if (letter === quote) quote = ''
    } else if (letter === '/' && text[at + 1] === '/') at = text.indexOf('\n', at)
    else if ('\'"`'.includes(letter)) quote = letter
    else if ('([{'.includes(letter)) depth++
    else if (')]}'.includes(letter)) {
      if (--depth === 0) return [...parts, text.slice(from, at)]
    } else if (letter === ',' && depth === 1) {
      parts.push(text.slice(from, at))
      from = at + 1
    }
  }
  return parts
}

/** A bound is a second argument: the shared bound, a figure, or options that name a timeout. */
const isBound = (argument = ''): boolean => /^(?:SLOW_RUNNER|[\d_]+)$|\btimeout\b/.test(argument.trim())

const TOLD = 'this wait gives up after one second, too soon on a slow machine. Give it a second argument: SLOW_RUNNER of server/testing/slowRunner.ts, or options that name a timeout.'

/** What is said of every wait of `sources` that names no bound, with its file and line. A line that begins as a comment is no wait. */
function refused(sources: Array<[file: string, text: string]>): string[] {
  return sources.flatMap(([file, text]) =>
    [...text.matchAll(WAIT)]
      .filter(({ index }) => !/^\s*(?:\/\/|\/?\*)/.test(text.slice(text.lastIndexOf('\n', index) + 1, index)))
      .filter(({ 0: wait, index }) => !isBound(argumentsOf(text, index + wait.length - 1)[1]))
      .map(({ index }) => `${file}:${text.slice(0, index).split('\n').length}: ${TOLD}`),
  )
}

describe('the waits of the Node-side tests', () => {
  it('reads the sources: reading nothing is no pass', () => {
    expect(SOURCES.length).toBeGreaterThan(250)
    expect(SOURCES.map(([file]) => file)).toEqual(expect.arrayContaining(['cli/host/testing.ts', 'server/testing/slowRunner.ts', 'server/waitsHaveABound.test.ts']))
  })

  it('each name a bound: a wait with none is red, with its place and what to write', () => {
    expect(refused(SOURCES)).toEqual([])
  })

  it('a wait with no bound is refused on one line and over several; a figure, options, the shared bound and a comment are let through', () => {
    const [waitFor, waitUntil] = ['vi.waitFor', 'vi.waitUntil']
    const made = [
      `await ${waitFor}(() => expect(seen).toBe(1))`,
      `await ${waitFor}(async () => {`,
      `  expect(await asked('a, b')).toEqual([1, 2]) // one, then two`,
      `})`,
      `await ${waitFor}(() => expect(seen).toBe(1), 20_000)`,
      `await ${waitFor}(`,
      `  () => expect(seen).toBe(1),`,
      `  { timeout: 5000, interval: 10 },`,
      `)`,
      `await ${waitFor}(() => expect(seen).toBe(1), SLOW_RUNNER)`,
      `// ${waitFor}(check) waits one second by itself.`,
      `await ${waitUntil}(() => seen, { interval: 10 })`,
    ].join('\n')
    expect(refused([['server/made.test.ts', made]])).toEqual([1, 2, 12].map((line) => `server/made.test.ts:${line}: ${TOLD}`))
  })

  it('a poll has the same room: the configuration of these tests hands every poll the shared bound', () => {
    expect(CONFIGURATION).toContain("import { SLOW_RUNNER } from './testing/slowRunner'")
    expect(CONFIGURATION).toContain('expect: { poll: SLOW_RUNNER },')
  })

  it('the bound ends a wait before its row is ended, so that the wait says what it waited for', () => {
    const rowHas = Number(/testTimeout: ([\d_]+)/.exec(CONFIGURATION)?.[1].replaceAll('_', ''))
    expect(SLOW_RUNNER.timeout).toBeLessThan(rowHas)
  })
})
