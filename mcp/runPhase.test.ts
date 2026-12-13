import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runScenario } from '../src/testing/workedRun'
import { phasesFixture } from '../src/model/phasesFixture'
import { serializeDocument } from '../src/model/validate'
import { Backend } from './backend'
import { createMcpServer } from './server'

/** `run_scenario` with "phase": the run of the drawing as of one of its phases, by the SDK's own client against a real Superglass server. */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

async function run(args: Record<string, unknown>): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name: 'run_scenario', arguments: { id: 'three-phases', ...args } })) as { isError?: boolean; content: Array<{ type: string; text: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-phase-'))
  await writeFile(path.join(dir, 'three-phases.superglass.json'), serializeDocument(phasesFixture()))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('run_scenario with "phase"', () => {
  it('answers the run of the drawing as of that phase, and says so', async () => {
    const pilot = await run({ phase: 'Pilot' })
    expect(pilot.isError).toBe(false)
    expect(pilot.text).toContain(runScenario(phasesFixture(), { phase: 'Pilot' }).headline)
    expect(pilot.text).toContain('This run is of the drawing as of “Pilot”.')
  })

  it('says of a run with no phase that it is of all phases at once', async () => {
    expect((await run({})).text).toContain('This run is of all phases at once, also what a later phase takes away. Say "phase" for the run of one.')
  })

  it('refuses a name that is no phase with the phases there are', async () => {
    const none = await run({ phase: 'Never' })
    expect(none.isError).toBe(true)
    expect(none.text).toContain('No phase “Never”. The phases are “Today”, “Pilot”, “Scale”.')
  })
})
