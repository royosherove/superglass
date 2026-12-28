import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PACKETS_SHOW } from '../src/api/packetsShow'
import { type McpSession, mcpSession } from './testing/mcpSession'

/** The tools of the MCP server hand on what a batch says of where packets show. */

let backend: McpSession['backend']
let call: McpSession['call']
let close: McpSession['close']

const drawing = async (): Promise<string> => JSON.stringify((await (await backend.connect()).client.get('mill')).document)
const timesSaid = (text: string): number => text.split(PACKETS_SHOW).length - 1

beforeAll(async () => {
  ;({ backend, call, close } = await mcpSession('arch3d-mcp-packets-'))
  expect((await call('create_diagram', { name: 'Mill', ops: [{ op: 'addShape', id: 'wheel', label: 'Wheel' }, { op: 'addShape', id: 'stone', label: 'Stone' }, { op: 'connect', id: 'axle', from: 'wheel', to: 'stone' }] })).isError).toBeFalsy()
})

afterAll(async () => {
  await close()
})

describe('the MCP tools, where packets show', () => {
  it('apply_ops says it once under Warnings, in a dry run too, which writes nothing, and not for a batch that sets no word of the data flow', async () => {
    const ops = [{ op: 'updateConnector', connector: 'axle', flow: { size: 9 } }]
    const before = await drawing()
    const dry = await call('apply_ops', { id: 'mill', ops, dryRun: true })
    expect([timesSaid(dry.text), await drawing()]).toEqual([1, before])
    const laid = await call('apply_ops', { id: 'mill', ops })
    expect(timesSaid(laid.text.slice(laid.text.indexOf('Warnings')))).toBe(1)
    expect(timesSaid(laid.text)).toBe(1)
    const none = await call('apply_ops', { id: 'mill', ops: [{ op: 'updateConnector', connector: 'axle', label: 'turns' }] })
    expect(timesSaid(none.text)).toBe(0)
  })

  it('update_where says it where its set holds a flow', async () => {
    const laid = await call('update_where', { id: 'mill', connectors: {}, set: { flow: { color: '#ffaa00' } } })
    expect(laid.isError).toBeFalsy()
    expect(timesSaid(laid.text)).toBe(1)
  })
})
