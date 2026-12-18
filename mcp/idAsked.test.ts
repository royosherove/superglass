import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ArchClient } from '../cli/client'
import { notAnIdSaid } from '../cli/where'
import { LONGEST_FOUND_ID } from '../src/api/fields'
import { Backend } from './backend'
import { createMcpServer } from './server'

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

/** The tools whose "id" is not that of a diagram that stands: the id that a new diagram is to get, and the id of an extension. */
const ID_OF_SOMETHING_ELSE = ['create_diagram', 'get_extensions', 'set_extension', 'remove_extension']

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

describe('a text that can be the id of no diagram', () => {
  for (const [what, id] of Object.entries(NO_IDS)) {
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
    expect((await call('get_diagram', { id })).text).toBe(`There is no diagram called "${'a'.repeat(60)}…" in the workspace.`)
  })

  it('every tool that takes the id of a diagram says the same sentence and asks the server nothing', async () => {
    const { tools } = await client.listTools()
    const taking = tools.filter((tool) => Object.hasOwn(tool.inputSchema.properties ?? {}, 'id') && !ID_OF_SOMETHING_ELSE.includes(tool.name))
    expect(taking.length).toBeGreaterThanOrEqual(29)
    const id = NO_IDS['70,000 letters']
    const said: Record<string, string> = {}
    const asked = await asksDuring(async () => {
      for (const tool of taking) said[tool.name] = (await call(tool.name, { id, ...BESIDE_THE_ID[tool.name] })).text
    })
    expect(said).toEqual(Object.fromEntries(taking.map((tool) => [tool.name, notAnIdSaid(id)])))
    expect(asked).toBe(0)
  })

  it('the outline of a diagram, read as a resource, says the same sentence', async () => {
    const id = NO_IDS['one letter more than an id has']
    const address = (await client.listResources()).resources.map((resource) => resource.uri).find((uri) => uri.endsWith('/shop'))
    await expect(client.readResource({ uri: `${address?.slice(0, -'shop'.length)}${id}` })).rejects.toThrow(notAnIdSaid(id))
  })
})
