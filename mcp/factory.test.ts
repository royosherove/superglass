import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from './backend'
import { createMcpServer, INSTRUCTIONS } from './server'

/**
 * The factory tools of the MCP server (docs/design/ai-factory-core.md, 7.4), driven by the SDK's own client
 * against a real Superglass server on a throwaway workspace: the worked example of the agent skill, by tools.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

const example = async (file: string): Promise<any> => JSON.parse(await readFile(new URL(`../skills/superglass/examples/${file}`, import.meta.url), 'utf8'))

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-factory-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const made = await call('create_diagram', { name: 'Ticket line', ops: await example('ticket-line.ops.json') })
  expect(made.isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('what the server tells a model about factories', () => {
  it('says to set factory and not labels, to tell a path as a scenario, and to run before saying a design works (mcp/surface.test.ts holds all five)', () => {
    expect(INSTRUCTIONS).toContain('To say how a factory behaves, set "factory" on shapes and connectors (add_shapes, connect_shapes, update_where, apply_ops), not labels')
    expect(INSTRUCTIONS).toContain('To tell a path, write a scenario with steps (set_scenario)')
    expect(INSTRUCTIONS).toContain('Before saying a design works, run it (run_scenario) and read what comes back')
  })

  it('the drawing tools take the factory fields, and say so', async () => {
    const { tools } = await client.listTools()
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]))
    const shape = (byName.add_shapes.inputSchema.properties as any).shapes.items.properties
    const connection = (byName.connect_shapes.inputSchema.properties as any).connections.items.properties
    expect(shape.factory.description).toContain('workers')
    expect(connection.factory.description).toContain('"call"')
    expect((byName.update_where.inputSchema.properties as any).set.description).toContain('factory')
    expect((await call('get_catalogue', { operation: 'setScenario' })).text).toContain('setScenario: ')
    expect((await call('get_catalogue', { operation: 'addShape' })).text).toContain('factory {role: source|work|wait|none')
    expect(Object.keys(byName.screenshot_diagram.inputSchema.properties as object)).toEqual(expect.arrayContaining(['scenario', 'beat', 'time']))
  })
})

describe('the factory tools', () => {
  it('add_shapes, connect_shapes and update_where set run properties', async () => {
    const added = await call('add_shapes', { id: 'ticket-line', shapes: [{ concept: 'model', label: 'Model', factory: { workers: 16 } }] })
    expect(added.isError).toBeFalsy()
    const connected = await call('connect_shapes', { id: 'ticket-line', connections: [{ from: 'Coding agent', to: 'Model', factory: { role: 'call', times: 8 } }] })
    expect(connected.isError).toBeFalsy()
    const changed = await call('update_where', { id: 'ticket-line', shapes: { concept: 'ci-pipeline' }, set: { factory: { workers: 8 } } })
    expect(changed.text).toContain('changed 1 that matched the rule: n3')
    const outline = (await call('get_diagram', { id: 'ticket-line' })).text
    // What matters here is the run property; where the shape was put and how its theme draws it are not this test's.
    expect(outline).toMatch(/n6 "Model" \[model, \w+\] at -?\d+,-?\d+, in a run: 16 at once/)
    expect(outline).toContain('-> n6 "Model" (e7, call x8)')
    expect(outline).toContain('n3 "CI" [ci-pipeline, art] at 460,60, in a run: 8 at once')
    // A hand-off's share is a weight, 0 to 100; only a call's is a share of visits, 0 to 1.
    const refused = await call('connect_shapes', { id: 'ticket-line', connections: [{ from: 'Ticket', to: 'CI', factory: { share: 300 } }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"factory.share" must be between 0 and 100, not 300.')
    const call3 = await call('connect_shapes', { id: 'ticket-line', connections: [{ from: 'Ticket', to: 'CI', factory: { role: 'call', share: 3 } }] })
    expect(call3.isError).toBe(true)
    expect(call3.text).toContain('"factory.share" must be between 0 and 1 on a call, not 3.')
  })

  it('get_factory says how the diagram will run, in text', async () => {
    const got = await call('get_factory', { id: 'Ticket line' })
    expect(got.isError).toBeFalsy()
    // The text is the API's own, whole: the parts, the connectors that are not plain hand-offs, and what is
    // left to fix, numbered, each with its fixes by name.
    const report = await backend.call((client) => client.factory('ticket-line'))
    expect(got.text).toBe(`${report.text.trimEnd()}\n(id "ticket-line")`)
    expect(got.text).toContain('n2 "Coding agent" [claude-code]: an agent')
    expect(got.text).toContain('e7: n2 "Coding agent" -> n6 "Model": call x8')
    expect(report.problems.length).toBeGreaterThan(0)
    expect(got.text).toMatch(/To fix \([^)]+\):\n {2}1\. /)
    for (const problem of report.problems) {
      expect(got.text).toContain(problem.say)
      expect(problem.fixes.length).toBeGreaterThan(0)
      for (const fix of problem.fixes) expect(got.text).toContain(`"${fix}"`)
    }
    expect((await call('get_factory', { id: 'nope' })).isError).toBe(true)
  })

  it('set_scenario answers with the scenario as it now is, numbered, and what cannot happen', async () => {
    const made = await call('set_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', ...(await example('ticket-line.scenario.json')) })
    expect(made.isError).toBeFalsy()
    expect(made.text).toMatch(/^Made scenario s1 in "ticket-line" \(now at revision \d+\)\./)
    expect(made.text).toContain('Scenario "Ticket to merged pull request" (s1): one piece of work')
    expect(made.text).toContain('    6. n4 "Reviewer" -> n5 "Merged" (e5): The reviewer approves, and it is merged.')
    expect(made.text).not.toContain('Cannot happen')
    const changed = await call('set_scenario', { id: 'ticket-line', scenario: 's1', about: 'A ticket, a red build, a merge.' })
    expect(changed.text).toMatch(/^Changed scenario s1/)
    expect(changed.text).toContain('  About: A ticket, a red build, a merge.')
    expect(changed.text).toContain('    1. n1 "Ticket" -> n2 "Coding agent" (e1)')
    const jump = await call('set_scenario', { id: 'ticket-line', scenario: 'Jump', steps: [{ hop: 'Ticket -> Coding agent', say: 'In.' }, { hop: { from: 'Reviewer', to: 'Merged' }, say: 'Out.' }] })
    expect(jump.isError).toBeFalsy()
    expect(jump.text).toMatch(/Cannot happen on the drawing as it is:\n {4}- Step 2 /)
    const refused = await call('set_scenario', { id: 'ticket-line', scenario: 'Wrong', steps: ['Ticket -> CI'] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('no connector goes from "Ticket" (n1) to "CI" (n3).')
    const long = await call('set_scenario', { id: 'ticket-line', scenario: 'Long', steps: Array.from({ length: 401 }, () => 'Ticket -> Coding agent') })
    expect(long.isError).toBe(true)
  })

  it('remove_scenario removes one, and says which are there when it is not', async () => {
    const removed = await call('remove_scenario', { id: 'ticket-line', scenario: 'Jump' })
    expect(removed.text).toContain('1. removed scenario s2')
    const missing = await call('remove_scenario', { id: 'ticket-line', scenario: 'Jump' })
    expect(missing.isError).toBe(true)
    expect(missing.text).toContain('Scenarios: "Ticket to merged pull request" (s1).')
    expect((await call('remove_scenario', { id: 'ticket-line', scenario: 'A working day' })).text).toContain('is a built-in scenario')
  })

  it('run_scenario reads the scorecard: the first scenario by default, another by name, kept, compared, traced', async () => {
    const ran = await call('run_scenario', { id: 'ticket-line' })
    expect(ran.isError).toBeFalsy()
    // The text is the API's own, whole: the headline the strip shows first, and that it is simulated last.
    const report = await backend.call((client) => client.run('ticket-line'))
    expect(ran.text).toBe(`${report.text.trimEnd()}\n(id "ticket-line")`)
    expect(report).toHaveProperty('headline', ran.text.split('\n')[0])
    expect(ran.text).toContain('Simulated in Superglass, run 1.')
    const day = await call('run_scenario', { id: 'ticket-line', scenario: 'A working day', keep: 'baseline', trace: 'first' })
    expect(day.isError).toBeFalsy()
    expect(day.text).toContain('Kept as "baseline"')
    const compared = await call('run_scenario', { id: 'ticket-line', scenario: 'A working day', seed: 7, compare: 'baseline' })
    expect(compared.isError).toBeFalsy()
    expect(compared.text).toContain('the kept run "baseline"')
    const drawn = await call('run_scenario', { id: 'ticket-line', scenario: 'A working day', asDrawn: true })
    expect(drawn.isError).toBeFalsy()
    const unknown = await call('run_scenario', { id: 'ticket-line', scenario: 'Nope' })
    expect(unknown.isError).toBe(true)
    expect(unknown.text).toContain('Scenarios: "Ticket to merged pull request" (s1), "A working day" (builtin:day).')
  })

  it('screenshot_diagram refuses a step that is not there, in its own numbering (1 is the first), and says how many there are', async () => {
    // The scenario has six steps: 7 is one past the last. Nothing is drawn for this: no browser is needed.
    const past = await call('screenshot_diagram', { id: 'ticket-line', scenario: 'Ticket to merged pull request', beat: 7 })
    expect(past.isError).toBe(true)
    expect(past.text).toBe('"beat" 7 is not a step of "Ticket to merged pull request": its run has 6 steps, and "beat" numbers them from 1 to 6.')
    expect(past.content.some((block) => block.type === 'image')).toBe(false)
    const far = await call('screenshot_diagram', { id: 'ticket-line', beat: 100, view: '2d' })
    expect(far.isError).toBe(true)
    expect(far.text).toBe('"beat" 100 is not a step of the first scenario: its run has 6 steps, and "beat" numbers them from 1 to 6.')
    // Another refusal of a picture comes through as the server said it, by the field of this tool.
    const unknown = await call('screenshot_diagram', { id: 'ticket-line', scenario: 'Nope', beat: 2 })
    expect(unknown.isError).toBe(true)
    expect(unknown.text).toContain('"scenario" "Nope" is not the id or the name of a scenario of this diagram.')
    expect(unknown.text).not.toContain('options.')
  })

  it('show_scenario sends the tab to AI factory, the view and the scenario, plays or goes to a step, and says whether anyone saw it', async () => {
    const shown = await call('show_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', view: 'story', play: true })
    expect(shown.isError).toBeFalsy()
    expect(shown.text).toContain('Showing the scenario "Ticket to merged pull request" in the Story view, playing.')
    expect(shown.text).toContain('Nobody has this diagram open in the app, so nobody saw that.')
    expect((await call('show_scenario', { id: 'ticket-line', scenario: 's1', beat: 3 })).text).toContain('Showing the scenario "s1", at step 3.')
    const unknown = await call('show_scenario', { id: 'ticket-line', scenario: 'Nope' })
    expect(unknown.isError).toBe(true)
    expect(unknown.text).toContain('"scenario" "Nope" is not the id or the name of a scenario of this diagram.')
  })

  it('show_scenario reaches a tab that has the diagram open, with the scenario by id and the step counted from 0', async () => {
    const url = await backend.call(async (client) => client.url)
    const stop = new AbortController()
    const response = await fetch(`${url}/api/diagrams/ticket-line/events?client=browser-mcp1`, { signal: stop.signal })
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
    await next()
    const shown = await call('show_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', view: 'simulate', beat: 4 })
    expect(shown.text).toContain('Done in the tab that has the diagram open.')
    const event = await next()
    expect(event.event).toBe('ui')
    expect(event.data.actions).toEqual([{ type: 'factory', mode: 'factory', view: 'simulate', scenario: 's1' }, { type: 'playback', do: 'pause', beat: 3 }])
    stop.abort()
  })
})
