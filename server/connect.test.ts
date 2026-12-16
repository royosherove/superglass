import { execFileSync } from 'node:child_process'
import { closeSync, constants, openSync } from 'node:fs'
import { appendFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { defaultServerUrl } from '../cli/client'
import { cliScript, skillDir } from '../cli/paths'
import { LOCAL_FILE } from '../cli/skillFiles'
import { Backend } from '../mcp/backend'
import { createMcpServer } from '../mcp/server'
import { AGENT_KINDS, connectSteps, MCP_FILES, mcpEntry, readConnectFacts } from '../src/api/connect'
import type { ConnectFacts } from '../src/api/connect'
import { connectPrompt } from '../src/api/connectPrompt'
import { TECH } from '../src/name.mjs'
import { foundByItself, startServer } from './app'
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
      // A command that is given no address asks the usual port, and this server stands on another.
      byItself: false,
      workspace: running.workspace.dir,
      home: homedir(),
      command: { script: cliScript(), built: expect.any(Boolean) },
      entry: mcpEntry(cliScript(), { server: base }, TECH.mcpKey.read.at(-1)),
      // Where the skill was found is of the home that the server runs in: the row under this one holds it in a home of its own.
      skill: expect.objectContaining({ folder: skillDir(), address: `${base}/api/skill` }),
      mcp: { found: expect.any(Object) },
      open: [],
      // The way in for live events stands on this server (server/live.ts).
      live: true,
    })
  })

  it('says for Claude Code, Kiro and Codex whether the skill stands in their folder of the home: true where it does, also with a file that differs, false where the agent has a folder without it, and nothing where the agent has no folder or what stands there is not the skill', async () => {
    const home = path.join(root, 'home-of-agents')
    const skillOf = (agent: 'claude' | 'kiro' | 'codex'): string => path.join(home, ...AGENT_KINDS[agent].folder, TECH.skill.written)
    await cp(skillDir(), skillOf('claude'), { recursive: true })
    await mkdir(path.join(home, AGENT_KINDS.kiro.folder[0]), { recursive: true })
    await mkdir(skillOf('codex'), { recursive: true })
    await writeFile(path.join(skillOf('codex'), 'README.md'), 'not the skill')
    const found = async (): Promise<unknown> => ((await (await get('/api/connect?fresh')).json()) as { skill: { found?: unknown } }).skill.found
    const before = process.env.HOME
    process.env.HOME = home
    try {
      expect(await found()).toEqual({ claude: true, kiro: false })
      await appendFile(path.join(skillOf('claude'), 'reference.md'), '\nA line of my own.')
      expect(await found()).toEqual({ claude: true, kiro: false })
    } finally {
      process.env.HOME = before
      await found()
    }
  })

  it('says for Kiro and Codex whether the entry of the tools stands in their file of the home: true where it does, false where the file can take it or is not there beside the folder of the agent, and nothing where the file is left, where the agent has no folder or its variable moves the folder, and for Claude Code; of the file it says nothing else', async () => {
    const home = path.join(root, 'home-of-mcp-files')
    const kiro = path.join(home, ...MCP_FILES.kiro.file)
    const codex = path.join(home, ...MCP_FILES.codex.file)
    const said = async (): Promise<{ text: string; found: unknown }> => {
      const text = await (await get('/api/connect?fresh')).text()
      return { text, found: (JSON.parse(text) as { mcp?: { found?: unknown } }).mcp?.found }
    }
    await mkdir(path.join(home, '.claude'), { recursive: true })
    await writeFile(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { [TECH.mcpKey.written]: {} } }))
    const before = process.env.HOME
    process.env.HOME = home
    try {
      expect((await said()).found).toEqual({})
      await mkdir(path.dirname(kiro), { recursive: true })
      await mkdir(path.dirname(codex), { recursive: true })
      expect((await said()).found).toEqual({ kiro: false, codex: false })
      const ours = { command: 'node', args: ['/srv/a-copy-of-the-app/cli/bin.js', 'mcp'] }
      await writeFile(kiro, JSON.stringify({ mcpServers: { 'my-own-server': { command: 'mine' }, [TECH.mcpKey.written]: ours } }))
      await writeFile(codex, 'model = "my-own-model"\n')
      const one = await said()
      expect(one.found).toEqual({ kiro: true, codex: false })
      expect(one.text).not.toMatch(/my-own-(server|model)|a-copy-of-the-app/)
      await appendFile(codex, `\n[mcp_servers.${TECH.mcpKey.read.at(-1)}]\ncommand = "node"\nargs = ${JSON.stringify(ours.args)}\n`)
      process.env.KIRO_HOME = path.join(root, 'elsewhere')
      expect((await said()).found).toEqual({ codex: true })
      delete process.env.KIRO_HOME
      // An entry under our key that does not run the app's command is not the app's: false, and no letter of it.
      await writeFile(kiro, JSON.stringify({ mcpServers: { [TECH.mcpKey.written]: { command: 'my-own-program', args: ours.args } } }))
      await writeFile(codex, `[mcp_servers.${TECH.mcpKey.written}]\ncommand = "my-own-program"\nargs = ${JSON.stringify(ours.args)}\n`)
      const other = await said()
      expect(other.found).toEqual({ kiro: false, codex: false })
      expect(other.text).not.toMatch(/my-own-program/)
      await writeFile(kiro, 'no JSON')
      await writeFile(codex, 'mcp_servers = {}\n')
      expect((await said()).found).toEqual({})
    } finally {
      delete process.env.KIRO_HOME
      process.env.HOME = before
      await get('/api/connect?fresh')
    }
  })

  it('says no word of the skill and of the tools where the home is named by no whole path, though the path leads to the folders of the agents', async () => {
    const home = path.join(root, 'home-by-no-whole-path')
    await mkdir(path.join(home, AGENT_KINDS.claude.folder[0]), { recursive: true })
    await mkdir(path.join(home, MCP_FILES.kiro.file[0]), { recursive: true })
    const found = async (): Promise<unknown> => {
      const facts = (await (await get('/api/connect?fresh')).json()) as { skill: { found?: unknown }; mcp?: { found?: unknown } }
      return [facts.skill.found, facts.mcp?.found]
    }
    const before = process.env.HOME
    try {
      process.env.HOME = home
      expect(await found()).toEqual([{ claude: false, kiro: false }, { kiro: false }])
      process.env.HOME = path.relative(process.cwd(), home)
      expect(await found()).toEqual([{}, {}])
      process.env.HOME = ''
      expect(await found()).toEqual([{}, {}])
    } finally {
      process.env.HOME = before
      await get('/api/connect?fresh')
    }
  })

  it('answers in its usual time where a named pipe stands at SKILL.md of a folder under an earlier name in an agent\'s skill folder: the pipe is not opened, and the files of the skill are listed as ever', async () => {
    const home = path.join(root, 'home-with-a-pipe')
    const earlier = TECH.skill.read.find((name) => name !== TECH.skill.written) ?? ''
    const beside = path.join(home, ...AGENT_KINDS.codex.folder, earlier)
    await mkdir(beside, { recursive: true })
    const pipe = path.join(beside, 'SKILL.md')
    execFileSync('mkfifo', [pipe])
    const asked = (pathname: string): Promise<Response> => fetch(base + pathname, { signal: AbortSignal.timeout(3000) })
    const before = process.env.HOME
    process.env.HOME = home
    let waited = false
    try {
      const began = Date.now()
      const answer = (await (await asked('/api/connect?fresh')).json()) as { skill: { found?: unknown } }
      // By the clock: a read of the named pipe would wait for ever, and only the time shows that it was not opened.
      expect(Date.now() - began).toBeLessThan(2000)
      expect(answer.skill.found).toEqual({ codex: false })
      expect((await asked('/api/skill?fresh')).status).toBe(200)
      expect((await asked('/api/health')).status).toBe(200)
    } finally {
      // A look that waits at the pipe is let go: a writer comes and leaves. Where nobody opened it, no writer gets in.
      try {
        closeSync(openSync(pipe, constants.O_WRONLY | constants.O_NONBLOCK))
        waited = true
      } catch {
        // Nobody waits.
      }
      process.env.HOME = before
      await get('/api/connect?fresh')
    }
    expect(waited).toBe(false)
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
    expect(Object.keys(JSON.parse(text) as object).sort()).toEqual(['address', 'byItself', 'command', 'entry', 'home', 'live', 'mcp', 'open', 'reach', 'skill', 'workspace'])
    expect(Object.keys(read.command).sort()).toEqual(['built', 'script'])
    expect(Object.keys(read.skill).sort()).toEqual(['address', 'folder', 'found'])
    // Of the home it says a yes or a no for an agent, and no path.
    expect(Object.values(read.skill.found ?? {}).every((there) => typeof there === 'boolean')).toBe(true)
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

  it.each([
    [{ byItself: true }, true],
    [{ byItself: false }, false],
    [{}, false],
  ])('says whether a command that is given no address finds it, as its host was told: %j answers %s', async (told, byItself) => {
    let answered: unknown
    await connectRoutes({ method: 'GET', headers: {} } as IncomingMessage, {} as ServerResponse, ['connect'], new URLSearchParams(), {
      address: 'http://127.0.0.1:1',
      host: '127.0.0.1',
      workspace: new Workspace(path.join(root, 'diagrams')),
      followers: new Map(),
      tabsOn: () => 0,
      send: (_res, _status, body) => {
        answered = body
      },
      ...told,
    })
    expect((answered as ConnectFacts).byItself).toBe(byItself)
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

  /** The address that a command asks when it is given none: no row starts a server there. */
  const usual = defaultServerUrl({})

  /** LOCAL.md as the route writes it for a server at an address, told or not that a command finds that server by itself. */
  async function localAt(address: string, byItself?: boolean): Promise<string> {
    let text = ''
    const res = { writeHead: () => res, end: (body: string) => void (text = body) } as unknown as ServerResponse
    const told = byItself === undefined ? {} : { byItself }
    await connectRoutes({ method: 'GET', headers: {} } as IncomingMessage, res, ['skill', LOCAL_FILE], new URLSearchParams(), { address, host: '127.0.0.1', workspace: new Workspace(path.join(root, 'diagrams')), followers: new Map(), tabsOn: () => 0, send: () => {}, ...told })
    return text
  }

  it.each([
    { address: usual, by: 'a person', found: true },
    { address: usual, by: 'a program', startedBy: 'mcp', found: false },
    { address: 'http://127.0.0.1:4318', by: 'a person', found: false },
    { address: 'http://127.0.0.1:4318', by: 'a program', startedBy: 'mcp', found: false },
    { address: 'http://localhost:4317', by: 'a person', found: false },
  ])('a command that is given no address finds a server at $address that $by started: $found', ({ address, startedBy, found }) => {
    expect(foundByItself(address, startedBy)).toBe(found)
  })

  it('writes LOCAL.md with no address on a command for a server that a command finds by itself, and keeps the address in the entry', async () => {
    const local = await localAt(usual, true)
    expect(local).toContain(`Handed out by the Superglass app that runs at ${usual}: a command finds this app by itself, with neither \`--server\` nor a variable.`)
    expect(local).toContain(JSON.stringify(mcpEntry(cliScript(), { server: usual }), null, 2))
    const examples = local.split('\n').filter((line) => line.startsWith('node '))
    expect(examples.length).toBeGreaterThan(0)
    for (const example of examples) expect(example).not.toContain('--server')
    expect(local).not.toContain('serve --background')
  })

  it('writes LOCAL.md with the address on every command where it is not told that a command finds the server by itself, at the usual address too', async () => {
    for (const local of [await localAt(usual), await localAt(usual, false)]) {
      expect(local).toContain(`Handed out by the Superglass app that runs at ${usual}: put \`--server ${usual}\` on every command.`)
      const examples = local.split('\n').filter((line) => line.startsWith('node '))
      expect(examples.length).toBeGreaterThan(0)
      for (const example of examples) expect(example).toContain(` --server ${usual}`)
    }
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
