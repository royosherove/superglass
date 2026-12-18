import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { PAGE_TOOLS } from '../src/api/packPage'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The tools that the made page of a pack names, held to the server's own list. The pages are made in src/api,
 * which may not read the server. No tool is called: the list is asked and nothing else.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-pack-page-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'pack-page-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

it('a pack’s page names two tools of the server: the one that answers a pack by the field "pack", and the one that adds shapes by their "concept"', async () => {
  const { tools } = await client.listTools()
  const named = (name: string): { inputSchema: { properties?: Record<string, any> } } | undefined => tools.find((one) => one.name === name)
  expect(Object.keys(named(PAGE_TOOLS.catalogue)?.inputSchema.properties ?? {})).toContain('pack')
  expect(Object.keys(named(PAGE_TOOLS.add)?.inputSchema.properties?.shapes?.items?.properties ?? {})).toContain('concept')
})
