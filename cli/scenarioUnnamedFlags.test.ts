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
 * "view <diagram> scenario" with no scenario after it: a speed, a piece of work let go, one piece of work sent
 * and the route are asked where the tab stands, each as its one action and with no action that takes the tab
 * anywhere. Anything else of a scenario needs the scenario named.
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
  root = await mkdtemp(path.join(tmpdir(), 'unnamed-flags-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await typed(['new', 'Orchard'])
  page = await answeringPage(running.url, 'orchard', { client: 'browser-unnamed1' })
})

afterAll(async () => {
  page.close()
  await running.close()
})

const unnamed = (options: Parameters<typeof viewActions>[2]) => viewActions('scenario', [], options)
const NEEDS = '"view scenario" needs one scenario'

describe('the scenario verb with no scenario after it', () => {
  it.each([
    ['a speed', { speed: '4' }, { type: 'playback', do: 'speed', speed: 4 }],
    ['a piece of work let go', { work: 'none' }, { type: 'playback', do: 'allWork' }],
    ['one piece of work sent', { sendOne: true }, { type: 'playback', do: 'sendOne' }],
    ['the route lit', { route: 'on' }, { type: 'playback', do: 'route' }],
    ['the step alone again', { route: 'off' }, { type: 'playback', do: 'stepOnly' }],
  ] as const)('gives %s as its one action, and no action that takes the tab anywhere', (_what, options, action) => {
    expect(unnamed(options)).toEqual([action])
  })

  it('gives two of them as two actions in the standing order', () => {
    expect(unnamed({ route: 'on', speed: 'faster' })).toEqual([{ type: 'playback', do: 'speed', speed: 'faster' }, { type: 'playback', do: 'route' }])
    expect(unnamed({ sendOne: true, work: 'NONE' })).toEqual([{ type: 'playback', do: 'allWork' }, { type: 'playback', do: 'sendOne' }])
  })

  it('is refused bare, in a sentence that says both ways', () => {
    expect(() => unnamed({})).toThrow(UsageError)
    expect(() => unnamed({ sendOne: false })).toThrow(NEEDS)
    expect(() => unnamed({})).toThrow('With none after it, it takes --speed, --work none, --send-one, --route and --luck alone')
  })

  it.each([
    ['--view', { view: 'story' }],
    ['--part', { part: 'lead' }],
    ['--what-if', { whatIf: 'none' }],
    ['--lens', { lens: 'people' }],
    ['--play', { play: true }],
    ['--beat', { beat: 2 }],
    ['--time', { time: 3 }],
    ['--pick', { pick: 'Press' }],
    ['--present', { present: true }],
    ['--no-present', { present: false }],
    ['--work with a piece', { work: 'slowest' }],
  ] as const)('is refused with %s beside one of the four: that goes somewhere', (_option, goes) => {
    expect(() => unnamed({ ...goes, sendOne: true })).toThrow(NEEDS)
    expect(() => unnamed({ ...goes, speed: '2', route: 'on' })).toThrow(NEEDS)
  })

  it('is refused with two words after it, as before', () => {
    expect(() => viewActions('scenario', ['Harvest', 'day'], { sendOne: true })).toThrow(NEEDS)
  })

  it('still says what a word after an option must be', () => {
    expect(() => unnamed({ speed: 'brisk' })).toThrow('--speed must be ')
    expect(() => unnamed({ route: 'sideways' })).toThrow('--route must be on ')
  })

  it('reaches the page as that one action, read from the line that was typed', async () => {
    const taken = page.takes(() => ['done; everything that the story told so far is lit.'])
    const said = await typed(['view', 'orchard', 'scenario', '--route', 'on'])
    expect([said.code, said.err]).toEqual([EXIT.ok, ''])
    expect((await taken).actions).toEqual([{ type: 'playback', do: 'route' }])
  })

  it('ends as a usage error where nothing or something that goes somewhere is asked, and sends nothing', async () => {
    const bare = await typed(['view', 'orchard', 'scenario'])
    const goes = await typed(['view', 'orchard', 'scenario', '--send-one', '--view', 'story'])
    expect([bare.code, goes.code]).toEqual([EXIT.usage, EXIT.usage])
    expect(bare.err).toContain(NEEDS)
    expect(goes.err).toContain(NEEDS)
    // The next list that the page is handed is this message: nothing was handed to it before.
    const [, taken] = await Promise.all([typed(['view', 'orchard', 'say', 'after the two refusals']), page.takes()])
    expect(taken.actions).toEqual([{ type: 'toast', message: 'after the two refusals' }])
  })
})

describe('the help of the view command', () => {
  it('says in the row of the verb scenario what it takes with no name, in lines no wider than the widest that stood', () => {
    const row = viewCommand.help.slice(viewCommand.help.indexOf('\n  scenario <name>'), viewCommand.help.indexOf('\n  flow [play|pause|stop|burst]')).split('\n').slice(1)
    expect(row.join(' ').replace(/\s+/g, ' ')).toContain('with no name, --speed, --work none, --send-one, --route and --luck are asked where the tab stands')
    // The widest line of this row stood at 107 before the sentence was added.
    expect(Math.max(...row.map((line) => line.length))).toBe(107)
  })
})
