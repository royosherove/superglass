import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { WINDOW_WORDS } from '../src/api/view'
import { viewActions, viewCommand } from './commands/view'
import { EXIT, UsageError } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * "view <diagram> window <name> [<place>]" opens a window of the app on the page of the person: the one action
 * `open`, and the answer says what the page said. The verb "open" stays the diagram inside a shape, also of a
 * shape that bears the name of a window.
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
  const [said, taken] = await Promise.all([typed(['view', 'bakery', ...args]), page.takes(() => [did])])
  return { actions: taken.actions, ...said }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'window-verb-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await typed(['new', 'Bakery'])
  for (const label of ['Settings', 'Export', 'Tutorials']) await typed(['add-shape', 'bakery', '--concept', 'service', '--label', label])
  page = await answeringPage(running.url, 'bakery', { client: 'browser-winverb1' })
})

afterAll(async () => {
  page.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the verb "window" of the view command', () => {
  it.each(WINDOW_WORDS)('reads "%s" as the one action that opens that window', (what) => {
    expect(viewActions('window', [what])).toEqual([{ type: 'open', what }])
  })

  it('reads the place after the name as it was typed', () => {
    expect(viewActions('window', ['settings', 'packs'])).toEqual([{ type: 'open', what: 'settings', at: 'packs' }])
    expect(viewActions('window', ['tutorials', 'kneadingDough'])).toEqual([{ type: 'open', what: 'tutorials', at: 'kneadingDough' }])
  })

  it.each([[[]], [['Settings']], [['file.export']], [['export']], [['document']], [['case']], [['__proto__']], [['settings', 'packs', 'look']]])('refuses %j as a usage error that names the six', (rest) => {
    expect(() => viewActions('window', rest)).toThrow(UsageError)
    expect(() => viewActions('window', rest)).toThrow('"view window" takes one of shortcuts, tutorials, settings, roadmap, factoryFolders, explanationPicture after it, then a place where the window takes one, not ')
  })

  it.each([['--in', 'g1'], ['--frame', 'all'], ['--zoom', '100'], ['--keep-zoom'], ['--lens', 'people']])('refuses the option %s beside it as a usage error, and the page hears nothing of it', async (...option) => {
    const refused = await typed(['view', 'bakery', 'window', 'tutorials', ...option])
    expect(refused.code).toBe(EXIT.usage)
    expect(refused.err).toContain(`"view window" opens the window over the diagram that the tab shows and takes no option of the view: leave out ${option[0]}.`)
    expect((await through(['window', 'shortcuts'], 'done')).actions).toEqual([{ type: 'open', what: 'shortcuts' }])
  })

  it('sends the action and says what the page answered', async () => {
    const opened = 'done; the window “Settings” is open on the page of the person.'
    const { actions, code, out } = await through(['window', 'settings', 'packs'], opened)
    expect(actions).toEqual([{ type: 'open', what: 'settings', at: 'packs' }])
    expect(code).toBe(EXIT.ok)
    expect(out).toContain(`What became of it: ${opened}`)
  })

  it('ends with an error and the sentence of the page where the page refused', async () => {
    const { code, out, err } = await through(['window', 'roadmap'], 'refused: This belongs to the AI factory interface')
    expect(code).toBe(EXIT.refused)
    expect(`${out}${err}`).toContain('This belongs to the AI factory interface')
  })

  it('refuses a place that Settings does not have in the sentence of the server, and the page hears nothing of it', async () => {
    const refused = await typed(['view', 'bakery', 'window', 'settings', 'pointer'])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"at" must be a place of Settings: ')
    expect((await through(['window', 'shortcuts'], 'done')).actions).toEqual([{ type: 'open', what: 'shortcuts' }])
  })
})

describe('the verb "open" of the view command', () => {
  it.each(['Settings', 'Export', 'Tutorials'])('still opens the diagram inside the shape named "%s"', (shape) => {
    expect(viewActions('open', [shape])).toEqual([{ type: 'openDiagram', shape }])
  })

  it('reaches the server as the opening of a diagram inside a shape, which the shape named Settings does not have', async () => {
    const refused = await typed(['view', 'bakery', 'open', 'Settings'])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('(openDiagram)')
  })
})

describe('the help of the view command', () => {
  it('names the verb at the end of its usage and in a row of its own, in lines no wider than the widest that stood', () => {
    expect(viewCommand.usage.endsWith('|present|record|phase|pose|window] [arguments] [options]')).toBe(true)
    expect(viewCommand.help).toContain("\n  window <name> [<place>]    open a window of the app on the person's page, as their own key or menu row\n")
    const row = viewCommand.help.slice(viewCommand.help.indexOf('\n  window <name>'), viewCommand.help.indexOf('\n  say <message>')).split('\n')
    expect(row).toHaveLength(7)
    expect(Math.max(...row.map((line) => line.length))).toBeLessThanOrEqual(106)
    expect(viewCommand.help).toContain('\n  open <shape>               open the diagram inside a shape\n')
  })
})
