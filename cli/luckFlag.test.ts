import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { viewActions, viewCommand } from './commands/view'
import { UsageError } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * "view <diagram> scenario --luck <which>": one of the forty runs of the load on the stage of the person. With
 * no scenario named it is the one action and the tab is taken nowhere; a word that is none of the four is a
 * usage error, and nothing is sent.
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
  root = await mkdtemp(path.join(tmpdir(), 'luck-flag-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await typed(['new', 'Distillery'])
  page = await answeringPage(running.url, 'distillery', { client: 'browser-luckflag1' })
})

afterAll(async () => {
  page.close()
  await running.close()
})

const unnamed = (options: Parameters<typeof viewActions>[2]) => viewActions('scenario', [], options)

describe('--luck with the scenario verb', () => {
  it.each(['worst', 'typical', 'best', 'own'])('gives the luck %s as its one action where no scenario is named', (luck) => {
    expect(unnamed({ luck })).toEqual([{ type: 'playback', do: 'luck', luck }])
  })

  it('reads the word whatever its capitals, and stands last behind the other four', () => {
    expect(unnamed({ luck: ' Worst ' })).toEqual([{ type: 'playback', do: 'luck', luck: 'worst' }])
    expect(unnamed({ luck: 'best', route: 'on', speed: '2' })).toEqual([{ type: 'playback', do: 'speed', speed: 2 }, { type: 'playback', do: 'route' }, { type: 'playback', do: 'luck', luck: 'best' }])
  })

  it('goes to a named scenario first and shows the run last', () => {
    expect(viewActions('scenario', ['Mash'], { luck: 'typical' })).toEqual([{ type: 'factory', mode: 'factory', scenario: 'Mash' }, { type: 'playback', do: 'luck', luck: 'typical' }])
  })

  it.each(['median', '20', ''])('is a usage error for the word "%s", with the four words', (luck) => {
    expect(() => unnamed({ luck })).toThrow(UsageError)
    expect(() => unnamed({ luck })).toThrow('--luck must be one of worst, typical, best, own')
  })

  it('is read from the line that was typed, reaches the page alone, and the answer is the word of the page', async () => {
    const word = 'done; the stage plays the best of the 40 runs now, and nothing was written into the drawing.'
    const taken = page.takes(() => [word])
    const said = await typed(['view', 'distillery', 'scenario', '--luck', 'best'])
    expect((await taken).actions).toEqual([{ type: 'playback', do: 'luck', luck: 'best' }])
    expect(said.code).toBe(0)
    expect(said.out).toContain(word)
  })

  it('sends nothing for a word that is none of the four', async () => {
    const refused = await typed(['view', 'distillery', 'scenario', '--luck', 'luckiest'])
    expect(refused.code).not.toBe(0)
    expect(refused.err).toContain('--luck must be one of worst, typical, best, own')
    const [, taken] = await Promise.all([typed(['view', 'distillery', 'say', 'after the usage error']), page.takes()])
    expect(taken.actions).toEqual([{ type: 'toast', message: 'after the usage error' }])
  })
})

describe('the help of the view command', () => {
  it('names --luck in a row of its own behind --route, in lines of 106 letters at the most', () => {
    const row = viewCommand.help.slice(viewCommand.help.indexOf('\n  --luck <which>'), viewCommand.help.indexOf('\n  --pick <shape>')).split('\n').slice(1)
    expect(row.length).toBeGreaterThanOrEqual(1)
    expect(row[0]).toContain('with scenario:')
    expect(row.join(' ')).toMatch(/worst.*typical.*best.*own/)
    expect(Math.max(...row.map((line) => line.length))).toBeLessThanOrEqual(106)
    expect(viewCommand.help.indexOf('\n  --route <on|off>')).toBeLessThan(viewCommand.help.indexOf('\n  --luck <which>'))
    expect(Object.keys(viewCommand.options ?? {})).toContain('luck')
  })
})
