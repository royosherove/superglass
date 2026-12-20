import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { docOf } from '../testkit'
import { feedCommand, feedExample } from './feedText'

/**
 * The command of Live events as the shells of this computer read it: the event arrives as the JSON that was
 * written, whatever marks the name of a shape holds, and no part of a name is run.
 */

const mark = (...points: number[]): string => String.fromCodePoint(...points)
const DOLLAR = mark(0x24)
const BACKTICK = mark(0x60)
const SEMICOLON = mark(0x3b)
const AMPERSAND = mark(0x26)
const QUOTE = mark(0x22)
const SINGLE = mark(0x27)
const BACKSLASH = mark(0x5c)
const HASH = mark(0x23)
const BAR = mark(0x7c)
const ABOVE = mark(0x3e)
const EXCLAMATION = mark(0x21)

/** The file that stands in the folder of a row where a shell took a part of a name for a command. */
const RAN = 'RAN'

/** Made-up names of a shape: each would leave the file where a shell took a part of it for a command. */
const WOULD_RUN = [
  `a${SINGLE}${SEMICOLON} touch ${RAN}${SEMICOLON} ${SINGLE}b`,
  `a${QUOTE}${SEMICOLON} touch ${RAN}${SEMICOLON} ${QUOTE}b`,
  `${DOLLAR}(touch ${RAN})`,
  `${BACKTICK}touch ${RAN}${BACKTICK}`,
  `a${SINGLE} ${AMPERSAND}${AMPERSAND} touch ${RAN} ${HASH}`,
  `a${SINGLE}${DOLLAR}(touch ${RAN})${SINGLE}b`,
  `a${BACKSLASH}${SINGLE}${SEMICOLON} touch ${RAN}${SEMICOLON} ${SINGLE}`,
  `a${QUOTE}${SINGLE}${QUOTE}${SEMICOLON} touch ${RAN}${SEMICOLON} ${QUOTE}${SINGLE}${QUOTE}b`,
  `a${BACKSLASH}`,
  // A mark that nobody sees beside what a shell would run, and a name that is too long for a line.
  `Pay${mark(0x2060)}${DOLLAR}{x${DOLLAR}(touch ${RAN})}`,
  `Pay${mark(0xfe0f)}${BACKTICK}touch ${RAN}${BACKTICK}`,
  `${'L'.repeat(4200)}${DOLLAR}(touch ${RAN})`,
]

/** What leaves the file by a redirection alone. */
const LEAVES = `: ${ABOVE} ${RAN}`

/**
 * Parts of made-up names, each made from the numbers of its marks: what a shell reads, what an `echo` reads,
 * marks that nobody sees, letters beyond plain ASCII, half of a pair, and the names of the files of a row.
 */
const PARTS = [
  QUOTE, SINGLE, BACKSLASH, BACKTICK, `${DOLLAR}(`, `${DOLLAR}(${LEAVES})`, `${BACKTICK}${LEAVES}${BACKTICK}`, SEMICOLON, AMPERSAND, BAR,
  mark(10), mark(0), mark(9), EXCLAMATION, mark(37), mark(0x202e), mark(0x202d), mark(0x2066), mark(0x2069), mark(0x200f),
  mark(0x200d), mark(0x200c), mark(0xe9), mark(0x5d0), mark(0x645), mark(0x4e2d), mark(0x1f600), `${SEMICOLON} ${LEAVES}${SEMICOLON}`, `${AMPERSAND}${AMPERSAND} ${LEAVES}`, `${BAR} ${LEAVES}`,
  `${ABOVE} ${RAN}`, `${SINGLE}${BACKSLASH}${SINGLE}${SINGLE}`, `${SINGLE}${QUOTE}${SINGLE}${QUOTE}${SINGLE}`, `${DOLLAR}IFS`, `${DOLLAR}{HOME}`, `${DOLLAR}((1+1))`, mark(126), mark(42), HASH, `${EXCLAMATION}${EXCLAMATION}`,
  `${EXCLAMATION}${DOLLAR}`, '-n', `${BACKSLASH}c`, `${BACKSLASH}n`, `${BACKSLASH}x41`, `${BACKSLASH}0101`, `${BACKSLASH}u0022`, ' ', 'a', 'Orders',
  mark(27), mark(127), mark(0x85), mark(0x2028), mark(0xfeff), String.fromCharCode(0xd800), mark(123), mark(125), mark(40), mark(41),
  mark(60), mark(61), mark(94), mark(44), mark(91), mark(93), mark(63), `${BACKSLASH}${QUOTE}`, `${BACKSLASH}${SINGLE}`, `${SINGLE}${SEMICOLON} touch ${RAN}${SEMICOLON} ${SINGLE}`,
  `${QUOTE}${SEMICOLON} touch ${RAN}${SEMICOLON} ${QUOTE}`, `${BACKSLASH}${BACKSLASH}`, `${SINGLE}${SINGLE}`, 'x1', mark(0x5e9, 0x200d), mark(0x645, 0x200d, 0x645), 'words.txt', 'events.txt',
]

/** Made-up names by a seed, the same at every run: one to nine parts each, one in 25 with 10,000 letters behind them. */
function seededNames(count: number): string[] {
  let seed = 20261220
  const next = (): number => {
    seed = (seed + 0x6d2b79f5) | 0
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
  return Array.from({ length: count }, () => {
    const parts = Array.from({ length: 1 + Math.floor(next() * 9) }, () => PARTS[Math.floor(next() * PARTS.length)])
    return `${parts.join('')}${next() < 0.04 ? 'L'.repeat(10_000) : ''}`
  })
}

const NAMES = [...WOULD_RUN, ...seededNames(200)]

const FACTS = { address: 'http://127.0.0.1:4317', command: { script: '/opt/superglass/cli/bin.js', built: true } }
const ID = 'ticket-line'

/** How the line begins, and what it holds after its event: the command of the installation, the diagram and the server. */
const BEFORE_THE_EVENT = `printf '%s${BACKSLASH}n' `
const AFTER_THE_EVENT = ` | node "${FACTS.command.script}" live ${ID} --server ${FACTS.address}`

/** A name on both ends of an event, or on its first end alone. */
const eventOf = (label: string, index: number) => feedExample(docOf([{ id: 'a', label }, { id: 'b', label: index % 2 === 0 ? 'Orders' : label }], [{ id: 'e', source: 'a', target: 'b' }]))

/** The two ids, as every line names them whose names make it too long (feedLineLength.test.ts holds which). */
const IDS = { from: 'a', to: 'b' }
const BY_IDS = `${BEFORE_THE_EVENT}'{ "from": "a", "to": "b" }'${AFTER_THE_EVENT}`

/** The line of each name, with the event that has to arrive: the names, or the two ids where the line is laid by them. */
const ROWS = NAMES.map((label, index) => {
  const example = eventOf(label, index)
  // A row whose line was not offered has an empty one, which the first row refuses.
  const { line = '' } = feedCommand(example, FACTS, ID)
  return { label, line, arrives: line === BY_IDS ? IDS : example.event }
})

const SHELLS = ['/bin/sh', '/bin/bash', '/bin/dash', '/bin/zsh'].filter((shell) => existsSync(shell))

/** What a file of texts, each ended by a mark of nought, holds. */
const texts = async (file: string): Promise<string[]> => (await readFile(file, 'utf8')).split('\0').slice(0, -1)

describe.skipIf(process.platform === 'win32' || SHELLS.length === 0)('the command of Live events, read by a shell', () => {
  let standing = ''
  beforeAll(async () => {
    standing = await mkdtemp(path.join(tmpdir(), 'event-in-shell-'))
    // A stand-in for `node`: it keeps what each line pipes into it and the words it is handed, and starts nothing.
    await mkdir(path.join(standing, 'bin'))
    await writeFile(path.join(standing, 'bin', 'node'), `#!/bin/sh\ncat >> events.txt\nprintf '\\0' >> events.txt\nprintf '%s\\0' "$@" >> words.txt\n`, { mode: 0o755 })
  })
  afterAll(() => rm(standing, { recursive: true, force: true }))

  /** Hands a shell the lines as a file, as a paste hands them, in a folder of their own, and returns that folder. */
  async function run(shell: string, lines: readonly string[]): Promise<string> {
    const folder = await mkdtemp(path.join(standing, 'row-'))
    await writeFile(path.join(folder, 'lines.sh'), `${lines.join('\n')}\n`)
    execFileSync(shell, ['lines.sh'], {
      cwd: folder,
      env: { HOME: folder, PATH: `${path.join(standing, 'bin')}:/usr/bin:/bin` },
      timeout: 60_000,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    return folder
  }

  it('lays every line with its event: no line names a place, breaks, or holds a mark beyond plain ASCII', () => {
    for (const { label, line } of ROWS) {
      expect(line.startsWith(`${BEFORE_THE_EVENT}'{ "from": "`) && line.endsWith(AFTER_THE_EVENT), label).toBe(true)
      expect(line, label).toMatch(/^[ -~]+$/)
    }
  })

  it.each(SHELLS)('%s runs a part of a name that is typed into a line as it is: what these rows would see without the rule', async (shell) => {
    const typed = eventOf(`${DOLLAR}(touch ${RAN})`, 0).json
    expect(await readdir(await run(shell, [`printf '%s${BACKSLASH}0' ${typed} >> word.txt`]))).toContain(RAN)
  })

  it.each(SHELLS)('%s reads the event as the one word that was written, for every name', async (shell) => {
    const folder = await run(shell, ROWS.map(({ line }) => `printf '%s${BACKSLASH}0' ${line.slice(BEFORE_THE_EVENT.length, -AFTER_THE_EVENT.length)} >> word.txt`))
    expect((await readdir(folder)).sort()).toEqual(['lines.sh', 'word.txt'])
    const words = await texts(path.join(folder, 'word.txt'))
    expect(words.length).toBe(ROWS.length)
    ROWS.forEach(({ label, arrives }, index) => expect(JSON.parse(words[index]), label).toEqual(arrives))
  }, 120_000)

  it.each(SHELLS)('%s runs the whole lines and no part of a name: the command gets each event to the letter and its own words alone', async (shell) => {
    const folder = await run(shell, ROWS.map(({ line }) => line))
    expect((await readdir(folder)).sort()).toEqual(['events.txt', 'lines.sh', 'words.txt'])
    const events = await texts(path.join(folder, 'events.txt'))
    expect(events.length).toBe(ROWS.length)
    ROWS.forEach(({ label, line, arrives }, index) => {
      // What is piped is the word of the line as it was written, a line break behind it: no backslash of it is read on the way.
      expect(events[index].endsWith('\n') && JSON.parse(events[index]), label).toEqual(arrives)
      expect(line, label).toContain(events[index].trimEnd().replaceAll(BACKSLASH, `'${BACKSLASH}${BACKSLASH}'`))
    })
    expect(await texts(path.join(folder, 'words.txt'))).toEqual(ROWS.flatMap(() => [FACTS.command.script, 'live', ID, '--server', FACTS.address]))
  }, 120_000)
})
