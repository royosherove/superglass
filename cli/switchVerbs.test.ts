import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { viewActions, viewCommand } from './commands/view'
import { EXIT, UsageError } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * "view <diagram> theme dark|light", "waits on|off" and "spotlight on|off": each is the one view action that
 * turns a switch of the page of the person. A word after the verb that is none of its two is a usage error,
 * and nothing is sent.
 */

let root: string
let running: RunningServer
let page: AnsweringPage

async function typed(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run([...args, '--server', running.url], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'switch-verbs-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await typed(['new', 'Brewery'])
  page = await answeringPage(running.url, 'brewery', { client: 'browser-swverb1' })
})

afterAll(async () => {
  page.close()
  await running.close()
})

describe('the three verbs of the view command that turn a switch of the page', () => {
  it('each become the one view action', () => {
    expect(viewActions('theme', ['dark'])).toEqual([{ type: 'view', theme: 'dark' }])
    expect(viewActions('theme', ['Light'])).toEqual([{ type: 'view', theme: 'light' }])
    expect(viewActions('waits', ['on'])).toEqual([{ type: 'view', waits: true }])
    expect(viewActions('waits', ['off'])).toEqual([{ type: 'view', waits: false }])
    expect(viewActions('spotlight', ['ON'])).toEqual([{ type: 'view', spotlight: true }])
    expect(viewActions('spotlight', ['off'])).toEqual([{ type: 'view', spotlight: false }])
  })

  it.each([
    ['theme', [], '"view theme" takes dark or light after it, not nothing.'],
    ['theme', ['on'], '"view theme" takes dark or light after it, not "on".'],
    ['theme', ['dark', 'light'], '"view theme" takes dark or light after it, not "dark", "light".'],
    ['waits', [], '"view waits" takes on or off after it, not nothing.'],
    ['waits', ['true'], '"view waits" takes on or off after it, not "true".'],
    ['spotlight', ['dark'], '"view spotlight" takes on or off after it, not "dark".'],
    ['spotlight', ['on', 'off'], '"view spotlight" takes on or off after it, not "on", "off".'],
  ] as const)('refuse "%s" with %j after it as a usage error that says the two words', (verb, rest, sentence) => {
    expect(() => viewActions(verb, rest)).toThrow(UsageError)
    expect(() => viewActions(verb, rest)).toThrow(sentence)
  })

  it('are read from the line that was typed, reach the page alone, and the answer is the word of the page', async () => {
    const light = 'done; the page is light now, and the browser of the person keeps it as after their own press.'
    const taken = page.takes(() => [light])
    const said = await typed(['view', 'brewery', 'theme', 'light'])
    expect([said.code, said.err]).toEqual([EXIT.ok, ''])
    expect((await taken).actions).toEqual([{ type: 'view', theme: 'light' }])
    expect(said.out).toContain('the page is light now')
  })

  it('end as the refusal of the page where the page refuses, with its sentence', async () => {
    const taken = page.takes(() => ['refused: This belongs to the AI factory interface'])
    const said = await typed(['view', 'brewery', 'waits', 'off'])
    expect((await taken).actions).toEqual([{ type: 'view', waits: false }])
    expect(said.code).toBe(EXIT.refused)
    expect(said.out).toContain('This belongs to the AI factory interface')
  })

  it('end as a usage error for a word that is none of the two, and send nothing', async () => {
    const refused = await typed(['view', 'brewery', 'spotlight', 'bright'])
    expect(refused.code).toBe(EXIT.usage)
    expect(refused.err).toContain('"view spotlight" takes on or off after it')
    const [, taken] = await Promise.all([typed(['view', 'brewery', 'say', 'after the usage error']), page.takes()])
    expect(taken.actions).toEqual([{ type: 'toast', message: 'after the usage error' }])
  })
})

describe('the help of the view command', () => {
  it('names the three verbs before present in its usage, each in a row of its own, in lines no wider than 106 letters', () => {
    expect(viewCommand.usage).toContain('|breakpoint|theme|waits|spotlight|moving|present|')
    const from = viewCommand.help.indexOf('\n  theme dark|light')
    const rows = viewCommand.help.slice(from, viewCommand.help.indexOf('\n  present [next|back|first|<n>|end]')).split('\n').slice(1)
    expect(from).toBeGreaterThan(0)
    expect(rows.map((line) => line.trimStart().split(' ')[0]).filter((word) => ['theme', 'waits', 'spotlight'].includes(word))).toEqual(['theme', 'waits', 'spotlight'])
    expect(Math.max(...rows.map((line) => line.length))).toBeLessThanOrEqual(106)
  })
})
