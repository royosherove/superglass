import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { catalogue } from '../src/api'
import { isDrawnAsZone, ZONE_MARK_MEANS } from '../src/api/zoneConcepts'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The concepts that are drawn as zones, as an agent reads them in `get_catalogue`: the overview, which lists ids
 * alone, says (zone) after the id of each and says once what that means; the answers that say what each concept
 * is have the word after the id already and stay as they are.
 */

const FULL = catalogue()
const ZONES = FULL.concepts.filter(isDrawnAsZone).map((concept) => concept.id)
const MARK = ' (zone)'
const SENTENCE = 'An id marked (zone) is drawn as a zone, a region that holds other shapes; "kind" beside the concept, such as "roundedBox", draws it as a plain shape.'
const HEAD = 'Concepts by section (the "concept" of a shape: a ready-made shape with a colour, a size and a label).\nAsk again with "group" or "search" to see what each one is.'
/** What an answer that says what each concept is says of sandbox. */
const SANDBOX_LINE = '- sandbox (zone, 440x300, #8a94a6): An isolated workspace where an agent runs code'

let dir: string
let backend: Backend
const servers: McpServer[] = []
let outside: Client
let chat: Client

/** A client of the server: as an agent outside is handed it, or as a chat of the app is. */
async function connected(chatId?: string): Promise<Client> {
  const server = createMcpServer(backend, { launch: () => true, ...(chatId === undefined ? {} : { chat: CHAT_TOOLS, chatId }) })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'arch3d-zones-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  servers.push(server)
  return client
}

async function asked(client: Client, args: Record<string, unknown> = {}): Promise<string> {
  const answer = (await client.callTool({ name: 'get_catalogue', arguments: args })) as { content: Array<{ text?: string }> }
  return answer.content.map((block) => block.text ?? '').join('\n')
}

const times = (text: string, part: string): number => text.split(part).length - 1
/** The lines of an overview that list the ids of a section. */
const sectionLines = (text: string): string[] => text.split('\n').filter((line) => FULL.groups.some((group) => line.startsWith(`- ${group}: `)))
/** What those lines list, in order: each id, and whether the mark stands after it. */
const listed = (text: string): Array<{ id: string; marked: boolean }> =>
  sectionLines(text)
    .flatMap((line) => line.slice(line.indexOf(': ') + 2).split(', '))
    .map((entry) => ({ id: entry.replace(MARK, ''), marked: entry.endsWith(MARK) }))

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-zones-'))
  backend = new Backend({ dir, port: 0, env: {} })
  outside = await connected()
  chat = await connected('s1')
})

afterAll(async () => {
  await outside.close()
  await chat.close()
  for (const server of servers) await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('get_catalogue, of a picture that has no sign to colour', () => {
  it('says so in the row, and once below which field colours the picture', async () => {
    const vans = await asked(outside, { search: 'delivery van' })
    expect(vans).toMatch(/^- everyday-van \(picture, no sign, \S+, #\w{6}\): /m)
    expect(times(vans, '"fill" colours it.')).toBe(1)
    expect(await asked(outside, { search: 'sandbox' })).not.toContain('no sign, ')
  })
})

describe('get_catalogue with no arguments, of the concepts that are drawn as zones', () => {
  it('says (zone) after the id of each such concept, in the line of its section, and after no other id', async () => {
    const overview = await asked(outside)
    const marked = listed(overview).filter((entry) => entry.marked).map((entry) => entry.id)
    expect([...marked].sort()).toEqual([...ZONES].sort())
    expect(times(sectionLines(overview).join('\n'), MARK)).toBe(ZONES.length)
    for (const id of ['agent-runtime', 'sandbox', 'boundary']) expect(overview).toContain(`${id} (zone)`)
  })

  it('keeps the line of every section, how it begins and the order of its ids', async () => {
    const lines = sectionLines(await asked(outside)).map((line) => line.replaceAll(MARK, ''))
    expect(lines).toEqual(FULL.groups.map((group) => `- ${group}: ${FULL.concepts.filter((concept) => concept.group === group).map((concept) => concept.id).join(', ')}`))
  })

  it('says once, in the head of the list, what the mark means and which field draws a plain shape, in 160 letters at the most', async () => {
    const overview = await asked(outside)
    expect(ZONE_MARK_MEANS).toBe(SENTENCE)
    expect(SENTENCE.length).toBeLessThanOrEqual(160)
    expect(overview).toContain(`${HEAD}\n${SENTENCE}\n- ${FULL.groups[0]}: `)
    expect(times(overview, SENTENCE)).toBe(1)
  })

  it('grows by seven letters for each such concept and by that one sentence on a line of its own, and by nothing else', async () => {
    const overview = await asked(outside)
    const without = overview.replace(`\n${SENTENCE}`, '').replaceAll(MARK, '')
    expect(MARK).toHaveLength(7)
    expect(overview.length - without.length).toBe(7 * ZONES.length + SENTENCE.length + 1)
    expect(without).toContain(`${HEAD}\n- ${FULL.groups[0]}: `)
    expect(without).not.toContain('(zone)')
    expect(without).not.toContain('a region that holds other shapes')
  })

  it('answers the chat of the app as it answers an agent outside', async () => {
    for (const args of [{}, { details: true }, { group: 'Tools' }, { search: 'sandbox' }]) expect(await asked(chat, args)).toBe(await asked(outside, args))
  })
})

describe('the answers that say what each concept is', () => {
  it.each([
    ['with "group"', { group: 'Tools' }],
    ['with "search"', { search: 'sandbox' }],
    ['with "details"', { details: true }],
  ])('get_catalogue %s says zone after the id of sandbox as it did, and neither the mark of the overview nor its sentence', async (_what, args) => {
    const text = await asked(outside, args)
    expect(text.split('\n')).toContain(SANDBOX_LINE)
    expect(text).not.toContain('sandbox (zone)')
    expect(text).not.toContain('a region that holds other shapes')
  })

  it('the resource of the catalogue says the same line, and neither the mark nor the sentence', async () => {
    const { resources } = await outside.listResources()
    const read = (await outside.readResource({ uri: resources.find((resource) => resource.name === 'catalogue')!.uri })) as { contents: Array<{ text?: string }> }
    const text = read.contents.map((block) => block.text ?? '').join('\n')
    expect(text.split('\n')).toContain(SANDBOX_LINE)
    expect(text).not.toContain('sandbox (zone)')
    expect(text).not.toContain('a region that holds other shapes')
  })
})
