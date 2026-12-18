import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from './backend'
import { createMcpServer } from './server'

/*
 * A key that a tool does not have is refused by its name, whatever the key is called: a key called as something
 * that every object inherits is one too. And the keys of the arguments are their own keys alone.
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

/** A tool that reads, one that writes and the reading as a threat model, each with what it needs beside the id. */
const THREE: Record<string, Record<string, unknown>> = { get_diagram: {}, apply_ops: { ops: [{ op: 'addShape', label: 'Till' }] }, get_threat_model: {} }

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-own-keys-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'own-keys-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  await backend.call((app) => app.create({ id: 'shop', name: 'Shop' }))
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('a key that a tool does not have', () => {
  /** The arguments as a call over the wire brings them: the key is an own key of the object, whatever it is called. */
  const withKey = (key: string): Record<string, unknown> => JSON.parse(`{"id":"shop",${JSON.stringify(key)}:{"only":"crossings"}}`) as Record<string, unknown>

  for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    it.each(Object.keys(THREE))(`${key}: %s refuses it by its name and says what it takes`, async (tool) => {
      const answer = await call(tool, { ...THREE[tool], ...withKey(key) })
      expect(answer.isError).toBe(true)
      expect(answer.text.split('\n')[0]).toContain(`Unrecognized key: "${key}"`)
      expect(answer.text.split('\n').at(-1)).toMatch(new RegExp(`${tool} takes: "id"`))
    })
  }

  it('a key that the arguments only inherit is not one of theirs: it is neither refused nor read', async () => {
    const inherited = Object.assign(Object.create({ stranger: 1, only: 'findings' }) as Record<string, unknown>, { id: 'shop' })
    const answer = await call('get_threat_model', inherited)
    expect(answer).toEqual(await call('get_threat_model', { id: 'shop' }))
  })
})
