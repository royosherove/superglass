import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from '../cli/errors'
import type { Io } from '../cli/io'
import { run } from '../cli/run'
import { findConcepts, SEARCH_TOO_LONG } from '../src/api'
import type { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * One rule for how long a search of the catalogue may be, at its three doors: the tool `get_catalogue`, the
 * command line's `catalogue --search` and `findConcepts`. A search is read where it has 200 UTF-16 units at the
 * most as it was written, blanks and all, and is refused in the same sentence otherwise: no text is answered at
 * one door and refused at another.
 */

const FACE = String.fromCodePoint(0x1f600)
/** A capital letter that is two units once it is lowered. */
const GROWS = String.fromCharCode(0x130)

/** What is searched for, and whether it is read. */
const SEARCHES: ReadonlyArray<readonly [what: string, search: string, read: boolean]> = [
  ['200 letters', 'a'.repeat(200), true],
  ['201 letters', 'a'.repeat(201), false],
  ['100 faces, which are 200 units', FACE.repeat(100), true],
  ['101 faces, which are 202 units', FACE.repeat(101), false],
  ['200 faces, which are 400 units', FACE.repeat(200), false],
  ['a word, 60 blanks and 90 faces: 156 letters, 246 units', `lambda${' '.repeat(60)}${FACE.repeat(90)}`, false],
  ['198 letters and a face: 200 units', `${'a'.repeat(198)}${FACE}`, true],
  ['199 letters and a face: 201 units', `${'a'.repeat(199)}${FACE}`, false],
  ['200 letters that grow when they are lowered', GROWS.repeat(200), true],
  ['201 letters that grow when they are lowered', GROWS.repeat(201), false],
  ['200 blanks', ' '.repeat(200), true],
  ['201 blanks', ' '.repeat(201), false],
  ['a sentence of 250 letters', 'a nightly schedule that reads a queue and writes to a vector store '.repeat(4).slice(0, 250), false],
  ['a name that every object has', 'constructor', true],
  ['such a name with a capital', 'toString', true],
  ['such a name between lines', '__proto__', true],
  ['one word', 'lambda', true],
  ['two words', 'vector store', true],
  ['a resource type', 'AWS::S3', true],
  ['two words on two lines', 'vector\nstore', true],
]

let server: McpServer
let client: Client

beforeAll(async () => {
  const backend = {
    call: async () => {
      throw new Error('No server is asked in this file.')
    },
    close: async () => {},
  } as unknown as Backend
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'search-doors-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
})

/** What an agent reads from the tool. */
async function atTheTool(search: string): Promise<{ refused: boolean; text: string }> {
  const result = (await client.callTool({ name: 'get_catalogue', arguments: { search } })) as { isError?: boolean; content: Array<{ text?: string }> }
  return { refused: result.isError === true, text: result.content.map((block) => block.text ?? '').join('\n') }
}

/** What a terminal gets from the command line: nothing listens on port 1, so the catalogue is the app's own. */
async function atTheCommandLine(search: string): Promise<{ code: number; err: string }> {
  const err: string[] = []
  const io: Io = { out: () => {}, err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: process.cwd(), home: process.cwd() }
  return { code: await run(['catalogue', '--search', search], io), err: err.join('\n') }
}

describe('a search of the catalogue is read or refused alike at its three doors', () => {
  it('holds twenty searches', () => {
    expect(SEARCHES).toHaveLength(20)
  })

  it.each(SEARCHES)('%s', async (_what, search, read) => {
    const tool = await atTheTool(search)
    const line = await atTheCommandLine(search)
    if (read) {
      expect(() => findConcepts(search)).not.toThrow()
      expect(tool.refused, tool.text.slice(0, 200)).toBe(false)
      // Found or not, a search that is read is no mistake and no failure.
      expect([EXIT.ok, EXIT.notFound], line.err).toContain(line.code)
    } else {
      expect(() => findConcepts(search)).toThrow(new RangeError(SEARCH_TOO_LONG))
      expect(tool.refused).toBe(true)
      expect(tool.text).toContain(SEARCH_TOO_LONG)
      expect(line.code).toBe(EXIT.usage)
      expect(line.err).toContain(SEARCH_TOO_LONG)
    }
  })
})
