import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'

/**
 * The AI factory side of the server (docs/design/ai-factory-core.md, 7.3), over HTTP as a client would use it:
 * how a diagram will run, its scenarios, a run worked out on the server, and the two view actions.
 */

let root: string
let running: RunningServer
let base: string

const OPS = async (): Promise<unknown[]> => JSON.parse(await readFile(new URL('../skills/superglass/examples/ticket-line.ops.json', import.meta.url), 'utf8')) as unknown[]
const STORY = async (): Promise<Record<string, unknown>> => JSON.parse(await readFile(new URL('../skills/superglass/examples/ticket-line.scenario.json', import.meta.url), 'utf8')) as Record<string, unknown>

interface Answer {
  status: number
  headers: Headers
  body: any
}

async function call(method: string, pathname: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  const response = await fetch(base + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const type = response.headers.get('content-type') ?? ''
  return { status: response.status, headers: response.headers, body: type.includes('json') ? await response.json() : await response.text() }
}

/** The events of a diagram as a tab of the app hears them, one at a time. */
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
      const { value, done } = await reader.read()
      if (done) throw new Error('the event stream ended')
      buffer += decoder.decode(value, { stream: true })
    }
  }
  return { next, close: () => stop.abort() }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-factory-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir })
  base = running.url
  const made = await call('POST', '/api/diagrams', { name: 'Ticket line', ops: await OPS() })
  expect(made.status).toBe(201)
  const set = await call('POST', '/api/diagrams/ticket-line/ops', { ops: [{ ...(await STORY()), op: 'setScenario', scenario: 'Ticket to merged pull request' }] })
  expect(set.status).toBe(200)
  expect(set.body.results).toEqual([{ op: 'setScenario', id: 's1', created: true }])
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('GET /api/diagrams/:id/factory', () => {
  it('says how the diagram will run, as JSON and as text', async () => {
    const got = await call('GET', '/api/diagrams/ticket-line/factory')
    expect(got.status).toBe(200)
    expect(got.headers.get('etag')).toBe(`"${got.body.revision}"`)
    expect(got.body.id).toBe('ticket-line')
    expect(got.body.shapes.map((shape: { id: string; role: string }) => [shape.id, shape.role])).toEqual([['n1', 'source'], ['n2', 'work'], ['n3', 'work'], ['n4', 'work'], ['n5', 'work']])
    expect(got.body.shapes[1]).toMatchObject({ label: 'Coding agent', by: 'agent', workers: 2, takes: 600, laps: 3, tokens: 60_000, set: ['workers', 'laps'] })
    expect(got.body.connectors).toHaveLength(6)
    expect(got.body.connectors[2]).toMatchObject({ id: 'e3', role: 'flow', is: 'hand-off', on: 'passed' })
    expect(got.body.kinds).toHaveLength(20)
    expect(got.body.office).toEqual({ from: 9, to: 17, weekends: false })
    // What is left to fix is advice's list, as the dock says it, each finding with its fixes by name; the text has it numbered.
    expect(got.body.problems).toHaveLength(1)
    expect(got.body.problems[0]).toMatchObject({ level: 'warning', group: 'Worth fixing', code: 'badEndsHere' })
    expect(got.body.problems[0].fixes.length).toBeGreaterThan(0)
    expect(got.body.text).toContain('To fix (1 worth fixing):')
    expect(got.body.text).toContain(got.body.problems[0].say)
    for (const fix of got.body.problems[0].fixes) expect(got.body.text).toContain(`"${fix}"`)
    expect(got.body.text).toContain('e4 "red": n3 "CI" -> n2 "Coding agent": hand-off, on failed')
  })

  it('answers 404 for a diagram that is not there and 405 for another method', async () => {
    expect((await call('GET', '/api/diagrams/nope/factory')).status).toBe(404)
    const posted = await call('POST', '/api/diagrams/ticket-line/factory', {})
    expect(posted.status).toBe(405)
    expect(posted.headers.get('allow')).toBe('GET')
  })
})

describe('GET /api/diagrams/:id/scenarios', () => {
  it('lists the scenarios, the built-in ones marked', async () => {
    const got = await call('GET', '/api/diagrams/ticket-line/scenarios')
    expect(got.status).toBe(200)
    expect(got.body.scenarios.map((scenario: { id: string; builtIn: boolean }) => [scenario.id, scenario.builtIn])).toEqual([['s1', false], ['builtin:day', true]])
    expect(got.body.scenarios[0]).toMatchObject({ name: 'Ticket to merged pull request', load: 'one', problems: [] })
    expect(got.body.scenarios[0].steps).toHaveLength(6)
    expect(got.body.text).toContain('    3. n3 "CI" -> n2 "Coding agent" (e4): CI is red: the change goes back to the agent.')
    expect(got.body.text).toContain('Scenario "A working day" (builtin:day, built in): ')
  })
})

describe('POST /api/diagrams/:id/runs', () => {
  it('works the first scenario out on the server and answers with the scorecard', async () => {
    const before = (await call('GET', '/api/diagrams/ticket-line')).body.revision
    const ran = await call('POST', '/api/diagrams/ticket-line/runs', {})
    expect(ran.status).toBe(200)
    expect(ran.body).toMatchObject({ id: 'ticket-line', revision: before, scenario: { id: 's1', name: 'Ticket to merged pull request', builtIn: false }, seed: 1, asDrawn: false, stopped: 'finished', part: 'lead', whatIf: null, headline: 'Done in 1.2 h, $1.80' })
    expect(ran.body.totals).toMatchObject({ started: 1, done: 1, cost: 1.8, tokens: 120_000 })
    expect(ran.body.checks).toEqual([{ say: 'Merged within two hours', value: ran.body.totals.leadTime.typical, passed: true }])
    // The text begins with the headline the strip shows and ends by saying that it is simulated.
    expect(ran.body.text.split('\n')[0]).toBe(ran.body.headline)
    expect(ran.body.text.trimEnd().split('\n').at(-1)).toMatch(/^Simulated in Superglass, run 1\./)
    expect(ran.body.kept).toBeUndefined()
    // No body at all is the same request, and the same run.
    const again = await call('POST', '/api/diagrams/ticket-line/runs')
    expect(again.body.totals).toEqual(ran.body.totals)
    // Nothing was changed.
    expect((await call('GET', '/api/diagrams/ticket-line')).body.revision).toBe(before)
  })

  it('takes a scenario by name, a seed, as drawn, a comparison and a trace', async () => {
    await call('POST', '/api/diagrams/ticket-line/ops', { ops: [{ op: 'setScenario', scenario: 'Four reviewers', load: 'stream', clock: { lasts: 28_800 }, changes: [{ shape: 'Reviewer', set: { workers: 4 }, say: 'Four reviewers' }] }] })
    const ran = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'four reviewers', compare: 'asDrawn', trace: 'first' })
    expect(ran.status).toBe(200)
    expect(ran.body.scenario.id).toBe('s2')
    expect(ran.body.comparison.with).toBe('the factory as drawn')
    const done = ran.body.comparison.rows.find((row: { measure: string }) => row.measure === 'done')
    expect(done).toMatchObject({ name: 'Done', better: true })
    expect(done.here).toBeGreaterThan(done.there)
    expect(ran.body.comparison.what).toBe('asDrawn')
    expect(ran.body.text.split('\n')[0]).toBe(ran.body.headline)
    const drawn = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 's2', asDrawn: true })
    expect(drawn.body.asDrawn).toBe(true)
    expect(drawn.body.totals.done).toBe(done.there)
    const other = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 's2', seed: 5 })
    expect(other.body.seed).toBe(5)
    expect(other.body.totals).not.toEqual(ran.body.totals)
  })

  it('keeps a run in the document under a name, as a new revision that undo does not take back, and compares with it later', async () => {
    const before = (await call('GET', '/api/diagrams/ticket-line')).body
    const kept = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A working day', keep: 'Baseline' })
    expect(kept.status).toBe(200)
    expect(kept.body.revision).toBe(before.revision + 1)
    expect(kept.body.kept).toMatchObject({ name: 'Baseline', scenarioId: 'builtin:day', seed: 1, asDrawn: false })
    const after = (await call('GET', '/api/diagrams/ticket-line')).body
    expect(after.document.factory.kept).toHaveLength(1)
    expect(after.document.factory.kept[0]).toMatchObject({ name: 'Baseline', totals: kept.body.totals })
    const compared = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A working day', seed: 7, compare: 'baseline' })
    expect(compared.body.comparison).toMatchObject({ with: 'Baseline', sameBasis: true })
    expect(compared.body.text).toContain('Compared with the kept run "Baseline":')
    // Undo takes back the last design change (the scenario "Four reviewers"), not the record of a run: the run
    // was kept after that change, so the state undo goes back to never had it.
    const undone = await call('POST', '/api/diagrams/ticket-line/undo')
    expect(undone.status).toBe(200)
    const scenarios = (await call('GET', '/api/diagrams/ticket-line/scenarios')).body.scenarios
    expect(scenarios.map((scenario: { id: string }) => scenario.id)).toEqual(['s1', 'builtin:day'])
    const left = (await call('GET', '/api/diagrams/ticket-line')).body.document
    expect(left.factory.scenarios.map((scenario: { id: string }) => scenario.id)).toEqual(['s1'])
    expect(left.factory.kept).toEqual(after.document.factory.kept)
    const still = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A working day', seed: 7, compare: 'Baseline' })
    expect(still.status).toBe(200)
    expect(still.body.comparison).toMatchObject({ with: 'Baseline', sameBasis: true })
  })

  it('a run kept after a change stays when the change is undone, even in a diagram that had no scenario or kept run before', async () => {
    const made = await call('POST', '/api/diagrams', { name: 'Undo line', ops: await OPS() })
    expect(made.status).toBe(201)
    expect(made.body.revision).toBe(1)
    expect((await call('POST', '/api/diagrams/undo-line/ops', { ops: [{ op: 'updateShape', shape: 'Reviewer', factory: { workers: 3 } }] })).status).toBe(200)
    const kept = await call('POST', '/api/diagrams/undo-line/runs', { keep: 'baseline' })
    expect(kept.body.revision).toBe(3)
    const undone = await call('POST', '/api/diagrams/undo-line/undo')
    expect(undone.status).toBe(200)
    expect(undone.body).toMatchObject({ revision: 4, remaining: 0 })
    const document = (await call('GET', '/api/diagrams/undo-line')).body.document
    // The design change is gone, the record of what was seen is not.
    expect(document.nodes.n4.factory).toEqual({ takes: 1800 })
    expect(document.factory.kept).toEqual([kept.body.kept])
    expect(document.factory.scenarios).toEqual([])
    const compared = await call('POST', '/api/diagrams/undo-line/runs', { compare: 'baseline' })
    expect(compared.status).toBe(200)
    expect(compared.body.comparison).toMatchObject({ with: 'baseline', sameBasis: false })
    expect(compared.body.text).toContain('Compared with the kept run "baseline" (the factory or the scenario has changed since it was kept):')
    // Keeping is not itself a step to undo: there is nothing more to take back.
    expect((await call('POST', '/api/diagrams/undo-line/undo')).status).toBe(400)
    expect((await call('GET', '/api/diagrams/undo-line')).body.document.factory.kept).toHaveLength(1)
  })

  it('refuses what it cannot run, in words', async () => {
    const unknown = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'Nope' })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error).toContain('"scenario" "Nope" is not the id or the name of a scenario of this diagram.')
    expect(unknown.body.error).toContain('"Ticket to merged pull request" (s1)')
    expect((await call('POST', '/api/diagrams/ticket-line/runs', { compare: 'last week' })).body.error).toContain('is not "asDrawn", "noWhatIf", the name of a what-if of this scenario or the name of a kept run')
    expect((await call('POST', '/api/diagrams/ticket-line/runs', { seed: 'lucky' })).body.error).toContain('"seed" must be a whole number')
    expect((await call('POST', '/api/diagrams/ticket-line/runs', { speed: 2 })).body.error).toContain('Unknown field "speed"')
    expect((await call('POST', '/api/diagrams/nope/runs', {})).status).toBe(404)
    expect((await call('GET', '/api/diagrams/ticket-line/runs')).status).toBe(405)
  })
})

describe('POST /api/diagrams/:id/export with a scenario', () => {
  const picture = (options: Record<string, unknown>, format = 'png') => call('POST', '/api/diagrams/ticket-line/export', { format, options })

  it('refuses a step that is not there, saying how many steps the run has, before any picture is taken', async () => {
    const past = await picture({ scenario: 'Ticket to merged pull request', beat: 99 })
    expect(past.status).toBe(400)
    expect(past.body).toEqual({ error: '"options.beat" 99 is not a step of "Ticket to merged pull request": its run has 6 steps, and "options.beat" counts them from 0: 0 to 5.', steps: 6 })
    // One past the last is not there either; the scenario by id, and by default the first one.
    expect((await picture({ scenario: 's1', beat: 6 })).body.steps).toBe(6)
    expect((await picture({ beat: 6 })).body.error).toContain('is not a step of "Ticket to merged pull request"')
    // A scenario that tells no path stops at the hops of its first piece of work.
    const free = await picture({ scenario: 'A working day', beat: 99 })
    expect(free.status).toBe(400)
    expect(free.body.error).toMatch(/^"options\.beat" 99 is not a step of "A working day": its run has \d+ steps \(the hops of its first piece of work\), and "options\.beat" counts them from 0: 0 to \d+\.$/)
    expect(free.body.steps).toBeGreaterThan(1)
  })

  it('refuses a scenario that is not there and what a picture of a run cannot be, in words', async () => {
    const unknown = await picture({ scenario: 'Nope' })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error).toContain('"options.scenario" "Nope" is not the id or the name of a scenario of this diagram.')
    expect(unknown.body.steps).toBeUndefined()
    expect((await picture({ scenario: 's1', beat: 1, time: 60 })).body.error).toBe('Give either "options.beat" (a step) or "options.time" (a moment), not both.')
    expect((await picture({ scenario: 's1', beat: 1.5 })).body.error).toBe('"options.beat" must be the number of a step, 0 for the first.')
    expect((await picture({ scenario: 's1', beat: -1 })).body.error).toBe('"options.beat" must be the number of a step, 0 for the first.')
    expect((await picture({ scenario: 's1' }, 'svg')).body.error).toContain('it can be shown in a picture or a video (png, jpeg, webp, gif, mp4, webm), not in svg')
  })
})

describe('operations over HTTP', () => {
  it('refuses a hop on a connector that is not there, a share of 300 and 500 steps, and applies nothing', async () => {
    const before = (await call('GET', '/api/diagrams/ticket-line')).body.revision
    const hop = await call('POST', '/api/diagrams/ticket-line/ops', { ops: [{ op: 'setScenario', scenario: 'Wrong', steps: ['Ticket -> CI'] }] })
    expect(hop.status).toBe(400)
    expect(hop.body.opIndex).toBe(0)
    expect(hop.body.error).toContain('no connector goes from "Ticket" (n1) to "CI" (n3). Connectors that leave "Ticket" (n1): e1 ("Ticket" (n1) → "Coding agent" (n2)).')
    // A hand-off's share is a weight, 0 to 100 (only a call's is a share of visits, 0 to 1).
    const share = await call('POST', '/api/diagrams/ticket-line/ops', { ops: [{ op: 'updateConnector', connector: 'red', factory: { share: 300 } }] })
    expect(share.status).toBe(400)
    expect(share.body.error).toContain('ops[0] (updateConnector): "factory.share" must be between 0 and 100, not 300.')
    const long = await call('POST', '/api/diagrams/ticket-line/ops', { ops: [{ op: 'setScenario', scenario: 'Long', steps: Array.from({ length: 500 }, () => 'Ticket -> Coding agent') }] })
    expect(long.body.error).toContain('"steps" holds 500 steps; a scenario takes 400 at most.')
    expect((await call('GET', '/api/diagrams/ticket-line')).body.revision).toBe(before)
  })

  it('accepts a step that cannot happen and says so among the warnings; the outline lists the scenarios', async () => {
    const jump = await call('POST', '/api/diagrams/ticket-line/ops?dryRun=1', { ops: [{ op: 'setScenario', scenario: 'Jump', steps: ['Ticket -> Coding agent', 'approved'] }] })
    expect(jump.status).toBe(200)
    expect(jump.body.warnings).toHaveLength(1)
    expect(jump.body.warnings[0]).toMatch(/^Scenario "Jump": Step 2 /)
    const outline = await call('GET', '/api/diagrams/ticket-line/outline')
    expect(outline.body).toContain('Scenarios:\n  "Ticket to merged pull request" (s1): one piece of work, 1 expectation\n    1. n1 "Ticket" -> n2 "Coding agent" (e1)')
  })

  it('a client that knows nothing of factory still works: plain shapes, plain connectors, the same answers', async () => {
    const made = await call('POST', '/api/diagrams', { name: 'Old client', ops: [{ op: 'addShape', concept: 'service', label: 'Orders' }, { op: 'addShape', concept: 'database', label: 'Orders DB' }, { op: 'connect', from: 'Orders', to: 'Orders DB', label: 'SQL' }, { op: 'layout' }] })
    expect(made.status).toBe(201)
    const got = await call('GET', '/api/diagrams/old-client')
    expect(got.body.document.factory).toBeUndefined()
    expect(JSON.stringify(got.body.document)).not.toContain('"factory"')
    expect(await call('GET', '/api/diagrams/old-client/outline').then((answer) => answer.body)).not.toContain('Scenarios:')
    // And it runs all the same: every diagram has the built-in scenario.
    const ran = await call('POST', '/api/diagrams/old-client/runs', {})
    expect(ran.status).toBe(200)
    expect(ran.body.scenario).toEqual({ id: 'builtin:day', name: 'A working day', builtIn: true })
    // "builtin:one", the built-in scenario of before, is read as that one.
    expect((await call('POST', '/api/diagrams/old-client/runs', { scenario: 'builtin:one' })).body.scenario).toEqual({ id: 'builtin:day', name: 'A working day', builtIn: true })
  })
})

describe('the view: factory and playback', () => {
  it('relays the two actions to the tabs, the scenario by id, and keeps what a tab says it is watching', async () => {
    const tab = await listen('/api/diagrams/ticket-line/events?client=browser-factory1')
    await tab.next()
    const sent = await call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', mode: 'factory', view: 'story', scenario: 'Ticket to merged pull request' }, { type: 'playback', do: 'seek', beat: 2 }, { type: 'playback', do: 'play' }] })
    expect(sent.status).toBe(200)
    expect(sent.body.tabs).toBe(1)
    const event = await tab.next()
    expect(event.event).toBe('ui')
    expect(event.data.actions).toEqual([{ type: 'factory', mode: 'factory', view: 'story', scenario: 's1' }, { type: 'playback', do: 'seek', beat: 2 }, { type: 'playback', do: 'play' }])

    const view = { selection: { shapes: [], connectors: [] }, shown: null, focusLayers: [], activeLayer: null, openDiagram: null, viewMode: '3d', appMode: 'factory', factoryView: 'story', scenario: 's1', playing: true, time: 600, beat: 2, run: { status: 'ready', headline: '1 done in 1.2 h, $1.80' }, part: 'lead', whatIf: 'A second reviewer', lens: 'memory', presenting: false, following: null, picked: null, toFix: 2 }
    expect((await call('PUT', '/api/diagrams/ticket-line/ui', { view }, { 'X-Superglass-Client': 'browser-factory1' })).status).toBe(200)
    const held = await call('GET', '/api/diagrams/ticket-line/ui')
    expect(held.body.view).toEqual(view)
    expect(held.body.text).toContain('Interface: AI factory, the Story view')
    expect(held.body.text).toContain('Scenario in hand: "Ticket to merged pull request" (s1)')
    // the moment with its seconds, which a run request takes as "at" (ai-factory-toc.md, T8.4)
    expect(held.body.text).toContain('Playback: playing at Mon 09:10, 10 min in (600 s), step 3')
    tab.close()

    const refused = await call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', scenario: 'Nope' }] })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toContain('actions[0] (factory): "scenario" "Nope" is not the id or the name of a scenario of this diagram.')
    expect((await call('POST', '/api/diagrams/ticket-line/ui', { type: 'playback', do: 'seek' })).body.error).toContain('"seek" needs where to go')
  })
})
