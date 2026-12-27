import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ArchClient } from '../cli/client'
import { startServer } from '../server'
import { STEAM, STRAIGHT, bendOff, edgesIn, fileWith, fileWithBend } from '../src/api/testing/canneryFile'
import { bendClearedSaid, bendStaysSaid, bendWouldClearSaid } from '../src/api/unreadBend'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * A bend that only the file of a drawing says, by the route of the server and by the tool `apply_ops`: the
 * answer carries the sentence of the operation once, and the file is written only where the bend is cleared.
 */

const CLEARED = fileWithBend(STRAIGHT, 50000)
const STAYS = fileWith((file) => Object.assign(file.edges[STRAIGHT], { bow: 50000 }) && (file.edges[STEAM].bow = 12))
const DRAWINGS = { route: CLEARED, tool: CLEARED, tried: CLEARED, stays: STAYS }

let root: string
let running: Awaited<ReturnType<typeof startServer>>
let backend: Backend
let client: Client
let route: ArchClient

const fileOf = (id: keyof typeof DRAWINGS): string => path.join(root, 'workspace', `${id}.superglass.json`)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'unread-bend-tool-'))
  await mkdir(path.join(root, 'workspace'))
  await mkdir(path.join(root, 'dist'))
  await writeFile(path.join(root, 'dist', 'index.html'), '<!doctype html><html><body></body></html>')
  for (const [id, text] of Object.entries(DRAWINGS)) await writeFile(fileOf(id as keyof typeof DRAWINGS), text)
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir: path.join(root, 'dist') })
  route = new ArchClient(running.url)
  backend = new Backend({ server: running.url, env: {} })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'unread-bend', version: '1.0.0' })
  await Promise.all([createMcpServer(backend).connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** The lines of the text that `apply_ops` answers. */
async function byTool(id: keyof typeof DRAWINGS, ops: unknown[], more: Record<string, unknown> = {}): Promise<string[]> {
  const answer = (await client.callTool({ name: 'apply_ops', arguments: { id, ops, ...more } })) as { isError?: boolean; content: Array<{ text?: string }> }
  expect(answer.isError).not.toBe(true)
  return answer.content.map((block) => block.text ?? '').join('\n').split('\n')
}

const sentence = (said: string): string => said.slice(0, -1)

describe('a bend that only the file says, by the route and by the tool', () => {
  it('the route answers the sentence on the first result, counts one revision and writes the file without the bend', async () => {
    const before = await route.get('route')
    const after = await route.applyOps('route', [bendOff(STRAIGHT), bendOff(STRAIGHT)])
    expect(after.results).toEqual([{ op: 'updateConnector', id: STRAIGHT, say: bendClearedSaid(STRAIGHT) }, { op: 'updateConnector', id: STRAIGHT }])
    expect(after.revision).toBe(before.revision + 1)
    expect(Object.hasOwn(edgesIn(await readFile(fileOf('route'), 'utf8'))[STRAIGHT], 'bow')).toBe(false)
    const again = await route.applyOps('route', [bendOff(STRAIGHT)])
    expect(again.results).toEqual([{ op: 'updateConnector', id: STRAIGHT }])
    expect(again.revision).toBe(after.revision)
  })

  it('the text of apply_ops carries the sentence once, and the same batch again is answered as before', async () => {
    const { revision } = await route.get('tool')
    const lines = await byTool('tool', [bendOff(STRAIGHT), bendOff(STRAIGHT)])
    expect(lines.slice(0, 2)).toEqual([`1. ${sentence(bendClearedSaid(STRAIGHT))}`, `2. updated connector ${STRAIGHT}`])
    expect(lines[2]).toMatch(new RegExp(`^"tool" is now at revision ${revision + 1}: `))
    expect(Object.hasOwn(edgesIn(await readFile(fileOf('tool'), 'utf8'))[STRAIGHT], 'bow')).toBe(false)
    const again = await byTool('tool', [bendOff(STRAIGHT)])
    expect(again[0]).toBe(`1. updated connector ${STRAIGHT}`)
    expect(again[1]).toMatch(new RegExp(`^"tool" is now at revision ${revision + 1}: `))
  })

  it('a dry run of the tool says that the bend would be cleared and the file keeps its bytes', async () => {
    const { revision } = await route.get('tried')
    const lines = await byTool('tried', [bendOff(STRAIGHT)], { dryRun: true })
    expect(lines.slice(0, 2)).toEqual(['Dry run: nothing was changed. This is what would happen:', `1. ${sentence(bendWouldClearSaid(STRAIGHT))}`])
    expect(await readFile(fileOf('tried'), 'utf8')).toBe(CLEARED)
    expect((await route.get('tried')).revision).toBe(revision)
  })

  it('where the bend stays the text says so once, the revision stands and the file keeps its bytes', async () => {
    const { revision } = await route.get('stays')
    const lines = await byTool('stays', [bendOff(STRAIGHT), bendOff(STRAIGHT)])
    expect(lines.slice(0, 2)).toEqual([`1. ${sentence(bendStaysSaid(STRAIGHT, '1 more such bend is in the file and this batch does not name it with null'))}`, `2. updated connector ${STRAIGHT}`])
    expect(lines[2]).toMatch(new RegExp(`^"stays" is now at revision ${revision}: `))
    expect(await readFile(fileOf('stays'), 'utf8')).toBe(STAYS)
  })
})
