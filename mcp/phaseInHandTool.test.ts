import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { answeringPage, PAGE_SHOWS } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The phase in hand as the tool get_view says it: a stand-in for a page reports the id of the phase that its
 * stage shows, and the tool names the phase and its place, in the letters in which a step names it.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client
let base: string
let page: AnsweringPage
const PAGE = 'browser-orchard2'

async function tool(name: string, args: Record<string, unknown>): Promise<string> {
  const result = (await client.callTool({ name, arguments: args })) as { content: Array<{ type: string; text?: string }> }
  return result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n')
}
/** The lines of get_view that name the phase in hand. */
const said = async (id: string): Promise<string[]> => (await tool('get_view', { id })).split('\n').filter((line) => line.includes('hase in hand'))
/** The page of the orchard reports again, with the phase that is handed. */
const reports = (phase?: string) =>
  fetch(`${base}/api/diagrams/orchard/ui`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': PAGE }, body: JSON.stringify({ view: { ...PAGE_SHOWS, ...(phase === undefined ? {} : { phase }) } }) })

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-phase-in-hand-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  base = (await backend.connect()).client.url
  await client.callTool({ name: 'create_diagram', arguments: { name: 'Orchard', ops: [{ op: 'addShape', concept: 'database', label: 'Press' }, ...['Saplings', 'First harvest', 'Cider house'].map((name) => ({ op: 'setPhase', name }))] } })
  page = await answeringPage(base, 'orchard', { client: PAGE, shows: { phase: 'p2' } })
})

afterAll(async () => {
  page.close()
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the phase in hand as get_view says it', () => {
  it('names the phase that the page reports and its place, and nothing when the page shows every phase', async () => {
    expect(await said('orchard')).toEqual(['The phase in hand is “First harvest”, phase 2 of 3'])
    const kept = await reports()
    expect(kept.ok).toBe(true)
    expect(await said('orchard')).toEqual([])
  })

  it('after a step by set_view it names the same phase in the same letters as the answer of the step', async () => {
    const went = 'the phase in hand is “Cider house”, phase 3 of 3'
    const [stepped] = await Promise.all([tool('set_view', { id: 'orchard', phase: 'next' }), page.takes(() => [`done; ${went}`])])
    expect(stepped).toContain(`What became of it: done; ${went}.`)
    const kept = await reports('p3')
    expect(kept.ok).toBe(true)
    expect(await said('orchard')).toEqual([`T${went.slice(1)}`])
  })

  it('the description of the tool names the phase in hand inside its room, and keeps what it says of a presentation', async () => {
    const { tools } = await client.listTools()
    const description = tools.find((one) => one.name === 'get_view')?.description ?? ''
    expect(description).toContain('which phase is in hand')
    expect(description).toContain('while they present, which slide is up')
    expect(description.length).toBeLessThan(4096)
  })
})
