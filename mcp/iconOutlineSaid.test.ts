import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { OPS } from '../cli/vocabulary'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * Where an agent finds the word that draws an icon as an outline: the help of the operations that take a style,
 * and the description of the tool add_shapes. The tools are listed only: no tool is called and no server stands.
 */

const THE_WORDS = 'iconMode: mono|outline|none'
const WHAT_AN_OUTLINE_DRAWS = /outline for a see-through tile [^;()]*;/

let server: McpServer
let client: Client

beforeAll(async () => {
  server = createMcpServer(new Backend({ env: {} }), { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'outline-help', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
})

describe('the word outline of iconMode, where an agent reads what a style takes', () => {
  it.each(['addShape', 'updateShape'])('the help of %s names the three words and says what an outline draws', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(THE_WORDS)
    expect(fields).toMatch(WHAT_AN_OUTLINE_DRAWS)
  })

  it('the tool add_shapes names the three words and says what an outline draws', async () => {
    const tool = (await client.listTools()).tools.find((one) => one.name === 'add_shapes')
    const said = JSON.stringify(tool?.inputSchema)
    expect(said).toContain(THE_WORDS)
    expect(said).toMatch(WHAT_AN_OUTLINE_DRAWS)
  })

  it('says what an outline draws in a dozen words or so', () => {
    const clause = /outline for ([^;()]*);/.exec(OPS.find((doc) => doc.op === 'addShape')?.signature ?? '')?.[1] ?? ''
    expect(clause.split(' ').length).toBeGreaterThan(5)
    expect(clause.split(' ').length).toBeLessThanOrEqual(14)
  })
})
