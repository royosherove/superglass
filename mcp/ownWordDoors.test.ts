import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from '../cli/errors'
import type { Io } from '../cli/io'
import { run } from '../cli/run'
import { findConcepts } from '../src/api'
import type { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * A search for a word that a shape holds only in the letters of the id of its pack, at the doors of an agent: the tool `get_catalogue` and the
 * command line's `catalogue --search` list the shapes in the order of `findConcepts`, the shape that bears the word itself first.
 */

/** The shape of the same pack whose own name says the word: it leads. */
const NAMED_SO = 'text-blocks-code-block'
const BEARS_THE_WORD = 'human-in-the-loop'
const HOLDS_IT_IN_ITS_PACK = 'text-blocks-title'
/** The first answers, in their order: behind the first a service of AWS whose name has the word. */
const FIRST = [NAMED_SO, 'aws-elastic-block-store', BEARS_THE_WORD, HOLDS_IT_IN_ITS_PACK]

let server: McpServer
let client: Client
/** A folder of this file's own, the home and the place of every command that it runs. */
let home: string

beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), 'own-word-doors-'))
  const backend = {
    call: async () => {
      throw new Error('No server is asked in this file.')
    },
    close: async () => {},
  } as unknown as Backend
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'own-word-doors-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
})

/** What a terminal gets from the command line: nothing listens on port 1, so the catalogue is the app's own. */
async function atTheCommandLine(...more: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: () => {}, outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: home, home }
  return { code: await run(['catalogue', '--search', 'block', ...more], io), out: out.join('\n') }
}

/** Where each of the two ids first stands in a text. */
const places = (text: string): number[] => [BEARS_THE_WORD, HOLDS_IT_IN_ITS_PACK].map((id) => text.indexOf(id))

describe('a search for “block” at the doors of an agent', () => {
  it('is answered by the search itself with the Code block and the block store first, then the person in the loop and Title', () => {
    expect(findConcepts('block').slice(0, FIRST.length).map((concept) => concept.id)).toEqual(FIRST)
  })

  it('lists them in the same rows of the command line', async () => {
    const { code, out } = await atTheCommandLine()
    expect(code).toBe(EXIT.ok)
    const rows = out.split('\n')
    const head = rows.findIndex((row) => row.startsWith('CONCEPT'))
    expect(head).toBeGreaterThan(-1)
    expect(rows.slice(head + 1, head + 1 + FIRST.length).map((row) => row.split(/\s+/)[0])).toEqual(FIRST)
  })

  it('lists them first, in that order, in what the command line prints with --json', async () => {
    const { code, out } = await atTheCommandLine('--json')
    expect(code).toBe(EXIT.ok)
    const { concepts } = JSON.parse(out) as { concepts: Array<{ id: string }> }
    expect(concepts.slice(0, FIRST.length).map((concept) => concept.id)).toEqual(FIRST)
  })

  it('lists the person in the loop before Title in the answer of the tool get_catalogue, and no shape before the two but those whose name has the word', async () => {
    const result = (await client.callTool({ name: 'get_catalogue', arguments: { search: 'block' } })) as { isError?: boolean; content: Array<{ text?: string }> }
    const text = result.content.map((block) => block.text ?? '').join('\n')
    expect(result.isError === true, text.slice(0, 200)).toBe(false)
    const [bears, holds] = places(text)
    expect(bears).toBeGreaterThan(-1)
    expect(holds).toBeGreaterThan(bears)
    const before = findConcepts('block').slice(FIRST.length).map((concept) => text.indexOf(`${concept.id} `)).filter((at) => at > -1 && at < holds)
    expect(before).toEqual([])
  })
})
