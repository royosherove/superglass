import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { PassThrough } from 'node:stream'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { describe, expect, it } from 'vitest'
import { MESSAGE_TOO_LONG, MOST_MESSAGE_BYTES, sessionOn } from './run'

/**
 * The bound of one message of an MCP session, on two stand-in streams and the kit's own bare server: no server
 * of the app and no tool is asked.
 */

const HELLO = `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'row', version: '1' } } })}\n`
/** What a long message is filled with: a letter that no word of the sentence has. */
const FILL = 'q'
const PIECE = 64 * 1024

/** The start of a call whose one argument is never closed: a message as long as it is filled. */
const LONG_START = `{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"made_up","arguments":{"text":"`

async function greeted(): Promise<{ input: PassThrough; said: string[]; closed: () => number; over: () => Promise<void> }> {
  const input = new PassThrough()
  const output = new PassThrough()
  const said: string[] = []
  output.on('data', (piece: Buffer) => said.push(piece.toString()))
  const server = new McpServer({ name: 'row', version: '1' })
  let closed = 0
  const session = sessionOn(input, output, async () => {
    closed += 1
    await server.close()
  })
  await server.connect(session.transport)
  const answered = once(output, 'data')
  input.write(HELLO)
  await answered
  return { input, said, closed: () => closed, over: session.over }
}

function write(input: PassThrough, text: string): void {
  for (let at = 0; at < text.length; at += PIECE) input.write(text.slice(at, at + PIECE))
}

describe('the bound of one MCP message', () => {
  it('ends the session with one fixed sentence at a message of one byte more', { timeout: 60_000 }, async () => {
    const { input, said, closed, over } = await greeted()
    expect(said.join('')).toContain('"id":1')

    write(input, LONG_START + FILL.repeat(MOST_MESSAGE_BYTES + 1 - LONG_START.length))

    await expect(over()).rejects.toMatchObject({ message: MESSAGE_TOO_LONG })
    expect(closed()).toBe(1)
    expect(said).toHaveLength(1)
    expect(input.listenerCount('data')).toBe(0)
    expect(MESSAGE_TOO_LONG).toContain(`${MOST_MESSAGE_BYTES / (1024 * 1024)} MB`)
    expect(MESSAGE_TOO_LONG).not.toContain(FILL)
    expect(MESSAGE_TOO_LONG).not.toMatch(/buffer|made_up/i)
  })

  it('hears a message of the bound, and ends without a sentence when the client closes its input', { timeout: 60_000 }, async () => {
    const { input, said, closed, over } = await greeted()
    const start = `{"jsonrpc":"2.0","id":2,"method":"ping","params":{"_meta":{"fill":"`
    const end = `"}}}\n`

    const answered = once(input, 'end')
    write(input, start + FILL.repeat(MOST_MESSAGE_BYTES - start.length - end.length) + end)
    input.end()
    await answered

    await expect(over()).resolves.toBeUndefined()
    expect(said.join('')).toContain('"id":2')
    expect(closed()).toBe(1)
  })

  it('is said with its sentence on the page of the MCP server', () => {
    const page = readFileSync(new URL('../docs/mcp.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain(`A message is ${MOST_MESSAGE_BYTES / (1024 * 1024)} MB at the most.`)
    expect(page).toContain(MESSAGE_TOO_LONG)
  })
})
