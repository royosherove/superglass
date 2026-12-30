import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { commandName } from '../cli/host/installed'
import type { Io } from '../cli/io'
import { COMMANDS, run } from '../cli/run'
import { opsAsked } from '../cli/vocabulary'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { NEXT_IDS, NEXT_ROWS } from '../src/api/next'
import { Backend } from './backend'
import { createMcpServer } from './server'

/** The table of next steps (src/api/next.ts): what it names is there, and each door says one step where the reader can take it. */

let dir: string
let running: RunningServer
let backend: Backend
let whole: Client
let chat: Client
const closing: Array<() => Promise<unknown>> = []

async function connected(options: { chat?: string[] } = {}): Promise<Client> {
  const server = createMcpServer(backend, { launch: () => true, ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'next-table', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  closing.push(() => client.close(), () => server.close())
  return client
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'next-table-'))
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app'), watch: false })
  backend = new Backend({ server: running.url, env: {} })
  whole = await connected()
  chat = await connected({ chat: ['list_diagrams', 'apply_ops', 'get_diagram'] })
})
afterAll(async () => {
  for (const close of closing) await close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

async function called(client: Client, name: string, args: Record<string, unknown> = {}): Promise<string> {
  const result = (await client.callTool({ name, arguments: args })) as { content: Array<{ text?: string }> }
  return result.content.map((block) => block.text ?? '').join('\n')
}
async function typed(args: string[], stdin = '[]') {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => stdin, env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: dir, home: dir }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}

const OVEN = [
  { op: 'addShape', id: 'oven', concept: 'service', label: 'Oven' },
  { op: 'createSubDiagram', shape: 'oven', name: 'Inside the oven' },
  { op: 'addShape', id: 'tray', concept: 'service', label: 'Tray', diagram: 'Inside the oven' },
]
const LOOK = 'Next: look at one level inside before you make more:'

describe('a check', () => {
  it('offers the fix where the reader has the tool that sends it', async () => {
    await typed(['new', 'Counter', '--dir', dir], '[]')
    await called(whole, 'apply_ops', { id: 'counter', ops: [{ op: 'addShape', id: 'till', kind: 'box', label: 'Till', position: { x: 0, z: 0 } }, { op: 'addShape', id: 'scale', kind: 'box', label: 'Scale', position: { x: 600, z: 0 } }, { op: 'addShape', id: 'bin', kind: 'box', label: 'Bin', position: { x: 300, z: 0 } }, { op: 'connect', from: 'till', to: 'scale', routing: 'straight' }] })
    const offered = await called(whole, 'check_diagram', { id: 'counter' })
    expect(offered).toMatch(/can be fixed with no shape moved: apply_ops \[/)
    const looks = await connected({ chat: ['check_diagram', 'get_diagram'] })
    expect(offered.startsWith(await called(looks, 'check_diagram', { id: 'counter' }))).toBe(true)
    expect(await called(looks, 'check_diagram', { id: 'counter' })).not.toContain('apply_ops')
  })
})

describe('every row', () => {
  it('names a command with its options, a tool with its fields and an operation with its fields that are there', async () => {
    const { tools } = await whole.listTools()
    for (const id of NEXT_IDS) {
      const { cli, mcp, op } = NEXT_ROWS[id].teaches
      expect(cli ?? mcp ?? op, id).toBeDefined()
      if (cli) {
        const command = COMMANDS.find(({ name }) => name === cli.command)
        expect(command, `${id}: ${cli.command}`).toBeDefined()
        expect(Object.keys(command?.options ?? {}), id).toEqual(expect.arrayContaining([...cli.options]))
      }
      if (mcp) {
        const tool = tools.find(({ name }) => name === mcp.tool)
        expect(tool, `${id}: ${mcp.tool}`).toBeDefined()
        expect(Object.keys(tool?.inputSchema.properties ?? {}), id).toEqual(expect.arrayContaining([...mcp.fields]))
      }
      for (const field of op?.fields ?? []) expect(opsAsked(op?.op ?? ''), `${id}: ${field}`).toContain(field)
    }
  })

  it('says no command, option or tool that it does not list', () => {
    for (const id of NEXT_IDS) {
      const { teaches, say } = NEXT_ROWS[id]
      const said = say({ id, count: 2, of: 3, diagram: 'g1' }, { diagram: 'bakery', command: 'superglass' })
      for (const [, command] of said.cli.matchAll(/superglass ([a-z-]+)/g)) expect(command, id).toBe(teaches.cli?.command)
      for (const [, option] of said.cli.matchAll(/ --([a-z-]+)(?!\w*:)/g)) if (option !== 'json') expect(teaches.cli?.options, id).toContain(option)
      for (const [tool] of said.mcp.matchAll(/\b[a-z]+_[a-z]+\b/g)) expect(tool, id).toBe(teaches.mcp?.tool)
    }
  })
})

describe('where a step is said', () => {
  it('stands on standard error of the command line, and under "next" with --json', async () => {
    const place = ['--server', running.url]
    await typed(['new', 'Bakery', ...place])
    const tried = await typed(['apply', 'bakery', '-', '--dry-run', ...place], JSON.stringify(OVEN))
    expect(tried.err).toBe('')
    const applied = await typed(['apply', 'bakery', '-', ...place], JSON.stringify(OVEN))
    expect(applied.err).toBe(`${LOOK} ${commandName()} screenshot bakery --in g1 --view 3d --server "${running.url}"`)
    expect(applied.out).not.toContain(LOOK)
    const again = await typed(['new', 'Second bakery', '--from-ops', '-', '--json', ...place], JSON.stringify(OVEN))
    expect(JSON.parse(again.out).next).toEqual({ id: 'nested-first', say: `${LOOK} ${commandName()} screenshot second-bakery --in g1 --view 3d --server "${running.url}"` })
    expect(again.err).toBe('')
    const refused = await typed(['apply', 'second-bakery', '-', ...place], JSON.stringify([{ op: 'fly' }]))
    expect(refused.err).not.toContain('Next')
  })

  it('is the last line of a tool, once, and is not there after a dry run', async () => {
    const tried = await called(whole, 'create_diagram', { name: 'Tool bakery', ops: OVEN, dryRun: true })
    expect(tried).not.toContain(LOOK)
    const made = await called(whole, 'create_diagram', { name: 'Tool bakery', ops: OVEN })
    expect(made.split('\n').at(-1)).toBe(`${LOOK} screenshot_diagram {"id": "tool-bakery", "diagram": "g1", "view": "3d"}`)
    expect(made.split(LOOK)).toHaveLength(2)
  })

  it('is not said to a chat that has no such tool', async () => {
    await called(whole, 'create_diagram', { name: 'Chat bakery' })
    expect(await called(chat, 'apply_ops', { id: 'chat-bakery', ops: OVEN })).not.toContain('Next')
  })

  it('goes over HTTP as "next", with its id, its words and what it is about', async () => {
    const post = async (where: string, body: unknown) => (await fetch(running.url + where, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()
    expect((await post('/api/diagrams', { name: 'Wire bakery', ops: OVEN, dryRun: true })).next).toBeUndefined()
    expect((await post('/api/diagrams', { name: 'Wire bakery', ops: OVEN })).next).toEqual({ id: 'nested-first', diagram: 'g1', say: `${LOOK} POST /api/diagrams/wire-bakery/export {"format": "png", "options": {"diagram": "g1", "mode": "3d"}}` })
  })
})
