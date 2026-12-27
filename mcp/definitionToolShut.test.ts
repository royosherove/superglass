import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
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
 * `export_diagram` does not hand out the definition file: the format yaml and the kind definition are words
 * that it does not take. Asked by the SDK's own client of a server of this row on a workspace of its own.
 */

let root: string
let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

/** What the tool answers: whether it is an error, and its words. */
async function call(args: Record<string, unknown>): Promise<{ refused: boolean; says: string }> {
  try {
    const answer = (await client.callTool({ name: 'export_diagram', arguments: args })) as { isError?: boolean; content: Array<{ text?: string }> }
    return { refused: answer.isError === true, says: answer.content.map((part) => part.text ?? '').join('\n') }
  } catch (error) {
    return { refused: true, says: String(error) }
  }
}

/** Every file under the folder of this row, by its path from there. */
const files = async (): Promise<string[]> => (await readdir(root, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.relative(root, path.join(entry.parentPath, entry.name))).sort()

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'definition-tool-shut-'))
  dir = path.join(root, 'ws')
  const appDir = path.join(root, 'app')
  await mkdir(dir)
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  backend = new Backend({ server: running.url, env: {}, home: path.join(root, 'home') })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'definition-tool-shut-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  await running.workspace.create({ id: 'lamp-shed', name: 'Lamp shed', ops: [{ op: 'addShape', id: 'peg', concept: 'abstract-slot', label: 'Peg', position: { x: 0, z: 0 }, factory: { facts: { is: 'relational-db' } } }] })
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('export_diagram and the definition file', () => {
  it('takes neither the format yaml nor the kind definition, with a path and with none, and writes no file', async () => {
    const before = await files()
    const out = path.join(root, 'out.definition.yaml')
    for (const more of [{}, { path: out }]) {
      const asYaml = await call({ id: 'lamp-shed', format: 'yaml', what: 'definition', ...more })
      expect(asYaml.refused).toBe(true)
      expect(asYaml.says).toMatch(/format/)
      expect(asYaml.says).toMatch(/what/)
      const yamlAlone = await call({ id: 'lamp-shed', format: 'yaml', ...more })
      expect([yamlAlone.refused, /format/.test(yamlAlone.says), /what/.test(yamlAlone.says)]).toEqual([true, true, false])
      const kindAlone = await call({ id: 'lamp-shed', format: 'md', what: 'definition', ...more })
      expect([kindAlone.refused, /what/.test(kindAlone.says)]).toEqual([true, true])
    }
    expect(await files()).toEqual(before)
  })
})
