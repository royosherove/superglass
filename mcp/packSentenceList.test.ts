import fs from 'node:fs'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * get_catalogue asked for its packs, driven by the SDK's own client over a throwaway workspace: the line of an
 * installed pack writes a joiner of the pack's sentence by its number. Every joiner is made from its number.
 */

const HELLO = fileURLToPath(new URL('../examples/packs/hello', import.meta.url))
const SMALL = 'superglass-pack.json'
const [NON_JOINER, JOINER] = [0x200c, 0x200d].map((code) => String.fromCodePoint(code))

let dir: string
let backend: Backend
let server: McpServer
let client: Client

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-pack-sentence-'))
  await mkdir(path.join(dir, 'packs'))
  // A folder and a port of its own: a server someone has running is never used, and never disturbed.
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'pack-sentence-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('get_catalogue over a pack whose sentence holds joiners', () => {
  it('"packs" writes each joiner between two letters of the sentence by its number, as it writes the name on the same line', async () => {
    const folder = path.join(dir, 'packs', 'lantern')
    await cp(HELLO, folder, { recursive: true })
    const small = path.join(folder, SMALL)
    await writeFile(small, JSON.stringify({ ...(JSON.parse(fs.readFileSync(small, 'utf8')) as Record<string, unknown>), name: `Lamp${NON_JOINER}light`, about: `Works off${NON_JOINER}line and is re${JOINER}used.` }))
    const result = (await client.callTool({ name: 'get_catalogue', arguments: { packs: true } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
    const text = result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n')
    expect(result.isError).toBeFalsy()
    expect(text).toContain('- "lantern": "Lamp\\u200clight", release "1.0.0", 2 shapes and 3 pictures. "Works off\\u200cline and is re\\u200dused."')
    expect(text).not.toContain(NON_JOINER)
    expect(text).not.toContain(JOINER)
  })
})
