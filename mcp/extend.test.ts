import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { contractOf, EXTENSION_TOOLS, notMadeByTools } from '../src/api/extensions'
import grammarSet from '../src/extend/icons/examples/blueprint-grammar.superglass-ext.json'
import { kinds } from '../src/extend/kinds'
import { SET_ID_TAKEN } from '../src/extend/packs/leftSays'
import { ONLY_THE_PERSON, shelfFull } from '../src/extend/shelf'
import type { Shelf } from '../src/extend/shelf'
import { loadSample } from '../src/samples'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The four tools an agent extends the app with, through the MCP server itself, on a server of the test's own
 * and its shelf of extensions (`running.extensions`).
 *
 * No model is asked anywhere here. What a model must do between a person's sentence and the card (read the
 * contract, write a description, mend what the sentences say, offer it) is walked with the contract's own text.
 */

const DIAGRAM = 'ticket-to-pull-request'

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client
let shelf: Shelf

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<{ failed: boolean; text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { failed: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** The example of a view, taken OUT OF THE TEXT the tool answers, as a model would take it. */
async function exampleFromTheContract(): Promise<Record<string, any>> {
  const contract = (await call('get_extensions', { kind: 'view' })).text
  const printed = /```json\n([\s\S]*?)\n```/.exec(contract)
  if (!printed) throw new Error('The contract of a view prints no example')
  return JSON.parse(printed[1]) as Record<string, any>
}

/** The words a refusal lists after a head ("Fields: name, kind, cost."): what a model has to mend with. */
function listedAfter(head: string, text: string): string[] {
  return new RegExp(`${head}: ([^.]+)\\.`).exec(text)?.[1].split(', ') ?? []
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-extend-'))
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app') })
  shelf = running.extensions
  const document = loadSample(DIAGRAM)
  if (!document) throw new Error(`The example "${DIAGRAM}" did not load`)
  await running.workspace.create({ id: DIAGRAM, document })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

beforeEach(() => {
  for (const entry of shelf.list()) shelf.remove(entry.id, 'person')
})

describe('get_extensions', () => {
  it('lists the kinds, the five views as built in, and nothing added', async () => {
    const { text } = await call('get_extensions')
    expect(text).toContain('A person would say: "make me a view that ...". Its contract (number 1) in full: get_extensions with "kind": "view".')
    expect(text).toContain('- Views: Build (build), Story (story), Simulate (simulate), Observe (observe), Bottleneck (bottleneck)')
    expect(text).toContain('Nothing is added and nothing is offered.')
  })

  it('ends the list with what no tool makes and where its steps are, and the server answers the address that it names', async () => {
    const [what, where] = (await call('get_extensions')).text.split('\n').slice(-2)
    const [row] = notMadeByTools()
    expect(what.startsWith(`${row.name}: `)).toBe(true)
    const address = /GET (\/api\/skill\/\S+)\.$/.exec(where)?.[1]
    const page = await fetch(`${running.url}${address}`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain(`## ${row.page.heading}`)
  })

  it('says in its description what no tool makes, by the names of the table', async () => {
    const { tools } = await client.listTools()
    const description = tools.find((tool) => tool.name === 'get_extensions')?.description ?? ''
    for (const row of notMadeByTools()) expect(description).toContain(row.name.toLowerCase())
  })

  it('answers a kind\'s contract in full, with its example', async () => {
    expect((await call('get_extensions', { kind: 'view' })).text).toBe(await contractOf('view'))
    expect((await exampleFromTheContract()).id).toBe('x-costs')
  })

  it('answers one extension as it is kept', async () => {
    await call('set_extension', { extension: await exampleFromTheContract() })
    const kept = JSON.parse((await call('get_extensions', { id: 'x-costs' })).text) as Record<string, unknown>
    expect(kept).toMatchObject({ id: 'x-costs', name: 'Costs', by: 'agent', accepted: false, on: true })
  })

  it('refuses a kind and an id that are not there, each with the list', async () => {
    expect(await call('get_extensions', { kind: 'plugin' })).toEqual({ failed: true, text: `There is no kind "plugin". Kinds: ${kinds().map((kind) => kind.id).join(', ')}.` })
    expect(await call('get_extensions', { id: 'x-cost' })).toEqual({ failed: true, text: 'There is no extension "x-cost". Extensions: none.' })
  })
})

describe('try_extension', () => {
  it('says that it passes and what it would show on the diagram\'s run, and keeps nothing', async () => {
    const tried = await call('try_extension', { extension: await exampleFromTheContract(), diagram: DIAGRAM })
    expect(tried.failed).toBe(false)
    const lines = tried.text.split('\n')
    expect(lines[0]).toBe('It passes.')
    expect(lines.find((line) => line.startsWith('Card: '))).toMatch(/^Card: \$[\d,.]+ in all\. Finished: \d+, at \$[\d.]+ each\.$/)
    expect(lines.some((line) => line.startsWith('Dock "Costs", a table of shapes'))).toBe(true)
    expect(shelf.list()).toEqual([])
  })

  it('says every fault at once, each in a sentence that names the field, and keeps nothing', async () => {
    const example = await exampleFromTheContract()
    const tried = await call('try_extension', { extension: { ...example, id: 'Costs', name: '', content: { ...example.content, lens: 'money' } } })
    expect(tried.failed).toBe(true)
    expect(tried.text.split('\n')[0]).toBe('This extension was not taken: it has 3 faults.')
    for (const field of ['"id"', '"name"', 'money']) expect(tried.text).toContain(field)
    expect(shelf.list()).toEqual([])
  })

  it('says of an icon set under the id of the set of a pack that stands what set_extension says of it', async () => {
    const folder = path.join(dir, 'packs', 'crates')
    await mkdir(path.join(folder, 'iconSet'), { recursive: true })
    await writeFile(path.join(folder, 'superglass-pack.json'), JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Crates', brings: { iconSet: { contract: 1 } } }))
    await writeFile(path.join(folder, 'iconSet', 'grammar.json'), JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a' }))
    const extension = { ...grammarSet, id: 'x-crates', name: 'Crates' }
    const tried = await call('try_extension', { extension })
    const set = await call('set_extension', { extension })
    await rm(path.join(dir, 'packs'), { recursive: true })
    expect(set).toEqual({ failed: true, text: `This extension was not taken: it has 1 fault.\n- ${SET_ID_TAKEN('x-crates', 'crates')}` })
    expect(tried).toEqual(set)
    expect(shelf.list()).toEqual([])
  })

  it('refuses a diagram that is not there in the server\'s words', async () => {
    const tried = await call('try_extension', { extension: await exampleFromTheContract(), diagram: 'no-such-diagram' })
    expect(tried.failed).toBe(true)
    expect(tried.text).toContain('no-such-diagram')
  })
})

describe('set_extension and remove_extension', () => {
  it('keeps a new extension as offered, and says where the button is', async () => {
    const offered = await call('set_extension', { extension: await exampleFromTheContract() })
    expect(offered).toEqual({ failed: false, text: 'Kept as offered: "Costs". The person sees a card in the app and adds it with a button; until then it shows nowhere.' })
    expect(shelf.read('x-costs')).toMatchObject({ accepted: false, by: 'agent' })
  })

  it('changes an offer, and says that it still waits for the button', async () => {
    const example = await exampleFromTheContract()
    await call('set_extension', { extension: example })
    const changed = await call('set_extension', { extension: { ...example, about: 'What each shape costs.' } })
    expect(changed.text).toBe("Changed the offer \"Costs\". It still waits for the person's button on its card, which shows again.")
    expect(shelf.read('x-costs')).toMatchObject({ accepted: false, about: 'What each shape costs.' })
  })

  it('changes one the person added at once, switches it off and on, and takes it out', async () => {
    const example = await exampleFromTheContract()
    shelf.put(example, 'person', { accept: true })
    expect((await call('set_extension', { extension: { ...example, about: 'What each shape costs.' } })).text).toBe('Changed "Costs". The person sees it at once and can put it back.')
    expect((await call('set_extension', { id: 'x-costs', on: false })).text).toBe('Switched off "Costs".')
    expect(shelf.read('x-costs')).toMatchObject({ accepted: true, on: false })
    expect((await call('set_extension', { id: 'x-costs', on: true })).text).toBe('Switched on "Costs".')
    expect((await call('remove_extension', { id: 'x-costs' })).text).toBe('Took out "Costs". The person can put it back in File, Extensions.')
    expect(shelf.list()).toEqual([])
  })

  it('refuses what is built in and an id that is not there, and changes nothing', async () => {
    expect(await call('remove_extension', { id: 'build' })).toEqual({ failed: true, text: 'Build is built in and cannot be taken out.' })
    expect(await call('set_extension', { id: 'build', on: false })).toEqual({ failed: true, text: 'Build is built in and cannot be switched off or changed.' })
    expect(await call('remove_extension', { id: 'x-cost' })).toEqual({ failed: true, text: 'There is no extension "x-cost". Extensions: none.' })
    expect((await call('get_extensions')).text).toContain('Build (build), Story (story), Simulate (simulate), Observe (observe), Bottleneck (bottleneck)')
  })

  it('refuses the forty-first extension in the shelf\'s sentence', async () => {
    const example = await exampleFromTheContract()
    for (let index = 0; index < 40; index++) shelf.put({ ...example, id: `x-view-${index}` }, 'agent')
    const refused = await call('set_extension', { extension: example })
    expect(refused).toEqual({ failed: true, text: shelfFull('workspace') })
  })

  it('refuses an icon set under the id that the icon set of a pack of the workspace goes by, in the shelf\'s sentence, and takes it under another id', async () => {
    const folder = path.join(dir, 'packs', 'hello')
    await mkdir(path.join(folder, 'iconSet'), { recursive: true })
    await writeFile(path.join(folder, 'superglass-pack.json'), JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Hello', brings: { iconSet: { contract: 1 } } }))
    await writeFile(path.join(folder, 'iconSet', 'grammar.json'), JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a' }))
    const sentence = 'The pack "hello" of this workspace brings an icon set, and it goes by the id "x-hello". Choose another id for this icon set.'
    for (const merge of [false, true]) {
      expect(await call('set_extension', { extension: { ...grammarSet, id: 'x-hello' }, merge })).toEqual({ failed: true, text: `This extension was not taken: it has 1 fault.\n- ${sentence}` })
    }
    expect(shelf.read('x-hello')).toBeUndefined()
    expect((await call('get_extensions', { id: 'x-hello' })).failed).toBe(true)
    expect((await call('set_extension', { extension: { ...grammarSet, id: 'x-hello-2' } })).failed).toBe(false)
  })
})

describe('no tool accepts for the person', () => {
  it('no argument of the four tools that could mean "accept" makes an offered extension added', async () => {
    const example = await exampleFromTheContract()
    await call('set_extension', { extension: example })
    const tries: Array<[string, Record<string, unknown>]> = [
      ['set_extension', { extension: { ...example, accepted: true } }],
      ['set_extension', { extension: example, accept: true }],
      ['set_extension', { extension: example, accepted: true }],
      ['set_extension', { id: 'x-costs', on: true }],
      ['set_extension', { id: 'x-costs', on: true, accepted: true }],
      ['set_extension', { id: 'x-costs', accepted: true }],
      ['set_extension', { extension: example, merge: true }],
      ['try_extension', { extension: { ...example, accepted: true } }],
      ['get_extensions', { id: 'x-costs', accepted: true }],
    ]
    for (const [tool, args] of tries) {
      await call(tool, args)
      expect(shelf.read('x-costs')?.accepted, `${tool} ${JSON.stringify(Object.keys(args))}`).toBe(false)
    }
  })

  it('none of the thirty-seven tools takes an argument that accepts', async () => {
    const { tools } = await client.listTools()
    expect(tools).toHaveLength(37)
    expect(tools.slice(-4).map((tool) => tool.name)).toEqual([...EXTENSION_TOOLS])
    for (const tool of tools) expect(Object.keys((tool.inputSchema.properties ?? {}) as object), tool.name).not.toEqual(expect.arrayContaining(['accept']))
    for (const tool of tools) expect(Object.keys((tool.inputSchema.properties ?? {}) as object), tool.name).not.toEqual(expect.arrayContaining(['accepted']))
  })

  it('the server refuses the agent\'s label to accept, on both routes that could', async () => {
    const example = await exampleFromTheContract()
    await call('set_extension', { extension: example })
    const ask = (method: string, address: string, body: unknown) =>
      fetch(`${running.url}${address}`, { method, headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'mcp' }, body: JSON.stringify(body) })
    for (const answer of [await ask('PUT', '/api/extensions/x-costs?accept=1', example), await ask('POST', '/api/extensions/x-costs/state', { accepted: true })]) {
      expect(answer.status).toBe(403)
      expect(await answer.json()).toEqual({ error: ONLY_THE_PERSON })
    }
    expect(shelf.read('x-costs')?.accepted).toBe(false)
  })
})

describe('steps 2 to 4 of the path, with what a model would get wrong', () => {
  it('reads the contract, tries the example out of its text, and offers it', async () => {
    const example = await exampleFromTheContract()
    const tried = await call('try_extension', { extension: example, diagram: DIAGRAM })
    expect(tried.text.split('\n')[0]).toBe('It passes.')
    expect(tried.text).toContain('Card: ')
    expect((await call('set_extension', { extension: example })).text).toMatch(/^Kept as offered: "Costs"\./)
  })

  it('a column that is not one: the sentence lists the fields, and a field out of it mends it', async () => {
    const example = await exampleFromTheContract()
    const block = example.content.dock.blocks[0]
    const missed = await call('try_extension', { extension: { ...example, content: { ...example.content, dock: { ...example.content.dock, blocks: [{ ...block, columns: ['name', 'price'] }] } } } })
    expect(missed.failed).toBe(true)
    expect(missed.text).toContain('"price" is not a field of shapes')
    const fields = listedAfter('Fields', missed.text)
    expect(fields).toContain('cost')
    const mended = await call('try_extension', { extension: { ...example, content: { ...example.content, dock: { ...example.content.dock, blocks: [{ ...block, columns: ['name', fields[fields.indexOf('cost')]] }] } } } })
    expect(mended.text.split('\n')[0]).toBe('It passes.')
  })

  it('a place that is not one: the sentence lists the measures, and a measure out of it mends it', async () => {
    const example = await exampleFromTheContract()
    const withSay = (say: string) => ({ ...example, content: { ...example.content, card: { ...example.content.card, say } } })
    const missed = await call('try_extension', { extension: withSay('{measure.price} in all.') })
    expect(missed.failed).toBe(true)
    expect(missed.text).toContain('{measure.price} is not a measure')
    const measures = listedAfter('Measures', missed.text)
    expect(measures).toContain('cost')
    expect((await call('try_extension', { extension: withSay(`{measure.${measures[measures.indexOf('cost')]}} in all.`) })).text.split('\n')[0]).toBe('It passes.')
  })

  it('a seventh fact: the sentence says six, and six pass', async () => {
    const example = await exampleFromTheContract()
    const facts = Array.from({ length: 7 }, (_unused, index) => ({ name: `Fact ${index + 1}`, value: '{measure.cost}' }))
    const withFacts = (count: number) => ({ ...example, content: { ...example.content, card: { ...example.content.card, facts: facts.slice(0, count) } } })
    const missed = await call('try_extension', { extension: withFacts(7) })
    expect(missed.failed).toBe(true)
    expect(missed.text).toContain('The card has 7 facts; a card has 6 at most.')
    expect((await call('try_extension', { extension: withFacts(6) })).text.split('\n')[0]).toBe('It passes.')
  })
})

describe('show_scenario takes a tab to a view that was added, and the server judges which are', () => {
  const show = (view: string) => call('show_scenario', { id: DIAGRAM, view })

  it('refuses a view that is offered and not added, in its sentence', async () => {
    await call('set_extension', { extension: await exampleFromTheContract() })
    expect(await show('x-costs')).toEqual({ failed: true, text: 'The view "Costs" is offered and not added yet: the person adds it with the button on its card.' })
  })

  it('passes the id of an added view on, through an MCP server that was started before the view was added', async () => {
    shelf.put(await exampleFromTheContract(), 'person', { accept: true })
    const shown = await show('x-costs')
    expect(shown.failed).toBe(false)
    expect(shown.text.split('\n')[0]).toBe('Showing the scenario in hand in the view "Costs".')
  })

  it('refuses a view that is not there with the five and the added views that are on', async () => {
    shelf.put(await exampleFromTheContract(), 'person', { accept: true })
    expect(await show('x-nothing')).toEqual({ failed: true, text: 'There is no view "x-nothing" in this app. Views: build, story, simulate, observe, bottleneck, movie, phases; added: x-costs ("Costs").' })
  })

  it('refuses a view that is switched off in a sentence that says how it is switched on', async () => {
    shelf.put(await exampleFromTheContract(), 'person', { accept: true })
    shelf.setState('x-costs', { on: false }, 'person')
    expect(await show('x-costs')).toEqual({ failed: true, text: 'The view "Costs" is switched off: set_extension or "superglass extension on x-costs" switches it on, and so does File, Extensions in the app.' })
  })

  it('refuses a text that is neither one of the five nor an added view\'s id, and asks no server', async () => {
    const refused = await show('costs')
    expect(refused.failed).toBe(true)
    expect(refused.text).toContain('Expected build, story, simulate, observe, bottleneck, movie, phases, or the id of a view that was added (x-...)')
  })

  it('still takes each of the five', async () => {
    for (const view of ['build', 'story', 'simulate', 'observe', 'bottleneck']) expect((await show(view)).failed, view).toBe(false)
  })
})

describe('the id of an extension that is dots alone', () => {
  it('is answered by every tool as the server answers an id that is not there, and the shelf stays as it was', async () => {
    const before = (await call('get_extensions', {})).text
    const notThere = await call('get_extensions', { id: 'x-none' })
    expect(notThere).toEqual({ failed: true, text: expect.stringContaining('There is no extension "x-none". Extensions: ') })
    for (const id of ['.', '..', '...']) {
      const said = { failed: true, text: notThere.text.replace('"x-none"', `"${id}"`) }
      expect(await call('get_extensions', { id }), id).toEqual(said)
      expect(await call('set_extension', { id, on: false }), id).toEqual(said)
      expect(await call('remove_extension', { id }), id).toEqual(said)
    }
    expect((await call('get_extensions', {})).text).toBe(before)
  })
})
