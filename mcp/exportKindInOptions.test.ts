import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ArchClient } from '../cli/client'
import { EXPORT_WHATS, isExportWhat, startServer } from '../server'
import type { ExportWhat, RunningServer } from '../server'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * `export_diagram` with the kind of the export inside "options": the file has the name of its kind and the answer
 * its lines, as with the field "what". Nothing is drawn: an export of a kind that there is comes back as the word
 * of what was asked, and a word that is no kind goes to the server.
 */

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

let root: string
let folder: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

const call = async (name: string, asked: Record<string, unknown>): Promise<{ refused: boolean; parts: string[] }> => {
  const { isError, content } = (await client.callTool({ name, arguments: asked })) as Answer
  return { refused: isError === true, parts: content.map(({ text }) => text ?? '') }
}
/** What stands in the folder of the exports. */
const lying = async (): Promise<string[]> => (await readdir(folder).catch(() => [])).sort()

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'export-kind-in-options-'))
  const dir = path.join(root, 'ws')
  await mkdir(dir)
  folder = path.join(dir, 'exports')
  running = await startServer({ dir, port: 0, agents: false })
  backend = new Backend({ server: running.url, env: {}, home: path.join(root, 'home') })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'export-kind-in-options-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  // Two plain boxes and no more: nothing in the drawing says how work runs, so an export of a run says its part.
  expect((await call('create_diagram', { name: 'Tide mill' })).refused).toBe(false)
  expect((await call('apply_ops', { id: 'tide-mill', ops: [{ op: 'addShape', kind: 'roundedBox', label: 'Sluice' }, { op: 'addShape', kind: 'roundedBox', label: 'Wheel' }, { op: 'connect', from: 'Sluice', to: 'Wheel' }] })).refused).toBe(false)
  const asked = ArchClient.prototype.export
  vi.spyOn(ArchClient.prototype, 'export').mockImplementation(async function (this: ArchClient, id, format, options = {}, named) {
    const { what = 'diagram' } = options
    if (!isExportWhat(what)) return asked.call(this, id, format, options, named)
    return { bytes: Buffer.from(what), mime: 'text/plain', filename: what, renderer: 'node', said: `The server says a line of ${what}.` }
  })
})

afterAll(async () => {
  vi.restoreAllMocks()
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

const KINDS = Object.keys(EXPORT_WHATS) as ExportWhat[]

describe('the kind of an export inside the options of export_diagram', () => {
  it.each(KINDS)('gives the file and the lines that the field "what" gives: %s', async (what) => {
    const format = EXPORT_WHATS[what].formats[0]
    const byField = await call('export_diagram', { id: 'tide-mill', format, what })
    expect(byField.refused).toBe(false)
    expect(byField.parts[0]).toContain(what === 'diagram' ? `${path.sep}tide-mill.` : `${path.sep}tide-mill-${what}.`)
    expect(await call('export_diagram', { id: 'tide-mill', format, options: { what } })).toEqual(byField)
  })

  it('leaves the picture of the diagram as it is beside one of the results', async () => {
    await call('export_diagram', { id: 'tide-mill', format: 'png' })
    const results = await call('export_diagram', { id: 'tide-mill', format: 'png', options: { what: 'results' } })
    expect(results.parts[0]).toMatch(/^Wrote .*tide-mill-results\.png .*\nThe server says a line of results\.\nNothing in this drawing says how work runs, /)
    expect(await readFile(path.join(folder, 'tide-mill.png'), 'utf8')).toBe('diagram')
    expect(await readFile(path.join(folder, 'tide-mill-results.png'), 'utf8')).toBe('results')
  })

  it('takes the field where both are given and differ', async () => {
    const both = await call('export_diagram', { id: 'tide-mill', format: 'md', what: 'factory', options: { what: 'results' } })
    expect(both).toEqual(await call('export_diagram', { id: 'tide-mill', format: 'md', what: 'factory' }))
    await call('export_diagram', { id: 'tide-mill', format: 'webp', what: 'diagram', options: { what: 'results' } })
    expect(await readFile(path.join(folder, 'tide-mill.webp'), 'utf8')).toBe('diagram')
  })

  it.each(['lantern', '../lantern', 'constructor', 7])('hands a word that is no kind to the server, which refuses it, and writes no file: %o', async (what) => {
    const before = await lying()
    const { refused, parts } = await call('export_diagram', { id: 'tide-mill', format: 'png', options: { what } })
    expect(refused).toBe(true)
    expect(parts[0]).toMatch(/^"options\.what" must be one of diagram, story, .*; got /)
    expect(await lying()).toEqual(before)
  })
})
