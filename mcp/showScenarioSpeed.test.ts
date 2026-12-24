import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, describe, expect, it } from 'vitest'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { SPEED_TAKES } from '../src/api/view'
import { MOVIE_SPEEDS } from '../src/model/movie'
import { Backend } from './backend'
import { createMcpServer } from './server'
import { byMcpInTurn, closeThreeDoors, freshWorkspace, toolsOfMcp } from './threeDoors'
import { shownWords } from './viewTools'

/*
 * show_scenario with "speed" and with "none" for "work": what the tool takes and what it refuses before anything
 * is sent, what it says that it asked, and that no other tool takes the word none for a piece of work.
 */

afterAll(closeThreeDoors)

type Schema = { properties?: Record<string, { anyOf?: Array<{ enum?: unknown[]; const?: unknown }>; enum?: unknown[] }> }
/** Every word that the schema of an argument takes. */
const wordsOf = (schema: Schema, argument: string): unknown[] => {
  const one = schema.properties?.[argument]
  return [...(one?.enum ?? []), ...(one?.anyOf ?? []).flatMap((part) => [...(part.enum ?? []), ...(part.const === undefined ? [] : [part.const])])]
}

describe('show_scenario with a speed', () => {
  it('takes each step and each word, and says what it asked', async () => {
    const dir = await freshWorkspace()
    const asked = [...MOVIE_SPEEDS, 'faster', 'slower'] as const
    const answers = await byMcpInTurn(dir, asked.map((speed) => ({ tool: 'show_scenario', args: { speed } })))
    expect(answers.filter((answer) => answer.ok)).toHaveLength(9)
    // Asked alone it shows no scenario: the answer names none as shown.
    expect(answers.filter((answer) => answer.text.includes('Showing the scenario'))).toHaveLength(0)
  })

  it('refuses a number that is no step by the name of the argument, with the list', async () => {
    const dir = await freshWorkspace()
    const NO_STEP = [3, 0, 0.3, 2.0000001, 16.5, 1e308, -1]
    const answers = await byMcpInTurn(dir, NO_STEP.map((speed) => ({ tool: 'show_scenario', args: { speed } })))
    expect(answers.filter((answer) => !answer.ok && answer.text.includes(`"speed" must be ${SPEED_TAKES}, not `))).toHaveLength(NO_STEP.length)
    const [text, list] = await byMcpInTurn(dir, [{ tool: 'show_scenario', args: { speed: '2' } }, { tool: 'show_scenario', args: { speed: [2] } }])
    expect([text.ok, list.ok]).toEqual([false, false])
  })

  it('says a speed and a letting go beside a view that it shows', async () => {
    const dir = await freshWorkspace()
    const [answer] = await byMcpInTurn(dir, [{ tool: 'show_scenario', args: { view: 'simulate', speed: 2, work: 'none' } }])
    expect(answer.ok).toBe(true)
    expect(answer.text).toContain('Showing the scenario in hand in the Simulate view, asked to stop following a piece of work, asked to play at 2×.')
  })
})

describe('what show_scenario says that it asked', () => {
  it('says the speed and the letting go, and never that a piece of work named none is followed', () => {
    expect(shownWords({ speed: 4 })).toEqual(['asked to play at 4×'])
    expect(shownWords({ speed: 'faster' })).toEqual(['asked to play one step faster'])
    expect(shownWords({ work: 'none' })).toEqual(['asked to stop following a piece of work'])
    expect(shownWords({ work: 'slowest' })).toEqual(['asked to follow the slowest piece of work'])
    expect(shownWords({ work: 7, play: true })).toEqual(['playing', 'asked to follow piece of work 7'])
  })
})

describe('the word none for a piece of work', () => {
  it('is taken by show_scenario alone, as an agent outside is handed the tools', async () => {
    const tools = await toolsOfMcp(await freshWorkspace())
    const taking = tools.filter((tool) => Object.keys(tool.inputSchema.properties ?? {}).some((argument) => wordsOf(tool.inputSchema, argument).includes('none') && ['work', 'trace'].includes(argument)))
    expect(taking.map((tool) => tool.name)).toEqual(['show_scenario'])
    const others = tools.filter((tool) => tool.name !== 'show_scenario' && tool.inputSchema.properties?.work !== undefined)
    expect(others.length).toBeGreaterThan(0)
    expect(others.filter((tool) => wordsOf(tool.inputSchema, 'work').includes('none'))).toEqual([])
  })

  it('and the form that the chat is handed holds the speed and the word', async () => {
    const backend = new Backend({ dir: await mkdtemp(path.join(tmpdir(), 'speed-form-')), port: 0, env: {} })
    const server = createMcpServer(backend, { launch: () => true, chat: CHAT_TOOLS, chatId: 'bakers' })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'speed-form', version: '1.0.0' })
    await Promise.all([server.connect(serverSide), client.connect(clientSide)])
    const form = (await client.listTools()).tools.find((tool) => tool.name === 'show_scenario')?.inputSchema as Schema
    expect(wordsOf(form, 'speed')).toEqual(['faster', 'slower'])
    expect(wordsOf(form, 'work')).toContain('none')
    await client.close()
    await server.close()
    await backend.close()
  })
})
