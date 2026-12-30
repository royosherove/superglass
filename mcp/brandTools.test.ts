import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { CRUMB, SPOKE } from '../src/look/testing/brandsMadeUp'
import { Backend } from './backend'
import { createMcpServer } from './server'

/** The brands of the workspace through the tools: kept, listed, laid on what is made, replaced and removed. */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'brand-tools-'))
  running = await startServer({ dir, port: 0, watch: false })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'brand-tools', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})
afterEach(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

async function call(name: string, args: Record<string, unknown> = {}): Promise<string> {
  const { content } = (await client.callTool({ name, arguments: args })) as { content: Array<{ text?: string }> }
  return content.map(({ text }) => text ?? '').join('\n')
}

describe('brands by the tools', () => {
  it('one is kept, listed, given back as it was sent, and removed', async () => {
    expect(await call('get_catalogue', { brands: true })).toContain('This workspace has no brand yet.')
    expect(await call('save_brand', { id: 'crumb', brand: CRUMB })).toContain('Kept the brand "crumb": "Crumb & Kettle", 4 colours, 3 rules.')
    expect(await call('get_catalogue', { brands: true })).toContain('crumb  "Crumb & Kettle"')
    expect(JSON.parse(await call('get_catalogue', { brand: 'crumb' }))).toEqual(CRUMB)
    expect(await call('save_brand', { id: 'crumb', remove: true })).toContain('Removed the brand "crumb".')
    expect(await call('get_catalogue', { brand: 'crumb' })).toContain('There is no brand "crumb".')
  })

  it('one that stands stays without "replace", and a call that asks for two things is refused', async () => {
    await call('save_brand', { id: 'crumb', brand: CRUMB })
    expect(await call('save_brand', { id: 'crumb', brand: SPOKE })).toContain('There is a brand "crumb" already, and it was left as it is.')
    expect(await call('save_brand', { id: 'crumb', brand: SPOKE, replace: true })).toContain('Replaced the brand "crumb"')
    expect(await call('save_brand', { id: 'crumb', brand: SPOKE, remove: true })).toContain('"remove": true goes with "id" and nothing else.')
    expect(await call('save_brand', { id: 'crumb' })).toContain('Give one of the two: "from"')
    expect(await call('get_catalogue', { brands: true, packs: true })).toContain('leave "brands" out')
  })

  it('an id that no brand can have is refused before the server is asked', async () => {
    for (const said of [await call('save_brand', { id: '..', remove: true }), await call('save_brand', { id: '.', brand: CRUMB }), await call('get_catalogue', { brand: '..' })]) expect(said).toContain('The id of a brand has 1 to 80 lower-case letters')
  })

  it('one is taken out of a diagram that looks right, and lays the same look on another', async () => {
    await call('create_diagram', { name: 'Orders', ops: [{ op: 'addShape', id: 'oven', kind: 'box', style: { fill: '#4a1d3f' } }] })
    expect(await call('save_brand', { id: 'crumb', from: 'Orders', name: 'Crumb & Kettle' })).toContain('Kept the brand "crumb": "Crumb & Kettle", 1 colour, 1 rule.\nTaken from the diagram:\n- "box": fill #4a1d3f')
    await call('create_diagram', { name: 'Evening', ops: [{ op: 'addShape', id: 'rack', kind: 'box' }], brand: 'crumb' })
    expect(await call('get_diagram', { id: 'evening', format: 'json' })).toContain('"fill":"#4a1d3f"')
    expect(await call('save_brand', { id: 'crumb', from: 'orders', brand: CRUMB })).toContain('Give one of the two')
    const logo = '<svg viewBox="0 0 40 20"><rect width="40" height="20" fill="#b5482a"/></svg>'
    expect(await call('save_brand', { id: 'crumb', brand: CRUMB, replace: true, logo })).toContain('"logo" goes with "from"')
    expect(await call('save_brand', { id: 'crumb', from: 'orders', replace: true, logo })).toContain('- the logo that was sent')
    expect(await call('save_brand', { id: 'crumb', from: 'orders', replace: true, force: true })).toContain('The brand "crumb" is this already')
    expect(await call('save_brand', { id: 'crumb', brand: CRUMB, replace: true, force: true })).toContain('"force" goes with "from"')
    expect(await call('get_catalogue', { brands: true })).toContain(', a logo')
    expect(await call('save_brand', { id: 'spoke', from: 'noon' })).toContain('"noon"')
  })

  it('a new diagram wears it, however it is made', async () => {
    await call('save_brand', { id: 'crumb', brand: CRUMB })
    expect(await call('create_diagram', { name: 'Morning', ops: [{ op: 'addShape', id: 'oven', kind: 'box' }], brand: 'crumb' })).toContain('Brand "Crumb & Kettle"')
    expect(await call('create_diagram', { name: 'Evening', copyOf: 'morning', brand: 'crumb' })).toContain('Brand "Crumb & Kettle"')
    expect(await call('create_diagram', { name: 'Layers', example: 'layered-system', brand: 'crumb' })).toContain('Brand "Crumb & Kettle"')
    for (const id of ['morning', 'evening', 'layers']) expect(await call('get_diagram', { id, format: 'json' })).toContain('"id":"crumb"')
    expect(await call('create_diagram', { name: 'Noon', brand: 'crumbs' })).toContain('Did you mean "crumb"?')
  })
})
