import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * A look of a story step that holds for its step alone ("forThisStep"), by the MCP server's tools: apply_ops
 * lays it through setScenario, the file that the workspace wrote holds the word and is written again to the
 * same bytes, and get_catalogue says the word in the help of setScenario within the bound of one answer.
 * Driven by the SDK's own client against a real Superglass server on a throwaway workspace.
 */

/** The longest answer about one operation, in letters (mcp/whole.test.ts holds every operation to it). */
const ANSWER_MOST = 10_000

let dir: string
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** The texts of the files of the workspace that hold a drawing with the word. */
async function filesWithWord(): Promise<string[]> {
  const names = await readdir(dir, { recursive: true })
  const texts = await Promise.all(names.filter((name) => name.endsWith('.json')).map((name) => readFile(path.join(dir, name), 'utf8')))
  return texts.filter((text) => text.includes('forThisStep'))
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mcp-look-once-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'look-once-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const made = await call('create_diagram', {
    name: 'Print shop',
    ops: [
      { op: 'addShape', label: 'Paper', id: 'paper' },
      { op: 'addShape', label: 'Press', id: 'press' },
      { op: 'addShape', label: 'Cutter', id: 'cutter' },
      { op: 'connect', from: 'paper', to: 'press' },
      { op: 'connect', from: 'press', to: 'cutter' },
    ],
  })
  expect(made.isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('a look for one step, by the MCP tools', () => {
  it('apply_ops lays it through setScenario, and the file of the workspace holds the word and is written again to the same bytes', async () => {
    const steps = [
      { hop: 'Paper -> Press', say: 'A sheet is fed.' },
      { hop: 'Press -> Cutter', say: 'The sheet is cut.', looks: [{ node: 'Press', forThisStep: true, label: 'Press: jammed' }, { node: 'cutter', label: 'Cutter: sharp', forThisStep: false }] },
    ]
    const laid = await call('apply_ops', { id: 'print-shop', ops: [{ op: 'setScenario', scenario: 'A print run', steps }] })
    expect(laid.isError).toBeFalsy()
    const files = await filesWithWord()
    expect(files).toHaveLength(1)
    const read = parseDocument(files[0])
    expect(read.warnings).toEqual([])
    expect(read.doc.factory?.scenarios[0].steps[1].looks).toEqual([{ node: 'press', label: 'Press: jammed', forThisStep: true }, { node: 'cutter', label: 'Cutter: sharp' }])
    expect(serializeDocument(read.doc)).toBe(files[0])
    expect(files[0].match(/forThisStep/g)).toHaveLength(1)
  })

  it('apply_ops refuses the word in a value that is no flag, in the sentence of the operation', async () => {
    const refused = await call('apply_ops', { id: 'print-shop', ops: [{ op: 'setScenario', scenario: 'A print run', setStep: { step: 'st1', looks: [{ node: 'press', label: 'Press: inked', forThisStep: 'yes' }] } }] })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"setStep.looks[0].forThisStep" must be true or false, not "yes".')
  })

  it('get_catalogue says the word in the help of setScenario, within the bound of one answer', async () => {
    const answer = await call('get_catalogue', { operation: 'setScenario' })
    expect(answer.isError).toBeFalsy()
    expect(answer.text).toContain('With "forThisStep": true beside them the shape wears the look at that step alone')
    expect(answer.text.length).toBeLessThanOrEqual(ANSWER_MOST)
  })

  it('the answer of apply_ops says how many looks of the step hold at that step alone, and get_factory told one scenario and get_diagram say it under the step', async () => {
    const looks = [{ node: 'press', label: 'Press: jammed', forThisStep: true }, { node: 'cutter', label: 'Cutter: sharp', forThisStep: true }]
    const laid = await call('apply_ops', { id: 'print-shop', ops: [{ op: 'setScenario', scenario: 'A print run', setStep: { step: 'st2', looks } }] })
    expect(laid.isError).toBeFalsy()
    expect(laid.text).toContain(' 2 of its looks hold at this step alone.')
    expect(laid.text).not.toContain('went')
    for (const [tool, asked] of [
      ['get_factory', { scenario: 'A print run' }],
      ['get_diagram', {}],
    ] as const) {
      const read = await call(tool, { id: 'print-shop', ...asked })
      expect(read.isError, tool).toBeFalsy()
      expect(read.text, tool).toContain('looks: press, cutter (2 at this step alone)')
    }
  })
})
