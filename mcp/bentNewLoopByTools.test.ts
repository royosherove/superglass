import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * A loop that is bent from its first operation, through the tools that the chat has: the operations of
 * `create_diagram` and `apply_ops` make it with `addLoop`, `get_diagram` says its points, and `get_catalogue`
 * names the two fields.
 */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let chat: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown>): Promise<{ refused: boolean; text: string }> {
  const answer = (await chat.callTool({ name, arguments: args })) as Answer
  return { refused: answer.isError === true, text: answer.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

const SHAPES = [{ op: 'addShape', label: 'Press' }, { op: 'addShape', label: 'Bindery' }, { op: 'addShape', label: 'Store' }]
const POINTS = '[{"at":0.3,"by":2},{"at":0.7,"by":0.5}]'
/** The line of the outline that says the loop with this id. */
const lineOf = (outline: string, id: string): string => outline.split('\n').find((line) => line.includes(`(${id})`)) ?? 'no such line'

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-bent-new-loop-'))
  running = await startServer({ dir: path.join(dir, 'ws'), port: 0, appDir: path.join(dir, 'no-app') })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true, chat: CHAT_TOOLS, chatId: 'c41' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  chat = new Client({ name: 'bent-new-loop-chat', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), chat.connect(clientSide)])
})

afterAll(async () => {
  await chat.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('a loop made bent through the tools of the chat', () => {
  it('the operations of create_diagram make a bent loop, and get_diagram says its points', async () => {
    const made = await call('create_diagram', { name: 'Printer', ops: [...SHAPES, { op: 'addLoop', id: 'h_run', home: 'Press', end: 'Bindery', outBends: [{ at: 0.7, by: 0.5 }, { at: 0.3, by: 2 }] }] })
    expect(made.refused, made.text).toBe(false)
    expect(lineOf((await call('get_diagram', { id: 'printer' })).text, 'h_run')).toContain(`loop to n2 "Bindery" and back (h_run), outBends ${POINTS}`)
  })

  it('apply_ops makes a bent loop and says its points in the answer', async () => {
    const added = await call('apply_ops', { id: 'printer', ops: [{ op: 'addLoop', id: 'h_shelf', home: 'Bindery', end: 'Store', backBends: [{ at: 0.3, by: 2 }, { at: 0.7, by: 0.5 }] }] })
    expect(added.refused, added.text).toBe(false)
    expect(added.text).toContain(`backBends ${POINTS}`)
    expect(lineOf((await call('get_diagram', { id: 'printer' })).text, 'h_shelf')).toContain(`backBends ${POINTS}`)
  })

  it('the line of a loop made bent is the line of the same loop made plain and bent by updateLoop', async () => {
    const points = [{ at: 0.7, by: 0.5 }, { at: 0.3, by: 2 }]
    const bent = await call('create_diagram', { name: 'Bent', ops: [...SHAPES, { op: 'addLoop', id: 'h_same', home: 'Store', end: 'Press', outBends: points, backBends: points }] })
    const twice = await call('create_diagram', { name: 'Twice', ops: [...SHAPES, { op: 'addLoop', id: 'h_same', home: 'Store', end: 'Press' }, { op: 'updateLoop', loop: 'h_same', outBends: points, backBends: points }] })
    expect([bent.refused, twice.refused], `${bent.text}\n${twice.text}`).toEqual([false, false])
    const line = lineOf((await call('get_diagram', { id: 'bent' })).text, 'h_same')
    expect(line).toContain(`(h_same), outBends ${POINTS}, backBends ${POINTS}`)
    expect(line).toBe(lineOf((await call('get_diagram', { id: 'twice' })).text, 'h_same'))
  })

  it('apply_ops hands on the refusal of a point that cannot stand, and no loop is added', async () => {
    const before = (await call('get_diagram', { id: 'printer' })).text
    const refused = await call('apply_ops', { id: 'printer', ops: [{ op: 'addLoop', id: 'h_no', home: 'Press', end: 'Store', outBends: [{ at: 0.95, by: 2 }] }] })
    expect(refused.refused).toBe(true)
    expect(refused.text).toContain('(addLoop): "outBends[0].at" must be from 0.1465 to 0.8535, not 0.95.')
    expect((await call('get_diagram', { id: 'printer' })).text).toBe(before)
  })

  it('a point as far out as 1,000,000 is taken by addLoop and by updateLoop and said whole; the next number above it is refused by both in one line, and the file stays the same bytes', async () => {
    const taken = await call('apply_ops', { id: 'printer', ops: [{ op: 'addLoop', id: 'h_far', home: 'Press', end: 'Store', outBends: [{ at: 0.5, by: 1_000_000 }] }, { op: 'updateLoop', loop: 'h_run', backBends: [{ at: 0.5, by: 1_000_000 }] }] })
    expect(taken.refused, taken.text).toBe(false)
    const outline = (await call('get_diagram', { id: 'printer' })).text
    expect([lineOf(outline, 'h_far'), lineOf(outline, 'h_run')].map((line) => line.includes('Bends [{"at":0.5,"by":1000000}]'))).toEqual([true, true])
    const file = path.join(dir, 'ws', 'printer.superglass.json')
    const before = await readFile(file)
    for (const op of [{ op: 'addLoop', home: 'Store', end: 'Press' }, { op: 'updateLoop', loop: 'h_run' }]) {
      const refused = await call('apply_ops', { id: 'printer', ops: [{ ...op, outBends: [{ at: 0.5, by: 1000000.0000000001 }] }] })
      expect(refused.refused).toBe(true)
      expect(refused.text.split('\n').filter((line) => line.includes('must be at most'))).toEqual([expect.stringContaining(`(${op.op}): "outBends[0].by" must be at most 1,000,000, not 1000000.0000000001.`)])
    }
    expect((await readFile(file)).equals(before)).toBe(true)
  })

  it('get_catalogue names the two fields of addLoop and sends its reader to updateLoop', async () => {
    const { text } = await call('get_catalogue', { operation: 'addLoop' })
    expect(text).toContain('outBends, backBends (the points that bend the way out and the way back: a list of {at, by} for each side, as updateLoop takes it and holds it to its bounds)')
  })
})
