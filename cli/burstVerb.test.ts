import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { DID } from '../src/api/view'
import { viewActions, viewCommand } from './commands/view'
import { EXIT, UsageError } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * "view <diagram> flow burst": it is the one action of the data flow, and the answer says what the page said.
 * Beside --only or --all it is a usage error, and nothing is sent.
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

/** One command with what the page was relayed for it; the page answers `did`. */
async function through(args: string[], did: string): Promise<{ actions: unknown[]; code: number; out: string; err: string }> {
  const [said, taken] = await Promise.all([typed(['view', 'tannery', ...args]), page.takes(() => [did])])
  return { actions: taken.actions, ...said }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'burst-verb-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await typed(['new', 'Tannery'])
  page = await answeringPage(running.url, 'tannery', { client: 'browser-burstvb1' })
})

afterAll(async () => {
  page.close()
  await running.close()
})

describe('the verb flow of the view command with burst', () => {
  it('reads to the one action', () => {
    expect(viewActions('flow', ['burst'])).toEqual([{ type: 'flow', do: 'burst' }])
  })

  it.each<[string, Parameters<typeof viewActions>[2]]>([
    ['--only', { only: ['Lime pit'] }],
    ['--all', { all: true }],
  ])('is a usage error beside %s', (_name, options) => {
    expect(() => viewActions('flow', ['burst'], options)).toThrow(UsageError)
    expect(() => viewActions('flow', ['burst'], options)).toThrow('"view flow burst" sends from the selected shapes or from every source: leave --only and --all out.')
  })

  it('leaves play, pause and stop as they read', () => {
    expect(viewActions('flow', ['play'], { only: ['Lime pit'] })).toEqual([{ type: 'flow', do: 'play', only: ['Lime pit'] }])
    expect(viewActions('flow', ['pause'])).toEqual([{ type: 'flow', do: 'pause' }])
    expect(viewActions('flow', ['stop'], { all: true })).toEqual([{ type: 'flow', do: 'stop', only: [] }])
  })

  it('sends the one action and says what the page said', async () => {
    const burst = await through(['flow', 'burst'], `${DID.done}; 2 packets went on their way`)
    expect(burst.code).toBe(EXIT.ok)
    expect(burst.actions).toEqual([{ type: 'flow', do: 'burst' }])
    expect(burst.out).toContain('2 packets went on their way')
  })

  it('ends with the sentence of a list that was dropped, and never as done', async () => {
    const behind = await through(['flow', 'burst'], `${DID.behind}. This request is done at once or not at all: nothing was changed. Try again.`)
    expect(behind.code).not.toBe(EXIT.ok)
    expect(`${behind.out}\n${behind.err}`).toContain('An earlier request was in work. This request is done at once or not at all: nothing was changed. Try again.')
  })

  it('sends nothing for a form that is none', async () => {
    const refused = await typed(['view', 'tannery', 'flow', 'burst', '--all'])
    expect(refused.code).toBe(EXIT.usage)
    const [, taken] = await Promise.all([typed(['view', 'tannery', 'say', 'after the usage error']), page.takes()])
    expect(taken.actions).toEqual([{ type: 'toast', message: 'after the usage error' }])
  })
})

describe('the help of the view command', () => {
  it('names burst in the row of flow, in lines no wider than the widest that stood', () => {
    const row = viewCommand.help.slice(viewCommand.help.indexOf('\n  flow [play|pause|stop|burst]'), viewCommand.help.indexOf('\n  record <start|stop|play|discard>')).split('\n')
    expect(row.length).toBeGreaterThan(3)
    expect(row.join(' ')).toMatch(/burst sends one burst of packets/)
    expect(Math.max(...row.map((line) => line.length))).toBeLessThanOrEqual(106)
  })
})
