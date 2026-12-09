import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cliScript, skillDir } from '../cli/paths'
import { LOCAL_FILE } from '../cli/skillFiles'
import { Backend } from '../mcp/backend'
import { createMcpServer } from '../mcp/server'
import { connectPrompt, connectSteps, mcpEntry, readConnectFacts } from '../src/api/connect'
import type { ConnectFacts } from '../src/api/connect'
import { TECH } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'
import { connectRoutes } from './connect'
import { Workspace } from './workspace'

/**
 * `GET /api/connect` and `GET /api/skill…` over HTTP, on a server started with an agent configuration that
 * carries a key: what the answer holds, what it never holds, and whom it answers.
 */

const SECRET = 'sk-test-never-shown'

let root: string
let config: string
let running: RunningServer
let base: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-connect-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head></head><body></body></html>')
  config = path.join(root, 'planted-agent.json')
  await writeFile(config, JSON.stringify({ default: 'planted', harnesses: [{ id: 'planted', program: process.execPath, args: ['{prompt}'], env: { KEY: SECRET } }] }))
  process.env.KEY = SECRET
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir, agentConfig: config, watch: false })
  base = running.url
})

afterAll(async () => {
  delete process.env.KEY
  await running.close()
  await rm(root, { recursive: true, force: true })
})

const get = (pathname: string, headers: Record<string, string> = {}): Promise<Response> => fetch(base + pathname, { headers })

async function facts(): Promise<ConnectFacts> {
  const read = readConnectFacts(await (await get('/api/connect')).json())
  if (read === null) throw new Error('the route did not answer ConnectFacts')
  return read
}

describe('GET /api/connect', () => {
  it('says the address, the folders, the command, the entry for this server and the skill', async () => {
    expect(await facts()).toEqual({
      address: base,
      reach: 'this-computer',
      workspace: running.workspace.dir,
      home: homedir(),
      command: { script: cliScript(), built: expect.any(Boolean) },
      entry: mcpEntry(cliScript(), { server: base }, TECH.mcpKey.read.at(-1)),
      skill: { folder: skillDir(), address: `${base}/api/skill` },
      open: [],
      // The way in for live events stands on this server (server/live.ts).
      live: true,
    })
  })

  it('answers its entry under the earliest key of the declaration, whatever key is written: a page and a command line of every version read it', async () => {
    const answer = (await (await get('/api/connect')).json()) as { entry: { mcpServers: Record<string, unknown> } }
    expect(Object.keys(answer.entry.mcpServers)).toEqual([TECH.mcpKey.read.at(-1)])
    expect(readConnectFacts(answer)).not.toBeNull()
  })

  it('lists a diagram while a tab has it open, by its name, and no diagram that only a program follows', async () => {
    const created = await fetch(`${base}/api/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Orders of the day' }) })
    const { id } = (await created.json()) as { id: string }
    const follow = async (client: string): Promise<AbortController> => {
      const stop = new AbortController()
      const stream = await fetch(`${base}/api/diagrams/${id}/events?client=${client}`, { signal: stop.signal })
      await (stream.body as ReadableStream<Uint8Array>).getReader().read()
      return stop
    }
    const program = await follow('mcp')
    expect((await facts()).open).toEqual([])
    const tab = await follow('browser-abc123')
    expect((await facts()).open).toEqual([{ id, name: 'Orders of the day', tabs: 1 }])
    program.abort()
    tab.abort()
  })

  it('holds no secret: neither the key of the agent configuration nor its path, nor the process, in the answer or in what is made of it', async () => {
    const text = await (await get('/api/connect')).text()
    const read = await facts()
    const made = text + connectPrompt(read, null) + connectPrompt(read, { id: 'x', name: 'X' }) + JSON.stringify(connectSteps(read, 'claude'))
    expect(made).not.toContain(SECRET)
    expect(made).not.toContain(config)
    expect(made).not.toContain(path.basename(config))
    expect(Object.keys(JSON.parse(text) as object).sort()).toEqual(['address', 'command', 'entry', 'home', 'live', 'open', 'reach', 'skill', 'workspace'])
    expect(Object.keys(read.command).sort()).toEqual(['built', 'script'])
    expect(Object.keys(read.skill).sort()).toEqual(['address', 'folder'])
  })

  it('answers a program and its own page, and refuses a page of another local port', async () => {
    expect((await get('/api/connect')).status).toBe(200)
    expect((await get('/api/connect', { Origin: base, 'Sec-Fetch-Site': 'same-origin' })).status).toBe(200)
    const other = await get('/api/connect', { Origin: 'http://localhost:3000' })
    expect(other.status).toBe(403)
    expect(((await other.json()) as { error: string }).error).toBe('How to connect an agent is told to programs on this computer and to the Superglass app this server serves, not to other web pages.')
    expect((await get('/api/connect', { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403)
  })

  it.each(['https://evil.example', 'null'])('refuses the origin %s as every route does', async (origin) => {
    expect((await get('/api/connect', { Origin: origin })).status).toBe(403)
    expect((await get('/api/skill', { Origin: origin })).status).toBe(403)
  })

  it('takes GET alone', async () => {
    const answer = await fetch(`${base}/api/connect`, { method: 'POST' })
    expect(answer.status).toBe(405)
    expect(answer.headers.get('allow')).toBe('GET')
  })

  it.each([
    ['127.0.0.1', 'this-computer'],
    ['localhost', 'this-computer'],
    ['::1', 'this-computer'],
    ['0.0.0.0', 'network'],
    ['::', 'network'],
    ['192.168.1.20', 'network'],
  ])('says of a server that listens on %s that it answers %s', async (host, reach) => {
    let answered: unknown
    const request = { method: 'GET', headers: {} } as IncomingMessage
    await connectRoutes(request, {} as ServerResponse, ['connect'], new URLSearchParams(), {
      address: 'http://127.0.0.1:1',
      host,
      workspace: new Workspace(path.join(root, 'diagrams')),
      followers: new Map(),
      tabsOn: () => 0,
      send: (_res, _status, body) => {
        answered = body
      },
    })
    expect((answered as ConnectFacts).reach).toBe(reach)
    // A server that was not handed the way in for live events says nothing of them.
    expect('live' in (answered as ConnectFacts)).toBe(false)
  })
})

describe('the prompt made of the route\'s answer', () => {
  it('names no tool that the MCP server of this installation does not have', async () => {
    // The tools as an MCP client is given them; listing them starts no Superglass server.
    const backend = new Backend({ dir: path.join(root, 'mcp'), port: 0, env: {} })
    const server = createMcpServer(backend)
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'arch3d-test', version: '1.0.0' })
    await Promise.all([server.connect(serverSide), client.connect(clientSide)])
    const tools = (await client.listTools()).tools.map((tool) => tool.name)
    await client.close()
    await server.close()
    await backend.close()

    const answered = await facts()
    expect(answered.live).toBe(true)
    const prompts = [connectPrompt(answered, { id: 'orders', name: 'Orders' }), connectPrompt(answered, null)]
    // A tool is written as the MCP server names it, its words joined by underscores; `say` is one word.
    const named = [...new Set(prompts.flatMap((prompt) => prompt.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [])), 'say']
    expect(named).toEqual(expect.arrayContaining(['get_view', 'create_diagram', 'send_live_events']))
    expect(named.filter((name) => !tools.includes(name))).toEqual([])
  })
})

describe('GET /api/skill', () => {
  it('lists the files of the skill, with LOCAL.md', async () => {
    const answer = (await (await get('/api/skill')).json()) as { address: string; files: string[] }
    expect(answer.address).toBe(`${base}/api/skill`)
    expect(answer.files).toContain('SKILL.md')
    expect(answer.files).toContain('reference.md')
    expect(answer.files.at(-1)).toBe(LOCAL_FILE)
  })

  it('gives a file as plain text that a browser does not run', async () => {
    const answer = await get('/api/skill/SKILL.md')
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(answer.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await answer.text()).toBe(await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8'))
  })

  it('gives a file of a folder of the skill', async () => {
    const { files } = (await (await get('/api/skill')).json()) as { files: string[] }
    const nested = files.find((file) => file.includes('/'))
    expect(nested).toBeDefined()
    expect((await get(`/api/skill/${nested}`)).status).toBe(200)
  })

  it('writes LOCAL.md for this server: its address on every command and in the entry', async () => {
    const local = await (await get(`/api/skill/${LOCAL_FILE}`)).text()
    expect(local).toContain(`Handed out by the Superglass app that runs at ${base}: put \`--server ${base}\` on every command.`)
    expect(local).toContain(JSON.stringify(mcpEntry(cliScript(), { server: base }), null, 2))
    const examples = local.split('\n').filter((line) => line.startsWith('node '))
    expect(examples.length).toBeGreaterThan(0)
    for (const example of examples) expect(example).toContain(` --server ${base}`)
    expect(local).not.toContain('serve --background')
  })

  it.each(['nothing.md', '..%2Fpackage.json', '..%2F..%2Fpackage.json', '%2Fetc%2Fpasswd', 'SKILL.md%2F..%2F..%2F..%2Fpackage.json'])('gives no file that is not in the list: %s', async (name) => {
    expect((await get(`/api/skill/${name}`)).status).toBe(404)
  })

  it('answers whom /api/health answers: a page of another local port too', async () => {
    const page = { Origin: 'http://localhost:3000' }
    expect((await get('/api/skill', page)).status).toBe(200)
    expect((await get('/api/skill/SKILL.md', page)).status).toBe(200)
    expect((await get('/api/health', page)).status).toBe(200)
  })
})
