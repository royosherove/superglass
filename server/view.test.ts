import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'

/**
 * What an agent needs besides the document operations, end to end over HTTP: steering and reading the VIEW of
 * the tabs that have a diagram open, several callers changing one document at the same time, and a catalogue
 * sized for a diagram's shape theme.
 */

let root: string
let running: RunningServer
let base: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-view-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir })
  base = running.url
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

interface Answer {
  status: number
  body: any
}

async function call(method: string, pathname: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  const response = await fetch(base + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

/** A stream of server-sent events, read one at a time. */
async function listen(pathname: string) {
  const stop = new AbortController()
  const response = await fetch(base + pathname, { signal: stop.signal })
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const next = async (): Promise<{ event: string; data: any }> => {
    for (;;) {
      const end = buffer.indexOf('\n\n')
      if (end >= 0) {
        const block = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const event = /^event: (.*)$/m.exec(block)?.[1]
        const data = /^data: (.*)$/m.exec(block)?.[1]
        if (event && data) return { event, data: JSON.parse(data) }
        continue
      }
      const { done, value } = await reader.read()
      if (done) throw new Error('the event stream ended')
      buffer += decoder.decode(value, { stream: true })
    }
  }
  return { next, close: () => stop.abort() }
}

const FACTORY = [
  { op: 'addLayer', name: 'Agents' },
  { op: 'addShape', concept: 'orchestrator', label: 'Planner', layer: 'Agents' },
  { op: 'addShape', concept: 'ephemeral-agent', label: 'Coder', layer: 'Agents' },
  { op: 'addShape', concept: 'database', label: 'Orders DB' },
  { op: 'connect', from: 'Planner', to: 'Coder' },
  { op: 'createSubDiagram', shape: 'Planner', name: 'Inside planner' },
  { op: 'addShape', concept: 'service', label: 'Router', diagram: 'Inside planner' },
]

describe('the view of a diagram: /api/diagrams/:id/ui', () => {
  it('relays view actions to the tabs that have the diagram open, with shapes and layers by id', async () => {
    await call('POST', '/api/diagrams', { id: 'factory', name: 'Factory', ops: FACTORY })
    // Nobody is looking yet: the actions are accepted, and the answer says nobody saw them.
    const unseen = await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'showOnly', shapes: ['Planner', 'Coder'] }] })
    expect(unseen.status).toBe(200)
    expect(unseen.body).toMatchObject({ id: 'factory', tabs: 0, actions: [{ type: 'showOnly', shapes: ['n1', 'n2'] }] })

    const tab = await listen('/api/diagrams/factory/events?client=browser-abc123')
    const watcher = await listen('/api/diagrams/factory/events')
    expect((await tab.next()).event).toBe('hello')
    expect((await watcher.next()).event).toBe('hello')

    const sent = await call(
      'POST',
      '/api/diagrams/factory/ui',
      {
        actions: [
          { type: 'showOnly', shapes: ['Planner', 'n2'] },
          { type: 'focusLayers', layers: ['Agents'] },
          { type: 'view', mode: '3d', preset: 'iso', fit: ['Coder'] },
          { type: 'select', shapes: ['Orders DB'], connectors: ['e1'] },
          { type: 'toast', message: '  Showing   the agents ', tone: 'success' },
        ],
      },
      { 'X-Superglass-Client': 'mcp' },
    )
    expect(sent.status).toBe(200)
    // A follower that is not a tab of the app gets the event too, but is not counted as someone who saw it.
    expect(sent.body.tabs).toBe(1)
    const event = await tab.next()
    expect(event.event).toBe('ui')
    expect(event.data).toMatchObject({ id: 'factory', by: 'mcp' })
    expect(event.data.actions).toEqual([
      { type: 'showOnly', shapes: ['n1', 'n2'] },
      { type: 'focusLayers', layers: ['l2'] },
      { type: 'view', mode: '3d', preset: 'iso', fit: ['n2'] },
      { type: 'select', shapes: ['n3'], connectors: ['e1'] },
      { type: 'toast', message: 'Showing the agents', tone: 'success' },
    ])
    expect((await watcher.next()).event).toBe('ui')

    // One action alone, and a bare list, are accepted as well.
    expect((await call('POST', '/api/diagrams/factory/ui', { type: 'showAll' })).body.actions).toEqual([{ type: 'showAll' }])
    expect((await call('POST', '/api/diagrams/factory/ui', [{ type: 'showAll' }])).status).toBe(200)
    tab.close()
    watcher.close()
  })

  it('follows the diagram that is open as the list goes: shapes after openDiagram are those inside', async () => {
    const sent = await call('POST', '/api/diagrams/factory/ui', {
      actions: [{ type: 'openDiagram', shape: 'Planner' }, { type: 'showOnly', shapes: ['Router'] }, { type: 'closeDiagram' }, { type: 'select', shapes: ['Coder'] }],
    })
    expect(sent.status).toBe(200)
    expect(sent.body.actions.map((action: { type: string }) => action.type)).toEqual(['openDiagram', 'showOnly', 'closeDiagram', 'select'])
    expect(sent.body.actions[0]).toEqual({ type: 'openDiagram', shape: 'n1' })
    // The inner diagram can be named instead of the shape that opens it, and so can the diagram the ids are in.
    expect((await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'openDiagram', shape: 'Inside planner' }] })).body.actions).toEqual([{ type: 'openDiagram', shape: 'n1' }])
    expect((await call('POST', '/api/diagrams/factory/ui', { diagram: 'g1', actions: [{ type: 'select', shapes: ['Router'] }] })).status).toBe(200)
  })

  it('takes the tab to the diagram that was named when it shows another one, and says so', async () => {
    const tab = await listen('/api/diagrams/factory/events?client=browser-abc123')
    expect((await tab.next()).event).toBe('hello')
    // The tab says it is on the main diagram; the actions are about the inside of the planner.
    await call('PUT', '/api/diagrams/factory/ui', { view: { selection: { shapes: [], connectors: [] }, shown: null, focusLayers: [], activeLayer: null, openDiagram: null, viewMode: '2d' } })
    const inner = await call('POST', '/api/diagrams/factory/ui', { diagram: 'Inside planner', actions: [{ type: 'select', shapes: ['Router'] }] })
    expect(inner.status).toBe(200)
    expect(inner.body).toMatchObject({ tabs: 1, diagram: 'g1', moved: true })
    const relayed = await tab.next()
    expect(relayed.event).toBe('ui')
    expect(relayed.data).toMatchObject({ diagram: 'g1', actions: [{ type: 'select' }] })
    // Now the tab says it is inside; the same request moves nothing, and "root" takes it back out.
    await call('PUT', '/api/diagrams/factory/ui', { view: { selection: { shapes: [], connectors: [] }, shown: null, focusLayers: [], activeLayer: null, openDiagram: 'g1', viewMode: '2d' } })
    expect((await call('POST', '/api/diagrams/factory/ui', { diagram: 'g1', actions: [{ type: 'select', shapes: ['Router'] }] })).body).toMatchObject({ diagram: 'g1', moved: false })
    expect((await tab.next()).data).toMatchObject({ diagram: 'g1' })
    const outer = await call('POST', '/api/diagrams/factory/ui', { diagram: 'root', actions: [{ type: 'select', shapes: ['Coder'] }] })
    expect(outer.body).toMatchObject({ diagram: 'root', moved: true })
    expect((await tab.next()).data).toMatchObject({ diagram: null })
    // Without "diagram" nothing is said about where to go: the ids are those of the diagram the tab has open.
    const plain = await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'select', shapes: ['Router'] }] })
    expect(plain.status).toBe(200)
    expect(plain.body.moved).toBeUndefined()
    expect(Object.hasOwn((await tab.next()).data as object, 'diagram')).toBe(false)
    tab.close()
    // The view that this tab reported is dropped once the server hears it close: the next case reads no open diagram.
    await expect.poll(async () => (await call('GET', '/api/diagrams/factory/ui')).body.view).toBeNull()
  })

  it('refuses a diagram that was named and that no shape opens, by its name and by its id, and tells no tab', async () => {
    // The same drawing without its one way into the diagram inside: stored whole, it keeps that diagram.
    const { document } = (await call('GET', '/api/diagrams/factory')).body
    delete document.nodes.n1.explodesTo
    expect((await call('PUT', '/api/diagrams/no-way-in', { document })).status).toBe(201)
    const tab = await listen('/api/diagrams/no-way-in/events?client=browser-noway1')
    expect((await tab.next()).event).toBe('hello')
    for (const named of ['Inside planner', 'g1']) {
      const refused = await call('POST', '/api/diagrams/no-way-in/ui', { diagram: named, actions: [{ type: 'select', shapes: ['Router'] }] })
      expect(refused.status).toBe(400)
      expect(refused.body.error).toBe(`"diagram" ${JSON.stringify(named)} cannot be shown: no shape opens that sub-diagram.`)
    }
    // The first list that the tab hears of is the next one that is taken.
    const taken = await call('POST', '/api/diagrams/no-way-in/ui', { actions: [{ type: 'select', shapes: ['Coder'] }] })
    expect(taken.status).toBe(200)
    expect((await tab.next()).data.actions).toEqual(taken.body.actions)
    tab.close()
  })

  it('shows only the shapes that a rule matches: the action is sent on with their ids, in the diagram on the stage', async () => {
    const tab = await listen('/api/diagrams/factory/events?client=browser-rule01')
    await tab.next()
    const sent = await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'showOnly', where: { family: 'Agents' } }, { type: 'view', fit: 'all' }] })
    expect(sent.status).toBe(200)
    expect(sent.body.actions).toEqual([{ type: 'showOnly', shapes: ['n1', 'n2'] }, { type: 'view', fit: 'all' }])
    expect((await tab.next()).data.actions).toEqual([{ type: 'showOnly', shapes: ['n1', 'n2'] }, { type: 'view', fit: 'all' }])
    // In the diagram that is named, and in the one that an action before it opened: never a shape of another diagram.
    const inside = await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'showOnly', where: { concept: 'service' } }], diagram: 'Inside planner' })
    expect(inside.body.actions).toHaveLength(1)
    expect(inside.body.actions[0].shapes).toHaveLength(1)
    await tab.next()
    const opened = await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'openDiagram', shape: 'Planner' }, { type: 'showOnly', where: { concept: 'service' } }] })
    expect(opened.body.actions[1]).toEqual(inside.body.actions[0])
    await tab.next()
    tab.close()
    await expect.poll(async () => (await call('GET', '/api/diagrams/factory/ui')).body.view).toBeNull()
  })

  it('refuses a rule that it cannot read or that matches nothing with 400, and sends no page anything', async () => {
    const tab = await listen('/api/diagrams/factory/events?client=browser-rule02')
    await tab.next()
    const refused = async (action: unknown): Promise<string> => {
      const answer = await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'toast', message: 'Never shown' }, action] })
      expect(answer.status, JSON.stringify(action).slice(0, 80)).toBe(400)
      return answer.body.error as string
    }
    expect(await refused({ type: 'showOnly', shapes: ['Planner'], where: { family: 'Agents' } })).toMatch(/actions\[1\] \(showOnly\): give "shapes" or "where", not both/)
    expect(await refused({ type: 'showOnly' })).toMatch(/give "shapes" \(a list of shape ids or labels\) or "where"/)
    expect(await refused({ type: 'showOnly', where: { label: 'Planner' } })).toMatch(/"where\.label" is not a field of this rule\. It takes "concept", "kind", "family", "does" and "state"/)
    expect(await refused({ type: 'showOnly', where: { state: 'planned' } })).toMatch(/"where\.state" "planned" is not the state of a shape in the diagram\. No shape there has a state\./)
    expect(await refused({ type: 'showOnly', where: {} })).toMatch(/"where" is empty/)
    expect(await refused({ type: 'showOnly', where: { family: 'Robots' } })).toMatch(/"where\.family" "Robots" is not one of/)
    expect(await refused({ type: 'showOnly', where: { family: 'Models' } })).toMatch(/the rule matched no shape in the diagram, so the view was left as it is/)
    for (const where of [['Agents'], 'Agents', 7, null]) expect(await refused({ type: 'showOnly', where })).toMatch(/"where" must be a rule such as/)
    expect(await refused(JSON.parse('{ "type": "showOnly", "where": { "__proto__": { "family": "Agents" } } }'))).toMatch(/"where\.__proto__" is not a field of this rule/)
    expect(await refused({ type: 'showOnly', where: { constructor: 'Agents' } })).toMatch(/"where\.constructor" is not a field of this rule/)
    expect(await refused({ type: 'showOnly', where: { family: Array.from({ length: 201 }, () => 'Agents') } })).toMatch(/holds 201 texts/)
    expect(await refused({ type: 'showOnly', where: { concept: 'x'.repeat(201) } })).toMatch(/is too long \(201 characters/)
    expect(await refused({ type: 'showOnly', where: { not: { family: 'Agents' } } })).toMatch(/"where\.not" is not a field of this rule/)
    // The page heard nothing of the eleven lists: the next thing it is sent is the list that was taken.
    await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'showAll' }] })
    expect((await tab.next()).data.actions).toEqual([{ type: 'showAll' }])
    tab.close()
    await expect.poll(async () => (await call('GET', '/api/diagrams/factory/ui')).body.view).toBeNull()
  })

  it('refuses what it cannot read, saying which action and what would do', async () => {
    const refused = async (actions: unknown): Promise<string> => {
      const answer = await call('POST', '/api/diagrams/factory/ui', { actions })
      expect(answer.status).toBe(400)
      return answer.body.error as string
    }
    expect(await refused([{ type: 'showOnly', shapes: ['Plannr'] }])).toMatch(/actions\[0\] \(showOnly\): "shapes\[0\]" "Plannr" is not the id or the label of a shape in the diagram\. Did you mean "Planner"/)
    expect(await refused([{ type: 'showAll' }, { type: 'zoom' }])).toMatch(/actions\[1\] \(zoom\): there is no action called "zoom"\. Actions: select, showOnly/)
    expect(await refused([{ type: 'showOnly', shapes: [] }])).toMatch(/use \{ "type": "showAll" \}/)
    expect(await refused([{ type: 'showOnly', shapes: ['Router'] }])).toMatch(/There is one in sub-diagram g1: open it first/)
    expect(await refused([{ type: 'focusLayers', layers: ['Nowhere'] }])).toMatch(/is not the id or the name of a layer.*"Agents" \(l2\)/)
    expect(await refused([{ type: 'view' }])).toMatch(/give at least one of "mode", "preset", "fit", "layers", "saved", "pose", "zoom", "pan", "orbit", "projection" and "phase"/)
    expect(await refused([{ type: 'view', mode: 'vr' }])).toMatch(/"mode" must be "2d"/)
    expect(await refused([{ type: 'openDiagram', shape: 'Coder' }])).toMatch(/has no sub-diagram to open.*createSubDiagram/)
    expect(await refused([{ type: 'closeDiagram' }])).toMatch(/no inner diagram is open/)
    expect(await refused([{ type: 'toast', message: '' }])).toMatch(/"message" must be a short text/)
    expect(await refused([{ type: 'select', shapes: ['Planner'], extra: 1 }])).toMatch(/unknown field "extra"/)
    expect(await refused([])).toMatch(/Send at least one action/)
    expect((await call('POST', '/api/diagrams/factory/ui', { nothing: true })).status).toBe(400)
    expect((await call('POST', '/api/diagrams/nope/ui', { actions: [{ type: 'showAll' }] })).status).toBe(404)
    expect((await call('DELETE', '/api/diagrams/factory/ui')).status).toBe(405)
  })

  it('keeps what a tab says its person is looking at, for as long as a tab is there', async () => {
    const before = await call('GET', '/api/diagrams/factory/ui')
    expect(before.body).toMatchObject({ id: 'factory', tabs: 0, view: null })
    expect(before.body.text).toMatch(/No tab has this diagram open/)

    const tab = await listen('/api/diagrams/factory/events?client=browser-abc123')
    await tab.next()
    const view = { selection: { shapes: ['n2'], connectors: [] }, shown: ['n1', 'n2'], focusLayers: ['l2'], activeLayer: 'l2', openDiagram: null, viewMode: '3d' }
    expect((await call('PUT', '/api/diagrams/factory/ui', { view }, { 'X-Superglass-Client': 'browser-abc123' })).status).toBe(200)
    const held = await call('GET', '/api/diagrams/factory/ui')
    expect(held.body).toMatchObject({ tabs: 1, view })
    expect(typeof held.body.at).toBe('string')
    expect(held.body.text).toBe(
      ['View: 3D', 'On the stage: the main diagram', 'Selected: shape n2 "Coder"', 'Shown: only 2 shapes: n1 "Planner", n2 "Coder"', 'Layers in focus: "Agents" (l2)', 'Active layer (new shapes go here): "Agents" (l2)'].join('\n'),
    )

    // While the tab has the inner diagram open, ids in actions are those of the inner diagram.
    await call('PUT', '/api/diagrams/factory/ui', { view: { ...view, selection: { shapes: [], connectors: [] }, shown: null, focusLayers: [], openDiagram: 'g1' } })
    expect((await call('GET', '/api/diagrams/factory/ui')).body.text).toMatch(/On the stage: sub-diagram g1 "Inside planner"/)
    const inside = await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'select', shapes: ['Router'] }] })
    expect(inside.status).toBe(200)
    expect((await tab.next()).data.actions).toEqual(inside.body.actions)

    // Anything that is not a view is cleaned rather than kept.
    await call('PUT', '/api/diagrams/factory/ui', { view: { selection: 'everything', shown: 7, viewMode: 'vr' } })
    expect((await call('GET', '/api/diagrams/factory/ui')).body.view).toEqual({
      selection: { shapes: [], connectors: [] },
      shown: null,
      focusLayers: [],
      activeLayer: null,
      openDiagram: null,
      viewMode: '2d',
      // A tab that says nothing about the AI factory interface is in Basic, with nothing playing.
      appMode: 'basic',
      factoryView: 'build',
      scenario: null,
      playing: false,
      time: 0,
      beat: -1,
      run: { status: 'none', headline: '' },
      // And of what is on its stage it says the least: the load, no what-if, no lens, nothing followed, picked or to fix.
      part: 'load',
      whatIf: null,
      lens: 'none',
      presenting: false,
      following: null,
      picked: null,
      toFix: 0,
    })

    // What a tab says of its stage is kept when it is as expected, and cleaned when it is not.
    await call('PUT', '/api/diagrams/factory/ui', { view: { part: 'lead', whatIf: '  A second\n reviewer ', lens: 'memory', presenting: true, following: 'Ticket 3', picked: 'Reviewer took 20 min.', toFix: 2 } })
    expect((await call('GET', '/api/diagrams/factory/ui')).body.view).toMatchObject({ part: 'lead', whatIf: 'A second reviewer', lens: 'memory', presenting: true, following: 'Ticket 3', picked: 'Reviewer took 20 min.', toFix: 2 })
    await call('PUT', '/api/diagrams/factory/ui', { view: { part: 'both', whatIf: 7, lens: 'heat', presenting: 'yes', following: '', picked: {}, toFix: -1 } })
    expect((await call('GET', '/api/diagrams/factory/ui')).body.view).toMatchObject({ part: 'load', whatIf: null, lens: 'none', presenting: false, following: null, picked: null, toFix: 0 })

    // The tab goes away: what it was looking at says nothing any more.
    tab.close()
    await expect.poll(async () => (await call('GET', '/api/diagrams/factory/ui')).body.view).toBeNull()
  })

  it('answers a report that comes while no tab has the diagram open, and keeps nothing of it', async () => {
    const view = { selection: { shapes: ['n2'], connectors: [] }, shown: ['n1', 'n2'], focusLayers: [], activeLayer: null, openDiagram: 'g1', viewMode: '3d' }
    const report = await call('PUT', '/api/diagrams/factory/ui', { view }, { 'X-Superglass-Client': 'browser-abc123' })
    expect(report).toEqual({ status: 200, body: { id: 'factory', ok: true } })
    const after = await call('GET', '/api/diagrams/factory/ui')
    expect(after.body).toMatchObject({ tabs: 0, view: null, at: null })
    expect(after.body.text).toMatch(/^No tab has this diagram open/)
  })

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'])('takes actions for the main diagram after a tab said that it has %s open, which is no diagram of the drawing', async (word) => {
    const tab = await listen('/api/diagrams/factory/events?client=browser-abc123')
    await tab.next()
    const view = { selection: { shapes: [], connectors: [] }, shown: null, focusLayers: [], activeLayer: null, openDiagram: word, viewMode: '2d' }
    expect((await call('PUT', '/api/diagrams/factory/ui', { view }, { 'X-Superglass-Client': 'browser-abc123' })).status).toBe(200)
    const sent = await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'select', shapes: ['Coder'] }] })
    expect(sent.status).toBe(200)
    expect(sent.body.actions).toEqual([{ type: 'select', shapes: ['n2'], connectors: [] }])
    expect((await tab.next()).data.actions).toEqual(sent.body.actions)
    // The word is no shape of the main diagram either.
    const refused = await call('POST', '/api/diagrams/factory/ui', { actions: [{ type: 'select', shapes: [word] }] })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toContain('is not the id or the label of a shape in')
    tab.close()
    await expect.poll(async () => (await call('GET', '/api/diagrams/factory/ui')).body.view).toBeNull()
  })
})

describe('several agents on one document at once', () => {
  it('applies concurrent batches one after another and loses none of them', async () => {
    const ops: unknown[] = [{ op: 'addLayer', name: 'Teams' }]
    for (let i = 0; i < 6; i++) ops.push({ op: 'addShape', concept: 'orchestrator', label: `Team ${i}`, layer: 'Teams' }, { op: 'createSubDiagram', shape: `Team ${i}`, name: `Inside team ${i}` })
    const created = await call('POST', '/api/diagrams', { id: 'parallel', name: 'Parallel', ops })
    expect(created.status).toBe(201)

    // Six sub-agents, each filling its own inner diagram, and a seventh working on the main diagram: all at once,
    // five batches each, none waiting for another.
    const requests: Array<Promise<Answer>> = []
    for (let round = 0; round < 5; round++) {
      for (let i = 0; i < 6; i++) {
        requests.push(
          call('POST', '/api/diagrams/parallel/ops', {
            ops: [
              { op: 'addShape', concept: 'ephemeral-agent', label: `Worker ${i}.${round}`, diagram: `Inside team ${i}` },
              { op: 'addShape', concept: 'work-queue', label: `Queue ${i}.${round}`, diagram: `Inside team ${i}` },
              { op: 'connect', from: `Worker ${i}.${round}`, to: `Queue ${i}.${round}`, diagram: `Inside team ${i}` },
            ],
          }, { 'X-Superglass-Client': `agent-${i}` }),
        )
      }
      requests.push(call('POST', '/api/diagrams/parallel/ops', { ops: [{ op: 'addShape', concept: 'database', label: `Store ${round}` }] }, { 'X-Superglass-Client': 'agent-main' }))
    }
    const answers = await Promise.all(requests)
    expect(answers.map((answer) => answer.status)).toEqual(answers.map(() => 200))
    // Every batch got a revision of its own, in some order: 1 for the creation, then 35 changes.
    expect(answers.map((answer) => answer.body.revision as number).sort((a, b) => a - b)).toEqual(Array.from({ length: 35 }, (_, i) => i + 2))
    // Every id handed out is used once in the whole document.
    const ids = answers.flatMap((answer) => (answer.body.results as Array<{ id: string }>).map((result) => result.id))
    expect(new Set(ids).size).toBe(ids.length)

    const { document } = (await call('GET', '/api/diagrams/parallel')).body
    expect(Object.keys(document.nodes)).toHaveLength(6 + 5)
    const subs = Object.values(document.diagrams) as Array<{ name: string; nodes: Record<string, { label: string }>; edges: Record<string, unknown> }>
    expect(subs).toHaveLength(6)
    for (const sub of subs) {
      const team = sub.name.slice('Inside team '.length)
      expect(Object.values(sub.nodes).map((node) => node.label).sort()).toEqual([0, 1, 2, 3, 4].flatMap((round) => [`Queue ${team}.${round}`, `Worker ${team}.${round}`]).sort())
      expect(Object.keys(sub.edges)).toHaveLength(5)
    }
  })

  it('a change by rule and a change by hand at the same time both land', async () => {
    const [rule, hand] = await Promise.all([
      call('POST', '/api/diagrams/parallel/ops', { ops: [{ op: 'updateWhere', shapes: { concept: 'ephemeral-agent' }, set: { style: { fill: 'teal' } }, everywhere: true }] }),
      call('POST', '/api/diagrams/parallel/ops', { ops: [{ op: 'updateShape', shape: 'Store 0', label: 'Ledger' }] }),
    ])
    expect(rule.status).toBe(200)
    expect(rule.body.results[0].matched).toBe(30)
    expect(hand.status).toBe(200)
    const { document } = (await call('GET', '/api/diagrams/parallel')).body
    expect(Object.values(document.nodes as Record<string, { label: string }>).some((node) => node.label === 'Ledger')).toBe(true)
    const workers = Object.values(document.diagrams as Record<string, { nodes: Record<string, { concept?: string; style: { fill: string } }> }>).flatMap((sub) => Object.values(sub.nodes).filter((node) => node.concept === 'ephemeral-agent'))
    expect(workers).toHaveLength(30)
    expect(new Set(workers.map((node) => node.style.fill)).size).toBe(1)
  })

  it('"If-Match" is how one caller refuses to write over another, and it says so', async () => {
    const { revision } = (await call('GET', '/api/diagrams/parallel')).body
    const [first, second] = await Promise.all([
      call('POST', '/api/diagrams/parallel/ops', { ops: [{ op: 'addShape', label: 'One' }] }, { 'If-Match': `"${revision}"` }),
      call('POST', '/api/diagrams/parallel/ops', { ops: [{ op: 'addShape', label: 'Two' }] }, { 'If-Match': `"${revision}"` }),
    ])
    expect([first.status, second.status].sort()).toEqual([200, 409])
  })
})

describe('GET /api/catalogue for a shape theme', () => {
  it('sizes the concepts as a theme, or as the theme of a diagram, draws them', async () => {
    const usual = (await call('GET', '/api/catalogue')).body
    expect(usual.theme).toBe('tiles')
    expect(usual.themes.map((theme: { id: string }) => theme.id)).toEqual(expect.arrayContaining(['tiles', 'classic']))
    const classic = (await call('GET', '/api/catalogue?theme=classic')).body
    expect(classic.theme).toBe('classic')
    const pick = (data: { concepts: Array<{ id: string; picture: boolean; size: unknown }> }) => data.concepts.find((concept) => concept.id === 'orchestrator')!
    expect(pick(usual).picture).toBe(true)
    expect(pick(classic).picture).toBe(false)
    expect(pick(classic).size).not.toEqual(pick(usual).size)

    await call('POST', '/api/diagrams/factory/ops', { ops: [{ op: 'setSettings', shapeTheme: 'classic' }] })
    expect((await call('GET', '/api/catalogue?diagram=factory')).body.theme).toBe('classic')
    const outline = await (await fetch(`${base}/api/diagrams/factory/outline`)).text()
    expect(outline).toMatch(/^Settings: shape theme classic, /m)
    expect((await call('GET', '/api/catalogue?diagram=nope')).status).toBe(404)
  })
})
