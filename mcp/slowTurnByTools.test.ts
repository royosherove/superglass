import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The slow turn that a drawing may open with, through the MCP server, driven by the SDK's own client against a
 * real Superglass server on a throwaway workspace: `apply_ops` lays the word and takes it off, its answer says
 * where the turn went, and `get_diagram` says it.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** The drawing as the server holds it. */
async function park(): Promise<any> {
  return (await (await backend.connect()).client.get('park')).document
}

const outline = async (): Promise<string> => (await call('get_diagram', { id: 'park' })).text

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-slowturn-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops = [{ op: 'addShape', id: 'bench', label: 'Bench' }, { op: 'saveView', name: 'Path' }, { op: 'saveView', name: 'Pond', look: 'side' }]
  expect((await call('create_diagram', { name: 'Park', ops })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

const apply = (ops: unknown[]): Promise<Answer & { text: string }> => call('apply_ops', { id: 'park', ops })

/** The saved views that carry the mark and the word, by their names. */
const turning = async (): Promise<string[]> => (await park()).views.filter((view: any) => view.start === true && view.slowTurn === true).map((view: any) => view.name)

describe('a slow turn through the MCP server', () => {
  it('apply_ops lays the word with start true and get_diagram says it', async () => {
    const laid = await apply([{ op: 'saveView', name: 'Path', start: true, slowTurn: true }])
    expect(laid.isError).toBeFalsy()
    expect(laid.text).toContain('"Path" (v1) is the start view. The drawing opens turning slowly, once round')
    expect(await turning()).toEqual(['Path'])
    expect(await outline()).toContain('"Path" (v1, start view, slow turn), "Pond" (v2)')
  })

  it('apply_ops says where the turn went when the mark moves', async () => {
    const moved = await apply([{ op: 'saveView', name: 'Pond', start: true }])
    expect(moved.isError).toBeFalsy()
    expect(moved.text).toContain('The slow turn moved here from "Path" (v1)')
    expect(await turning()).toEqual(['Pond'])
  })

  it('apply_ops refuses the word for a view that is not the start view, and the drawing stays', async () => {
    const refused = await apply([{ op: 'saveView', name: 'Path', slowTurn: true }])
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('"slowTurn" is for the start view: send "start": true with it.')
    expect(await turning()).toEqual(['Pond'])
  })

  it('apply_ops takes the word off by false, and get_diagram says start view alone', async () => {
    const taken = await apply([{ op: 'saveView', name: 'Pond', slowTurn: false }])
    expect(taken.isError).toBeFalsy()
    expect(taken.text).toContain('The drawing no longer opens turning')
    expect(await turning()).toEqual([])
    expect(await outline()).toContain('"Path" (v1), "Pond" (v2, start view)')
  })

  it('apply_ops says that the turn ended with the start view that removeView took', async () => {
    expect((await apply([{ op: 'saveView', name: 'Pond', slowTurn: true }])).isError).toBeFalsy()
    const removed = await apply([{ op: 'removeView', view: 'Pond' }])
    expect(removed.isError).toBeFalsy()
    expect(removed.text).toContain('The drawing no longer opens turning')
    expect((await park()).views.map((view: any) => view.name)).toEqual(['Path'])
  })
})
