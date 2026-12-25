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
 * "view <diagram> scenario <name> --send-one" and "--route on|off": each is one action of the playback behind
 * the scenario. A word after --route that is neither is a usage error, and nothing is sent.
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
  root = await mkdtemp(path.join(tmpdir(), 'send-flags-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await typed(['new', 'Depot'])
  page = await answeringPage(running.url, 'depot', { client: 'browser-sendfl1' })
})

afterAll(async () => {
  page.close()
  await running.close()
})

const SCENARIO = 'Night shift'
const BEHIND = { type: 'factory', mode: 'factory', scenario: SCENARIO }
const asked = (options: Parameters<typeof viewActions>[2]) => viewActions('scenario', [SCENARIO], options)

describe('the options of the scenario verb that send one piece of work and light the route', () => {
  it('each become one action of its own, behind the scenario', () => {
    expect(asked({ sendOne: true })).toEqual([BEHIND, { type: 'playback', do: 'sendOne' }])
    expect(asked({ route: 'on' })).toEqual([BEHIND, { type: 'playback', do: 'route' }])
    expect(asked({ route: 'off' })).toEqual([BEHIND, { type: 'playback', do: 'stepOnly' }])
  })

  it('stand behind a speed and a piece of work let go', () => {
    expect(asked({ speed: '2', work: 'none', sendOne: true, route: 'on' })).toEqual([
      BEHIND,
      { type: 'playback', do: 'speed', speed: 2 },
      { type: 'playback', do: 'allWork' },
      { type: 'playback', do: 'sendOne' },
      { type: 'playback', do: 'route' },
    ])
  })

  it('send nothing of them where they are left out', () => {
    expect(asked({})).toEqual([BEHIND])
    expect(asked({ sendOne: false })).toEqual([BEHIND])
  })

  it.each(['yes', 'true', '', 'ON OFF'])('refuse --route %j as a usage error that says the two words', (word) => {
    expect(() => asked({ route: word })).toThrow(UsageError)
    expect(() => asked({ route: word })).toThrow('--route must be on (everything that the story told so far is lit) or off (only the step again), not ')
  })

  it('are read from the line that was typed and reach the page behind the scenario', async () => {
    const taken = page.takes(() => ['done', 'done; one piece of work was sent, and the run is worked out again with it.', 'done; everything that the story told so far is lit.'])
    const said = await typed(['view', 'depot', 'scenario', 'builtin:day', '--send-one', '--route', 'on'])
    expect([said.code, said.err]).toEqual([EXIT.ok, ''])
    expect((await taken).actions.slice(1)).toEqual([{ type: 'playback', do: 'sendOne' }, { type: 'playback', do: 'route' }])
    expect(said.out).toContain('one piece of work was sent')
  })

  it('end as a usage error for a word after --route that is neither, and send nothing', async () => {
    const refused = await typed(['view', 'depot', 'scenario', 'builtin:day', '--send-one', '--route', 'sideways'])
    expect(refused.code).toBe(EXIT.usage)
    expect(refused.err).toContain('--route must be on')
    const [, taken] = await Promise.all([typed(['view', 'depot', 'say', 'after the usage error']), page.takes()])
    expect(taken.actions).toEqual([{ type: 'toast', message: 'after the usage error' }])
  })
})

describe('the help of the view command', () => {
  it('names the two options in rows of their own, in lines no wider than the widest that stood', () => {
    expect(viewCommand.usage).toBe(viewCommand.usage.trim())
    for (const [option, next] of [['--send-one', '--route <on|off>'], ['--route <on|off>', '--pick <shape>']] as const) {
      const row = viewCommand.help.slice(viewCommand.help.indexOf(`\n  ${option}`), viewCommand.help.indexOf(`\n  ${next}`)).split('\n').slice(1)
      expect(row.length, option).toBeGreaterThanOrEqual(1)
      expect(row[0]).toContain('with scenario:')
      expect(Math.max(...row.map((line) => line.length))).toBeLessThanOrEqual(106)
    }
    expect(Object.keys(viewCommand.options ?? {})).toEqual(expect.arrayContaining(['send-one', 'route']))
  })
})
