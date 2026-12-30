import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DRAWING, serverWithDrawing, TOO_LARGE } from '../cli/testing/batchesTooLarge'
import type { ServerWithDrawing } from '../cli/testing/batchesTooLarge'
import { Backend } from './backend'
import { createMcpServer } from './server'

/** `apply_ops` with a number written too large to be a number: the tool names the operation and the field, and the batch is not sent. */

let server: ServerWithDrawing
let backend: Backend
let client: Client

beforeAll(async () => {
  server = await serverWithDrawing()
  backend = new Backend({ server: server.url, env: {} })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'too-large', version: '1.0.0' })
  await Promise.all([createMcpServer(backend).connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await backend.close()
  await server.close()
})

/** The tool is handed the batch as the reader of an agent's line makes it. */
async function applyOps(ops: string, more: Record<string, unknown> = {}): Promise<{ isError?: boolean; text: string }> {
  const answer = (await client.callTool({ name: 'apply_ops', arguments: { id: DRAWING, ops: JSON.parse(ops), ...more } })) as { isError?: boolean; content: Array<{ text?: string }> }
  return { isError: answer.isError, text: answer.content.map((block) => block.text ?? '').join('\n') }
}

describe('a number too large to be a number, through the MCP server', () => {
  it('apply_ops refuses a batch that holds a number too large to be a number, names the operation and the field, and nothing is written', async () => {
    const stood = await server.stands()
    for (const { what, ops, refused } of TOO_LARGE) {
      expect([what, await applyOps(ops)]).toEqual([what, { isError: true, text: `${refused} Nothing was changed.` }])
      expect([what, await applyOps(ops, { dryRun: true })]).toEqual([what, { isError: true, text: `${refused} Nothing was changed.` }])
    }
    expect(await server.stands()).toEqual(stood)
  })
})
