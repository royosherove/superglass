import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ArchClient } from '../cli/client'
import { startServer } from '../server'
import { FILL_BY_RULE, FILL_ONE, FILL_SEVERAL, filledInMemory, tanneryFile } from '../src/api/testing/tanneryPits'
import { TECH } from '../src/name.mjs'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * `picture` and `pictureTile` in the style of a shape, by the route of the server and by the tools of the MCP
 * server that send operations: each writes the file of the same drawing after the batch in memory and shows the
 * sentence of the operation; a dry run and a batch that changes nothing write nothing.
 */

const TEXT = tanneryFile()
const BATCH = [FILL_ONE, FILL_SEVERAL, FILL_BY_RULE]
const FILLED = filledInMemory(TEXT, BATCH)
const DRAWINGS = ['route', 'tool', 'tried', 'filled', 'added', 'ruled'] as const
type Drawing = (typeof DRAWINGS)[number]

let root: string
let running: Awaited<ReturnType<typeof startServer>>
let route: ArchClient
let backend: Backend
let client: Client

const fileOf = (id: Drawing): string => path.join(root, 'workspace', `${id}${TECH.drawing.read[0]}`)
const written = (id: Drawing): Promise<string> => readFile(fileOf(id), 'utf8')

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'picture-words-by-tool-'))
  await mkdir(path.join(root, 'workspace'))
  await mkdir(path.join(root, 'dist'))
  for (const id of DRAWINGS) await writeFile(fileOf(id), id === 'filled' ? filledInMemory(TEXT, [FILL_SEVERAL]).text : TEXT)
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir: path.join(root, 'dist') })
  route = new ArchClient(running.url)
  backend = new Backend({ server: running.url, env: {} })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'picture-words', version: '1.0.0' })
  await Promise.all([createMcpServer(backend).connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** What a tool answers, as one text. */
async function byTool(name: string, args: Record<string, unknown>): Promise<string> {
  const answer = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ text?: string }> }
  expect(answer.isError).not.toBe(true)
  return answer.content.map((block) => block.text ?? '').join('\n')
}

/** The sentence of a result as a tool shows it: without its first letter, which a line may write small, and without its full stop. */
const shown = (say: string | undefined): string => `${say?.slice(1, -1)}`

describe('a picture on shapes, by the route and by the tools', () => {
  it('the route answers what the batch answers in memory, counts one revision, writes that file, and Undo brings the bytes back', async () => {
    const before = await route.get('route')
    const after = await route.applyOps('route', BATCH)
    expect(after.results).toEqual(FILLED.results)
    expect(after.revision).toBe(before.revision + 1)
    expect(await written('route')).toBe(FILLED.text)
    await route.undo('route')
    expect(await written('route')).toBe(TEXT)
  })

  it('apply_ops shows the sentence for one shape, for several and for a rule, and writes that file in one revision', async () => {
    const before = await route.get('tool')
    const said = await byTool('apply_ops', { id: 'tool', ops: BATCH })
    for (const result of FILLED.results) expect(said).toContain(shown(result.say))
    expect((await route.get('tool')).revision).toBe(before.revision + 1)
    expect(await written('tool')).toBe(FILLED.text)
  })

  it('a dry run by the tool shows the sentences and writes nothing: the same bytes, the same revision', async () => {
    const before = await route.get('tried')
    const said = await byTool('apply_ops', { id: 'tried', ops: BATCH, dryRun: true })
    for (const result of FILLED.results) expect(said).toContain(shown(result.say))
    expect((await route.get('tried')).revision).toBe(before.revision)
    expect(await written('tried')).toBe(TEXT)
  })

  it('a batch that changes nothing writes no file and says so: the same bytes, the same revision', async () => {
    const before = await route.get('filled')
    const bytes = await written('filled')
    expect(await byTool('apply_ops', { id: 'filled', ops: [FILL_SEVERAL] })).toContain('othing changed: 3 shapes wear the picture "Hide.png" (file "f1"), one tile 40 units wide already')
    expect((await route.get('filled')).revision).toBe(before.revision)
    expect(await written('filled')).toBe(bytes)
  })

  it('add_shapes lays the picture on a new shape, and the sentence arrives', async () => {
    const said = await byTool('add_shapes', { id: 'added', shapes: [{ kind: 'box', id: 'rack', label: 'Rack', style: { picture: 'f1', pictureTile: 25 } }] })
    expect(said).toContain(' shape wears the picture "Hide.png" (file "f1"), one tile 25 units wide')
    expect(JSON.parse(await written('added')).nodes.rack.style).toMatchObject({ picture: 'f1', pictureTile: 25 })
  })

  it('update_where lays the picture by a rule, and the sentence arrives', async () => {
    const said = await byTool('update_where', { id: 'ruled', shapes: {}, set: { style: { picture: 'f1' } } })
    expect(said).toContain(' shapes wear the picture "Hide.png" (file "f1"), one tile 40 units wide. 1 shape was passed over: it draws no picture')
  })
})
