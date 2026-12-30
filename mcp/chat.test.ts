import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS, DENIED_TOOLS } from '../server/agent/harnesses'
import { STYLE_TOOL } from '../src/api/agentStyle'
import { aiSoftwareFactory } from '../src/samples/softwareFactory'
import { Backend } from './backend'
import { CHAT_EDITS, forChat, refuseUnknownTools } from './chat'
import { createMcpServer, INSTRUCTIONS } from './server'

/**
 * The MCP server as the app's own chat is handed it (`--chat` with the names of CHAT_TOOLS, and the id of the
 * chat), beside the server an agent outside gets, both on one real Superglass server with a throwaway workspace.
 * What the chat is offered is reckoned from the full list as the tree has it, so someone else's line in a
 * description turns nothing here red.
 */

/** The chat these servers are told: only a process told its chat has get_message_pictures and the tool of the style guide. */
const CHAT_ID = 'c1'

let dir: string
let backend: Backend
const servers: McpServer[] = []
const clients: Client[] = []

/** Every address a server here was asked to open in a browser. */
const opened: string[] = []
const launch = (url: string): boolean => {
  opened.push(url)
  return true
}

async function connected(options: { chat?: readonly string[]; chatId?: string } = {}): Promise<Client> {
  const server = createMcpServer(backend, { launch, ...options })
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
/** What the chat's own process lists without `--chat`: the full list, and the two tools of a process told its chat. */
let unturned: Tools
let offered: Tools

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-chat-'))
  backend = new Backend({ dir, port: 0, env: {} })
  outside = await connected()
  chat = await connected({ chat: CHAT_TOOLS, chatId: CHAT_ID })
  all = (await outside.listTools()).tools
  unturned = (await (await connected({ chatId: CHAT_ID })).listTools()).tools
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
  it('the server is what it was: 37 tools and its instructions', () => {
    expect(all).toHaveLength(37)
    expect(outside.getInstructions()).toBe(INSTRUCTIONS)
  })

  it('nothing is wrapped: a server handed to the chat with no names registers its tools as before', () => {
    const server = createMcpServer(backend, { launch })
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

  it('strikes seven sentences that order a read, a check or a look, and turns the two that send the agent to add_shapes and connect_shapes first', () => {
    expect(CHAT_EDITS.filter((edit) => edit.instead === '')).toHaveLength(7)
    expect(CHAT_EDITS.filter((edit) => edit.instead !== '').map((edit) => edit.tool)).toEqual(['create_diagram', 'apply_ops'])
  })
})

describe('with --chat, the names of CHAT_TOOLS and the id of a chat', () => {
  it('offers exactly those, each once, in the server\'s order, and sends no instructions', () => {
    const names = offered.map((tool) => tool.name)
    expect(names).toEqual(unturned.map((tool) => tool.name).filter((name) => CHAT_TOOLS.includes(name)))
    expect([...names].sort()).toEqual([...CHAT_TOOLS].sort())
    expect(chat.getInstructions()).toBeUndefined()
  })

  it('starts only when told the id of a chat: without it two of the names are no tools', () => {
    const made = (chatId?: string): McpServer => createMcpServer(backend, { launch, chat: CHAT_TOOLS, chatId })
    expect(() => refuseUnknownTools(made(CHAT_ID))).not.toThrow()
    expect(() => refuseUnknownTools(made())).toThrow(`--chat names "get_message_pictures", "${STYLE_TOOL}": no tool of this server is called that.`)
  })

  it('is, to the character, the full list less the tools not named, less the struck sentences, with the turned ones turned', () => {
    const kept = unturned.filter((tool) => CHAT_TOOLS.includes(tool.name))
    const edits = CHAT_EDITS.filter((edit) => CHAT_TOOLS.includes(edit.tool))
    const saved = edits.reduce((sum, edit) => sum + written(edit.sentence) - written(edit.instead), 0)
    expect(JSON.stringify(offered).length).toBe(JSON.stringify(kept).length - saved)
    // Everything but the descriptions is as an agent outside gets it.
    const undescribed = (tools: readonly object[]): object[] => tools.map((tool) => ({ ...tool, description: '' }))
    expect(undescribed(offered)).toEqual(undescribed(kept))
  })

  it('names in no description and in no field a tool that is not offered', () => {
    const names = new Set(unturned.map((tool) => tool.name))
    const strangers = offered.flatMap((tool) => (JSON.stringify(tool).match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []).filter((word) => names.has(word) && !CHAT_TOOLS.includes(word)).map((word) => `${tool.name}: ${word}`))
    expect(strangers).toEqual([])
  })

  it('orders no read, check or look, and begins apply_ops with what it does', () => {
    const text = offered.map((tool) => tool.description).join('\n')
    for (const order of ['Use it after every round of changes', 'Read the outline before changing', 'Look at it with screenshot_diagram', 'look with screenshot_diagram', 'until it finds nothing', 'Read it before changing how a factory behaves', 'after every change to see what the change did']) expect(text).not.toContain(order)
    expect(descriptionOf(offered, 'apply_ops').startsWith('Change a diagram with a batch of operations: adding, connecting, updating, moving, removing, layers, settings, sub-diagrams, saved views, movies, and many things in one step. Returns')).toBe(true)
    expect(descriptionOf(offered, 'create_diagram')).toContain('watch it being drawn. Then add to it with apply_ops.\n')
    expect(descriptionOf(offered, 'run_scenario')).toContain('Use it before saying a design works. ')
  })

  it('refuses a name that is no tool, with the names there are', () => {
    const server = createMcpServer(backend, { launch, chat: ['apply_ops', 'nope', 'get_diagrams'] })
    expect(() => refuseUnknownTools(server)).toThrow(`--chat names "nope", "get_diagrams": no tool of this server is called that. The tools there are: ${all.map((tool) => tool.name).join(', ')}.`)
  })

  it('lists no tool that the chat is denied, and a call of one by its name is answered as a tool that is not there: no file, no window, no drawing removed', async () => {
    expect(offered.map((tool) => tool.name).filter((name) => DENIED_TOOLS.includes(name))).toEqual([])
    const { id } = await backend.call((client) => client.create({ name: 'Kept', document: aiSoftwareFactory() }))
    const file = path.join(dir, 'kept.svg')
    /** What each would do for an agent outside: write the file, hand out the block, remove the drawing, open a window, pass an event on. */
    const calls: Record<string, Record<string, unknown>> = {
      export_diagram: { id, format: 'svg', path: file },
      embed_diagram: { id },
      delete_diagram: { id },
      open_in_browser: { id },
      send_live_events: { id, events: [] },
      save_brand: { id: 'crumb', remove: true },
    }
    expect(Object.keys(calls).sort()).toEqual([...DENIED_TOOLS].sort())
    const windows = opened.length
    for (const name of DENIED_TOOLS) {
      const answer = (await chat.callTool({ name, arguments: calls[name] })) as { isError?: boolean; content: Array<{ text?: string }> }
      // The server's sentence for a name that is on no list: after it, the tools of the chat alone.
      expect([name, answer.isError, answer.content[0].text]).toEqual([name, true, `There is no tool called "${name}". The tools here: ${offered.map((tool) => tool.name).join(', ')}.`])
    }
    expect([existsSync(file), opened.length - windows]).toEqual([false, 0])
    expect((await backend.call((client) => client.list())).map((diagram) => diagram.id)).toContain(id)
  })

  it('answers create_diagram with the address alone: the answer names no tool that the chat is denied', async () => {
    const answer = (await chat.callTool({ name: 'create_diagram', arguments: { name: 'Made in the chat' } })) as { isError?: boolean; content: Array<{ text?: string }> }
    const text = answer.content.map((block) => block.text ?? '').join('\n')
    expect([answer.isError ?? false, text]).toEqual([false, expect.stringMatching(/^Created "made-in-the-chat" \("Made in the chat"\): [^\n]+\.\nThe user can watch it at http:\/\/127\.0\.0\.1:\d+\/\?doc=made-in-the-chat$/)])
    expect(DENIED_TOOLS.filter((name) => text.includes(name))).toEqual([])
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
