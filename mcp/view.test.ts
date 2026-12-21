import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { answeringPage } from '../server/testing/answeringPage'
import { Backend } from './backend'
import { DID, HELD_FOR_TALK_SAID, HELD_PRESENTING, SHOW_ONLY_FIELDS } from '../src/api/view'
import { createMcpServer } from './server'

/**
 * The tools an agent steers and reads the VIEW with, and the tool that changes things by rule: driven by the
 * SDK's client against a real Superglass server, with a stand-in for a tab of the app following the diagram.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client
let base: string

async function call(name: string, args: Record<string, unknown> = {}): Promise<{ isError?: boolean; text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** What a tab of the app does: follows the diagram's event stream as `browser-…`. */
async function tab(id: string) {
  const stop = new AbortController()
  const response = await fetch(`${base}/api/diagrams/${id}/events?client=browser-test01`, { signal: stop.signal })
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const next = async (wanted: string): Promise<any> => {
    for (;;) {
      const end = buffer.indexOf('\n\n')
      if (end >= 0) {
        const block = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const event = /^event: (.*)$/m.exec(block)?.[1]
        const data = /^data: (.*)$/m.exec(block)?.[1]
        if (event === wanted && data) return JSON.parse(data)
        continue
      }
      const { done, value } = await reader.read()
      if (done) throw new Error('the event stream ended')
      buffer += decoder.decode(value, { stream: true })
    }
  }
  await next('hello')
  return { next, close: () => stop.abort() }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-view-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  base = (await backend.connect()).client.url
  await call('create_diagram', {
    name: 'Factory',
    layers: ['Agents', 'Data'],
    ops: [
      { op: 'addShape', concept: 'orchestrator', label: 'Planner', layer: 'Agents' },
      { op: 'addShape', concept: 'ephemeral-agent', label: 'Coder', layer: 'Agents' },
      { op: 'addShape', concept: 'ephemeral-agent', label: 'Tester', layer: 'Agents' },
      { op: 'addShape', concept: 'database', label: 'Orders DB' },
      { op: 'addShape', concept: 'queue', label: 'Jobs' },
      { op: 'connect', from: 'Planner', to: 'Coder' },
      { op: 'connect', from: 'Coder', to: 'Jobs' },
      { op: 'createSubDiagram', shape: 'Planner', name: 'Inside planner' },
    ],
  })
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the view tools', () => {
  it('say so when nobody has the diagram open', async () => {
    expect((await call('get_view', { id: 'factory' })).text).toMatch(/^Nobody has "factory" open in the app right now.*\/\?doc=factory$/)
    const shown = await call('show_only', { id: 'factory', shapes: ['Planner', 'Coder'] })
    expect(shown.isError).toBeFalsy()
    expect(shown.text).toMatch(/^Showing only 2 shapes; show_all brings the rest back\.\nNobody has this diagram open in the app, so nobody saw that\./)
  })

  it('each sends the tab the actions it stands for, with shapes and layers by id', async () => {
    const page = await tab('factory')
    const sent = async (name: string, args: Record<string, unknown>): Promise<unknown[]> => {
      const answer = await call(name, { id: 'factory', ...args })
      expect(answer.isError, `${name}: ${answer.text}`).toBeFalsy()
      expect(answer.text, name).toContain('Done in the tab that has the diagram open.')
      return (await page.next('ui')).actions
    }
    expect(await sent('show_only', { shapes: ['Planner', 'Coder'] })).toEqual([{ type: 'showOnly', shapes: ['n1', 'n2'] }, { type: 'view', fit: ['n1', 'n2'] }])
    expect(await sent('show_only', { shapes: ['Jobs'], frame: false })).toEqual([{ type: 'showOnly', shapes: ['n5'] }])
    expect(await sent('show_all', { layers: true, frame: true })).toEqual([{ type: 'showAll' }, { type: 'focusLayers', layers: [] }, { type: 'view', fit: 'all' }])
    expect(await sent('select', { shapes: ['Orders DB'], connectors: ['e1'], frame: true })).toEqual([{ type: 'select', shapes: ['n4'], connectors: ['e1'] }, { type: 'view', fit: 'selection' }])
    expect(await sent('select', {})).toEqual([{ type: 'select', shapes: [], connectors: [] }])
    expect(await sent('focus_layers', { layers: ['Data'] })).toEqual([{ type: 'focusLayers', layers: ['l1'] }])
    expect(await sent('set_view', { mode: '3d', viewpoint: 'top', frame: ['Coder', 'Tester'] })).toEqual([{ type: 'view', mode: '3d', preset: 'top', fit: ['n2', 'n3'] }])
    expect(await sent('set_view', { frame: 'all' })).toEqual([{ type: 'view', fit: 'all' }])
    expect(await sent('open_inner_diagram', { shape: 'Planner' })).toEqual([{ type: 'openDiagram', shape: 'n1' }])
    expect(await sent('say', { message: 'Showing the agents', tone: 'success' })).toEqual([{ type: 'toast', message: 'Showing the agents', tone: 'success' }])
    page.close()
  })

  it('show_only takes a rule in the place of a list: one call shows the agents and says which shapes matched', async () => {
    const page = await tab('factory')
    const agents = await call('show_only', { id: 'factory', where: { family: 'Agents' } })
    expect(agents.isError, agents.text).toBeFalsy()
    expect(agents.text).toMatch(/^Showing only the 3 shapes that match the rule: n1, n2, n3; show_all brings the rest back\.\nDone in the tab that has the diagram open\./)
    expect((await page.next('ui')).actions).toEqual([{ type: 'showOnly', shapes: ['n1', 'n2', 'n3'] }, { type: 'view', fit: 'all' }])
    const one = await call('show_only', { id: 'factory', where: { concept: ['queue', 'Queue'], does: ['code', 'system'] }, frame: false })
    expect(one.text).toMatch(/^Showing only the 1 shape that matches the rule: n5; show_all brings the rest back\./)
    expect((await page.next('ui')).actions).toEqual([{ type: 'showOnly', shapes: ['n5'] }])
    page.close()
  })

  it('show_only answers a rule that the server refuses as an error, in the sentence of the server', async () => {
    const error = async (args: Record<string, unknown>): Promise<string> => {
      const answer = await call('show_only', { id: 'factory', ...args })
      expect(answer.isError, answer.text).toBe(true)
      return answer.text
    }
    expect(await error({ where: { family: 'Models' } })).toMatch(/the rule matched no shape in the diagram, so the view was left as it is/)
    expect(await error({ where: { layer: 'Agents' } })).toMatch(/"where\.layer" is not a field of this rule\. It takes "concept", "kind", "family", "does" and "state"; name any other shape in "shapes"/)
    expect(await error({ where: { state: 'planned' } })).toMatch(/"where\.state" "planned" is not the state of a shape in the diagram\. No shape there has a state\./)
    expect(await error({ shapes: ['Planner'], where: { family: 'Agents' } })).toMatch(/give "shapes" or "where", not both/)
    expect(await error({})).toMatch(/give "shapes" \(a list of shape ids or labels\) or "where"/)
    expect(await error({ where: { family: 'Robots' } })).toMatch(/"where\.family" "Robots" is not one of/)
  })

  it('describes the fields of a rule in one text for show_only and update_where', async () => {
    const { tools } = await client.listTools()
    const fieldsOf = (name: string, field: string): Record<string, { description?: string }> => {
      const schema = tools.find((tool) => tool.name === name)?.inputSchema.properties?.[field] as { properties: Record<string, { description?: string }> }
      return schema.properties
    }
    const where = fieldsOf('show_only', 'where')
    expect(Object.keys(where)).toEqual([...SHOW_ONLY_FIELDS])
    for (const field of SHOW_ONLY_FIELDS) {
      expect(where[field].description, field).toBeTruthy()
      expect(where[field].description, field).toBe(fieldsOf('update_where', 'shapes')[field].description)
    }
    expect(tools.find((tool) => tool.name === 'show_only')?.inputSchema.required).toEqual(['id'])
  })

  it('get_view says what the tab reported, in words with labels', async () => {
    const page = await tab('factory')
    await fetch(`${base}/api/diagrams/factory/ui`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ view: { selection: { shapes: ['n2', 'n3'], connectors: [] }, shown: null, focusLayers: [], activeLayer: 'l2', openDiagram: null, viewMode: '2d' } }),
    })
    const view = await call('get_view', { id: 'factory' })
    expect(view.text).toMatch(/^View: 2D \(flat, from above\)\nOn the stage: the main diagram\nSelected: 2 shapes: n2 "Coder", n3 "Tester"\nShown: everything\n/)
    expect(view.text).toMatch(/\(one tab has "factory" open; revision \d+\)$/)
    // The playhead of a run is said with its seconds: this text is all the tool answers, and they are what
    // run_scenario takes as "at" to say what waits where the person is (ai-factory-toc.md, T8.4, third row).
    const watching = { selection: { shapes: [], connectors: [] }, shown: null, focusLayers: [], activeLayer: null, openDiagram: null, viewMode: '2d', appMode: 'factory', factoryView: 'bottleneck', scenario: null, playing: false, time: 431_100, beat: 0, run: { status: 'ready', headline: '108 of 704 done' } }
    await fetch(`${base}/api/diagrams/factory/ui`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ view: watching }) })
    expect((await call('get_view', { id: 'factory' })).text).toMatch(/^Playback: paused at .*5 days in \(431,100 s\)$/m)
    page.close()
  })

  it('say that the tab was taken to another diagram when "diagram" is not the one it shows', async () => {
    await call('apply_ops', { id: 'factory', ops: [{ op: 'addShape', concept: 'service', label: 'Router', diagram: 'Inside planner' }] })
    const page = await tab('factory')
    const report = (openDiagram: string | null): Promise<Response> =>
      fetch(`${base}/api/diagrams/factory/ui`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ view: { selection: { shapes: [], connectors: [] }, shown: null, focusLayers: [], activeLayer: null, openDiagram, viewMode: '2d' } }),
      })
    await report(null)
    const inside = await call('select', { id: 'factory', shapes: ['Router'], diagram: 'g1' })
    expect(inside.text).toBe('Selected 1 thing.\nDone in the tab that has the diagram open. The tab was showing another diagram, so it was taken to sub-diagram g1 first, and it is still there.')
    expect(await page.next('ui')).toMatchObject({ diagram: 'g1', actions: [{ type: 'select' }] })
    // The tab is inside now: the same call moves nothing and says nothing of it; "root" takes it back out.
    await report('g1')
    expect((await call('show_only', { id: 'factory', shapes: ['Router'], diagram: 'g1' })).text).not.toMatch(/taken to/)
    expect((await page.next('ui')).diagram).toBe('g1')
    expect((await call('select', { id: 'factory', shapes: ['Coder'], diagram: 'root' })).text).toMatch(/so it was taken to the main diagram first/)
    expect((await page.next('ui')).diagram).toBeNull()
    // The tab says where it is before it goes, as a page does once it is taken back out: an action that names
    // no diagram is read in the diagram that a tab last said, until the server hears that the tab has closed.
    await report(null)
    page.close()
  })

  it('refuse a shape that is not there, in words a model can act on', async () => {
    const refused = await call('show_only', { id: 'factory', shapes: ['Plannr'], diagram: 'root' })
    expect(refused.isError).toBe(true)
    expect(refused.text).toMatch(/"shapes\[0\]" "Plannr" is not the id or the label of a shape in the diagram\. Did you mean "Planner"/)
    expect((await call('open_inner_diagram', { id: 'factory', shape: 'Coder' })).text).toMatch(/has no sub-diagram to open/)
    expect((await call('focus_layers', { id: 'factory', layers: ['Nowhere'] })).text).toMatch(/is not the id or the name of a layer/)
  })
})

describe('update_where', () => {
  it('changes everything that matches a rule and says how many did', async () => {
    const agents = await call('update_where', { id: 'factory', shapes: { concept: 'ephemeral-agent' }, set: { style: { fill: 'teal' } } })
    expect(agents.text).toMatch(/^1\. changed 2 that matched the rule: n2, n3\n"factory" is now at revision \d+/)
    const lines = await call('update_where', { id: 'factory', connectors: { to: { concept: 'queue' } }, set: { style: { dash: 'dashed' } } })
    expect(lines.text).toMatch(/^1\. changed 1 that matched the rule: e2/)
    expect((await call('get_diagram', { id: 'factory' })).text).toMatch(/-> n5 "Jobs" on "Data" \(e2, dashed\)/)
  })

  it('tries a rule without changing anything, and says when nothing matches', async () => {
    const before = (await call('get_diagram', { id: 'factory' })).text
    const tried = await call('update_where', { id: 'factory', shapes: { family: 'Agents' }, set: { concept: 'always-on-agent' }, dryRun: true })
    // A dry run says that it is one, before and after what would have happened.
    expect(tried.text).toMatch(/^Dry run: nothing was changed\. This is what would happen:\n1\. changed 3 that matched the rule/)
    expect(tried.text).toMatch(/"factory" is still at revision \d+\. Afterwards it would have: /)
    expect(tried.text).not.toMatch(/is now at revision/)
    expect((await call('get_diagram', { id: 'factory' })).text).toBe(before)
    const none = await call('update_where', { id: 'factory', shapes: { concept: 'cache' }, set: { locked: true } })
    expect(none.text).toMatch(/^1\. the rule matched nothing/)
    expect(none.text).toMatch(/Warnings:\n- ops\[0\] \(updateWhere\): the rule matched nothing in the diagram/)
    const refused = await call('update_where', { id: 'factory', shapes: { concept: 'databse' }, set: { locked: true } })
    expect(refused.isError).toBe(true)
    expect(refused.text).toMatch(/Did you mean "database"/)
  })

  it('says a dry run of a rule that the shapes meet already as a dry run', async () => {
    const dashed = { id: 'factory', connectors: { to: { concept: 'queue' } }, set: { style: { dash: 'dashed' } } }
    const made = await call('update_where', dashed)
    const revision = /is now at revision (\d+)/.exec(made.text)?.[1]
    const tried = await call('update_where', { ...dashed, dryRun: true })
    expect(tried.text).toMatch(/^Dry run: nothing was changed\. This is what would happen:\n1\. changed 1 that matched the rule: e2\n/)
    expect(tried.text).toContain(`"factory" is still at revision ${revision}. Afterwards it would have: `)
    expect(tried.text).not.toMatch(/is now at revision/)
    // The same rule without the word is answered as a change that left the revision where it was.
    expect((await call('update_where', dashed)).text).toContain(`"factory" is now at revision ${revision}: `)
  })
})

describe('shape themes for a model', () => {
  it('get_catalogue names the theme and sizes concepts for a diagram\'s own; get_diagram names it too', async () => {
    const usual = await call('get_catalogue')
    expect(usual.text).toMatch(/Shape theme: tiles \(the one new diagrams start with\)/)
    expect(usual.text).toMatch(/Themes \(change with the operation \{ "op": "setSettings", "shapeTheme": … \}.*classic \(Classic shapes\)/)
    const tiles = (await call('get_catalogue', { search: 'orchestrator', id: 'factory' })).text
    expect(tiles).toMatch(/- orchestrator \(picture, /)
    await call('apply_ops', { id: 'factory', ops: [{ op: 'setSettings', shapeTheme: 'classic' }] })
    expect((await call('get_catalogue', { search: 'orchestrator', id: 'Factory' })).text).not.toMatch(/- orchestrator \(picture, /)
    expect((await call('get_diagram', { id: 'factory' })).text).toMatch(/^Settings: shape theme classic, /m)
  })
})

describe('open_inner_diagram with "tab": the diagram inside a shape in a tab of its own', () => {
  const IN_TAB = [{ type: 'openDiagram', shape: 'n1', tab: true }]

  it('sends the one action with the word, and answers with what was asked and what the page said became of it', async () => {
    const page = await answeringPage(base, 'factory', { client: 'browser-tabtool01' })
    const asking = call('open_inner_diagram', { id: 'factory', shape: 'Planner', tab: true })
    const taken = await page.takes(() => ['done; the tab of the diagram inside is there already.'])
    const answer = await asking
    expect(taken.actions).toEqual(IN_TAB)
    expect(answer.isError, answer.text).toBeFalsy()
    expect(answer.text.split('\n').slice(0, 3)).toEqual([
      'Asked for the diagram inside Planner in a tab of its own.',
      'Done in the tab that has the diagram open.',
      'What became of it: done; the tab of the diagram inside is there already.',
    ])
    page.close()
  })

  it('says why the page gave no tab: the sentence of the page is the error', async () => {
    const page = await answeringPage(base, 'factory', { client: 'browser-tabtool02' })
    const asking = call('open_inner_diagram', { id: 'factory', shape: 'Planner', tab: true })
    await page.takes(() => ['refused: A practice drawing has no tabs.'])
    const answer = await asking
    expect([answer.isError, answer.text.includes('A practice drawing has no tabs.'), answer.text.includes('Asked for')]).toEqual([true, true, false])
    page.close()
  })

  it.each([false, 'true', 1, null])('leaves a value that is not true (%j) to the server, which refuses it by its one sentence', async (tab) => {
    const answer = await call('open_inner_diagram', { id: 'factory', shape: 'Planner', tab })
    expect(answer.isError).toBe(true)
    expect(answer.text).toContain('"tab" must be true (the diagram inside also gets a tab of its own on the strip of open diagrams, on one page) or left out, not ')
  })
})

describe('set_view with "drawing": another diagram of the workspace', () => {
  const ALONE = '"drawing" goes alone: it brings another diagram of the workspace to the stage, and every other argument is about the diagram that is there. Send them in a call of their own.'

  it('sends the one action that names the diagram, and answers with what the page did, in its words', async () => {
    await call('create_diagram', { name: 'Checkout', ops: [{ op: 'addShape', concept: 'service', label: 'Till' }] })
    const page = await answeringPage(base, 'factory', { client: 'browser-open01' })
    const asking = call('set_view', { id: 'factory', drawing: 'checkout' })
    const taken = await page.takes(() => ['done; the tab of that diagram came to the front.'])
    const answer = await asking
    expect(taken.actions).toEqual([{ type: 'openDrawing', drawing: 'checkout' }])
    expect(answer.isError, answer.text).toBeFalsy()
    expect(answer.text.split('\n').slice(0, 4)).toEqual([
      'Asked for the diagram checkout.',
      'Done in the tab that has the diagram open.',
      'What became of it: done; the tab of that diagram came to the front.',
      expect.stringMatching(/^The page now shows the diagram checkout\. /),
    ])
    page.close()
  })

  it('says where the page stayed and why: the sentence of the page is the error', async () => {
    const page = await answeringPage(base, 'factory', { client: 'browser-open02' })
    const asking = call('set_view', { id: 'factory', drawing: 'checkout' })
    await page.takes(() => ['refused: Up to 8 diagrams are open: close one first.'])
    const answer = await asking
    expect([answer.isError, answer.text.includes('Up to 8 diagrams are open: close one first.'), answer.text.includes('Asked for')]).toEqual([true, true, false])
    page.close()
  })

  it.each([
    ['factory', 'nothing to do; that diagram is on the stage already.', 'What became of it: nothing to do; that diagram is on the stage already.', 'browser-open04'],
    ['checkout', 'held back', 'What became of it: held back.', 'browser-open05'],
  ])('does not say that it was done where the page said of %j "%s": what was asked, then what became of it', async (drawing, word, became, client) => {
    const page = await answeringPage(base, 'factory', { client })
    const asking = call('set_view', { id: 'factory', drawing })
    await page.takes(() => [word])
    const answer = await asking
    expect(answer.isError, answer.text).toBeFalsy()
    expect(answer.text.split('\n').slice(0, 3)).toEqual([`Asked for the diagram ${drawing}.`, became, expect.stringMatching(/^The person now sees: /)])
    expect(answer.text).not.toContain('Done in the')
    page.close()
  })

  it.each([
    [HELD_PRESENTING, HELD_FOR_TALK_SAID, 'browser-open06'],
    [`${DID.busy}. The person was dragging a shape.`, 'The person was dragging a shape.', 'browser-open07'],
  ])('answers with the sentence of the page alone where the page said "%s"', async (word, sentence, client) => {
    const page = await answeringPage(base, 'factory', { client })
    const asking = call('set_view', { id: 'factory', drawing: 'checkout' })
    await page.takes(() => [word])
    expect((await asking).text).toBe(sentence)
    page.close()
  })

  it.each([{ mode: '3d' }, { viewpoint: 'top' }, { frame: 'all' }, { layers: ['Data'] }, { keepZoom: true }, { saved: 'Overview' }, { zoom: 'in' }, { pan: 'left' }, { flow: 'play' }, { flowOnly: [] }, { diagram: 'root' }])(
    'is refused by the tool with %j beside it, in one sentence, and no page is told',
    async (other) => {
      const page = await tab('factory')
      const answer = await call('set_view', { id: 'factory', drawing: 'checkout', ...other })
      expect([answer.isError, answer.text]).toEqual([true, ALONE])
      await call('say', { id: 'factory', message: 'next' })
      expect((await page.next('ui')).actions).toEqual([{ type: 'toast', message: 'next' }])
      page.close()
    },
  )

  it('passes on what the server says of an id that the workspace does not have, and of no page that has said its view', async () => {
    const page = await answeringPage(base, 'factory', { client: 'browser-open03' })
    const gone = await call('set_view', { id: 'factory', drawing: 'gone' })
    expect([gone.isError, gone.text]).toEqual([true, 'actions[0] (openDrawing): There is no diagram called "gone" in the workspace. list_diagrams and GET /api/diagrams name the diagrams that it has.'])
    page.close()
    const nobody = await call('set_view', { id: 'checkout', drawing: 'factory' })
    expect([nobody.isError, nobody.text.startsWith('No page has said what it shows of this diagram, or that page has closed.')]).toEqual([true, true])
  })

  it('passes on what the server says of a diagram whose file cannot be read: the sentence of the workspace under the head of the action, as an error', async () => {
    await writeFile(path.join(dir, 'torn.superglass.json'), 'no diagram')
    const asIs = ((await (await fetch(`${base}/api/diagrams/torn`)).json()) as { error: string }).error
    const page = await answeringPage(base, 'factory', { client: 'browser-open08' })
    const torn = await call('set_view', { id: 'factory', drawing: 'torn' })
    expect([torn.isError, torn.text]).toEqual([true, `actions[0] (openDrawing): ${asIs}`])
    expect(asIs).toContain('torn.superglass.json')
    page.close()
  })
})
