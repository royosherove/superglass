import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ArchClient } from '../cli/client'
import { startServer } from '../server'
import { marketFile, TIDY_ALONE, tidiedInMemory } from '../src/api/testing/marketStalls'
import { TECH } from '../src/name.mjs'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * `layout` with "connectorsOnly" by the route of the server and by the tool `apply_ops`: each writes the file
 * that the operation gives in memory, in one revision that Undo takes back; the tool shows the sentence of the
 * operation; a dry run and a tidy that changes nothing write no file.
 */

const TEXT = marketFile()
const TIDIED = tidiedInMemory(TEXT)
const DRAWINGS = ['route', 'tool', 'tried', 'tidy'] as const
type Drawing = (typeof DRAWINGS)[number]

let root: string
let running: Awaited<ReturnType<typeof startServer>>
let route: ArchClient
let backend: Backend
let client: Client

const fileOf = (id: Drawing): string => path.join(root, 'workspace', `${id}${TECH.drawing.read[0]}`)
const written = (id: Drawing): Promise<string> => readFile(fileOf(id), 'utf8')

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'tidy-word-by-tool-'))
  await mkdir(path.join(root, 'workspace'))
  await mkdir(path.join(root, 'dist'))
  for (const id of DRAWINGS) await writeFile(fileOf(id), id === 'tidy' ? TIDIED.text : TEXT)
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir: path.join(root, 'dist') })
  route = new ArchClient(running.url)
  backend = new Backend({ server: running.url, env: {} })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'tidy-word', version: '1.0.0' })
  await Promise.all([createMcpServer(backend).connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** The text that `apply_ops` answers for a tidy of this drawing. */
async function byTool(id: Drawing, more: Record<string, unknown> = {}): Promise<string> {
  const answer = (await client.callTool({ name: 'apply_ops', arguments: { id, ops: [TIDY_ALONE], ...more } })) as { isError?: boolean; content: Array<{ text?: string }> }
  expect(answer.isError).not.toBe(true)
  return answer.content.map((block) => block.text ?? '').join('\n')
}

/** The sentence of a result as a door shows it in a line: a small first letter and no full stop. */
const shown = (say: string | undefined): string => `${say?.charAt(0).toLowerCase()}${say?.slice(1, -1)}`

describe('a tidy of the connectors alone, by the route and by the tool', () => {
  it('the route answers what the operation answers in memory, counts one revision, writes that file, and Undo brings the bytes back', async () => {
    const before = await route.get('route')
    const after = await route.applyOps('route', [TIDY_ALONE])
    expect(after.results).toEqual([TIDIED.result])
    expect(after.revision).toBe(before.revision + 1)
    expect(await written('route')).toBe(TIDIED.text)
    await route.undo('route')
    expect(await written('route')).toBe(TEXT)
  })

  it('the tool shows the sentence of the operation and writes that file in one revision', async () => {
    const before = await route.get('tool')
    expect(await byTool('tool')).toContain(shown(TIDIED.result.say))
    expect((await route.get('tool')).revision).toBe(before.revision + 1)
    expect(await written('tool')).toBe(TIDIED.text)
  })

  it('a dry run by the tool shows the sentence and writes nothing: the same bytes, the same revision', async () => {
    const before = await route.get('tried')
    expect(await byTool('tried', { dryRun: true })).toContain(shown(TIDIED.result.say))
    expect((await route.get('tried')).revision).toBe(before.revision)
    expect(await written('tried')).toBe(TEXT)
  })

  it('a tidy that changes nothing writes no file by either door and says so', async () => {
    const before = await route.get('tidy')
    const byRoute = await route.applyOps('tidy', [TIDY_ALONE])
    expect(byRoute.results).toEqual([{ op: 'layout', ids: [], rerouted: [], say: 'The connectors are tidy already: nothing changed.' }])
    expect(await byTool('tidy')).toContain('the connectors are tidy already: nothing changed')
    expect((await route.get('tidy')).revision).toBe(before.revision)
    expect(await written('tidy')).toBe(TIDIED.text)
  })
})
