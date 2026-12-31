import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { answeringPage } from '../server/testing/answeringPage'
import { follow } from '../server/testing/follow'
import type { Follower } from '../server/testing/follow'
import { sentSaid, viewActions } from './commands/view'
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

describe('viewActions: the verb of the data flow', () => {
  const refused = (rest: string[], options: Parameters<typeof viewActions>[2] = {}): string => {
    try {
      viewActions('flow', rest, options)
    } catch (error) {
      if (error instanceof UsageError) return error.message
      throw error
    }
    return ''
  }

  it('turns flow into the action of the data flow: its verb, the sources of --only, an empty list for --all', () => {
    expect(viewActions('flow', ['play'], { only: ['Rider [Person]', 'n2'] })).toEqual([{ type: 'flow', do: 'play', only: ['Rider [Person]', 'n2'] }])
    expect(viewActions('flow', ['pause'])).toEqual([{ type: 'flow', do: 'pause' }])
    expect(viewActions('flow', [], { only: ['Rider [Person]'] })).toEqual([{ type: 'flow', only: ['Rider [Person]'] }])
    expect(viewActions('flow', [], { all: true })).toEqual([{ type: 'flow', only: [] }])
    expect(viewActions('flow', ['stop'], { all: true })).toEqual([{ type: 'flow', do: 'stop', only: [] }])
  })

  it('says what is wrong with a line it cannot read, by the option that was typed', () => {
    expect(refused(['fly'])).toBe('"view flow" takes one of play, pause, stop, burst after it, not "fly".')
    expect(refused(['play', 'now'])).toMatch(/^"view flow" takes one of play, pause, stop, burst after it, not /)
    expect(refused([])).toBe('"view flow" needs one of play, pause, stop, burst, or --only <shape>, or --all.')
    expect(refused(['play'], { only: ['Rider'], all: true })).toBe('Give either --only (the shapes whose data to show alone) or --all (every colour again), not both.')
    expect(refused(['stop'], { only: ['Rider'] })).toBe('"view flow stop" shows every colour again: leave --only out.')
    expect(refused(['play'], { only: ['  '] })).toBe('--only needs a shape: its label in the colour legend above the play bar, or its id.')
  })
})

describe('sentSaid: what the command says once the tabs have answered', () => {
  const answered = (over: Partial<Parameters<typeof sentSaid>[0]> = {}): Parameters<typeof sentSaid>[0] => ({ id: 'checkout', revision: 1, actions: [], tabs: 1, ...over })
  const asked = { verb: 'select', rule: {}, server: 'http://127.0.0.1:1', noPhases: '' }
  const DONE = 'Done in the tab that has "checkout" open.'
  const NOBODY = 'Nobody has "checkout" open in the app, so nobody saw it. Open it with: npx superglass open "checkout"'

  it('says the tab or the 2 tabs that have the diagram open', () => {
    expect(sentSaid(answered(), asked)).toEqual({ json: { id: 'checkout', server: 'http://127.0.0.1:1', actions: [], tabs: 1 }, text: DONE, exit: EXIT.ok })
    expect(sentSaid(answered({ tabs: 2 }), asked).text).toBe('Done in the 2 tabs that have "checkout" open.')
  })

  it('says where a tab that was showing another diagram was taken first: sub-diagram g1, or the main diagram', () => {
    const inner = sentSaid(answered({ diagram: 'g1', moved: true }), asked)
    expect(inner.text).toBe(`${DONE} The tab was showing another diagram, so it was taken to sub-diagram g1 first.`)
    expect(inner.json).toMatchObject({ diagram: 'g1', moved: true })
    expect(sentSaid(answered({ diagram: 'root', moved: true }), asked).text).toBe(`${DONE} The tab was showing another diagram, so it was taken to the main diagram first.`)
    const stayed = sentSaid(answered({ diagram: 'g1' }), asked)
    expect([stayed.text, stayed.json]).toEqual([DONE, { id: 'checkout', server: 'http://127.0.0.1:1', actions: [], tabs: 1, diagram: 'g1', moved: false }])
  })

  it('says the piece of work that is followed between quotation marks, a note in its place where one came, and nothing where none is followed', () => {
    const followed = sentSaid(answered({ following: 'Ticket 12' }), asked)
    expect(followed.text).toBe(`${DONE} Following "Ticket 12".`)
    expect(followed.json).toMatchObject({ following: 'Ticket 12' })
    const note = 'No piece of work failed in this run, so the lead is followed.'
    const noted = sentSaid(answered({ following: 'Ticket 1', note }), asked)
    expect(noted.text.split('\n')[0]).toBe(`${DONE} ${note}`)
    expect(noted.json).toMatchObject({ following: 'Ticket 1', note })
    const none = sentSaid(answered({ following: null }), asked)
    expect([none.text, none.json]).toEqual([DONE, { id: 'checkout', server: 'http://127.0.0.1:1', actions: [], tabs: 1, following: null }])
  })

  it('a list that was dropped says its sentence alone and ends 5', () => {
    const sentence = 'The person is dragging a shape, so nothing was changed.'
    const dropped = sentSaid(answered({ did: [`dropped: the hand was busy. ${sentence}`], sees: 'The person now sees: 3D.' }), { ...asked, rule: { concept: ['service'] }, noPhases: '\nA drawing with no phases.' })
    expect([dropped.text, dropped.exit]).toEqual([sentence, EXIT.unavailable])
    expect(EXIT.unavailable).toBe(5)
  })

  it('a refusal of a page ends 4 and, after the verb present, is said in the words that were typed', () => {
    const sentence = 'No presentation is on: "present": true starts one.'
    const refused = sentSaid(answered({ did: [`refused: ${sentence}`] }), asked)
    expect([refused.text, refused.exit]).toEqual([sentence, EXIT.refused])
    expect(EXIT.refused).toBe(4)
    expect(sentSaid(answered({ did: [`refused: ${sentence}`] }), { ...asked, verb: 'present' }).text).toBe('No presentation is on: "npx superglass view <diagram> present" starts one.')
  })

  it('no tab ends 5 and says nothing of what was told back', () => {
    const unseen = sentSaid(answered({ tabs: 0, did: ['refused: The legend has no such row.'], sees: 'The person now sees: 3D.' }), asked)
    expect([unseen.text, unseen.exit]).toEqual([NOBODY, EXIT.unavailable])
    expect(sentSaid(answered({ did: ['done'], sees: 'The person now sees: 3D.' }), asked).text).toBe(`${DONE}\nThe person now sees: 3D.`)
  })

  it('a rule stands first and the text of no phases stands last', () => {
    const sent = answered({ actions: [{ type: 'showOnly', shapes: ['n1', 'n2'] }, { type: 'view', fit: ['n1', 'n2'] }], sees: 'The person now sees: 3D.' })
    const said = sentSaid(sent, { ...asked, verb: 'show-only', rule: { concept: ['service'] }, noPhases: '\nA drawing with no phases.' })
    expect(said.text).toBe(`Showing only the 2 shapes that match the rule: n1, n2.\n${DONE}\nThe person now sees: 3D.\nA drawing with no phases.`)
  })
})

describe('viewActions: the verb of a breakpoint', () => {
  it('turns breakpoint into the one action: a shape as it was typed for set and clear, and none for the other four', () => {
    expect(viewActions('breakpoint', ['set', 'Review', 'agent'])).toEqual([{ type: 'breakpoint', do: 'set', shape: 'Review agent' }])
    expect(viewActions('breakpoint', ['clear', 'n2'])).toEqual([{ type: 'breakpoint', do: 'clear', shape: 'n2' }])
    expect(viewActions('breakpoint', ['clear-all'])).toEqual([{ type: 'breakpoint', do: 'clearAll' }])
    expect(viewActions('breakpoint', ['put-back'])).toEqual([{ type: 'breakpoint', do: 'putBack' }])
    expect(viewActions('breakpoint', ['next'])).toEqual([{ type: 'breakpoint', do: 'next' }])
    expect(viewActions('breakpoint', ['back'])).toEqual([{ type: 'breakpoint', do: 'back' }])
    expect(() => viewActions('breakpoint', ['constructor'])).toThrow(UsageError)
  })
})

describe('superglass view', () => {
  it('plays the data flow and shows a source alone, says what the page says of its flow, and ends a refusal of the page as a refusal', async () => {
    const page = await answeringPage(running.url, 'checkout', { client: 'browser-cliflow1', shows: { appMode: 'basic', flow: { state: 'playing', only: ['Orders'] } } })
    const [sent] = await Promise.all([arch3d(['view', 'checkout', 'flow', 'play', '--only', 'Orders', ...server, '--json']), page.takes()])
    expect(sent.code).toBe(EXIT.ok)
    expect(sent.json()).toMatchObject({ actions: [{ type: 'flow', do: 'play', only: ['Orders'] }], did: ['done'], view: { flow: { state: 'playing', only: ['Orders'] } } })
    const [all] = await Promise.all([arch3d(['view', 'checkout', 'flow', '--all', ...server, '--json']), page.takes()])
    expect(all.json().actions).toEqual([{ type: 'flow', only: [] }])

    const sentence = 'The data flow legend has no row named "Order". Rows: "Orders". Did you mean "Orders"?'
    const [refused] = await Promise.all([arch3d(['view', 'checkout', 'flow', '--only', 'Order', ...server]), page.takes(() => [`refused: ${sentence}`])])
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.out).toBe(sentence)
    const [inJson] = await Promise.all([arch3d(['view', 'checkout', 'flow', '--only', 'Order', ...server, '--json']), page.takes(() => [`refused: ${sentence}`])])
    expect(inJson.code).toBe(EXIT.refused)
    expect(inJson.json().did).toEqual([`refused: ${sentence}`])

    expect((await arch3d(['view', 'checkout', ...server])).out).toContain('\nData flow: playing, showing only the data from "Orders"\n')
    expect((await arch3d(['view', 'checkout', ...server, '--json'])).json().view.flow).toEqual({ state: 'playing', only: ['Orders'] })
    page.close()
  })

  it('refuses the form of the data flow by the option that was typed, and --only or --all beside another verb as a usage error', async () => {
    const many = await arch3d(['view', 'checkout', 'flow', 'play', ...Array.from({ length: 51 }, () => ['--only', 'Orders']).flat(), ...server])
    expect(many.code).toBe(EXIT.refused)
    expect(many.err).toContain('--only names 51 shapes: one action may name 50.')
    expect(many.err).not.toContain('actions[0]')
    const beside = await arch3d(['view', 'checkout', 'select', 'Orders', '--only', 'Orders', ...server])
    expect(beside.code).toBe(EXIT.usage)
    expect(beside.err).toContain('--only and --all go with flow: npx superglass view <diagram> flow play --only <shape>')
    expect((await arch3d(['view', 'checkout', 'show-all', '--all', ...server])).code).toBe(EXIT.usage)
    expect((await arch3d(['view', 'checkout', 'flow', 'fly', ...server])).code).toBe(EXIT.usage)
  })

  it('says nobody is looking when no tab has the diagram open, and exits with 5 when asked to change that view', async () => {
    const seen = await arch3d(['view', 'checkout', ...server])
    expect(seen.code).toBe(EXIT.ok)
    expect(seen.out).toBe(`Nobody has "checkout" open in the app. Open it with: npx superglass open "checkout" --server "${running.url}"`)
    const sent = await arch3d(['view', 'checkout', 'show-only', 'Orders', ...server])
    expect(sent.code).toBe(EXIT.unavailable)
    expect(sent.out).toBe(`Nobody has "checkout" open in the app, so nobody saw it. Open it with: npx superglass open "checkout" --server "${running.url}"`)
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

  it('shows only what a rule matches: show-only with --concept, --kind, --family, --does or --state and no shape', async () => {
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
    expect(both.err).toMatch(/"view show-only" takes shapes or a rule, not both: name the shapes \(ids or labels\), or give --concept, --kind, --family, --does or --state and no shape\./)
    for (const line of [['select', '--family', 'Agents'], ['--does', 'agent'], ['frame', '--kind', 'cylinder'], ['--concept', 'service', '--actions', '[{"type":"showAll"}]']]) {
      const wrong = await arch3d(['view', 'checkout', ...line, ...server])
      expect(wrong.code, line.join(' ')).toBe(EXIT.usage)
      expect(wrong.err, line.join(' ')).toMatch(/(--concept|--kind|--family|--does) goes with show-only and no shape after it: npx superglass view <diagram> show-only --family Agents/)
    }
  })

  it('shows only the shapes of a state: show-only with --state, repeated for any of several states', async () => {
    expect(viewActions('show-only', [], { where: { state: ['planned', 'built'] } })).toEqual([{ type: 'showOnly', where: { state: ['planned', 'built'] } }, { type: 'view', fit: 'all' }])
    await arch3d(['new', 'Stages', ...server])
    const shapes = [
      { op: 'addShape', concept: 'service', label: 'Orders', state: 'planned' },
      { op: 'addShape', concept: 'database', label: 'Orders DB', state: 'planned' },
      { op: 'addShape', concept: 'queue', label: 'Jobs', state: 'built' },
      { op: 'addShape', concept: 'service', label: 'Mail' },
    ]
    expect((await arch3d(['apply', 'stages', '-', ...server], JSON.stringify(shapes))).code).toBe(EXIT.ok)
    const showing = async (...options: string[]): Promise<string> => (await arch3d(['view', 'stages', 'show-only', ...options, ...server])).out.split('\n')[0]
    expect(await showing('--state', 'planned')).toBe('Showing only the 2 shapes that match the rule: n1, n2.')
    expect(await showing('--state', 'PLANNED', '--state', ' built ')).toBe('Showing only the 3 shapes that match the rule: n1, n2, n3.')
    expect(await showing('--state', 'planned', '--concept', 'database')).toBe('Showing only the 1 shape that matches the rule: n2.')
  })

  it('refuses a state that no shape has with the states that are there, and --state after another verb as a usage error', async () => {
    const unknown = await arch3d(['view', 'stages', 'show-only', '--state', 'plannd', ...server])
    expect(unknown.code).toBe(EXIT.refused)
    expect(unknown.err).toMatch(/"where\.state" "plannd" is not the state of a shape in the diagram\. Did you mean "planned"\? States there: "planned", "built"\./)
    const none = await arch3d(['view', 'checkout', 'show-only', '--state', 'planned', ...server])
    expect(none.code).toBe(EXIT.refused)
    expect(none.err).toMatch(/"where\.state" "planned" is not the state of a shape in the diagram\. No shape there has a state\./)
    const wrong = await arch3d(['view', 'stages', 'select', '--state', 'planned', ...server])
    expect(wrong.code).toBe(EXIT.usage)
    expect(wrong.err).toMatch(/--state goes with show-only and no shape after it: npx superglass view <diagram> show-only --family Agents/)
  })

  it('says --state in the help beside the other options of a rule', async () => {
    const help = (await arch3d(['view', '--help'])).out
    expect(help).toContain('\n                             with no shape: the shapes that match --concept, --kind, --family, --does or --state\n')
    expect(help).toContain('\n  --state <word>         with show-only and no shape: the shapes whose state is this word, such as planned\n                         (repeat one of the five for any of its values;')
    expect(help).toMatch(/\n {2}\S+ view checkout show-only --state planned\n/)
  })

  it('says in how many tabs it was done where two tabs have the diagram open', async () => {
    // The row holds both tabs until it closes them: a stream that nothing holds may be collected, and its tab is then counted no more.
    const tabs: Follower[] = []
    for (const client of ['browser-cli0t1', 'browser-cli0t2']) tabs.push(await follow(running.url, 'checkout', client))
    expect((await arch3d(['view', 'checkout', 'show-all', ...server])).out).toBe('Done in the 2 tabs that have "checkout" open.')
    for (const tab of tabs) tab.close()
    await expect.poll(async () => (await arch3d(['view', 'checkout', ...server, '--json'])).json().tabs).toBe(0)
  })

  it('is in the help, with every verb', async () => {
    const help = await arch3d(['view', '--help'])
    expect(help.code).toBe(EXIT.ok)
    for (const verb of ['select', 'show-only', 'show-all', 'focus', 'frame', 'open', 'close', 'say', 'flow', 'breakpoint', 'present']) expect(help.out).toContain(`  ${verb}`)
    expect(help.out).toContain('\n  show <layer>...            bring these layers back on the screen and leave the others hidden;\n                             show-all brings back every layer\n')
    expect(help.out).toContain('[select|show-only|show-all|focus|hide|show|raise|let-down|layers-back|2d|3d|')
    expect(help.out).toMatch(/\n {2}\S+ view checkout show "People and surfaces"\n/)
    expect((await arch3d(['--help'])).out).toMatch(/\n {2}view +see what is on screen in the app/)
  })
})

describe('viewActions and sentSaid: the verb record', () => {
  const refused = (rest: string[]): string => {
    try {
      viewActions('record', rest)
    } catch (error) {
      if (error instanceof UsageError) return error.message
      throw error
    }
    return ''
  }
  const answered = (over: Partial<Parameters<typeof sentSaid>[0]> = {}): Parameters<typeof sentSaid>[0] => ({ id: 'yard', revision: 1, actions: [{ type: 'record', do: 'stop' }], tabs: 1, ...over })
  const asked = { verb: 'record', rule: {}, server: 'http://yard.test', noPhases: '' }
  const STOPPED = 'Stopped: a take of 2.4 s is held.'

  it('turns each of its four words into the action, and says what it takes where the word is none', () => {
    for (const word of ['start', 'stop', 'play', 'discard']) expect(viewActions('record', [word])).toEqual([{ type: 'record', do: word }])
    expect(refused([])).toBe('"view record" takes one of start, stop, play, discard after it, not nothing.')
    expect(refused(['save'])).toBe('"view record" takes one of start, stop, play, discard after it, not "save".')
    expect(refused(['start', 'now'])).toMatch(/^"view record" takes one of start, stop, play, discard after it, not /)
  })

  it('answers with the sentence of the page and the take as data, and the take stands in --json', () => {
    const view = { record: { state: 'held', seconds: 2.4 } } as Parameters<typeof sentSaid>[0]['view']
    const said = sentSaid(answered({ did: [STOPPED], view }), asked)
    expect([said.text, said.exit]).toEqual([`${STOPPED}\nRecord: {"state":"held","seconds":2.4}`, EXIT.ok])
    expect(said.json).toMatchObject({ did: [STOPPED], view: { record: { state: 'held', seconds: 2.4 } } })
  })

  it('ends as a refusal with the sentence of the page, and as not available where nobody has the diagram open', () => {
    const none = 'No take is held, so there is nothing to discard.'
    expect(sentSaid(answered({ did: [`refused: ${none}`] }), asked)).toMatchObject({ text: none, exit: EXIT.refused })
    expect(sentSaid(answered({ tabs: 0 }), asked)).toMatchObject({
      text: 'Nobody has "yard" open in the app, so nothing was done. Record needs a tab that a person has open in the Basic interface. Open it with: npx superglass open "yard"',
      exit: EXIT.unavailable,
    })
  })
})
