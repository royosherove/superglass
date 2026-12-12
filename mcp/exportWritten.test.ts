import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from './backend'
import { createMcpServer, EXPORT_NOT_AS_INSTRUCTIONS, EXPORT_NOT_THROUGH_A_LINK, EXPORT_NOT_UNDER_A_DOT, refuseThroughALink } from './server'

/**
 * export_diagram of a Markdown file is judged by the path that is written. The workspace here is the ./diagrams
 * of a checkout that lies under a folder with a dot, in a project folder named as a file that agents read:
 * <root>/CLAUDE/.claude/worktrees/feature/diagrams.
 */

let root: string
let workspace: string
let backend: Backend
let server: McpServer
let client: Client

async function markdownTo(wanted: string): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name: 'export_diagram', arguments: { id: 'ticket-line', format: 'md', what: 'factory', path: wanted } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.find((block) => block.type === 'text')?.text ?? '' }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'export-written-'))
  workspace = path.join(root, 'CLAUDE', '.claude', 'worktrees', 'feature', 'diagrams')
  await mkdir(workspace, { recursive: true })
  backend = new Backend({ dir: workspace, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'export-written-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops: unknown = JSON.parse(await readFile(new URL('../skills/superglass/examples/ticket-line.ops.json', import.meta.url), 'utf8'))
  const made = (await client.callTool({ name: 'create_diagram', arguments: { name: 'Ticket line', ops } })) as { isError?: boolean }
  expect(made.isError).toBeFalsy()
}, 120_000)

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(root, { recursive: true, force: true })
})

describe('a Markdown export is judged by the path that is written', () => {
  it('a path of dots alone that ends at a folder named as an instruction file writes nothing', async () => {
    const refused = await markdownTo('../../../..')
    expect(refused).toEqual({ isError: true, text: EXPORT_NOT_AS_INSTRUCTIONS })
    expect(existsSync(path.join(root, 'CLAUDE.md'))).toBe(false)
  })

  it('a path that climbs out of the workspace to a folder with a dot writes nothing, and the answer says why', async () => {
    const refused = await markdownTo('../../../rules/x.md')
    expect(refused).toEqual({ isError: true, text: EXPORT_NOT_UNDER_A_DOT })
    expect(existsSync(path.join(root, 'CLAUDE', '.claude', 'rules'))).toBe(false)
  })

  it('a workspace under a folder with a dot still writes inside itself and beside itself, by a whole path too', async () => {
    const beside = path.join(path.dirname(workspace), 'docs', 'whole.md')
    for (const wanted of [path.join(workspace, 'whole.md'), beside, '../docs/beside.md']) expect((await markdownTo(wanted)).isError, wanted).toBe(false)
    expect(existsSync(path.join(workspace, 'whole.md')) && existsSync(beside) && existsSync(path.join(path.dirname(workspace), 'docs', 'beside.md'))).toBe(true)
  })

  it('a path on which a link stands writes nothing: the file itself, or a folder of the path', async () => {
    await mkdir(path.join(workspace, 'notes'))
    await mkdir(path.join(workspace, '.kept'))
    await symlink('../CLAUDE.md', path.join(workspace, 'notes', 'linked.md'))
    await symlink('.kept', path.join(workspace, 'plain'))
    for (const wanted of ['notes/linked.md', 'plain/x.md', 'plain/new/x.md']) expect(await markdownTo(wanted), wanted).toEqual({ isError: true, text: EXPORT_NOT_THROUGH_A_LINK })
    expect(existsSync(path.join(workspace, 'CLAUDE.md')) || existsSync(path.join(workspace, '.kept', 'x.md')) || existsSync(path.join(workspace, '.kept', 'new'))).toBe(false)
    expect((await markdownTo('notes/plain.md')).isError).toBe(false)
    // A workspace that is itself reached through a link still writes inside itself and beside itself.
    await symlink(path.dirname(workspace), path.join(root, 'via'))
    const through = path.join(root, 'via', 'diagrams')
    for (const wanted of ['notes/more.md', '../docs/more.md']) await expect(refuseThroughALink(through, wanted, 'md'), wanted).resolves.toBeUndefined()
    await expect(refuseThroughALink(through, 'plain/x.md', 'md')).rejects.toThrow(EXPORT_NOT_THROUGH_A_LINK)
  })
})
