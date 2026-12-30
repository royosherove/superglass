import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { box, page } from '../src/drawio/testing/file'
import { Backend } from './backend'
import { createMcpServer, LISTS_THEM } from './server'

/** What the tools say where a diagram is refused: what stands, and what would pass. */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'refused-says-'))
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app'), watch: false })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'refused-says', version: '1.0.0' })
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

describe('create_diagram with an id that no diagram can have', () => {
  it('answers with the sentence of the server, which names the id that would pass', async () => {
    const { refused, text } = await call('create_diagram', { name: 'Bike shop', id: 'Bike-Shop' })
    expect(refused).toBe(true)
    expect(text).toContain('got "Bike-Shop". Use "bike-shop".')
    expect(text).not.toContain('pattern')
    expect((await call('create_diagram', { name: 'Bike shop', id: 'bike-shop' })).refused).toBe(false)
  })
})

describe('a name that another diagram has', () => {
  it('is answered with the id that the new diagram got', async () => {
    expect((await call('create_diagram', { name: 'Bakery' })).text).not.toContain('was taken')
    expect((await call('create_diagram', { name: 'Bakery' })).text.split('\n')[1]).toBe('"bakery" was taken, so this one is "bakery-2".')
  })
})

describe('a diagram that is not there', () => {
  it('is answered with what a refused create_diagram did, the tool that lists them, and the id a letter away', async () => {
    await call('create_diagram', { name: 'Bakery' })
    expect((await call('get_diagram', { id: 'bakey' })).text).toBe(`There is no diagram called "bakey" in the workspace. ${LISTS_THEM} Did you mean "bakery"?`)
    expect((await call('apply_ops', { id: 'florist', ops: [{ op: 'addShape', kind: 'box' }] })).text).toBe(`There is no diagram called "florist" in the workspace. ${LISTS_THEM}`)
  })
})

describe('what came of a refusal', () => {
  const NOT_APPLIED = [{ op: 'connect', from: 'oven', to: 'shelf' }]

  it('create_diagram ends with that no diagram was made, where the server refuses', async () => {
    await call('create_diagram', { name: 'Bakery' })
    for (const asked of [{ ops: NOT_APPLIED }, { id: 'bakery' }, { id: 'Bakery' }]) {
      const { refused, text } = await call('create_diagram', { name: 'Bakery', ...asked })
      expect([refused, text.endsWith('. No diagram was made.'), text.split('No diagram was made').length], JSON.stringify(asked)).toEqual([true, true, 2])
    }
    expect((await call('create_diagram', { name: 'Bakery', id: 'bakery', replace: true, ops: NOT_APPLIED })).text).toMatch(/\. No diagram was made or replaced\.$/)
  })

  it('apply_ops ends with that nothing was changed', async () => {
    await call('create_diagram', { name: 'Bakery' })
    expect(await call('apply_ops', { id: 'bakery', ops: NOT_APPLIED })).toEqual({ refused: true, text: expect.stringMatching(/\. Nothing was changed\.$/) })
  })

  it('a file of several pages says once that none was made or replaced, and once others were made, names those', async () => {
    const pages = ['Oven', 'Shelf', 'Till'].map((name) => `<diagram name="${name}">${page(box('b1', name, 0, 0))}</diagram>`).join('')
    await writeFile(path.join(dir, 'shop.drawio'), `<mxfile>${pages}</mxfile>`)
    await writeFile(path.join(dir, 'shop-2.superglass.json'), '{ broken')
    const asked = { name: 'Shop', fromDrawio: { path: 'shop.drawio' } }
    const none = await call('create_diagram', { ...asked, replace: true })
    expect(none).toEqual({ refused: true, text: expect.stringMatching(/^Page 2 \("Shop 2"\): .+\. No diagram was made or replaced\.$/) })
    expect(none.text.match(/was made/g)).toHaveLength(1)

    const create = running.workspace.create.bind(running.workspace)
    let written = 0
    const refusing = vi.spyOn(running.workspace, 'create').mockImplementation((input, ...rest) => create(++written === 2 ? { ...input, id: 'No Id' } : input, ...rest))
    const some = await call('create_diagram', asked)
    refusing.mockRestore()
    expect(some.refused).toBe(true)
    expect(some.text).toMatch(/^Page 2 \("Shop 2"\): .+\. This page was not made, nor the one after it\.\nThe pages before it:\nCreated "shop"/)
    expect(some.text).not.toContain('No diagram was made')
  })
})
