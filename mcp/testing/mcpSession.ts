import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Backend } from '../backend'
import { createMcpServer } from '../server'

/**
 * A session of the MCP server for a test, with no agent: a throwaway workspace (the mark begins the name of its
 * folder), a backend on port 0 with an empty environment, the MCP server with a launch that opens nothing, and
 * the SDK's own client linked to it in memory. `call` asks a tool and joins the texts of its answer; `close`
 * closes all three and takes the workspace away. A new test of the MCP server asks for one in its own
 * `beforeAll` and closes it in its own `afterAll`: it writes no start of its own. A test of the tools that the
 * chat has asks for `chatSession` (./chatSession).
 */

export interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

export interface McpSession {
  dir: string
  backend: Backend
  server: McpServer
  client: Client
  call: (name: string, args?: Record<string, unknown>) => Promise<Answer & { text: string }>
  close: () => Promise<void>
}

export async function mcpSession(mark: string): Promise<McpSession> {
  const dir = await mkdtemp(path.join(tmpdir(), mark))
  const backend = new Backend({ dir, port: 0, env: {} })
  const server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test-session', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])

  async function call(name: string, args: Record<string, unknown> = {}): Promise<Answer & { text: string }> {
    const result = (await client.callTool({ name, arguments: args })) as Answer
    return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
  }

  async function close(): Promise<void> {
    await client.close()
    await server.close()
    await backend.close()
    await rm(dir, { recursive: true, force: true })
  }

  return { dir, backend, server, client, call, close }
}
