import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { phasesOf } from '../src/model/phases'
import { runScenario } from '../src/testing/workedRun'
import { phasesFixture } from '../src/model/phasesFixture'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * `run_scenario` with "phase": the run of the drawing as of one of its phases; and the phases of a drawing made,
 * read back, refused and tried by `apply_ops` and `get_diagram`. By the SDK's own client against a real Superglass server.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

async function tool(name: string, args: Record<string, unknown>): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text: string }> }
  return { isError: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

const run = (args: Record<string, unknown>): Promise<{ isError: boolean; text: string }> => tool('run_scenario', { id: 'three-phases', ...args })

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-phase-'))
  await writeFile(path.join(dir, 'three-phases.superglass.json'), serializeDocument(phasesFixture()))
  await writeFile(path.join(dir, 'no-phases.superglass.json'), serializeDocument(createDocument('No phases')))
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
    expect((await run({})).text).toContain('This run is of all phases at once: what a later phase takes away is still in it, and what a later phase changes is as it starts. Say "phase" for the run of one.')
  })

  it('refuses a name that is no phase with the phases there are', async () => {
    const none = await run({ phase: 'Never' })
    expect(none.isError).toBe(true)
    expect(none.text).toContain('No phase “Never”. The phases are “Today”, “Pilot”, “Scale”.')
  })
})

describe('the phases of a drawing by apply_ops and get_diagram', () => {
  /** A drawing with no phases, then one batch: four phases, and shapes and connectors in them by the names the batch just gave. */
  const ONE_BATCH = [
    { op: 'setPhase', name: 'Usual way' },
    { op: 'setPhase', name: 'Agents write' },
    { op: 'setPhase', name: 'Agents review' },
    { op: 'setPhase', name: 'Software factory' },
    { op: 'addShape', label: 'Developer', until: 'Software factory' },
    { op: 'addShape', label: 'Repository' },
    { op: 'addShape', label: 'Coding agent', phase: 'Agents write' },
    { op: 'connect', from: 'Developer', to: 'Repository', until: 'Software factory' },
    { op: 'connect', from: 'Coding agent', to: 'Repository', phase: 'Agents write' },
  ]
  const THREE_PHASES = 'Phases: p_today "Today", p_pilot "Pilot", p_scale "Scale"'
  const line = async (id: string): Promise<string> => (await tool('get_diagram', { id })).text.split('\n')[3]
  /** The document that get_diagram hands as JSON: the one line of its answer that is the document. */
  const asJson = async (id: string): Promise<Record<string, unknown>> => JSON.parse((await tool('get_diagram', { id, format: 'json' })).text.split('\n').find((text) => text.startsWith('{'))!)

  it('a drawing with no phases says in its outline how to add one, and as JSON holds "phases" as an empty list', async () => {
    expect(await line('no-phases')).toBe('Phases: none. To add one, apply the operation setPhase with a "name".')
    const document = await asJson('no-phases')
    expect(document.phases).toEqual([])
    expect(((await asJson('three-phases')).phases as Array<{ name: string }>).map((phase) => phase.name)).toEqual(['Today', 'Pilot', 'Scale'])
  })

  it('a document that comes back with the empty list is a drawing with no phases, read with no repair, and its file holds no such key', async () => {
    const read = parseDocument(await asJson('no-phases'))
    expect([read.repairs, read.warnings, phasesOf(read.doc)]).toEqual([0, [], []])
    expect(serializeDocument(read.doc)).not.toContain('"phases"')
    expect(await readFile(path.join(dir, 'no-phases.superglass.json'), 'utf8')).not.toContain('"phases"')
  })

  it('a word that is no phase and a name that is no operation are refused with the way: the nearest name, and setPhase', async () => {
    const off = await tool('apply_ops', { id: 'three-phases', ops: [{ op: 'addShape', label: 'Late', phase: 'Pilto' }] })
    expect(off.isError).toBe(true)
    expect(off.text).toContain('"phase": No phase “Pilto”. The phases are “Today”, “Pilot”, “Scale”. Did you mean "Pilot"?')
    const none = await tool('apply_ops', { id: 'no-phases', ops: [{ op: 'addShape', label: 'Late', phase: 'Pilot' }] })
    expect(none.text).toContain('This drawing has no phases. To add one, apply the operation setPhase with a "name".')
    const wrongName = await tool('apply_ops', { id: 'no-phases', ops: [{ op: 'addPhase', name: 'Pilot' }] })
    expect(wrongName.isError).toBe(true)
    expect(wrongName.text).toContain('setPhase')
    expect(await line('no-phases')).toBe('Phases: none. To add one, apply the operation setPhase with a "name".')
  })

  it('a dry run of removePhase with "into" names what would be deleted, and the drawing is unchanged', async () => {
    const tried = await tool('apply_ops', { id: 'three-phases', ops: [{ op: 'removePhase', phase: 'Pilot', into: 'after' }], dryRun: true })
    expect(tried.isError).toBe(false)
    expect(tried.text).toContain('It was merged into p_scale “Scale”.')
    expect(tried.text).toContain('Deleted with it, being in no other phase: n_reviewer_agent_checklist "Checklist" in g_reviewer_agent')
    expect(await line('three-phases')).toBe(THREE_PHASES)
    expect((await tool('get_diagram', { id: 'three-phases' })).text).toContain('n_reviewer_agent_checklist "Checklist"')
  })

  it('one batch makes the phases and the shapes and connectors in them, and the outline reads them back', async () => {
    const made = await tool('apply_ops', { id: 'no-phases', ops: ONE_BATCH })
    expect(made.isError).toBe(false)
    expect(made.text).toContain('Added the phase p4 “Software factory”: it is phase 4 of 4')
    const outline = (await tool('get_diagram', { id: 'no-phases' })).text
    expect(outline.split('\n')[3]).toBe('Phases: p1 "Usual way", p2 "Agents write", p3 "Agents review", p4 "Software factory"')
    expect(outline).toMatch(/n1 "Developer" [^\n]*, gone from p4/)
    expect(outline).toMatch(/n3 "Coding agent" [^\n]*, comes in with p2/)
    expect(outline).toMatch(/\(e2[^\n]*comes in with p2/)
  })
})
