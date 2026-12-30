import { readFile } from 'node:fs/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { partsOf } from '../src/patterns/list'
import { PATTERNS } from '../src/patterns/registry'
import { NO_REFERENCES, patternLines } from '../src/patterns/words'
import type { Backend } from './backend'
import { createMcpServer, PATTERN } from './server'

/**
 * `get_catalogue` with "patterns": every pattern that the app ships, with its questions, as the command line
 * lists it, and how one is made. The rows read the patterns from the registry and name none of them.
 */

/** The most letters of one answer of the catalogue (mcp/whole.test.ts). */
const ANSWER_MOST = 10_000
/** What the list of today may take of that answer: the rest is the room of a pattern to come. */
const LIST_MOST = 6_000
/** The most letters of a tool's description that reach an agent (mcp/whole.test.ts). */
const DESCRIPTION_MOST = 4096

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

/** How often a server was asked for: the list is answered without one. */
let asked = 0
const none = {
  call: async () => {
    asked += 1
    throw new Error('No server is asked in this file.')
  },
  close: async () => {},
} as unknown as Backend

const WHO = { 'an agent outside': {}, 'the chat': { chat: CHAT_TOOLS, chatId: 'c4' } } as const
type Who = keyof typeof WHO
const clients = {} as Record<Who, Client>
const closing: Array<() => Promise<void>> = []

beforeAll(async () => {
  for (const who of Object.keys(WHO) as Who[]) {
    const server = createMcpServer(none, { launch: () => true, ...WHO[who] })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'patterns-listed-test', version: '1.0.0' })
    await Promise.all([server.connect(serverSide), client.connect(clientSide)])
    clients[who] = client
    closing.push(() => client.close(), () => server.close())
  }
})

afterAll(async () => {
  for (const close of closing) await close()
})

async function catalogue(args: Record<string, unknown>, who: Who = 'an agent outside'): Promise<{ refused: boolean; text: string }> {
  const answer = (await clients[who].callTool({ name: 'get_catalogue', arguments: args })) as Answer
  return { refused: answer.isError === true, text: answer.content.map((block) => block.text ?? '').join('\n') }
}

const WHOS = Object.keys(WHO) as Who[]
/** The keys of the tool that stood before "patterns". */
const OTHER_KEYS: Record<string, unknown> = { search: 'gate', group: 'Agents', details: true, id: 'tile-works', packs: true, pack: 'c4', operations: true, operation: 'addShape', brands: true, brand: 'crumb' }

describe('get_catalogue with "patterns": what the tool says of the key', () => {
  it.each(WHOS)('%s is handed the key as a boolean with its sentence, no tool more, and a description that arrives whole', async (who) => {
    const { tools } = await clients[who].listTools()
    const tool = tools.filter((one) => one.name === 'get_catalogue')
    expect(tool).toHaveLength(1)
    const schema = tool[0].inputSchema as { required?: string[]; properties: Record<string, unknown> }
    expect(schema.properties.patterns).toEqual({ type: 'boolean', description: PATTERN.list })
    expect(schema.required ?? []).toEqual([])
    expect(Object.keys(schema.properties)).toEqual([...Object.keys(OTHER_KEYS), 'patterns'])
    expect(tool[0].description).toContain(PATTERN.catalogue)
    expect((tool[0].description ?? '').length).toBeLessThanOrEqual(DESCRIPTION_MOST)
    expect(tools.filter((one) => /pattern/i.test(one.name))).toEqual([])
  })
})

describe('get_catalogue with "patterns": the pages', () => {
  it.each(['docs/mcp.md', 'skills/superglass/mcp-tools.md'])('%s names the key in the row of the tool, and says that it stands alone', async (page) => {
    const row = (await readFile(new URL(`../${page}`, import.meta.url), 'utf8')).split('\n').find((line) => line.startsWith('| `get_catalogue`'))
    expect(row).toContain('`patterns?`')
    expect(row).toMatch(/`patterns` each stand alone|`patterns\?` \(`true`, alone\)/)
  })
})

describe('get_catalogue with "patterns": the list', () => {
  it(`takes ${LIST_MOST} letters at the most, and names each pattern of the registry once`, async () => {
    const { text } = await catalogue({ patterns: true })
    expect(text.length).toBeLessThanOrEqual(LIST_MOST)
    expect(PATTERNS.length).toBeGreaterThan(1)
    for (const pattern of PATTERNS) expect(text.split('\n').filter((line) => line.startsWith(`${pattern.id}: `)), pattern.id).toHaveLength(1)
  })

  it.each(WHOS)('%s reads every pattern of the registry with every question of each, as the command line lists them, then how one is made', async (who) => {
    const before = asked
    const { refused, text } = await catalogue({ patterns: true }, who)
    expect(refused).toBe(false)
    const lines = text.split('\n')
    expect(PATTERNS.length).toBeGreaterThan(0)
    for (const pattern of PATTERNS) {
      expect(lines.filter((line) => line.startsWith(`${pattern.id}: `))).toHaveLength(1)
      expect(pattern.questions.length).toBeGreaterThan(0)
      for (const question of pattern.questions) expect(lines.filter((line) => line.startsWith(`  ${question.id}: `))).not.toHaveLength(0)
    }
    expect(text).toBe([...PATTERNS.flatMap((pattern) => patternLines(pattern, partsOf(pattern))), '', PATTERN.closing].join('\n'))
    expect(text.length).toBeLessThanOrEqual(ANSWER_MOST)
    expect(asked - before).toBe(0)
  })

  it('holds no line of a reference factory: the flag that such a line names is of the command line', async () => {
    const { text } = await catalogue({ patterns: true })
    expect([text.includes(NO_REFERENCES), text.includes('--'), /reference/i.test(text)]).toEqual([false, false, false])
  })

  it('the closing line names the tool that makes one and its two keys', () => {
    expect(PATTERN.closing).toContain('create_diagram')
    for (const key of ['"name"', '"pattern"', '"answers"']) expect(PATTERN.closing).toContain(key)
    expect(PATTERN.closing).not.toContain('\n')
  })

  it('with false it is not asked for: the overview is answered', async () => {
    const [overview, withFalse] = [await catalogue({}), await catalogue({ patterns: false })]
    expect([withFalse.refused, withFalse.text === overview.text, overview.text.includes(PATTERN.closing)]).toEqual([false, true, false])
  })
})

describe('get_catalogue with "patterns" and a second key', () => {
  it.each(Object.keys(OTHER_KEYS))('"%s" beside it is refused in one sentence that names the key to leave out, before a server is asked for', async (key) => {
    const before = asked
    const { refused, text } = await catalogue({ [key]: OTHER_KEYS[key], patterns: true })
    expect([refused, text, asked - before]).toEqual([true, PATTERN.listedAlone(key), 0])
    expect(text).not.toContain('\n')
  })

  it('says the sentence by the name of the key', () => {
    expect(PATTERN.listedAlone('search')).toBe('"patterns" lists the patterns: leave "search" out.')
  })

  it('of two more keys it names the first in the order in which the tool reads them', async () => {
    expect((await catalogue({ id: 'tile-works', search: 'gate', patterns: true })).text).toBe(PATTERN.listedAlone('search'))
  })
})
