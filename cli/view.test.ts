import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { viewActions } from './commands/view'
import { EXIT, UsageError } from './errors'
import type { Io } from './io'
import { run } from './run'

/** `superglass view`: what is on screen in the app, and changing it, from the command line. */

let root: string
let running: RunningServer
let server: string[]

async function arch3d(args: string[], stdin = ''): Promise<{ code: number; out: string; err: string; json: () => any }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => stdin,
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-view-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  server = ['--server', running.url]
  await arch3d(['new', 'Checkout', ...server])
  await arch3d(['add-shape', 'checkout', '--concept', 'service', '--label', 'Orders', ...server])
  await arch3d(['add-shape', 'checkout', '--concept', 'database', '--label', 'Orders DB', ...server])
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('viewActions: a command line as view actions', () => {
  it('turns each verb into the actions it stands for', () => {
    expect(viewActions('select', ['Orders', 'n2'], { connectors: ['e1'] })).toEqual([{ type: 'select', shapes: ['Orders', 'n2'], connectors: ['e1'] }])
    expect(viewActions('select', [])).toEqual([{ type: 'select', shapes: [], connectors: [] }])
    expect(viewActions('show-only', ['Orders', 'Orders DB'])).toEqual([{ type: 'showOnly', shapes: ['Orders', 'Orders DB'] }, { type: 'view', fit: ['Orders', 'Orders DB'] }])
    expect(viewActions('show-only', ['Orders'], { keepView: true })).toEqual([{ type: 'showOnly', shapes: ['Orders'] }])
    expect(viewActions('show-all', [])).toEqual([{ type: 'showAll' }])
    expect(viewActions('focus', ['Data'])).toEqual([{ type: 'focusLayers', layers: ['Data'] }])
    expect(viewActions('focus', [])).toEqual([{ type: 'focusLayers', layers: [] }])
    expect(viewActions('3d', [], { viewpoint: 'top', frame: 'Orders, Orders DB' })).toEqual([{ type: 'view', mode: '3d', preset: 'top', fit: ['Orders', 'Orders DB'] }])
    expect(viewActions('2d', [], { frame: 'all' })).toEqual([{ type: 'view', mode: '2d', fit: 'all' }])
    expect(viewActions('frame', [])).toEqual([{ type: 'view', fit: 'all' }])
    expect(viewActions('frame', ['selection'])).toEqual([{ type: 'view', fit: 'selection' }])
    expect(viewActions('frame', ['Orders'], { viewpoint: 'iso' })).toEqual([{ type: 'view', fit: ['Orders'], preset: 'iso' }])
    expect(viewActions('open', ['Orders'])).toEqual([{ type: 'openDiagram', shape: 'Orders' }])
    expect(viewActions('close', [])).toEqual([{ type: 'closeDiagram' }])
    expect(viewActions('say', ['Showing', 'the', 'order', 'path'], { tone: 'success' })).toEqual([{ type: 'toast', message: 'Showing the order path', tone: 'success' }])
  })

  it('says what is wrong with a line it cannot read', () => {
    expect(() => viewActions('spin', [])).toThrow(UsageError)
    expect(() => viewActions('spin', [])).toThrow(/"view" does not know "spin"\. It takes: select, show-only/)
    expect(() => viewActions('show-only', [])).toThrow(/needs the shapes to show/)
    expect(() => viewActions('show-all', ['x'])).toThrow(/takes nothing after it/)
    expect(() => viewActions('3d', [], { viewpoint: 'above' })).toThrow(/--viewpoint must be one of iso, top, front, side/)
    expect(() => viewActions('say', ['hi'], { tone: 'loud' })).toThrow(/--tone must be one of/)
    expect(() => viewActions('open', [])).toThrow(/needs one shape/)
  })
})

describe('superglass view', () => {
  it('says nobody is looking when no tab has the diagram open, and exits with 5 when asked to change that view', async () => {
    const seen = await arch3d(['view', 'checkout', ...server])
    expect(seen.code).toBe(EXIT.ok)
    expect(seen.out).toBe('Nobody has "checkout" open in the app. Open it with: npx superglass open "checkout"')
    const sent = await arch3d(['view', 'checkout', 'show-only', 'Orders', ...server])
    expect(sent.code).toBe(EXIT.unavailable)
    expect(sent.out).toMatch(/^Nobody has "checkout" open in the app, so nobody saw it\./)
  })

  it('sends the actions to a tab that has the diagram open, and reports what that tab shows', async () => {
    const stop = new AbortController()
    const stream = await fetch(`${running.url}/api/diagrams/checkout/events?client=browser-cli001`, { signal: stop.signal })
    const reader = (stream.body as ReadableStream<Uint8Array>).getReader()
    await reader.read()

    const sent = await arch3d(['view', 'Checkout', 'show-only', 'Orders', 'Orders DB', ...server, '--json'])
    expect(sent.code).toBe(EXIT.ok)
    expect(sent.json()).toMatchObject({ id: 'checkout', tabs: 1, actions: [{ type: 'showOnly', shapes: ['n1', 'n2'] }, { type: 'view', fit: ['n1', 'n2'] }] })
    expect((await arch3d(['view', 'checkout', '3d', '--viewpoint', 'iso', '--frame', 'all', ...server])).out).toBe('Done in the tab that has "checkout" open.')
    expect((await arch3d(['view', 'checkout', '--actions', '[{"type":"toast","message":"Hello"}]', ...server])).code).toBe(EXIT.ok)
    // The same list from a file and from standard input, as the other commands read a longer text.
    await writeFile(path.join(root, 'hello.json'), '[{"type":"toast","message":"From a file"}]')
    expect((await arch3d(['view', 'checkout', '--actions', 'hello.json', ...server, '--json'])).json().actions).toEqual([{ type: 'toast', message: 'From a file' }])
    expect((await arch3d(['view', 'checkout', '--actions', '-', ...server, '--json'], '{"type":"toast","message":"From a pipe"}')).json().actions).toEqual([{ type: 'toast', message: 'From a pipe' }])
    expect((await arch3d(['view', 'checkout', '--actions', 'gone.json', ...server])).code).toBe(EXIT.notFound)
    // A file saved with a byte order mark is the same file, and a file whose name begins with a bracket is named with ./ before it.
    await writeFile(path.join(root, 'marked.json'), '\ufeff[{"type":"toast","message":"With a mark"}]')
    expect((await arch3d(['view', 'checkout', '--actions', 'marked.json', ...server, '--json'])).json().actions).toEqual([{ type: 'toast', message: 'With a mark' }])
    await writeFile(path.join(root, '[list].json'), '[{"type":"toast","message":"By its name"}]')
    expect((await arch3d(['view', 'checkout', '--actions', './[list].json', ...server, '--json'])).json().actions).toEqual([{ type: 'toast', message: 'By its name' }])

    await fetch(`${running.url}/api/diagrams/checkout/ui`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ view: { selection: { shapes: ['n1'], connectors: [] }, shown: ['n1', 'n2'], focusLayers: [], activeLayer: null, openDiagram: null, viewMode: '3d' } }),
    })
    const seen = await arch3d(['view', 'checkout', ...server])
    expect(seen.out).toBe(['View: 3D', 'On the stage: the main diagram', 'Selected: shape n1 "Orders"', 'Shown: only 2 shapes: n1 "Orders", n2 "Orders DB"', 'One tab has "checkout" open.'].join('\n'))
    expect((await arch3d(['view', 'checkout', ...server, '--json'])).json()).toMatchObject({ tabs: 1, view: { viewMode: '3d', shown: ['n1', 'n2'] } })
    stop.abort()
  })

  it('refuses what cannot be done, in words: a shape that is not there, no server', async () => {
    const wrong = await arch3d(['view', 'checkout', 'select', 'Ordrs', ...server])
    expect(wrong.code).toBe(EXIT.refused)
    expect(wrong.err).toMatch(/"shapes\[0\]" "Ordrs" is not the id or the label of a shape in the diagram\. Did you mean "Orders"/)
    expect((await arch3d(['view', 'nope', ...server])).code).toBe(EXIT.notFound)
    const offline = await arch3d(['view', 'checkout', '--dir', path.join(root, 'workspace')])
    expect(offline.code).toBe(EXIT.unavailable)
    expect(offline.err).toMatch(/The view lives in the app, which is served by the Superglass server/)
    expect((await arch3d(['view', 'checkout', 'zoom', ...server])).code).toBe(EXIT.usage)
  })

  it('shows only what a rule matches: show-only with --concept, --kind, --family or --does and no shape', async () => {
    expect(viewActions('show-only', [], { where: { family: ['Agents'] } })).toEqual([{ type: 'showOnly', where: { family: ['Agents'] } }, { type: 'view', fit: 'all' }])
    expect(viewActions('show-only', [], { where: { concept: ['service', 'database'], does: ['code'] }, keepView: true })).toEqual([{ type: 'showOnly', where: { concept: ['service', 'database'], does: ['code'] } }])
    const stop = new AbortController()
    const stream = await fetch(`${running.url}/api/diagrams/checkout/events?client=browser-cli002`, { signal: stop.signal })
    const reader = (stream.body as ReadableStream<Uint8Array>).getReader()
    await reader.read()
    const sent = await arch3d(['view', 'checkout', 'show-only', '--concept', 'service', '--concept', 'Database', ...server])
    expect(sent.code).toBe(EXIT.ok)
    expect(sent.out).toBe('Showing only the 2 shapes that match the rule: n1, n2.\nDone in the tab that has "checkout" open.')
    const one = await arch3d(['view', 'checkout', 'show-only', '--concept', 'database', '--keep-view', ...server, '--json'])
    expect(one.json()).toMatchObject({ id: 'checkout', tabs: 1, actions: [{ type: 'showOnly', shapes: ['n2'] }] })
    expect(one.json().actions).toHaveLength(1)
    stop.abort()
    await expect.poll(async () => (await arch3d(['view', 'checkout', ...server, '--json'])).json().tabs).toBe(0)
    const unseen = await arch3d(['view', 'checkout', 'show-only', '--concept', 'database', ...server])
    expect(unseen.code).toBe(EXIT.unavailable)
    expect(unseen.out).toMatch(/^Showing only the 1 shape that matches the rule: n2\.\nNobody has "checkout" open in the app, so nobody saw it\./)
  })

  it('refuses a rule that matches nothing with the code of a refusal, and a rule beside a shape or another verb as a usage error', async () => {
    const none = await arch3d(['view', 'checkout', 'show-only', '--family', 'Agents', ...server])
    expect(none.code).toBe(EXIT.refused)
    expect(none.err).toMatch(/the rule matched no shape in the diagram, so the view was left as it is/)
    const unknown = await arch3d(['view', 'checkout', 'show-only', '--family', 'Robots', ...server])
    expect(unknown.code).toBe(EXIT.refused)
    expect(unknown.err).toMatch(/"where\.family" "Robots" is not one of/)
    const both = await arch3d(['view', 'checkout', 'show-only', 'Orders', '--family', 'Agents', ...server])
    expect(both.code).toBe(EXIT.usage)
    expect(both.err).toMatch(/"view show-only" takes shapes or a rule, not both: name the shapes \(ids or labels\), or give --concept, --kind, --family or --does and no shape\./)
    for (const line of [['select', '--family', 'Agents'], ['--does', 'agent'], ['frame', '--kind', 'cylinder'], ['--concept', 'service', '--actions', '[{"type":"showAll"}]']]) {
      const wrong = await arch3d(['view', 'checkout', ...line, ...server])
      expect(wrong.code, line.join(' ')).toBe(EXIT.usage)
      expect(wrong.err, line.join(' ')).toMatch(/(--concept|--kind|--family|--does) goes with show-only and no shape after it: npx superglass view <diagram> show-only --family Agents/)
    }
  })

  it('is in the help, with every verb', async () => {
    const help = await arch3d(['view', '--help'])
    expect(help.code).toBe(EXIT.ok)
    for (const verb of ['select', 'show-only', 'show-all', 'focus', 'frame', 'open', 'close', 'say']) expect(help.out).toContain(`  ${verb}`)
    expect((await arch3d(['--help'])).out).toMatch(/\n {2}view +see what is on screen in the app/)
  })
})
