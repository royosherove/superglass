import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LONG_NAME, LONG_NAME_SAID, tooLarge, tooLargeSentence } from '../src/testing/tooLarge'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * get_factory and run_scenario on a drawing that is too large to run, whose first shape has a name of 10,000
 * letters that reads as words of the app: by the SDK's own client, on a workspace of the row.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

async function call(name: string, args: Record<string, unknown>): Promise<{ isError?: boolean; text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

const times = (text: string, part: string): number => text.split(part).length - 1
const said = tooLargeSentence(LONG_NAME_SAID)
/** Words of the sentence that the name does not hold. */
const FIXED = 'and a run takes 100,000 at the most'

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-too-large-'))
  await writeFile(path.join(dir, 'too-large.superglass.json'), JSON.stringify(tooLarge(300, LONG_NAME)))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'too-large-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('the tools of an agent on a drawing too large to run', () => {
  it('say the sentence first, with 48 letters of the name at the most, in get_factory and in run_scenario', async () => {
    const factory = await call('get_factory', { id: 'too-large' })
    expect(factory.isError).toBeFalsy()
    // The list of parts under it names each shape whole, as ever, so that the name can be handed back: the sentence is the first line.
    expect(factory.text.split('\n')[0]).toBe(said)

    const ran = await call('run_scenario', { id: 'too-large' })
    expect(ran.isError).toBeFalsy()
    expect(ran.text.startsWith(`${said}\n`)).toBe(true)
    expect(times(ran.text, FIXED)).toBe(1)
    expect(ran.text).not.toContain(LONG_NAME.slice(0, 49))
  })
})
