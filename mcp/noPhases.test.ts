import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { noPhasesSaid } from '../src/api/phasesSaid'
import { createDocument } from '../src/model/defaults'
import { phasesFixture } from '../src/model/phasesFixture'
import { serializeDocument } from '../src/model/validate'
import { ticketToPullRequest } from '../src/samples/factory/ticketToPullRequest'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * show_scenario with the view "phases": on a drawing with no phases its answer ends with what a phase is and
 * how one is added; on a drawing that has phases nothing is added. The view is opened either way.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

async function show(id: string, args: Record<string, unknown> = {}): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name: 'show_scenario', arguments: { id, view: 'phases', ...args } })) as { isError?: boolean; content: Array<{ type: string; text: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

const said = noPhasesSaid(createDocument()).join('\n')

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-no-phases-'))
  await writeFile(path.join(dir, 'three-phases.superglass.json'), serializeDocument(phasesFixture()))
  await writeFile(path.join(dir, 'ticket.superglass.json'), serializeDocument(ticketToPullRequest()))
  await writeFile(path.join(dir, 'new.superglass.json'), serializeDocument(createDocument()))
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

describe('show_scenario with the view "phases"', () => {
  it.each(['new', 'ticket'])('says of the drawing "%s", which has no phases, what a phase is and how one is added, and opens the view all the same', async (id) => {
    const answer = await show(id)
    expect(answer.isError).toBe(false)
    expect(answer.text).toContain('in the Phases view')
    expect(answer.text).toContain(`\n${said}\n`)
  })

  it('adds nothing on a drawing that has phases', async () => {
    const answer = await show('three-phases')
    expect(answer.isError).toBe(false)
    expect(answer.text).toContain('in the Phases view')
    expect(answer.text).not.toContain('no phases yet')
    expect(answer.text).not.toContain('A phase is the drawing as of one moment')
  })

  it('adds nothing to the answer of another view', async () => {
    expect((await show('ticket', { view: 'story' })).text).not.toContain('no phases yet')
  })
})
