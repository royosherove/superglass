import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type McpSession, mcpSession } from './testing/mcpSession'

/**
 * The bend of a band of a Sankey (`bow` of updateConnector), by the MCP server's tools: apply_ops hands the
 * field on, get_diagram says the bend on the line of the band, get_catalogue names the field within its bound,
 * and connect takes no bend. Driven by the SDK's own client against a real Superglass server on a throwaway workspace.
 */

/** The longest answer about one operation, in letters (mcp/whole.test.ts holds every operation to it). */
const ANSWER_MOST = 10_000

let call: McpSession['call']
let close: McpSession['close']

const bandLine = async (): Promise<string> => (await call('get_diagram', { id: 'kiln' })).text.split('\n').find((line) => line.includes('band of sk1')) ?? 'no band'

beforeAll(async () => {
  ;({ call, close } = await mcpSession('arch3d-mcp-bend-'))
  const made = await call('create_diagram', { name: 'Kiln', ops: [{ op: 'setSankey', links: [{ from: 'Clay pit', to: 'Kiln', value: 14 }] }] })
  expect(made.isError).toBeFalsy()
})

afterAll(async () => {
  await close()
})

describe('the bend of a band, by the MCP tools', () => {
  it('get_catalogue names the field in the help of updateConnector, within the bound of one answer', async () => {
    const answer = await call('get_catalogue', { operation: 'updateConnector' })
    expect(answer.isError).toBeFalsy()
    expect(answer.text).toContain('bow: -40000..40000 (bends a band of a Sankey')
    expect(answer.text.length).toBeLessThanOrEqual(ANSWER_MOST)
  })

  it('apply_ops hands the bend on, and get_diagram says it on the line of the band', async () => {
    expect(await bandLine()).not.toContain('bend')
    const bent = await call('apply_ops', { id: 'kiln', ops: [{ op: 'updateConnector', connector: { from: 'Clay pit', to: 'Kiln' }, bow: -18.5 }] })
    expect(bent.isError).toBeFalsy()
    expect(bent.text).toContain('The band e1 bends -18.5 now')
    expect(await bandLine()).toContain('band of sk1, 14, bend -18.5')
  })

  it('apply_ops with null straightens the band again', async () => {
    const straight = await call('apply_ops', { id: 'kiln', ops: [{ op: 'updateConnector', connector: { from: 'Clay pit', to: 'Kiln' }, bow: null }] })
    expect(straight.isError).toBeFalsy()
    expect(straight.text).toContain('The band e1 is straight again: its bend of -18.5 is taken off')
    expect(await bandLine()).not.toContain('bend')
  })

  it('a value that is no number is refused in one sentence, and connect takes no bend', async () => {
    const word = await call('apply_ops', { id: 'kiln', ops: [{ op: 'updateConnector', connector: { from: 'Clay pit', to: 'Kiln' }, bow: 'a lot' }] })
    expect(word.isError).toBe(true)
    expect(word.text).toContain('"bow" must be a number, not "a lot".')
    const made = await call('apply_ops', { id: 'kiln', ops: [{ op: 'connect', from: 'Kiln', to: 'Clay pit', bow: 5 }] })
    expect(made.isError).toBe(true)
    expect(made.text).toContain('unknown field "bow"')
  })
})
