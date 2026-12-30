import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { run } from '../cli/run'
import { PACKETS_SHOW_POINTER, PACKETS_SHOW_WHERE } from '../cli/vocabulary'
import { type McpSession, mcpSession } from './testing/mcpSession'

/**
 * Where packets show, in the help of the operations: `get_catalogue` asked for one operation and
 * `superglass apply --help all` say it with the flow of a connector, and the other fields of the data flow say
 * where it stands.
 */

let call: McpSession['call']
let close: McpSession['close']

beforeAll(async () => {
  ;({ call, close } = await mcpSession('arch3d-mcp-packets-help-'))
})

afterAll(async () => {
  await close()
})

const times = (text: string, said: string): number => text.split(said).length - 1
const fieldsOf = async (operation: string): Promise<string> => (await call('get_catalogue', { operation })).text

describe('where packets show, in the help of the operations', () => {
  it.each(['connect', 'updateConnector'])('get_catalogue says it once with the fields of %s', async (operation) => {
    expect(times(await fieldsOf(operation), `flow {enabled, speed, weight, color, size} (${PACKETS_SHOW_WHERE})`)).toBe(1)
  })

  it.each(['addShape', 'updateShape', 'setSettings'])('get_catalogue says where it stands with the fields of %s', async (operation) => {
    const said = await fieldsOf(operation)
    expect(times(said, `(${PACKETS_SHOW_POINTER})`)).toBe(1)
    expect(said).not.toContain(PACKETS_SHOW_WHERE)
  })

  it('superglass apply --help all says it twice: with connect and with updateConnector', async () => {
    const out: string[] = []
    const code = await run(['apply', '--help', 'all'], { out: (text) => out.push(text), err: () => {}, outBytes: () => {}, readStdin: async () => '', env: {}, cwd: '/srv', home: '/srv/home' })
    expect(code).toBe(0)
    expect(times(out.join('\n').replace(/\s+/g, ' '), PACKETS_SHOW_WHERE)).toBe(2)
  })

  it('the list of the operations carries none of it', async () => {
    const list = (await call('get_catalogue', { operations: true })).text
    expect(list).not.toContain('packets show')
  })

  it('is 300 letters at the most with no bracket in it, and what points to it is 80 at the most', () => {
    expect(PACKETS_SHOW_WHERE.length).toBeLessThanOrEqual(300)
    expect(PACKETS_SHOW_WHERE).not.toMatch(/[()[\]{}<>]/)
    expect(PACKETS_SHOW_POINTER.length).toBeLessThanOrEqual(80)
  })
})
