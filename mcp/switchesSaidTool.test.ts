import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { answeringPage } from '../server/testing/answeringPage'
import { Backend } from './backend'
import { createMcpServer } from './server'

/*
 * get_view says how the three switches of the page of the person stand, in the line of the report, and its
 * description says that it does, inside its room. The three arguments of set_view that turn a switch each end
 * by naming the tool that reads it.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'agent', 'fake-harness.mjs')
const CONFIG = { default: 'fake', harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--text', '{prompt}'], output: 'text' }] }
const HEAD = 'Switches of the page: '

let dir: string
let backend: Backend
let base: string
let client: Client
const ends: Array<() => Promise<void> | void> = []

/** What get_view answers for a diagram. */
async function viewOf(id: string): Promise<string> {
  const result = (await client.callTool({ name: 'get_view', arguments: { id } })) as { content: Array<{ type: string; text?: string }> }
  return result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n')
}
const tool = async (name: string) => (await client.listTools()).tools.find((one) => one.name === name)!

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'switches-said-tool-'))
  await mkdir(path.join(dir, 'workspace'), { recursive: true })
  await writeFile(path.join(dir, 'workspace', 'agent.json'), JSON.stringify(CONFIG))
  backend = new Backend({ dir: path.join(dir, 'workspace'), port: 0, env: {} })
  const server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'glassworks-rows', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  ends.push(() => client.close(), () => server.close())
  base = (await backend.connect()).client.url
  for (const name of ['Glassworks', 'Pottery']) await client.callTool({ name: 'create_diagram', arguments: { name, ops: [{ op: 'addShape', concept: 'service', label: 'Kiln' }] } })
})

afterAll(async () => {
  for (const end of ends.reverse()) await end()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('get_view', () => {
  it('says how the three switches of the page stand, in one line before its count of tabs', async () => {
    const page = await answeringPage(base, 'glassworks', { client: 'browser-swtool1', shows: { appMode: 'factory', switches: { theme: 'dark', waits: true, spotlight: false } } })
    ends.push(page.close)
    const text = await viewOf('glassworks')
    expect(text).toContain(`\n${HEAD}the page is dark; the signs for waiting work are drawn; the spotlight while presenting is off\n(one tab has`)
    expect(text.split(HEAD)).toHaveLength(2)
  })

  it('says the switches of the page whose report the server holds, where a second page shows the drawing', async () => {
    const second = await answeringPage(base, 'glassworks', { client: 'browser-swtool2', shows: { switches: { theme: 'light', spotlight: true } } })
    ends.push(second.close)
    const text = await viewOf('glassworks')
    expect(text.split('\n')).toContain(`${HEAD}the page is light; the spotlight while presenting is on`)
    expect(text).toContain('\n(2 tabs have')
    expect(text.split(HEAD)).toHaveLength(2)
  })

  it('says no line of the switches for a page whose report has none', async () => {
    const page = await answeringPage(base, 'pottery', { client: 'browser-swtool3' })
    ends.push(page.close)
    const text = await viewOf('pottery')
    expect(text).toContain('(one tab has')
    expect(text).not.toContain('Switches')
  })

  it('names what it says of the page in one sentence of 110 letters at the most, the last before its use, in a description of 1,101 at the most', async () => {
    const { description = '' } = await tool('get_view')
    const sentence = ' It also says how their page stands: dark or light, the signs for waiting work, the spotlight, moving lines.'
    expect(description).toContain(`${sentence} Use it when the request says`)
    expect(sentence.length).toBeLessThanOrEqual(110)
    expect(description.length).toBeLessThanOrEqual(1101)
  })
})

describe('the four arguments of set_view that turn a switch of the page', () => {
  it('each end with one clause of 30 letters at the most that names the tool which says how the switch stands', async () => {
    const properties = (await tool('set_view')).inputSchema.properties as Record<string, { description?: string }>
    const clause = ' get_view says how it stands.'
    expect(clause.length).toBeLessThanOrEqual(30)
    for (const name of ['theme', 'waits', 'spotlight', 'moving']) {
      expect(properties[name].description?.endsWith(clause), name).toBe(true)
      expect((properties[name].description ?? '').length, name).toBeLessThanOrEqual(300)
    }
  })
})
