import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { STRICT_NEEDS_OPS } from '../src/api/strictBatch'
import { Backend } from './backend'
import { createMcpServer, STRICT } from './server'

/** "strict" of create_diagram, apply_ops and set_scenario, and "dryRun" of create_diagram. */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'strict-by-tools-'))
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app'), watch: false })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'strict-by-tools', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})
afterEach(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

async function call(name: string, args: Record<string, unknown> = {}): Promise<{ refused: boolean; text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { refused: result.isError === true, text: result.content.map((block) => block.text ?? '').join('\n') }
}
const step = (id: string, label: string) => ({ op: 'addShape', id, concept: 'service', label })
const BAKERY = [step('order', 'Order'), step('bake', 'Bake'), { op: 'connect', from: 'order', to: 'bake' }]

describe('create_diagram', () => {
  it('tries a diagram and makes none: what it would hold, each operation, every warning', async () => {
    const { refused, text } = await call('create_diagram', { name: 'Bakery', layers: ['Shop', 'Kitchen'], ops: [...BAKERY, step('bake2', 'Bake')], dryRun: true })
    expect(refused).toBe(false)
    expect(text.split('\n')[0]).toBe('Dry run: nothing was made. It would hold 2 layers, 3 shapes, 1 connector. Its id would be "bakery".')
    expect(text).toMatch(/\n4\. .*\n\nWarnings:\n- ops\[/)
    expect(await readdir(dir)).toEqual([])
  })

  it('refuses operations with a warning, and makes nothing', async () => {
    const { refused, text } = await call('create_diagram', { name: 'Bakery', ops: [...BAKERY, step('bake2', 'Bake')], strict: true })
    expect(refused).toBe(true)
    expect(text).toMatch(/"strict" accepts none\. No diagram was made\.$/)
    expect(await readdir(dir)).toEqual([])
  })

  it('takes both with operations alone', async () => {
    expect((await call('create_diagram', { name: 'Bakery', strict: true })).text).toBe(STRICT_NEEDS_OPS)
    expect((await call('create_diagram', { name: 'Bakery', copyOf: 'other', dryRun: true })).text).toBe(STRICT.ofOperations('dryRun', 'copyOf'))
  })
})

it.each([
  ['apply_ops', { ops: [step('bake2', 'Bake')] }],
  ['set_scenario', { scenario: 'One loaf', steps: [{ hop: 'Order -> Bake' }, { hop: 'Order -> Bake' }] }],
])('%s refuses a call that would leave a warning, and changes nothing', async (tool, asked) => {
  await call('create_diagram', { name: 'Bakery', ops: BAKERY })
  const { refused, text } = await call(tool, { id: 'bakery', ...asked, strict: true })
  expect(refused).toBe(true)
  expect(text).toMatch(/"strict" accepts none\. Nothing was changed\.$/)
  expect((await running.workspace.get('bakery')).revision).toBe(1)
  expect((await call(tool, { id: 'bakery', ...asked })).refused).toBe(false)
})
