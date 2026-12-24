import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import type { RunningServer } from '../server'
import { agentWayOf } from '../src/api/agentWays'
import { show } from '../src/api/fields'
import { sha256 } from '../src/files/sha256'
import { createLayer, createNode } from '../src/model/defaults'
import { summarize } from '../src/samples/browser/summary'
import { SAMPLES } from '../src/samples/index'
import { exampleCalled, exampleHolds, examples } from '../src/samples/list'
import { Backend } from './backend'
import { COPY_OF, createMcpServer, EXAMPLE, FROM_DRAWIO, FROM_FILE } from './server'

/**
 * `create_diagram` with a key that says what the diagram starts from: "example", an example that comes with
 * the app, and "copyOf", a diagram of the workspace. The rows read the made diagram back from the workspace:
 * an example is counted as the list of examples counts, a copy is held against the first as JSON.
 */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client
let chat: Client
let chatServer: McpServer

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

const textOf = (answer: Answer): string => answer.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n')

async function call(name: string, args: Record<string, unknown>, by: Client = client): Promise<Answer & { text: string }> {
  const answer = (await by.callTool({ name, arguments: args })) as Answer
  return { ...answer, text: textOf(answer) }
}

const create = (args: Record<string, unknown>, by?: Client): Promise<Answer & { text: string }> => call('create_diagram', args, by)

/** The ids of the diagrams that the workspace holds. */
const held = async (): Promise<string[]> => (await backend.call((asked) => asked.list())).map((diagram) => diagram.id)

/** A diagram of the workspace as it is kept. */
const kept = (id: string) => backend.call((asked) => asked.get(id))

/** What the tool says where it refuses: one sentence on one line, and the workspace holds what it held. */
async function refusal(args: Record<string, unknown>): Promise<string> {
  const before = await held()
  const answer = await create(args)
  expect(answer.isError, answer.text).toBe(true)
  expect(answer.text).not.toContain('\n')
  expect(await held()).toEqual(before)
  return answer.text
}

/** The lines of the answer about a diagram that was made, with the id that its first line names. */
async function made(args: Record<string, unknown>, by?: Client): Promise<{ id: string; lines: string[] }> {
  const answer = await create(args, by)
  expect(answer.isError ?? false, answer.text).toBe(false)
  const lines = answer.text.split('\n')
  return { id: /^Created "([^"]+)" /.exec(lines[0])?.[1] ?? '', lines }
}

const IDS = examples().map(({ id }) => id)
/** The refusal of a text that names no example of the list. */
const noneCalled = (sent: string): string => `There is no example called ${show(sent)}. The examples: ${IDS.join(', ')}.`
/** The most that the answer to a megabyte may say (mcp/saidBackByEveryTool.test.ts). */
const MOST_SAID = 3000

/** A value for each key that a diagram can start from, in the order in which two of them are named. */
const SOURCES: Record<string, unknown> = { fromDrawio: { path: 'plan.drawio' }, fromFile: { path: 'plan.drawio' }, example: 'layered-system', copyOf: 'kiln-yard' }
const PAIRS = Object.keys(SOURCES).flatMap((one, at, all) => all.slice(at + 1).map((other) => [one, other] as const))

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-starts-from-'))
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app') })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'starts-from-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  // A second server with the tools of the chat of the app, on the same workspace.
  chatServer = createMcpServer(backend, { launch: () => true, chat: CHAT_TOOLS, chatId: 'c4' })
  const [chatSide, chatServerSide] = InMemoryTransport.createLinkedPair()
  chat = new Client({ name: 'starts-from-chat', version: '1.0.0' })
  await Promise.all([chatServer.connect(chatServerSide), chat.connect(chatSide)])
})

afterAll(async () => {
  await client.close()
  await chat.close()
  await server.close()
  await chatServer.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('create_diagram with "example": what the tool says of the key', () => {
  it('is a text whose words say how an id is found, and a line of the tool before the lines of the files', async () => {
    const { tools } = await client.listTools()
    const tool = tools.find((one) => one.name === 'create_diagram')
    const schema = tool?.inputSchema as { required: string[]; properties: Record<string, { type: string; description: string }> }
    expect(schema.required).toEqual(['name'])
    expect(schema.properties.example).toEqual({ type: 'string', description: EXAMPLE.key })
    expect(EXAMPLE.key).toContain('An id that is not of the list is answered with the ids of every example, and nothing is made.')
    expect(schema.properties.copyOf).toEqual({ type: 'string', minLength: 1, description: COPY_OF.key })
    expect(tool?.description?.split('\n').slice(-4)).toEqual([EXAMPLE.tool, COPY_OF.tool, FROM_FILE.tool, FROM_DRAWIO.tool])
  })

  it.each(['docs/mcp.md', 'skills/superglass/reference.md'])('%s names the two keys in the row of the tool', async (page) => {
    const row = (await readFile(new URL(`../${page}`, import.meta.url), 'utf8')).split('\n').find((line) => line.startsWith('| `create_diagram`'))
    for (const key of ['`example?`', '`copyOf?`']) expect(row).toContain(key)
  })

  it('names as its example an id of the list', () => {
    const named = /such as "([^"]+)"/.exec(EXAMPLE.key)?.[1] ?? ''
    expect(exampleCalled(named)?.id).toBe(named)
  })
})

describe('create_diagram with "example": the diagram that is made', () => {
  it.each(['layered-system', 'ticket-in-three-phases', 'agent-platform-2027'])('holds what the list says of %s, under the name of the call, at revision 1', async (id) => {
    const example = exampleCalled(id)
    if (!example) throw new Error(`${id} is not of the list`)
    const { id: madeAs, lines } = await made({ name: `Started from ${id}`, example: id })
    expect(lines).toHaveLength(3)
    expect(lines[2]).toBe(`Started from the example "${id}".`)
    const read = await kept(madeAs)
    expect([read.name, read.revision]).toEqual([`Started from ${id}`, 1])
    expect(summarize(read.document)).toEqual(exampleHolds(example))
  })

  it('one of the three has phases', () => {
    const example = exampleCalled('ticket-in-three-phases')
    expect(example && exampleHolds(example).phases).toBeGreaterThan(0)
  })

  it('takes the id that the call chooses', async () => {
    const { id, lines } = await made({ name: 'Chosen', id: 'chosen-id', example: 'event-pipeline' })
    expect([id, lines[0].startsWith('Created "chosen-id" ("Chosen"): ')]).toEqual(['chosen-id', true])
  })

  it('makes every example of the list: none is refused', async () => {
    const before = (await held()).length
    for (const [at, id] of IDS.entries()) await made({ name: `Walk ${at + 1}`, example: id })
    expect((await held()).length - before).toBe(IDS.length)
    expect(IDS.length).toBeGreaterThan(40)
  })

  it('the chat makes of the first and the last example of the list the drawing that an agent outside makes', async () => {
    for (const id of [IDS[0], IDS[IDS.length - 1]]) {
      const outside = await made({ name: `Outside, ${id}`, example: id })
      const inChat = await made({ name: `In the chat, ${id}`, example: id }, chat)
      expect(inChat.lines[2]).toBe(outside.lines[2])
      expect(JSON.stringify(butIdAndName((await kept(inChat.id)).document))).toBe(JSON.stringify(butIdAndName((await kept(outside.id)).document)))
    }
  })
})

describe('create_diagram with "example": a text that names no example of the list', () => {
  it.each(['no-such-example', 'LAYERED-SYSTEM', 'layered-system ', '__proto__', 'constructor', ''])('%j is answered with the ids of the list, and nothing is made', async (sent) => {
    const said = await refusal({ name: 'No', example: sent })
    expect(said).toBe(noneCalled(sent))
    expect(said.length).toBeLessThanOrEqual(MOST_SAID)
  })

  it('an example that the app holds and does not list is none', async () => {
    const unlisted = SAMPLES.find((sample) => sample.unlisted)?.id ?? ''
    expect(unlisted).not.toBe('')
    expect(await refusal({ name: 'No', example: unlisted })).toBe(noneCalled(unlisted))
  })

  it('says sixty units of a long text, and no id of the list twice', async () => {
    const long = 'x'.repeat(500)
    const said = await refusal({ name: 'No', example: long })
    expect(said.startsWith(`There is no example called "${'x'.repeat(60)}…". The examples: `)).toBe(true)
    expect(new Set(IDS).size).toBe(IDS.length)
  })

  it('is refused before a server is asked for', async () => {
    let asked = 0
    const none = {
      call: async () => {
        asked += 1
        throw new Error('No server is asked in this row.')
      },
      close: async () => {},
    } as unknown as Backend
    const alone = createMcpServer(none, { launch: () => true })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    const reader = new Client({ name: 'starts-from-no-server', version: '1.0.0' })
    await Promise.all([alone.connect(serverSide), reader.connect(clientSide)])
    const answer = await create({ name: 'No', example: 'no-such-example' }, reader)
    expect([answer.isError, answer.text, asked]).toEqual([true, noneCalled('no-such-example'), 0])
    await reader.close()
    await alone.close()
  })
})

describe('create_diagram: one thing at the most that the diagram starts from', () => {
  it.each(PAIRS)('"%s" and "%s" together are refused in one sentence that names the two, and nothing is made', async (one, other) => {
    expect(await refusal({ name: 'No', [other]: SOURCES[other], [one]: SOURCES[one] })).toBe(`Send either "${one}" or "${other}", not both.`)
  })

  it('of three it names the first two in the order of the list', async () => {
    expect(await refusal({ name: 'No', ...SOURCES })).toBe('Send either "fromDrawio" or "fromFile", not both.')
  })

  it('"layers" and "ops" beside "copyOf" are refused by the name that was given', async () => {
    expect(await refusal({ name: 'No', layers: ['One'], copyOf: 'kiln-yard' })).toBe(COPY_OF.alone('layers'))
    expect(await refusal({ name: 'No', ops: [], copyOf: 'kiln-yard' })).toBe(COPY_OF.alone('ops'))
    expect(COPY_OF.alone('layers')).toBe('With "copyOf" the diagram is made from the copied diagram alone, and "layers" does not go with it: send "name", and "id" where you want one, and change the diagram afterwards with apply_ops.')
  })

  it('"layers" and "ops" beside "example" are refused by the name that was given', async () => {
    expect(await refusal({ name: 'No', layers: ['One'], example: 'layered-system' })).toBe(EXAMPLE.alone('layers'))
    expect(await refusal({ name: 'No', ops: [], example: 'layered-system' })).toBe(EXAMPLE.alone('ops'))
    expect(EXAMPLE.alone('ops')).toBe('With "example" the diagram is made from the example alone, and "ops" does not go with it: send "name", and "id" where you want one, and change the diagram afterwards with apply_ops.')
  })
})

/** A picture of one pixel, as an entry of a table of files shows it. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

/**
 * A diagram of the rows' own making, as the workspace keeps it: two layers, a diagram inside a shape, two phases
 * with a shape that comes in with the second, a story of one step, a picture in its table of files and three
 * properties that this version of the app does not know (on a connector, on the style of a shape, in the settings). It stands at a revision past the first.
 */
async function kilnYard(name: string) {
  const { id: drawn } = await made({
    name: `${name}, drawn`,
    layers: ['Office', 'Yard'],
    ops: [
      { op: 'addShape', id: 'Clerk', label: 'Clerk' },
      { op: 'addShape', id: 'Kiln', label: 'Kiln' },
      { op: 'addShape', id: 'Plan', kind: 'image', label: 'Plan of the yard' },
      { op: 'connect', id: 'ck', from: 'Clerk', to: 'Kiln' },
      { op: 'setScenario', scenario: 'A firing', steps: [{ hop: 'ck', say: 'The clerk books the kiln.' }] },
    ],
  })
  const { document } = await kept(drawn)
  const inside = { id: 'g_kiln', name: 'Inside the kiln', layers: [createLayer('Layer 1', 0, 'l_in')], groundLayerId: 'l_in', nodes: { n_shelf: createNode({ id: 'n_shelf', layerId: 'l_in', label: 'Shelf', x: 0, z: 0 }) }, edges: {}, views: [] }
  const whole = {
    ...document,
    nodes: { ...document.nodes, Kiln: { ...document.nodes.Kiln, explodesTo: 'g_kiln', style: { ...document.nodes.Kiln.style, kilnHeat: 1280 } }, Clerk: { ...document.nodes.Clerk, phase: 'p_later' }, Plan: { ...document.nodes.Plan, file: 'f_plan' } },
    diagrams: { g_kiln: inside },
    phases: [{ id: 'p_now', name: 'Now' }, { id: 'p_later', name: 'Later', about: 'A clerk books the firings.' }],
    files: { f_plan: { name: 'yard.png', type: 'image/png', bytes: 70, hash: sha256(new TextEncoder().encode('a picture of the yard that no store holds')), preview: PIXEL } },
    edges: { ...document.edges, ck: { ...document.edges.ck, heatNote: 'kept as it is' } },
    settings: { ...document.settings, yardZoom: 2 },
  }
  const { id } = await backend.call((asked) => asked.create({ name, document: whole }))
  const changed = await call('apply_ops', { id, ops: [{ op: 'addShape', id: 'Gate', label: 'Gate' }] })
  expect(changed.isError ?? false, changed.text).toBe(false)
  return kept(id)
}

/** A document without what a copy has of its own: the id inside it and its name. */
const butIdAndName = (document: object): object => ({ ...document, id: '', name: '' })

describe('create_diagram with "copyOf": the copy of a diagram of the workspace', () => {
  it('holds as JSON what the first holds but for the id inside it and the name, starts at revision 1, and leaves the first as it was', async () => {
    const first = await kilnYard('Kiln yard')
    const loose = first.document as unknown as { factory: { scenarios: Array<{ steps: unknown[] }> } }
    expect([first.revision > 1, first.document.layers.length, Object.keys(first.document.diagrams ?? {}), first.document.phases?.length, loose.factory.scenarios[0].steps.length, Object.keys(first.document.files ?? {}), [...(first.keptProperties ?? [])].sort()]).toEqual([true, 2, ['g_kiln'], 2, 1, ['f_plan'], ['heatNote', 'kilnHeat', 'yardZoom']])

    const { id, lines } = await made({ name: 'Kiln yard, the second', copyOf: first.id })
    expect(lines).toHaveLength(3)
    expect(lines[2]).toBe(`Started as a copy of "${first.id}" at revision ${first.revision}.`)
    const copy = await kept(id)
    expect([copy.name, copy.revision, copy.id === first.id, copy.document.id === first.document.id, copy.keptProperties]).toEqual(['Kiln yard, the second', 1, false, false, first.keptProperties])
    expect(butIdAndName(copy.document)).toEqual(butIdAndName(first.document))
    expect(JSON.stringify(butIdAndName(copy.document))).toBe(JSON.stringify(butIdAndName(first.document)))

    const after = await kept(first.id)
    expect([after.revision, after.name, JSON.stringify(after.document)]).toEqual([first.revision, first.name, JSON.stringify(first.document)])
  })

  it('finds the first by its name as by its id, and takes the id that the call chooses', async () => {
    const first = await kilnYard('Brick yard')
    const { id, lines } = await made({ name: 'Brick yard, by name', id: 'by-name', copyOf: 'Brick yard' })
    expect([id, lines[2]]).toEqual(['by-name', `Started as a copy of "${first.id}" at revision ${first.revision}.`])
    expect(butIdAndName((await kept(id)).document)).toEqual(butIdAndName(first.document))
  })

  it('is the way of an agent for the command that duplicates a tab, in the chat too', () => {
    expect(agentWayOf('tabs.duplicate')).toEqual({ tool: 'create_diagram', chat: true })
  })

  it.each(['no-such-diagram', 'No such diagram', '/opt/yard/plan.superglass.json', '../yard', '.linked/yard', 'http://127.0.0.1:9/yard'])('%j is refused as every tool refuses a diagram that is not there, and nothing is made', async (sent) => {
    const asEvery = await call('get_diagram', { id: sent })
    expect(asEvery.isError).toBe(true)
    expect(await refusal({ name: 'No', copyOf: sent })).toBe(asEvery.text)
  })
})
