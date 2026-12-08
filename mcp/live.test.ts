import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { follow } from '../server/testing/follow'
import type { Follower } from '../server/testing/follow'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The tool `send_live_events`, driven by the SDK's own client against a real Superglass server on a throwaway
 * workspace: what a tab of the diagram is sent, and what the tool answers its caller.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

async function call(name: string, args: Record<string, unknown> = {}): Promise<{ isError?: boolean; text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** A tab of the app on the diagram: the events it is sent, one at a time. */
async function tab(): Promise<Follower> {
  return follow(await backend.call(async (found) => found.url), 'line', 'browser-test01')
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-live-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const made = await call('create_diagram', { name: 'Line', ops: [{ op: 'addShape', label: 'Planner' }, { op: 'addShape', label: 'Orders' }, { op: 'connect', from: 'Planner', to: 'Orders' }] })
  expect(made.isError, made.text).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('send_live_events', () => {
  it('says that nobody has the diagram open when nobody has, with where to open it', async () => {
    const sent = await call('send_live_events', { id: 'line', events: [{ from: 'Planner', to: 'Orders' }] })
    expect(sent.isError).toBeFalsy()
    const [first, second] = sent.text.split('\n')
    expect(first).toBe('Passed 1 event on to 0 tabs.')
    expect(second).toMatch(/^Nobody has this diagram open in the app, so nobody saw that\. The user can open it at http/)
  })

  it('passes the events on to a tab as they were written, under the name of the MCP server, and says how many went', async () => {
    const open = await tab()
    try {
      const events = [{ from: 'Planner', to: 'Orders' }, { node: 'Planner', count: 3 }, { from: 'Nobody', to: 7 }]
      const sent = await call('send_live_events', { id: 'line', events })
      expect(sent.text).toBe('Passed 3 events on to 1 tab.')
      expect(await open.next()).toEqual({ event: 'live', data: { id: 'line', events, by: 'mcp' } })
    } finally {
      open.close()
    }
  })

  it('takes a diagram by its name as every tool does, and refuses more than five hundred events in words', async () => {
    expect((await call('send_live_events', { id: 'Line', events: [{ node: 'Orders' }] })).text).toContain('Passed 1 event on')
    const tooMany = await call('send_live_events', { id: 'line', events: Array.from({ length: 501 }, () => ({ node: 'Orders' })) })
    expect(tooMany.isError).toBe(true)
  })

  it('says a refused message as an error, in the server\'s own sentence: the fifty-first of one second', async () => {
    // Only the clock is held (the server counts messages by its second): sockets and waits go by real timers.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2030, 0, 1) })
    try {
      const answers = []
      for (let i = 0; i < 51; i++) answers.push(await call('send_live_events', { id: 'line', events: [{ node: 'Orders' }] }))
      expect(answers.slice(0, 50).every((answer) => !answer.isError)).toBe(true)
      expect(answers[50].isError).toBe(true)
      expect(answers[50].text).toContain('Too many live messages for one diagram: 50 a second at the most. Put several events in one message.')
    } finally {
      vi.useRealTimers()
    }
  })
})
