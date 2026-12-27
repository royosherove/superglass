import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * `export_diagram` with `script` in `options`: the tool names the field and hands it on as it comes; the server
 * reads it. Asked by the SDK's own client of a server of these cases whose app is not built, so that a script
 * which reads well ends at the sentence of a film that no browser can make, and no browser is started.
 */

/** The most letters of a tool's description that reach an agent (mcp/whole.test.ts). */
const DESCRIPTION_MOST = 4096

/** The letters of the description of export_diagram before it named the field. */
const DESCRIPTION_BEFORE = 1595

const CLAUSE = ', or in its place the film of the timed view steps that "script" in "options" lists'

const TWO_STEPS = [
  { at: 0, actions: [{ type: 'view', mode: '2d' }] },
  { at: 1, actions: [{ type: 'showAll' }] },
]

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

let root: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'export-script-field-'))
  const [dir, noApp] = [path.join(root, 'ws'), path.join(root, 'no-app')]
  for (const made of [dir, noApp]) await mkdir(made)
  running = await startServer({ dir, port: 0, appDir: noApp, agents: false })
  backend = new Backend({ server: running.url, env: {}, home: path.join(root, 'home') })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'export-script-field-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect(((await client.callTool({ name: 'create_diagram', arguments: { name: 'Lock gates' } })) as Answer).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** A film of the drawing asked of the tool, with what stands inside options. */
const film = async (options: Record<string, unknown>): Promise<Answer> =>
  (await client.callTool({ name: 'export_diagram', arguments: { id: 'lock-gates', format: 'mp4', what: 'recording', options, path: path.join(root, 'film.mp4') } })) as Answer

/** What the server itself answers a program that sends the same options in the body. */
async function serverSays(options: Record<string, unknown>): Promise<{ status: number; error: string }> {
  const answer = await fetch(`${running.url}/api/diagrams/lock-gates/export`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ format: 'mp4', options: { what: 'recording', ...options } }),
  })
  return { status: answer.status, error: String(((await answer.json()) as { error?: unknown }).error) }
}

describe('export_diagram with a script in options', () => {
  it('names the field in one clause of its description, inside the room of a description', async () => {
    const description = (await client.listTools()).tools.find(({ name }) => name === 'export_diagram')?.description ?? ''
    expect(description.split(CLAUSE)).toHaveLength(2)
    expect(description).toContain(`the one made last or the one that "take" in "options" names${CLAUSE}; it needs a server on this computer)`)
    // With the clause of the three options of the film of a kept recording and the clauses of the definition file, which stand behind this run of letters.
    expect(description.length).toBe(DESCRIPTION_BEFORE + CLAUSE.length + 118 + 435)
    expect(description.length).toBeLessThanOrEqual(DESCRIPTION_MOST)
  })

  it('names the field among its options in one sentence, and reads it as it comes', async () => {
    const tool = (await client.listTools()).tools.find(({ name }) => name === 'export_diagram')
    const options = (tool?.inputSchema.properties as Record<string, { properties?: Record<string, unknown> }> | undefined)?.options
    expect(options?.properties?.script).toEqual({
      description: 'With "what": "recording" as mp4, gif or webm, in place of "take": the film is of this script, a list of steps [{ "at": seconds from the start, "actions": [view commands] }]; the picture cuts from step to step and nothing is kept.',
    })
  })

  it('hands a script that reads well to the server, where it passes every check', async () => {
    const asked = await film({ script: TWO_STEPS })
    expect(asked.isError).toBe(true)
    expect(asked.content[0].text).toContain('A mp4 export is rendered by the web app, which has not been built yet.')
  })

  it.each([
    ['a step of a kind that no script takes', { script: [TWO_STEPS[0], { at: 1, actions: [{ type: 'toast', text: 'Lift' }] }] }],
    ['a script that is no list', { script: 'two steps' }],
    ['a script beside the name of a kept recording', { script: TWO_STEPS, take: '3f9a1c07b2d84e65a0c1f7d29e4b8a36' }],
  ])('does not judge it: %s is refused in the sentence of the server', async (_what, options) => {
    const says = await serverSays(options)
    expect(says.status).toBe(400)
    const asked = await film(options)
    expect(asked.isError).toBe(true)
    expect(asked.content[0].text).toContain(says.error)
  })
})
