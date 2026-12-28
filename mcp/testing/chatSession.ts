import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { startServer } from '../../server'
import type { RunningServer } from '../../server'
import { CHAT_TOOLS } from '../../server/agent/harnesses'
import { Backend } from '../backend'
import { createMcpServer } from '../server'
import type { Answer } from './mcpSession'

/**
 * A session of the MCP server with the tools that the chat has, for a test: a throwaway folder (the mark begins
 * its name), a running server on a free port with its workspace in `ws` there, a backend that asks that server by
 * its address, and the SDK's own client linked in memory. `call` asks a tool and says whether it refused, with the
 * texts of its answer joined; `close` closes all of it and takes the folder away. A new test of the chat's tools
 * asks for one in its own `beforeAll` and closes it in its own `afterAll`: it writes no start of its own.
 */

export interface ChatSession {
  dir: string
  running: RunningServer
  backend: Backend
  server: McpServer
  chat: Client
  call: (name: string, args: Record<string, unknown>) => Promise<{ refused: boolean; text: string }>
  close: () => Promise<void>
}

export async function chatSession(mark: string): Promise<ChatSession> {
  const dir = await mkdtemp(path.join(tmpdir(), mark))
  const running = await startServer({ dir: path.join(dir, 'ws'), port: 0, appDir: path.join(dir, 'no-app') })
  const backend = new Backend({ server: running.url, env: {} })
  const server = createMcpServer(backend, { launch: () => true, chat: CHAT_TOOLS, chatId: 'c1' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const chat = new Client({ name: 'test-chat', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), chat.connect(clientSide)])

  async function call(name: string, args: Record<string, unknown>): Promise<{ refused: boolean; text: string }> {
    const answer = (await chat.callTool({ name, arguments: args })) as Answer
    return { refused: answer.isError === true, text: answer.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
  }

  async function close(): Promise<void> {
    await chat.close()
    await server.close()
    await backend.close()
    await running.close()
    await rm(dir, { recursive: true, force: true })
  }

  return { dir, running, backend, server, chat, call, close }
}
