import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { STYLE_TOOL } from '../src/api/agentStyle'
import { aiSoftwareFactory } from '../src/samples/softwareFactory'
import { Backend } from './backend'
import { CHAT_EDITS, forChat, refuseUnknownTools } from './chat'
import { createMcpServer, INSTRUCTIONS } from './server'

/**
 * The MCP server as the app's own chat is handed it (`--chat`), beside the server an agent outside gets, both
 * on one real Superglass server with a throwaway workspace. What the chat is offered is reckoned from the full
 * list as the tree has it, so someone else's line in a description turns nothing here red.
 */

/**
 * What the chat is offered here: its tools but the two that say again what apply_ops says, and but the two that
 * only a process told its chat has (get_message_pictures: mcp/pictures.test.ts; set_style_guide: mcp/style.test.ts).
 * These servers are told none.
 */
const OFFERED = CHAT_TOOLS.filter((name) => name !== 'add_shapes' && name !== 'connect_shapes' && name !== 'get_message_pictures' && name !== STYLE_TOOL)

let dir: string
let backend: Backend
const servers: McpServer[] = []
const clients: Client[] = []

async function connected(chat?: readonly string[]): Promise<Client> {
  const server = createMcpServer(backend, { launch: () => true, chat })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  servers.push(server)
  clients.push(client)
  return client
}

let outside: Client
let chat: Client
type Tools = Awaited<ReturnType<Client['listTools']>>['tools']
let all: Tools
let offered: Tools

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-chat-'))
  backend = new Backend({ dir, port: 0, env: {} })
  outside = await connected()
  chat = await connected(OFFERED)
  all = (await outside.listTools()).tools
  offered = (await chat.listTools()).tools
})

afterAll(async () => {
  for (const client of clients) await client.close()
  for (const server of servers) await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

const descriptionOf = (tools: Tools, name: string): string => tools.find((tool) => tool.name === name)?.description ?? ''
/** How long a text is inside a list written as JSON. */
const written = (text: string): number => JSON.stringify(text).length - 2

describe('without --chat', () => {
  it('the server is what it was: 34 tools and its instructions', () => {
    expect(all).toHaveLength(34)
    expect(outside.getInstructions()).toBe(INSTRUCTIONS)
  })

  it('nothing is wrapped: a server handed to the chat with no names registers its tools as before', () => {
    const server = createMcpServer(backend, { launch: () => true })
    const register = server.registerTool
    forChat(server, undefined)
    expect(server.registerTool).toBe(register)
    expect(() => refuseUnknownTools(server)).not.toThrow()
  })
})

describe('the list of what is struck and turned', () => {
  it.each(CHAT_EDITS)('$tool: "$sentence" stands in the full description, once', ({ tool, sentence }) => {
    expect(descriptionOf(all, tool).split(sentence)).toHaveLength(2)
  })

  it('strikes seven sentences that order a read, a check or a look, and turns the two that name a tool the chat is not offered', () => {
    expect(CHAT_EDITS.filter((edit) => edit.instead === '')).toHaveLength(7)
    expect(CHAT_EDITS.filter((edit) => edit.instead !== '').map((edit) => edit.tool)).toEqual(['create_diagram', 'apply_ops'])
  })
})

describe('with --chat and the chat\'s 28 names', () => {
  it('offers those 28, in the server\'s order, and sends no instructions', () => {
    expect(offered.map((tool) => tool.name)).toEqual(all.map((tool) => tool.name).filter((name) => OFFERED.includes(name)))
    expect(offered).toHaveLength(28)
    expect(chat.getInstructions()).toBeUndefined()
  })

  it('is, to the character, the full list less the tools not named, less the struck sentences, with the turned ones turned', () => {
    const kept = all.filter((tool) => OFFERED.includes(tool.name))
    const edits = CHAT_EDITS.filter((edit) => OFFERED.includes(edit.tool))
    const saved = edits.reduce((sum, edit) => sum + written(edit.sentence) - written(edit.instead), 0)
    expect(JSON.stringify(offered).length).toBe(JSON.stringify(kept).length - saved)
    // Everything but the descriptions is as an agent outside gets it.
    const undescribed = (tools: readonly object[]): object[] => tools.map((tool) => ({ ...tool, description: '' }))
    expect(undescribed(offered)).toEqual(undescribed(kept))
  })

  it('names in no description and in no field a tool that is not offered', () => {
    const names = new Set(all.map((tool) => tool.name))
    const strangers = offered.flatMap((tool) => (JSON.stringify(tool).match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []).filter((word) => names.has(word) && !OFFERED.includes(word)).map((word) => `${tool.name}: ${word}`))
    expect(strangers).toEqual([])
  })

  it('orders no read, check or look, and begins apply_ops with what it does', () => {
    const text = offered.map((tool) => tool.description).join('\n')
    for (const order of ['Use it after every round of changes', 'Read the outline before changing', 'look with screenshot_diagram', 'until it finds nothing', 'Read it before changing how a factory behaves', 'after every change to see what the change did']) expect(text).not.toContain(order)
    expect(descriptionOf(offered, 'apply_ops').startsWith('Change a diagram with a batch of operations: adding, connecting, updating, moving, removing, layers, settings, sub-diagrams, saved views, movies, and many things in one step. Returns')).toBe(true)
    expect(descriptionOf(offered, 'create_diagram')).toContain('watch it being drawn. Then add to it with apply_ops.\n')
    expect(descriptionOf(offered, 'run_scenario')).toContain('Use it before saying a design works. ')
  })

  it('refuses a name that is no tool, with the names there are', () => {
    const server = createMcpServer(backend, { launch: () => true, chat: ['apply_ops', 'nope', 'get_diagrams'] })
    expect(() => refuseUnknownTools(server)).toThrow(`--chat names "nope", "get_diagrams": no tool of this server is called that. The tools there are: ${all.map((tool) => tool.name).join(', ')}.`)
  })

  it('does not run a tool it does not offer', async () => {
    const answer = (await chat.callTool({ name: 'add_shapes', arguments: { id: 'x', shapes: [] } }).catch((error: unknown) => ({ isError: true, content: [{ type: 'text', text: String(error) }] }))) as { isError?: boolean; content: Array<{ text?: string }> }
    expect(answer.isError).toBe(true)
    expect(answer.content[0].text).toMatch(/add_shapes/)
  })
})

describe('set_scenario for the chat', () => {
  const STORY = 'A chat message becomes a release'
  const addStep = { hops: [{ connector: { from: 'Chat message', to: 'Slack' } }], say: 'The next request comes in.' }
  const text = async (client: Client, id: string, fields: Record<string, unknown>): Promise<string> => {
    const answer = (await client.callTool({ name: 'set_scenario', arguments: { id, scenario: STORY, ...fields } })) as { isError?: boolean; content: Array<{ text?: string }> }
    expect(answer.isError).toBeFalsy()
    // Each answer is of a copy of its own: said without the copy's id, two answers can be held against each other.
    return answer.content.map((block) => block.text ?? '').join('\n').replaceAll(`"${id}"`, '"the copy"')
  }
  const copy = async (): Promise<string> => (await backend.call((client) => client.create({ name: 'Factory', document: aiSoftwareFactory() }))).id

  it('answers a changed part in short: what was made and the warnings, not the whole scenario again and no order to run it', async () => {
    const full = await text(outside, await copy(), { addStep })
    const short = await text(chat, await copy(), { addStep })
    expect(full).toContain('Run it with run_scenario and read the scorecard.')
    expect(short).not.toContain('Run it with')
    expect(short.length).toBeLessThan(1900)
    expect(full.length).toBeGreaterThan(2 * short.length)
    // The short answer is the head of the full one: the same sentence of what was made.
    expect(full.startsWith(short.split('\nWarnings:')[0])).toBe(true)
    expect(short).toMatch(/^Changed scenario \S+ in "the copy" \(now at revision 2\)\.\n\n/)
  })

  it('carries what the scenario says can no longer happen', async () => {
    const short = await text(chat, await copy(), { addStep: { hops: [{ connector: { from: 'Coding agent', to: 'Pull request' } }], say: 'Out of turn.' } })
    expect(short).toMatch(/\nWarnings:\n- Scenario "A chat message becomes a release": Step \d+ cannot happen/)
  })

  it('answers as an agent outside is answered when the call gives the steps whole', async () => {
    const steps = [addStep]
    expect(await text(chat, await copy(), { steps })).toBe(await text(outside, await copy(), { steps }))
  })
})
