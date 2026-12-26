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
 * get_view says the fourth switch of the page of the person, whether its dashes and glows may move, last in the
 * line of the switches, and that every line stands where the page says so. Its description names it inside its room.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'agent', 'fake-harness.mjs')
const CONFIG = { default: 'fake', harnesses: [{ id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--chat-id', '{chatId}', '--text', '{prompt}'], output: 'text' }] }
const HEAD = 'Switches of the page: '
const THREE = { theme: 'dark', waits: true, spotlight: false } as const
const THREE_SAID = 'the page is dark; the signs for waiting work are drawn; the spotlight while presenting is off'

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

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'moving-said-tool-'))
  await mkdir(path.join(dir, 'workspace'), { recursive: true })
  await writeFile(path.join(dir, 'workspace', 'agent.json'), JSON.stringify(CONFIG))
  backend = new Backend({ dir: path.join(dir, 'workspace'), port: 0, env: {} })
  const server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'distillery-rows', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  ends.push(() => client.close(), () => server.close())
  base = (await backend.connect()).client.url
  for (const name of ['Distillery', 'Maltings']) await client.callTool({ name: 'create_diagram', arguments: { name, ops: [{ op: 'addShape', concept: 'service', label: 'Still' }] } })
})

afterAll(async () => {
  for (const end of ends.reverse()) await end()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('get_view', () => {
  it('says the fourth switch last in the line of the switches, before its count of tabs', async () => {
    const page = await answeringPage(base, 'distillery', { client: 'browser-mvtool1', shows: { appMode: 'factory', switches: { ...THREE, moving: false } } })
    ends.push(page.close)
    const text = await viewOf('distillery')
    expect(text).toContain(`\n${HEAD}${THREE_SAID}; the page holds dashes and glows still\n(one tab has`)
    expect(text.split(HEAD)).toHaveLength(2)
  })

  it('says that every line stands and not why, then the switch', async () => {
    const page = await answeringPage(base, 'maltings', { client: 'browser-mvtool2', shows: { appMode: 'factory', switches: { ...THREE, moving: true, still: true } } })
    ends.push(page.close)
    const text = await viewOf('maltings')
    expect(text).toContain(`\n${HEAD}${THREE_SAID}; every moving dash and pulsing glow of the page holds still now, and without that the page lets dashes and glows move\n(one tab has`)
  })

  it('names the moving lines in its sentence of the page: 108 letters with its blank, in a description of 1,099', async () => {
    const { description = '' } = (await client.listTools()).tools.find((one) => one.name === 'get_view')!
    const sentence = ' It also says how their page stands: dark or light, the signs for waiting work, the spotlight, moving lines.'
    expect(description).toContain(`${sentence} Use it when the request says`)
    expect([sentence.length, description.length]).toEqual([108, 1099])
  })
})
