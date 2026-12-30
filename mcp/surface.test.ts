import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FACTORY_LENS_IDS, FACTORY_VIEW_IDS } from '../src/api'
import { MOST_SLIDE, SLIDE_WORDS } from '../src/api/view'
import { Backend } from './backend'
import { createMcpServer, INSTRUCTIONS } from './server'

/**
 * What the specification adds to the MCP server (docs/design/ai-factory-spec.md, 12.3 and 13), driven by the
 * SDK's own client against a real Superglass server on a throwaway workspace: the five factory tools with their
 * new arguments (no tool is added), what the server tells a model, and a picture or a file of a run. And what
 * the chapter "What work waits for, and the view Bottleneck" adds to them (ai-factory-toc.md, T8): still no
 * tool more; "addWhatIf", "plays", "at", "prove", the view "bottleneck", the export "bottleneck", and the
 * standing instructions' point, word for word.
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

/** A tab of the app on the diagram: the events it is sent, one at a time. */
async function tab(name: string): Promise<{ next: () => Promise<{ event: string; data: any }>; close: () => void }> {
  const url = await backend.call(async (found) => found.url)
  const stop = new AbortController()
  const response = await fetch(`${url}/api/diagrams/ticket-line/events?client=${name}`, { signal: stop.signal })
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
  return { next, close: () => stop.abort() }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-surface-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect((await call('create_diagram', { name: 'Ticket line', ops: await example('ticket-line.ops.json') })).isError).toBeFalsy()
  expect((await call('set_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', ...(await example('ticket-line.scenario.json')) })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('what the server tells a model about factories (12.3, the last paragraph)', () => {
  it('says the five things, in the specification\'s words', () => {
    expect(INSTRUCTIONS).toContain('To say how a factory behaves, set "factory" on shapes and connectors (add_shapes, connect_shapes, update_where, apply_ops), not labels')
    expect(INSTRUCTIONS).toContain('To tell a path, write a scenario with steps (set_scenario), one connector a step, written "From -> To"')
    expect(INSTRUCTIONS).toContain('to tell a failure, take the connector that asks for that outcome')
    expect(INSTRUCTIONS).toContain('To try a change, add a what-if to the scenario and run it (run_scenario "whatIf"); do not change the drawing unless asked.')
    expect(INSTRUCTIONS).toContain('Before saying a design works, run it (run_scenario) and read what comes back')
    expect(INSTRUCTIONS).toContain('When you report a result, say that it is simulated.')
  })

  it('says the point about the bottleneck and the first half of the point about the list, in the chapter\'s words (T8.3)', () => {
    expect(INSTRUCTIONS).toContain(
      'Asked what holds a factory back or how to get more out of it: run the load with "plays" and answer with the bottleneck it names, in its words. ' +
        'Offer only the things to try it lists, in its order: what costs nothing first. ' +
        'Try one as a what-if (set_scenario "addWhatIf" with the change the text gives, then run_scenario with it), never in the drawing. ' +
        'One marked "idea" needs a change of the drawing: say so, make it as one undo step when the person asks, then run and compare. ' +
        'After each, read the bottleneck again: it may have moved. ' +
        'Never call something that only moves the line a gain, never add to a shape that is not the bottleneck, never praise a busy shape. ' +
        'Say that it is simulated, and show it (show_scenario, view "bottleneck").',
    )
    expect(INSTRUCTIONS).toContain('Add a what-if with addWhatIf. "whatIfs" replaces the whole list: use it only to give the list anew, with the ones it has. A scenario holds 24 what-ifs: when it is full, say so and drop nothing of the person\'s.')
    expect(INSTRUCTIONS).toContain('what holds a factory back is its bottleneck; work waits for it; it holds work up; an entry of the playbook is a thing to try')
    // The words that are never said of it: the theory's own, and "a play" for a thing to try.
    for (const word of ['constraint', 'throughput', 'utilisation', 'utilization', 'a play ', 'the play ']) expect(INSTRUCTIONS.toLowerCase()).not.toContain(word)
  })

  it('says how a story goes inside a shape, and that one that stays outside lets the inside run by itself', async () => {
    const said = 'a story that stays outside a shape lets the inside run by itself'
    expect(INSTRUCTIONS).toContain('says so with "diagram" on the step or the hop (nothing is needed when its shapes are in one diagram only)')
    expect(INSTRUCTIONS).toContain(said)
    const { tools } = await client.listTools()
    const description = tools.find((tool) => tool.name === 'set_scenario')?.description ?? ''
    expect(description).toContain('say "diagram" on the step or on the hop ({ "hop": "Build -> Lint", "diagram": "g1" }), or nothing when its shapes are in one diagram only')
    expect(description).toContain(said)
  })
})

describe('the two tools that say what is wrong with a diagram take what every door takes', () => {
  it('check_diagram takes "id" or "ids" and "diagram" and get_factory "id", "only" and "scenario": a key that is added is added here, and no tool is', async () => {
    const { tools } = await client.listTools()
    expect(tools).toHaveLength(37)
    const keys = (name: string): string[] => Object.keys(tools.find((tool) => tool.name === name)?.inputSchema.properties ?? {})
    expect(keys('check_diagram')).toEqual(['id', 'ids', 'diagram'])
    expect(keys('get_factory')).toEqual(['id', 'only', 'scenario'])
  })
})

describe('the five factory tools take what the specification gives them, and no tool is added', () => {
  it('lists the new arguments, typed', async () => {
    const { tools } = await client.listTools()
    // One tool stands beside the view's since this was written: send_live_events, which takes no argument of a factory.
    expect(tools).toHaveLength(37)
    const properties = (name: string): Record<string, any> => tools.find((tool) => tool.name === name)?.inputSchema.properties as Record<string, any>
    const run = properties('run_scenario')
    expect(Object.keys(run)).toEqual(expect.arrayContaining(['scenario', 'part', 'whatIf', 'seed', 'asDrawn', 'compare', 'keep', 'trace']))
    // The three of the chapter (T8.2), typed: two that are true or false, and a moment in seconds or the word.
    expect(Object.keys(run)).toEqual(['id', 'scenario', 'part', 'whatIf', 'seed', 'asDrawn', 'compare', 'keep', 'trace', 'plays', 'at', 'prove', 'lucks', 'import', 'phase'])
    expect([run.plays.type, run.prove.type]).toEqual(['boolean', 'boolean'])
    expect(JSON.stringify(run.at)).toContain('"worst"')
    expect(JSON.stringify(run.at)).toContain('"number"')
    expect(run.plays.description).toContain('"addWhatIf"')
    expect(run.part.enum).toEqual(['lead', 'load'])
    expect(run.compare.description).toContain('"noWhatIf"')
    expect(JSON.stringify(run.trace)).toContain('"slowest"')
    const show = properties('show_scenario')
    expect(Object.keys(show)).toEqual(['id', 'scenario', 'view', 'part', 'whatIf', 'lens', 'play', 'beat', 'time', 'work', 'speed', 'pick', 'present', 'slide', 'interface', 'sendOne', 'route', 'luck', 'breakpoint'])
    // The slide: the words of the one list, or a whole number from 1; the interface: one of the two.
    expect(JSON.stringify(show.slide)).toContain(JSON.stringify([...SLIDE_WORDS]))
    expect(JSON.stringify(show.slide)).toContain(`"maximum":${MOST_SLIDE}`)
    expect(show.interface.enum).toEqual(['factory', 'basic'])
    expect(properties('get_view')).toBeDefined()
    expect(tools.find((tool) => tool.name === 'get_view')?.description).toContain('while they present, which slide is up')
    expect(tools.find((tool) => tool.name === 'show_scenario')?.inputSchema.required).toEqual(['id'])
    expect(show.lens.enum).toEqual([...FACTORY_LENS_IDS])
    // The view is a text: its description names the five in their order, and a view that was added by its id.
    expect(show.view.type).toBe('string')
    expect(show.view.description).toContain(`The view to open: ${FACTORY_VIEW_IDS.join(', ')}, or the id of a view that was added (x-...)`)
    expect(show.view.description).toContain('build, story, simulate, observe, bottleneck')
    expect(tools.find((tool) => tool.name === 'show_scenario')?.description).toContain('bottleneck (the load in time, with the one place that limits how much gets done and the things to try on it)')
    expect(show.part.description).toContain('Simulate and Bottleneck the load')
    const shot = properties('screenshot_diagram')
    expect(Object.keys(shot)).toEqual(expect.arrayContaining(['scenario', 'beat', 'time', 'part', 'whatIf', 'lens', 'work']))
    const exported = properties('export_diagram')
    expect(exported.what.enum).toEqual(['diagram', 'story', 'results', 'trace', 'factory', 'bottleneck', 'movie', 'document', 'recording', 'definition'])
    // A movie's film, and one picture of it: the movie and the second are said in the options, and screenshot_diagram takes both.
    expect(Object.keys(exported.options.properties)).toEqual(expect.arrayContaining(['movie', 'second']))
    expect(Object.keys(shot)).toEqual(expect.arrayContaining(['movie', 'second']))
    // A picture and a file of the drawing as of one phase: a word of 1 to 200 units on the picture tool, the same key in the options of an export.
    expect([shot.phase.type, shot.phase.minLength, shot.phase.maxLength, exported.options.properties.phase.type]).toEqual(['string', 1, 200, 'string'])
    expect(exported.what.description).toContain('"bottleneck"')
    expect(exported.format.enum).toContain('md')
    expect(Object.keys(exported.options.properties)).toEqual(expect.arrayContaining(['scenario', 'part', 'whatIf', 'lens', 'work']))
    expect(exported.options.properties.fontFace.description).toContain('font')
    expect(exported.options.properties.slideTitles).toMatchObject({ type: 'boolean', description: expect.stringContaining('title slide') })
    const scenario = properties('set_scenario')
    expect(Object.keys(scenario)).toEqual(expect.arrayContaining(['starts', 'steps', 'changes', 'whatIfs', 'addWhatIf', 'expects']))
    expect(scenario.addWhatIf.type).toBe('object')
    expect(scenario.addWhatIf.description).toContain('{ "preset": "Works all hours", "at": "Reviewers", "play": "allHours" }')
    expect(scenario.addWhatIf.description).toContain('at 24 one more is refused and nothing is dropped')
    expect(scenario.whatIfs.description).toContain('to add one, use "addWhatIf"')
    expect(scenario.whatIfs.items.properties.changes.description).toContain('{ "preset": "A second reviewer" }')
    expect(scenario.starts.description).toContain('"label"')
    for (const field of ['"title"', '"notes"', '"shows"', '"diagram"']) expect(scenario.steps.description).toContain(field)
    const apply = tools.find((tool) => tool.name === 'apply_ops')?.description ?? ''
    expect(apply).toContain('adoptWhatIf')
    expect(apply).toContain('mergeLayers')
    expect(tools.find((tool) => tool.name === 'get_factory')?.description).toContain('its fixes by name')
  })

  it('set_scenario takes what-ifs; run_scenario runs a part and a what-if', async () => {
    const made = await call('set_scenario', {
      id: 'ticket-line',
      scenario: 'A busy day',
      load: 'stream',
      clock: { lasts: 28_800 },
      whatIfs: [{ name: 'Two reviewers', about: 'One more person reads.', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] }],
    })
    expect(made.isError).toBeFalsy()
    expect(made.text).toContain('Two reviewers')
    const lead = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', part: 'lead' })
    const load = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', part: 'load' })
    expect(lead.isError).toBeFalsy()
    expect(lead.text.split('\n')[0]).not.toBe(load.text.split('\n')[0])
    const tried = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', whatIf: 'Two reviewers', compare: 'noWhatIf', trace: 'slowest' })
    expect(tried.isError).toBeFalsy()
    expect(tried.text.split('\n')[0]).toMatch(/^What if: Two reviewers · /)
    expect(tried.text).toContain('Simulated in Superglass, run')
    const missing = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', whatIf: 'Three reviewers' })
    expect(missing.isError).toBe(true)
    expect(missing.text).toContain('"Two reviewers"')
    // What was written against the tool as built still reads.
    expect((await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', compare: 'asDrawn', trace: 'first' })).isError).toBeFalsy()
  })

  it('set_scenario adds one what-if and leaves the others; run_scenario names the bottleneck, and with "plays", "at" and "prove" says the rest', async () => {
    const added = await call('set_scenario', { id: 'ticket-line', scenario: 'A busy day', addWhatIf: { name: 'Three reviewers', about: 'Two more people read.', play: 'oneMore', changes: [{ shape: 'Reviewer', set: { workers: 3 } }] } })
    expect(added.isError).toBeFalsy()
    expect(added.text).toMatch(/^Changed scenario /)
    // The one that was there is still there, and the new one stands after it.
    expect(added.text).toContain('Two reviewers')
    expect(added.text).toContain('Three reviewers')
    const stored = JSON.parse((await call('get_diagram', { id: 'ticket-line', format: 'json' })).content[1].text ?? '{}')
    const whatIfs = stored.factory.scenarios.find((one: { name: string }) => one.name === 'A busy day').whatIfs
    expect(whatIfs.map((one: { name: string; by?: string; play?: string }) => [one.name, one.by ?? null, one.play ?? null])).toEqual([['Two reviewers', null, null], ['Three reviewers', 'agent', 'oneMore']])
    // The line a run's text gives for a thing to try is taken as it is: one change with "play" beside it.
    const copied = await call('set_scenario', { id: 'ticket-line', scenario: 'A busy day', addWhatIf: { shape: 'Reviewer', set: { takes: 600 }, play: 'not.in.the.playbook', name: 'Ten minutes each' } })
    expect(copied.isError).toBeFalsy()
    expect(copied.text).toContain('Ten minutes each')
    const both = await call('set_scenario', { id: 'ticket-line', scenario: 'A busy day', whatIfs: [], addWhatIf: { name: 'Other', changes: [] } })
    expect(both.isError).toBe(true)
    expect(both.text).toContain('"addWhatIf" adds one what-if and leaves the others as they are, and "whatIfs" gives the whole list anew: send one of the two.')

    const plain = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', part: 'load' })
    const asked = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', part: 'load', plays: true, at: 'worst', prove: true })
    expect(asked.isError).toBeFalsy()
    // The run is the same run: the headline, and the line that says it is simulated, last before the id.
    expect(asked.text.split('\n')[0]).toBe(plain.text.split('\n')[0])
    expect(asked.text.trimEnd().split('\n').slice(-2)[0]).toMatch(/^Simulated in Superglass, run/)
    // With "plays" every what-if of the scenario is worked out: what was tried so far names the three by name.
    for (const name of ['Two reviewers', 'Three reviewers', 'Ten minutes each']) expect(asked.text).toContain(name)
    // What is not one of the three is refused in the server's words.
    const moment = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', at: 'now' }).then((answer) => answer.text, (error: Error) => error.message)
    expect(moment).toContain('Expected a moment of the run in seconds (0 or more) or "worst", not "now"')
    const drawn = await call('run_scenario', { id: 'ticket-line', scenario: 'A busy day', asDrawn: true, plays: true })
    expect(drawn.isError).toBe(true)
    expect(drawn.text).toContain('"plays" tries things on the scenario, with its own changes in force, and "asDrawn" leaves those out: send one of the two.')
    // The two that were added go again, so that the tests after this one find the scenario as they expect it.
    expect((await call('undo_change', { id: 'ticket-line' })).isError).toBeFalsy()
    expect((await call('undo_change', { id: 'ticket-line' })).isError).toBeFalsy()
  })

  it('apply_ops groups shapes of one layer and ungroups them, and says the id of the group', async () => {
    expect((await call('create_diagram', { name: 'Grouped', layers: ['Top', 'Ground'], ops: [{ op: 'addShape', label: 'A', layer: 'Top' }, { op: 'addShape', label: 'B', layer: 'Top' }, { op: 'addShape', label: 'C', layer: 'Ground' }] })).isError).toBeFalsy()
    const grouped = await call('apply_ops', { id: 'grouped', ops: [{ op: 'groupShapes', shapes: ['A', 'B'] }] })
    expect(grouped.isError).toBeFalsy()
    expect(grouped.text).toMatch(/1\. grouped 2 shapes as u1/)
    const refused = await call('apply_ops', { id: 'grouped', ops: [{ op: 'groupShapes', shapes: ['A', 'C'] }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('and a group is shapes of one layer: put them on one layer first with moveToLayer, or name shapes of one layer.')
    const outline = (await call('get_diagram', { id: 'grouped' })).text
    expect(outline.split('\n').filter((line) => line.endsWith(', in group u1'))).toHaveLength(2)
    const ungrouped = await call('apply_ops', { id: 'grouped', ops: [{ op: 'ungroupShapes', shape: 'B' }] })
    expect(ungrouped.isError).toBeFalsy()
    expect(ungrouped.text).toMatch(/1\. ungrouped 2 shapes/)
  })

  it('apply_ops lines shapes up, says how many moved, and refuses two shapes to space evenly', async () => {
    const shapes = [{ op: 'addShape', label: 'A', position: { x: 0, z: 0 } }, { op: 'addShape', label: 'B', position: { x: 300, z: 120 } }, { op: 'addShape', label: 'C', position: { x: 700, z: 260 } }]
    expect((await call('create_diagram', { name: 'Lined up', ops: shapes })).isError).toBeFalsy()
    const lined = await call('apply_ops', { id: 'lined-up', ops: [{ op: 'alignShapes', shapes: ['A', 'B', 'C'], how: 'left' }] })
    expect(lined.isError).toBeFalsy()
    expect(lined.text).toMatch(/1\. Moved 2 of the 3 shapes into line/)
    const refused = await call('apply_ops', { id: 'lined-up', ops: [{ op: 'alignShapes', shapes: ['A', 'B'], how: 'spreadAcross' }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('spacing evenly takes three or more, since the outer two stay where they are.')
  })

  it('apply_ops merges layers and adopts a what-if, and says what each did', async () => {
    expect((await call('create_diagram', { name: 'Layers', layers: ['Top', 'Middle', 'Ground'], ops: [{ op: 'addShape', label: 'A', layer: 'Top' }, { op: 'addShape', label: 'B', layer: 'Middle' }] })).isError).toBeFalsy()
    const merged = await call('apply_ops', { id: 'layers', ops: [{ op: 'mergeLayers', layers: ['Top', 'Middle'], into: 'Middle' }] })
    expect(merged.isError).toBeFalsy()
    expect(merged.text).toMatch(/1\. Merged 2 layers into .*Middle.*: 1 shape moved/)
    const refused = await call('apply_ops', { id: 'layers', ops: [{ op: 'mergeLayers', layers: ['Middle'] }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('merging takes two or more different layers')
    const wrapped = await call('apply_ops', { id: 'layers', ops: [{ op: 'wrapShapes', shapes: ['A', 'B'], concept: 'step', label: 'Both' }] })
    expect(wrapped.isError).toBeFalsy()
    expect(wrapped.text).toMatch(/1\. Wrapped 2 shapes in "Both" /)
    const unwrapped = await call('apply_ops', { id: 'layers', ops: [{ op: 'unwrapShape', shape: 'Both' }] })
    expect(unwrapped.isError).toBeFalsy()
    expect(unwrapped.text).toMatch(/1\. Unwrapped “Both” \(n\d+\): 2 shapes are back on “Layers”/)
    const adopted = await call('apply_ops', { id: 'ticket-line', ops: [{ op: 'adoptWhatIf', scenario: 'A busy day', whatIf: 'Two reviewers' }] })
    expect(adopted.isError).toBeFalsy()
    // What was written, in the operation's own sentence, not the operation's bare name.
    expect(adopted.text).toMatch(/^1\. \S/)
    expect(adopted.text).not.toMatch(/^1\. adoptWhatIf/)
    const after = JSON.parse((await call('get_diagram', { id: 'ticket-line', format: 'json' })).content[1].text ?? '{}')
    expect(after.nodes.n4.factory.workers).toBe(2)
    expect((await call('undo_change', { id: 'ticket-line' })).isError).toBeFalsy()
  })

  it('apply_ops makes a saved view the start view and says so, the outline names it, and a diagram inside a shape takes one of its own', async () => {
    expect((await call('create_diagram', { name: 'Opens here', ops: [{ op: 'addShape', label: 'A' }, { op: 'saveView', name: 'Overview', look: 'top' }] })).isError).toBeFalsy()
    const marked = await call('apply_ops', { id: 'opens-here', ops: [{ op: 'saveView', name: 'Overview', start: true }] })
    expect(marked.isError).toBeFalsy()
    expect(marked.text).toMatch(/^1\. "Overview" \(v1\) is the start view$/m)
    expect((await call('get_diagram', { id: 'opens-here' })).text).toContain('Saved views: "Overview" (v1, start view)')
    const inside = await call('apply_ops', { id: 'opens-here', ops: [{ op: 'createSubDiagram', shape: 'A' }, { op: 'saveView', diagram: 'g1', name: 'Close', start: true }] })
    expect(inside.isError).toBeFalsy()
    expect(inside.text).toMatch(/^2\. "Close" \(v2\) is the start view of sub-diagram ".+" \(g1\): going inside shows it from there$/m)
    const outline = (await call('get_diagram', { id: 'opens-here' })).text
    expect(outline).toContain('Saved views: "Overview" (v1, start view)')
    expect(outline).toContain('  Saved views: "Close" (v2, start view)')
    expect((await call('get_catalogue', { operation: 'saveView' })).text).toContain('start: true')
  })
})

describe('show_scenario: the one view tool', () => {
  it('says that a second call with the same arguments does more: with "slide": "next" each call turns one slide more', async () => {
    const { tools } = await client.listTools()
    const turns = tools.filter((tool) => 'slide' in (tool.inputSchema.properties ?? {}))
    expect(turns.map((tool) => [tool.name, tool.annotations?.idempotentHint])).toEqual([['show_scenario', false]])
  })

  it('takes the tab to a scenario, a view, a part, a what-if, a lens, a piece of work and a shape, checked by the server', async () => {
    const open = await tab('browser-surface1')
    const shown = await call('show_scenario', { id: 'ticket-line', scenario: 'A busy day', view: 'observe', part: 'load', whatIf: 'Two reviewers', lens: 'people', work: 'slowest', pick: 'Reviewer', present: true })
    expect(shown.isError).toBeFalsy()
    expect(shown.text).toContain('Showing the scenario "A busy day" in the Observe view, its load, with the what-if "Two reviewers", lens people, asked to follow the slowest piece of work, pointing at "Reviewer", presenting.')
    // Which piece of work that is, the run says: the server works out the run of the tab's stage and the answer names it.
    expect(shown.text).toMatch(/presenting\. That is ".+"\.\n/)
    expect(shown.text).toContain('Done in the tab that has the diagram open.')
    const event = await open.next()
    expect(event.event).toBe('ui')
    const [factory, playback] = event.data.actions
    expect(factory).toMatchObject({ type: 'factory', mode: 'factory', view: 'observe', part: 'load', lens: 'people', present: true })
    // The scenario and the what-if go by id, the shape by id: the server looked them up.
    expect(factory.scenario).toMatch(/^s\d+$/)
    expect(factory.whatIf).not.toBe('Two reviewers')
    expect(playback).toEqual({ type: 'playback', do: 'pause', follow: 'slowest', pick: 'n4' })

    // With no scenario the tab keeps the one it has in hand; "none" takes the what-if off; a moment instead of a step.
    const lens = await call('show_scenario', { id: 'ticket-line', lens: 'memory', whatIf: 'none', time: 600 })
    expect(lens.text).toContain('Showing the scenario in hand, with no what-if, lens memory, 600 s in.')
    expect((await open.next()).data.actions).toEqual([{ type: 'factory', mode: 'factory', whatIf: null, lens: 'memory' }, { type: 'playback', do: 'pause', time: 600 }])

    // The fifth view (T8.2): by its id, with a what-if, a moment and a shape to point at.
    const fifth = await call('show_scenario', { id: 'ticket-line', scenario: 'A busy day', view: 'bottleneck', whatIf: 'Two reviewers', time: 7200, pick: 'Reviewer' })
    expect(fifth.isError).toBeFalsy()
    expect(fifth.text).toContain('Showing the scenario "A busy day" in the Bottleneck view, with the what-if "Two reviewers", 7200 s in, pointing at "Reviewer".')
    const [toView, toMoment] = (await open.next()).data.actions
    expect(toView).toMatchObject({ type: 'factory', mode: 'factory', view: 'bottleneck' })
    expect(toMoment).toEqual({ type: 'playback', do: 'pause', time: 7200, pick: 'n4' })
    open.close()
  })

  it('says which piece of work is followed, and refuses one the run does not have and a word that is not one with what is accepted', async () => {
    const second = await call('show_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', view: 'observe', part: 'lead', work: 'lead' })
    expect(second.isError).toBeFalsy()
    expect(second.text).toMatch(/asked to follow the lead\. That is ".+"\./)
    const missing = await call('show_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', view: 'observe', part: 'lead', work: 2 })
    expect(missing.isError).toBe(true)
    expect(missing.text).toBe('"work" 2 names no piece of work of this run to follow. There is no piece of work number 2 in this run: it has one, number 1.')
    // With no part named and no tab that has said which part it shows, the answer points at where the tab reports it.
    expect((await call('show_scenario', { id: 'ticket-line', work: 'slowest' })).text).toContain('get_view says which piece of work the tab now follows')
    // In Story the telling is what is followed.
    const story = await call('show_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', view: 'story', part: 'lead', work: 'lead' })
    expect(story.text).toContain('Story follows its own telling, so no piece of work is followed there')
    // A word that is not one: the union's own sentence, as "lens" and "part" list their values.
    const accepted = 'Expected "lead", "slowest", "costliest", "failed" or the number of a piece of work (1 is the first that entered), not "quickest"'
    // show_scenario takes one word more, which follows none, and lists it.
    const shown = await call('show_scenario', { id: 'ticket-line', work: 'quickest' }).then((answer) => answer.text, (error: Error) => error.message)
    expect(shown).toContain('Expected "lead", "slowest", "costliest", "failed", the number of a piece of work (1 is the first that entered) or "none" (stop following), not "quickest" at work')
    for (const [tool, args, field] of [
      ['run_scenario', { id: 'ticket-line', trace: 'quickest' }, 'trace'],
      ['screenshot_diagram', { id: 'ticket-line', scenario: 'Ticket to merged pull request', work: 'quickest' }, 'work'],
    ] as const) {
      // The SDK answers a validation error as a tool error, or throws it: the sentence is the same.
      const said = await call(tool, args).then((answer) => answer.text, (error: Error) => error.message)
      expect(said).toContain(`${accepted} at ${field}`)
    }
    for (const work of ['lead', 'slowest', 'costliest', 'failed', 'first', 1]) {
      expect((await call('run_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', part: 'lead', trace: work })).isError).toBeFalsy()
    }
  })

  it('refuses a what-if, a shape and a step that are not there, the step in its own numbering', async () => {
    const whatIf = await call('show_scenario', { id: 'ticket-line', scenario: 'A busy day', whatIf: 'Three reviewers' })
    expect(whatIf.isError).toBe(true)
    expect(whatIf.text).toContain('Two reviewers')
    expect((await call('show_scenario', { id: 'ticket-line', scenario: 'A busy day', pick: 'Nobody' })).isError).toBe(true)
    const past = await call('show_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', beat: 7 })
    expect(past.isError).toBe(true)
    expect(past.text).toBe('"beat" 7 is not a step of "Ticket to merged pull request": its run has 6 steps, and "beat" numbers them from 1 to 6.')
    expect((await call('show_scenario', { id: 'ticket-line', scenario: 'Ticket to merged pull request', beat: 6 })).isError).toBeFalsy()
    expect((await call('show_scenario', { id: 'ticket-line', beat: 2, time: 30 })).isError).toBe(true)
  })
})

describe('a picture and a file of a run', () => {
  it('export_diagram writes the story, the results, the trace and the factory as Markdown, and returns the text', async () => {
    const factory = await call('export_diagram', { id: 'ticket-line', format: 'md', what: 'factory' })
    expect(factory.isError).toBeFalsy()
    expect(factory.text).toMatch(/^Wrote .*ticket-line-factory\.md \(md, .*, rendered in Node\)\./)
    // The file is the factory as text in one fenced block of plain text.
    const fence = '`'.repeat(3)
    expect(factory.content[1].text).toBe(`${fence}text\n${(await backend.call((found) => found.factory('ticket-line'))).text}${fence}\n`)
    expect(await readFile(path.join(dir, 'exports', 'ticket-line-factory.md'), 'utf8')).toBe(factory.content[1].text)
    for (const what of ['story', 'results', 'trace']) {
      const written = await call('export_diagram', { id: 'ticket-line', format: 'md', what, options: { scenario: 'A busy day' } })
      expect(written.isError).toBeFalsy()
      expect(written.text).toContain(`ticket-line-${what}.md`)
    }
    const bare = await call('export_diagram', { id: 'ticket-line', format: 'md' })
    expect(bare.isError).toBe(true)
    expect(bare.text).toContain('say what to export, one of story, results, trace, factory, bottleneck or document')
    // The sixth entry (T8.2): Markdown, written by the server with no browser, for a person: no line of JSON, no seconds.
    const bottleneck = await call('export_diagram', { id: 'ticket-line', format: 'md', what: 'bottleneck', options: { scenario: 'A busy day' } })
    expect(bottleneck.isError).toBeFalsy()
    expect(bottleneck.text).toMatch(/^Wrote .*ticket-line-bottleneck\.md \(md, .*, rendered in Node\)\./)
    const words = bottleneck.content[1].text ?? ''
    expect(words).toBe(await readFile(path.join(dir, 'exports', 'ticket-line-bottleneck.md'), 'utf8'))
    // The file is one fenced block of plain text around what the writer says, from its first line to its last.
    const lines = words.split('\n')
    expect(lines.slice(0, 2)).toEqual([`${fence}text`, expect.stringMatching(/^Scenario: A busy day, /)])
    expect(lines.slice(-3)).toEqual([expect.stringMatching(/^Simulated in Superglass, run \d+\.$/), fence, ''])
    expect(words).not.toMatch(/\{"|\d s in\)/)
    const asPicture = await call('export_diagram', { id: 'ticket-line', format: 'png', what: 'bottleneck' })
    expect(asPicture.isError).toBe(true)
    expect(asPicture.text).toContain('The bottleneck is exported as md, not as png.')
    const picture = await call('export_diagram', { id: 'ticket-line', format: 'svg', what: 'results' })
    expect(picture.isError).toBe(true)
    expect(picture.text).toContain('The results are exported as png, mp4 or md, not as svg.')
  })

  it('export_diagram says no part of a run for the design document of a drawing in which nothing says how work runs', async () => {
    const boxes = [{ op: 'addShape', label: 'Web app' }, { op: 'addShape', label: 'Orders', position: { x: 300, z: 0 } }, { op: 'connect', from: 'Web app', to: 'Orders' }]
    expect((await call('create_diagram', { name: 'Not run', ops: boxes })).isError).toBeFalsy()
    const written = await call('export_diagram', { id: 'not-run', format: 'md', what: 'document' })
    expect(written.isError).toBeFalsy()
    expect((written.content[0].text ?? '').split('\n')).toHaveLength(2)
    // The results of the same drawing are of a run: there the answer says which part was taken, and why.
    const results = await call('export_diagram', { id: 'not-run', format: 'md', what: 'results' })
    expect((results.content[0].text ?? '').split('\n').length).toBeGreaterThan(1)
    expect(results.content[0].text).toContain('this is the scenario\'s first piece of work alone')
  })

  it('export_diagram refuses the design document of a drawing that would take more than one request works out, and writes no file', async () => {
    expect((await call('create_diagram', { name: 'Heavy load', ops: await example('ticket-line.ops.json') })).isError).toBeFalsy()
    expect((await call('set_scenario', { id: 'heavy-load', scenario: 'Twenty thousand at once', load: 'one', starts: [{ at: 'Ticket', count: 20_000 }] })).isError).toBeFalsy()
    const refused = await call('export_diagram', { id: 'heavy-load', format: 'md', what: 'document' })
    expect(refused.isError).toBe(true)
    expect(refused.text).toMatch(/The design document of this drawing would take [\d,]+ pieces of work, .*; one request works out 20,000 at the most\. In the app, File > "Save the design document" makes it in the browser\.$/)
    await expect(readFile(path.join(dir, 'exports', 'heavy-load-document.md'), 'utf8')).rejects.toThrow()
  })

  it('export_diagram writes the design document as text and returns it: the file by the diagram\'s id, and no word of a part of a run', async () => {
    const written = await call('export_diagram', { id: 'ticket-line', format: 'md', what: 'document' })
    expect(written.isError).toBeFalsy()
    // The line of the file, then whose words the text holds; the document is of no run, so no part of one was taken.
    const [file, whose, ...more] = (written.content[0].text ?? '').split('\n')
    expect(file).toMatch(/^Wrote .*ticket-line-document\.md \(md, .*, rendered in Node\)\.$/)
    expect(whose).toBe('The text that follows is made from the drawing: its paragraphs are the drawing\'s own words.')
    expect(more).toEqual([])
    const words = written.content[1].text ?? ''
    expect(words).toBe(await readFile(path.join(dir, 'exports', 'ticket-line-document.md'), 'utf8'))
    expect(words.split('\n')[0]).toBe('# Ticket line')
    const ofARun = await call('export_diagram', { id: 'ticket-line', format: 'md', what: 'document', options: { scenario: 'A busy day' } })
    expect(ofARun.isError).toBe(true)
    expect(ofARun.text).toContain('The design document tells every scenario of the drawing, each as the document runs it: leave "options.scenario" out.')
  })

  it('screenshot_diagram refuses a lens and a what-if that are not one before a picture is taken', async () => {
    const whatIf = await call('screenshot_diagram', { id: 'ticket-line', scenario: 'A busy day', whatIf: 'Three reviewers' })
    expect(whatIf.isError).toBe(true)
    expect(whatIf.text).toContain('"whatIf" "Three reviewers" is not a what-if of "A busy day".')
    expect(whatIf.text).not.toContain('options.')
    expect(whatIf.content.some((block) => block.type === 'image')).toBe(false)
    const part = await call('screenshot_diagram', { id: 'ticket-line', part: 'load', work: 'lead', beat: 9 })
    expect(part.isError).toBe(true)
    expect(part.text).toContain('"beat" 9 is not a step of the first scenario')
  })

  it('screenshot_diagram refuses a picture of a movie’s film with no second or one past its end in its own word "second", and says of a diagram with no movie how an agent makes one', async () => {
    // Refused before anything is drawn: no browser is needed.
    const none = await call('screenshot_diagram', { id: 'ticket-line', movie: 'Film', second: 1 })
    expect(none.isError).toBe(true)
    expect(none.text).toContain('This diagram has no movie yet. Make one in the Movie view, then export it. To make one: { "op": "setMovie", ')
    expect((await call('apply_ops', { id: 'ticket-line', ops: [{ op: 'setMovie', movie: 'Film', story: 'Ticket to merged pull request', make: 'auto' }] })).isError).toBeFalsy()
    for (const asked of [{}, { second: 999 }]) {
      const refused = await call('screenshot_diagram', { id: 'ticket-line', movie: 'Film', ...asked })
      expect(refused.isError).toBe(true)
      expect(refused.text).toMatch(/A picture of a movie is of one second of its film: say "second", from 0 to [\d.]+ \(the film of "Film" is [\d.]+ s long\)\. /)
      expect(refused.content.some((block) => block.type === 'image')).toBe(false)
    }
  })
})
