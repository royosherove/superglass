import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type McpSession, mcpSession } from './testing/mcpSession'

/**
 * The start point and the end point of a shape (`startPoint`, `endPoint`), by the MCP server's tools: add_shapes
 * hands both on to addShape, update_where sets and takes them off, and get_diagram says the word back. Driven by
 * the SDK's own client against a real Superglass server on a throwaway workspace.
 */

let client: McpSession['client']
let call: McpSession['call']
let close: McpSession['close']

const lineOf = async (label: string): Promise<string> => (await call('get_diagram', { id: 'ferry' })).text.split('\n').find((line) => line.includes(`"${label}"`)) ?? 'no line'

beforeAll(async () => {
  ;({ client, call, close } = await mcpSession('arch3d-mcp-points-'))
  const made = await call('create_diagram', { name: 'Ferry', ops: [{ op: 'addShape', label: 'Ramp' }, { op: 'addShape', kind: 'note', label: 'Timetable' }] })
  expect(made.isError).toBeFalsy()
})

afterAll(async () => {
  await close()
})

describe('the two points of a shape, by the MCP tools', () => {
  it('are named with what null does where update_where says its change', async () => {
    const { tools } = await client.listTools()
    const set = (tools.find((tool) => tool.name === 'update_where')!.inputSchema.properties as Record<string, { description: string }>).set.description
    expect(set).toContain('accountId (the id of an account zone, as text in quotes; null takes it off), startPoint and endPoint (true: a run starts, or ends, at the shape; false: none does, whatever the drawing reads; null takes the word off; a text or a note is left), factory (')
  })

  it('add_shapes hands both words on, and get_diagram says them on the line of the shape', async () => {
    const added = await call('add_shapes', { id: 'ferry', shapes: [{ label: 'Gangway', startPoint: true, endPoint: false }] })
    expect(added.isError).toBeFalsy()
    expect(await lineOf('Gangway')).toMatch(/, start point, no end point$/)
  })

  it('update_where sets a word on every shape that takes one, counts the note that is left, and takes the word off by null', async () => {
    const set = await call('update_where', { id: 'ferry', shapes: {}, set: { endPoint: true } })
    expect(set.isError).toBeFalsy()
    expect(set.text).toContain('"set.endPoint" is not for a text or a note: "Timetable"')
    expect([await lineOf('Ramp'), await lineOf('Gangway')].map((line) => line.endsWith(', end point'))).toEqual([true, true])
    expect(await lineOf('Timetable')).not.toContain('point')
    const off = await call('update_where', { id: 'ferry', shapes: {}, set: { startPoint: null, endPoint: null } })
    expect(off.isError).toBeFalsy()
    expect(`${await lineOf('Ramp')}${await lineOf('Gangway')}`).not.toContain('point')
  })

  it('a note that add_shapes names with a word, and a value that is neither true nor false, are refused in one sentence', async () => {
    const note = await call('add_shapes', { id: 'ferry', shapes: [{ kind: 'note', label: 'Fares', startPoint: true }] })
    expect(note.isError).toBe(true)
    expect(note.text).toContain('"startPoint" is not for a text or a note, and "Fares"')
    const word = await call('apply_ops', { id: 'ferry', ops: [{ op: 'updateShape', shape: 'Ramp', endPoint: 'yes' }] })
    expect(word.isError).toBe(true)
    expect(word.text).toContain('"endPoint" must be true or false, or null to take the word off, not "yes".')
  })
})
