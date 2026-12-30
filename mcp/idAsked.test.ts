import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ArchClient } from '../cli/client'
import { notAnIdSaid } from '../cli/idCanBe'
import { slugify } from '../server'
import { LONGEST_FOUND_ID } from '../src/api/fields'
import { Backend } from './backend'
import { createMcpServer, LISTS_THEM } from './server'

/*
 * What a tool answers where the text given as the id of a diagram can be none: longer than an id that finds a
 * diagram, or with half of a pair of surrogates that stands alone. One sentence, and the app's server is not
 * asked.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown>): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { isError: result.isError === true, text: result.content.map((block) => block.text ?? `[${block.type}]`).join('\n') }
}

/** How often the app's server was asked while `asking` ran. */
async function asksDuring(asking: () => Promise<unknown>): Promise<number> {
  const send = vi.spyOn(ArchClient.prototype as unknown as { send: () => unknown }, 'send')
  await asking()
  return send.mock.calls.length
}

const HALF_PAIR = String.fromCharCode(0xd800)

/** Texts that can be the id of no diagram, each by what it is. */
const NO_IDS: Record<string, string> = {
  'one letter more than an id has': 'a'.repeat(LONGEST_FOUND_ID + 1),
  '70,000 letters': 'a'.repeat(70_000),
  'a megabyte': 'a'.repeat(1_000_000),
  'a megabyte that reads as a name': 'My diagram '.repeat(100_000),
  'half a pair': `shop${HALF_PAIR}`,
  'a name with half a pair': `My shop ${HALF_PAIR}`,
}

/** Texts of dots alone, each by what it is: a part of an address that is only dots is read as a place, never as a name. */
const DOTS_ALONE: Record<string, string> = { 'one dot': '.', 'two dots': '..', 'three dots': '...' }

/** Texts with a dot that are names all the same, each by what it is: `%2e` and `%2f` are a dot and a slash as an address codes them. */
const NAMES_WITH_A_DOT: Record<string, string> = { 'a dot and a space': '. ', 'a dot between spaces': ' . ', 'a coded dot': '%2e', 'a coded slash': '%2f', 'two coded dots': '%2e%2e' }

/** What a tool that takes the id of a diagram needs beside it for a call that its schema takes. */
const BESIDE_THE_ID: Record<string, Record<string, unknown>> = {
  apply_ops: { ops: [{ op: 'addShape', label: 'Till' }] },
  add_shapes: { shapes: [{ label: 'Till' }] },
  connect_shapes: { connections: [{ from: 'till', to: 'bank' }] },
  update_where: { set: { label: 'Till' } },
  open_inner_diagram: { shape: 'till' },
  say: { message: 'Look here' },
  send_live_events: { events: [{ from: 'till', to: 'bank' }] },
  set_scenario: { scenario: 'A day' },
  remove_scenario: { scenario: 'A day' },
  export_diagram: { format: 'json' },
}

/** The tools whose "id" is not that of a diagram that stands: the id that a new diagram is to get, the id of a brand, and the id of an extension. */
const ID_OF_SOMETHING_ELSE = ['create_diagram', 'save_brand', 'get_extensions', 'set_extension', 'remove_extension']

/** A tool that reads, one that writes and the reading as a threat model. */
const THREE = ['get_diagram', 'apply_ops', 'get_threat_model'] as const

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-id-asked-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'id-asked-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  await backend.call((app) => app.create({ id: 'shop', name: 'Shop' }))
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

/** The tools that take the id of a diagram that stands. */
async function toolsThatTakeADiagram(): Promise<Array<{ name: string }>> {
  const { tools } = await client.listTools()
  return tools.filter((tool) => Object.hasOwn(tool.inputSchema.properties ?? {}, 'id') && !ID_OF_SOMETHING_ELSE.includes(tool.name))
}

describe('a text that can be the id of no diagram', () => {
  for (const [what, id] of Object.entries({ ...NO_IDS, ...DOTS_ALONE })) {
    it.each(THREE)(`${what}: %s says so in one sentence and asks the server nothing`, async (tool) => {
      let answer = { isError: false, text: '' }
      const asked = await asksDuring(async () => {
        answer = await call(tool, { id, ...BESIDE_THE_ID[tool] })
      })
      expect(answer).toEqual({ isError: true, text: notAnIdSaid(id) })
      expect(asked).toBe(0)
      expect((await call('get_diagram', { id: 'shop' })).isError).toBe(false)
    })
  }

  it('the sentence names what was given in quotes, cut and on one line, and says what an id looks like', () => {
    expect(notAnIdSaid('a'.repeat(70_000))).toBe(`"${'a'.repeat(60)}…" cannot be the id of a diagram: an id is well-formed text of 120 characters at the most, such as "checkout-flow".`)
    expect(notAnIdSaid(`shop${HALF_PAIR}`)).toBe(`"shop\\ud800" cannot be the id of a diagram: an id is well-formed text of 120 characters at the most, such as "checkout-flow".`)
    expect(notAnIdSaid(`${String.fromCharCode(34, 10, 27, 0x202e)}${HALF_PAIR}`)).toMatch(/^"[ -~]*" cannot be/)
  })

  it('an id as long as an id gets is asked of the server', async () => {
    const id = 'a'.repeat(LONGEST_FOUND_ID)
    expect((await call('get_diagram', { id })).text).toBe(`There is no diagram called "${'a'.repeat(60)}…" in the workspace. ${LISTS_THEM}`)
  })

  it.each(Object.entries({ '70,000 letters': NO_IDS['70,000 letters'], ...DOTS_ALONE }))('%s: every tool that takes the id of a diagram says the same sentence and asks the server nothing', async (_what, id) => {
    const taking = await toolsThatTakeADiagram()
    expect(taking.length).toBeGreaterThanOrEqual(29)
    const said: Record<string, string> = {}
    const asked = await asksDuring(async () => {
      for (const tool of taking) said[tool.name] = (await call(tool.name, { id, ...BESIDE_THE_ID[tool.name] })).text
    })
    expect(said).toEqual(Object.fromEntries(taking.map((tool) => [tool.name, notAnIdSaid(id)])))
    expect(asked).toBe(0)
  })

  it.each(Object.entries(NAMES_WITH_A_DOT))('%s is a name: every tool asks about a diagram of that name and about nothing else', async (_what, id) => {
    const send = vi.spyOn(ArchClient.prototype as unknown as { send: (method: string, pathname: string) => unknown }, 'send')
    for (const tool of await toolsThatTakeADiagram()) expect((await call(tool.name, { id, ...BESIDE_THE_ID[tool.name] })).isError, tool.name).toBe(true)
    const names = /[a-z0-9]/i.test(id) ? [id, slugify(id)] : [id]
    const own = names.flatMap((name) => [`/api/diagrams/${encodeURIComponent(name)}`, `/api/catalogue?diagram=${encodeURIComponent(name)}`])
    const elsewhere = send.mock.calls.map(([, pathname]) => pathname).filter((pathname) => !own.some((start) => pathname === start || pathname.startsWith(`${start}/`) || pathname.startsWith(`${start}?`)))
    expect(send.mock.calls.length).toBeGreaterThanOrEqual(29)
    expect(elsewhere).toEqual([])
  })

  it('one dot beside a diagram that bears the word of a route: get_diagram says the sentence and asks the server nothing', async () => {
    await backend.call((app) => app.create({ id: 'outline', name: 'Outline' }))
    let answer = { isError: false, text: '' }
    const asked = await asksDuring(async () => {
      answer = await call('get_diagram', { id: '.' })
    })
    expect(answer).toEqual({ isError: true, text: notAnIdSaid('.') })
    expect(asked).toBe(0)
  })

  it('the outline of a diagram, read as a resource, says the same sentence', async () => {
    const id = NO_IDS['one letter more than an id has']
    const address = (await client.listResources()).resources.map((resource) => resource.uri).find((uri) => uri.endsWith('/shop'))
    await expect(client.readResource({ uri: `${address?.slice(0, -'shop'.length)}${id}` })).rejects.toThrow(notAnIdSaid(id))
  })
})
