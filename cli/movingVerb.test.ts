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
 * "view <diagram> moving on|off": the one view action that lets every travelling dash and pulsing glow of the
 * page of the person move, or holds them still. Any other word after the verb, none and two are usage errors,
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
  root = await mkdtemp(path.join(tmpdir(), 'moving-verb-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await typed(['new', 'Funicular'])
  page = await answeringPage(running.url, 'funicular', { client: 'browser-mvverb1' })
})

afterAll(async () => {
  page.close()
  await running.close()
})

describe('the verb moving of the view command', () => {
  it('becomes the one view action with on and with off, in capitals too', () => {
    expect(viewActions('moving', ['on'])).toEqual([{ type: 'view', moving: true }])
    expect(viewActions('moving', ['off'])).toEqual([{ type: 'view', moving: false }])
    expect(viewActions('moving', ['OFF'])).toEqual([{ type: 'view', moving: false }])
    expect(viewActions('moving', ['On'])).toEqual([{ type: 'view', moving: true }])
  })

  it.each([
    [[], '"view moving" takes on or off after it, not nothing.'],
    [['still'], '"view moving" takes on or off after it, not "still".'],
    [['false'], '"view moving" takes on or off after it, not "false".'],
    [['on', 'off'], '"view moving" takes on or off after it, not "on", "off".'],
    [['off', 'off'], '"view moving" takes on or off after it, not "off", "off".'],
  ] as const)('refuses %j after it as a usage error that says the two words', (rest, sentence) => {
    expect(() => viewActions('moving', rest)).toThrow(UsageError)
    expect(() => viewActions('moving', rest)).toThrow(sentence)
  })

  it('is read from the line that was typed, reaches the page alone, and prints the word of the page', async () => {
    const held = 'done; the page holds dashes and glows still now: the switch holds until the page is loaded again, and no drawing is changed.'
    const taken = page.takes(() => [held])
    const said = await typed(['view', 'funicular', 'moving', 'off'])
    expect([said.code, said.err]).toEqual([EXIT.ok, ''])
    expect((await taken).actions).toEqual([{ type: 'view', moving: false }])
    expect(said.out).toContain('the page holds dashes and glows still now')
  })

  it('ends as the refusal of the page where the page refuses, with its sentence', async () => {
    const taken = page.takes(() => ['refused: The page of the person says "Your system reduces motion": every moving dash and pulsing glow holds still there already, and nothing was changed.'])
    const said = await typed(['view', 'funicular', 'moving', 'on'])
    expect((await taken).actions).toEqual([{ type: 'view', moving: true }])
    expect(said.code).toBe(EXIT.refused)
    expect(said.out).toContain('Your system reduces motion')
  })

  it('ends as a usage error for a third word and for none, and sends nothing', async () => {
    for (const rest of [['slow'], [], ['on', 'off']]) {
      const refused = await typed(['view', 'funicular', 'moving', ...rest])
      expect(refused.code, rest.join(' ')).toBe(EXIT.usage)
      expect(refused.err).toContain('"view moving" takes on or off after it')
    }
    const [, taken] = await Promise.all([typed(['view', 'funicular', 'say', 'after the usage errors']), page.takes()])
    expect(taken.actions).toEqual([{ type: 'toast', message: 'after the usage errors' }])
  })
})

describe('the verb moving in the help of the view command', () => {
  it('stands right behind spotlight in the usage, and in a row of its own between spotlight and present, no wider than 106 letters', () => {
    expect(viewCommand.usage).toContain('|spotlight|moving|present|')
    const from = viewCommand.help.indexOf('\n  moving on|off')
    const rows = viewCommand.help.slice(from, viewCommand.help.indexOf('\n  present [next|back|first|<n>|end]')).split('\n').slice(1)
    expect(from).toBeGreaterThan(viewCommand.help.indexOf('\n  spotlight on|off'))
    expect(rows.length).toBeGreaterThan(1)
    expect(Math.max(...rows.map((line) => line.length))).toBeLessThanOrEqual(106)
    const row = rows.join(' ')
    for (const words of ['hold', 'no drawing is changed', 'no browser keeps it']) expect(row, words).toContain(words)
  })
})
