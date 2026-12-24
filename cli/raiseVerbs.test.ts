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
 * "view <diagram> raise <layer>", "let-down <layer>" and "layers-back": each is the one action `raiseLayer`, and
 * the answer says what the page said. What is no such form is a usage error, and nothing is sent.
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
  const [said, taken] = await Promise.all([typed(['view', 'smithy', ...args]), page.takes(() => [did])])
  return { actions: taken.actions, ...said }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'raise-verbs-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  await typed(['new', 'Smithy'])
  for (const layer of ['Anvils', 'Chimney']) await typed(['add-layer', 'smithy', layer])
  page = await answeringPage(running.url, 'smithy', { client: 'browser-raisevb1' })
})

afterAll(async () => {
  page.close()
  await running.close()
})

describe('the verbs of the view command that raise a layer', () => {
  it('each read to the one action', () => {
    expect(viewActions('raise', ['Anvils'])).toEqual([{ type: 'raiseLayer', do: 'raise', layer: 'Anvils' }])
    expect(viewActions('let-down', ['Anvils'])).toEqual([{ type: 'raiseLayer', do: 'letDown', layer: 'Anvils' }])
    expect(viewActions('layers-back', [])).toEqual([{ type: 'raiseLayer', do: 'putAllBack' }])
  })

  it.each<[string, string[]]>([
    ['raise', []],
    ['raise', ['Anvils', 'Chimney']],
    ['let-down', []],
    ['let-down', ['Anvils', 'Chimney']],
    ['layers-back', ['Anvils']],
  ])('refuse "%s" with %j as a usage error', (verb, rest) => {
    expect(() => viewActions(verb, rest)).toThrow(UsageError)
  })

  it('say that a raise and a let-down take one layer', () => {
    expect(() => viewActions('raise', [])).toThrow('"view raise" takes one layer, by its name or its id: it goes one step up in the 3D view, with the layers above it.')
    expect(() => viewActions('let-down', ['Anvils', 'Chimney'])).toThrow('"view let-down" takes one layer, by its name or its id: it comes one step down.')
  })

  it('send the layer by its id and say what the page said', async () => {
    const raised = await through(['raise', 'Anvils'], `${DID.done}; Anvils raised 240`)
    expect(raised.code).toBe(EXIT.ok)
    expect(raised.actions).toHaveLength(1)
    expect(raised.actions[0]).toMatchObject({ type: 'raiseLayer', do: 'raise' })
    expect((raised.actions[0] as { layer: string }).layer).not.toBe('Anvils')
    expect(raised.out).toContain('Anvils raised 240')
    const back = await through(['layers-back'], `${DID.done}; 1 raised layer came down`)
    expect(back.actions).toEqual([{ type: 'raiseLayer', do: 'putAllBack' }])
    expect(back.out).toContain('1 raised layer came down')
  })

  it('end with the sentence of a list that was dropped, and never as done', async () => {
    const behind = await through(['let-down', 'Anvils'], `${DID.behind}. This request is done at once or not at all: nothing was changed. Try again.`)
    expect(behind.code).not.toBe(EXIT.ok)
    expect(`${behind.out}\n${behind.err}`).toContain('An earlier request was in work. This request is done at once or not at all: nothing was changed. Try again.')
    expect(`${behind.out}\n${behind.err}`).not.toMatch(/Done in the tab/)
  })

  it('send nothing for a layer that the diagram does not have, nor for a form that is none', async () => {
    const none = await typed(['view', 'smithy', 'raise', 'Bellows'])
    expect(none.code).not.toBe(EXIT.ok)
    expect(none.err).toContain('"layer": "Bellows" is not the id or the name of a layer')
    expect((await typed(['view', 'smithy', 'layers-back', 'Anvils'])).code).not.toBe(EXIT.ok)
    // The next list that the page is handed is this message: nothing was handed to it before.
    const said = await through(['say', 'Struck'], DID.done)
    expect(said.actions).toMatchObject([{ type: 'toast', message: 'Struck' }])
  })
})

describe('the help of the view command', () => {
  it('names the three verbs behind show in its usage, each in a row, in lines no wider than the widest that stood', () => {
    expect(viewCommand.usage).toContain('|hide|show|raise|let-down|layers-back|2d|')
    const from = viewCommand.help.indexOf('\n  raise <layer>')
    const rows = viewCommand.help.slice(from, viewCommand.help.indexOf('\n  2d | 3d')).split('\n').slice(1)
    expect(rows.map((line) => line.trimStart().split(' ')[0]).filter((word) => ['raise', 'let-down', 'layers-back'].includes(word))).toEqual(['raise', 'let-down', 'layers-back'])
    expect(Math.max(...rows.map((line) => line.length))).toBeLessThanOrEqual(106)
    expect(viewCommand.help).toContain('\nThe verbs raise, let-down and layers-back never wait either: each is done at once or dropped at once.\n')
  })
})
