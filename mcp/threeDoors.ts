import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { Io } from '../cli/io'
import { run } from '../cli/run'
import { startServer } from '../server'
import type { ArchDocument } from '../src/model/types'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * ONE REQUEST, THREE DOORS: a helper for tests and nothing else. `threeDoors(asked)` sends the same request through the API over HTTP, through the command line and
 * through the MCP server's tool, each on a fresh copy of one workspace (the ticket line of the agent skill with
 * its story), and gives back what each door answered and the document each left behind. So "an agent can do it
 * by all three" is held by a test that asks all three, and where a door parts from the others a test says so.
 *
 * A request is written in its three forms by whoever asks (`Asked`); the makers below write the usual ones.
 */

export const DIAGRAM = 'ticket-line'
export const SCENARIO = 'Ticket to merged pull request'

/** One request as each door takes it. */
export interface Asked {
  /** Over HTTP: a route of the diagram (`/ops`, `/runs`, `/scenarios` …) and how the answer's text is read from its body (default: its `text`). */
  api: { method: 'GET' | 'POST'; route: string; body?: unknown; text?: (body: any) => string }
  /** The command line: the arguments after the command's name (the workspace is added), and what standard input holds. */
  cli: { args: string[]; stdin?: string }
  /** The MCP server: a tool and its arguments (the diagram's `id` is added). */
  mcp: { tool: string; args?: Record<string, unknown> }
}

/** What a door answered. */
export interface Answered {
  /** False when the door refused the request. */
  ok: boolean
  /** What it told: the answer's text, or the refusal. */
  text: string
  /** Over HTTP alone: the answer's body as it came. */
  body?: any
}

/** What one door answered, and the diagram as its workspace keeps it afterwards. */
export interface Door extends Answered {
  document: ArchDocument
}

export interface ThreeDoors {
  api: Door
  cli: Door
  mcp: Door
}

const example = async (file: string): Promise<any> => JSON.parse(await readFile(new URL(`../skills/superglass/examples/${file}`, import.meta.url), 'utf8'))

/** A server on a workspace folder, with a page of its own that is never opened. */
async function serverOn(dir: string): Promise<{ url: string; close: () => Promise<void> }> {
  const appDir = path.join(dir, '..', 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  const running = await startServer({ dir, port: 0, appDir, watch: false })
  return { url: running.url, close: () => running.close() }
}

async function http(url: string, method: string, route: string, body?: unknown): Promise<{ ok: boolean; body: any }> {
  const response = await fetch(`${url}${route}`, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { ok: response.ok, body: (response.headers.get('content-type') ?? '').includes('json') ? await response.json() : await response.text() }
}

let root: Promise<string> | undefined
let seed: Promise<string> | undefined

/** The folder every workspace of this helper lives in: made once, removed by `closeThreeDoors`. */
const rootFolder = (): Promise<string> => (root ??= mkdtemp(path.join(tmpdir(), 'arch3d-three-doors-')))

/** The workspace every request starts from, made once: the ticket line with its story of six steps. */
function seedWorkspace(): Promise<string> {
  seed ??= (async () => {
    const dir = path.join(await rootFolder(), 'seed', 'ws')
    await mkdir(dir, { recursive: true })
    const server = await serverOn(dir)
    try {
      const made = await http(server.url, 'POST', '/api/diagrams', { name: 'Ticket line', ops: await example('ticket-line.ops.json') })
      const told = await http(server.url, 'POST', `/api/diagrams/${DIAGRAM}/ops`, { ops: [{ ...(await example('ticket-line.scenario.json')), op: 'setScenario', scenario: SCENARIO }] })
      if (!made.ok || !told.ok) throw new Error(`the ticket line could not be made: ${JSON.stringify(made.ok ? told.body : made.body)}`)
    } finally {
      await server.close()
    }
    return dir
  })()
  return seed
}

let copies = 0

/** A fresh copy of a workspace folder. */
async function copyOf(dir: string): Promise<string> {
  const copy = path.join(await rootFolder(), `copy-${++copies}`, 'ws')
  await cp(dir, copy, { recursive: true })
  return copy
}

/** The diagram as a workspace folder keeps it. */
export const documentIn = async (dir: string): Promise<ArchDocument> => JSON.parse(await readFile(path.join(dir, `${DIAGRAM}.superglass.json`), 'utf8')) as ArchDocument

/** One request over HTTP, to a server started on the folder for it. */
export async function byApi(dir: string, asked: Asked['api']): Promise<Answered> {
  const server = await serverOn(dir)
  try {
    const answer = await http(server.url, asked.method, `/api/diagrams/${DIAGRAM}${asked.route}`, asked.body)
    if (!answer.ok) return { ok: false, text: String(answer.body?.error ?? answer.body), body: answer.body }
    return { ok: true, text: asked.text ? asked.text(answer.body) : String(answer.body?.text ?? answer.body), body: answer.body }
  } finally {
    await server.close()
  }
}

/** One request over HTTP at a whole address under /api, to a server started on the folder for it: for a route that is of no diagram. */
export async function byApiAt(dir: string, asked: { method: 'GET' | 'POST'; address: string; body?: unknown }): Promise<Answered> {
  const server = await serverOn(dir)
  try {
    const answer = await http(server.url, asked.method, asked.address, asked.body)
    return { ok: answer.ok, text: String((answer.ok ? answer.body?.text : answer.body?.error) ?? answer.body), body: answer.body }
  } finally {
    await server.close()
  }
}

/** One command of the command line, run in this process on the folder. */
export async function byCli(dir: string, asked: Asked['cli']): Promise<Answered> {
  const out: string[] = []
  const err: string[] = []
  const home = path.join(dir, '..', 'home')
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => asked.stdin ?? '',
    // No server is looked for: the command line works on the folder itself.
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: path.join(dir, '..'),
    home,
  }
  const code = await run([...asked.args, '--dir', dir], io)
  return code === 0 ? { ok: true, text: out.join('\n') } : { ok: false, text: err.join('\n') }
}

/** An MCP server started on the folder, used by the SDK's own client and closed afterwards. */
async function withMcp<T>(dir: string, ask: (client: Client) => Promise<T>): Promise<T> {
  const backend = new Backend({ dir, port: 0, env: {} })
  const server = createMcpServer(backend, { launch: () => true })
  const client = new Client({ name: 'arch3d-three-doors', version: '1.0.0' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  try {
    return await ask(client)
  } finally {
    await client.close()
    await server.close()
    await backend.close()
  }
}

/**
 * Several tools of the MCP server, called on the folder's diagram one after the other by one client: what the
 * server keeps between two calls (a change to take back) is there for the next.
 */
export function byMcpInTurn(dir: string, asked: ReadonlyArray<Asked['mcp']>): Promise<Answered[]> {
  return withMcp(dir, async (client) => {
    const answers: Answered[] = []
    for (const one of asked) {
      const answer = (await client.callTool({ name: one.tool, arguments: { id: DIAGRAM, ...one.args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
      answers.push({ ok: answer.isError !== true, text: answer.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') })
    }
    return answers
  })
}

/** One tool of the MCP server, called on the folder's diagram. */
export async function byMcp(dir: string, asked: Asked['mcp']): Promise<Answered> {
  return (await byMcpInTurn(dir, [asked]))[0]
}

/** The resources the MCP server lists, as a client is shown them. */
export function resourcesOfMcp(dir: string): Promise<Array<{ uri: string; name: string }>> {
  return withMcp(dir, async (client) => (await client.listResources()).resources)
}

/** The tools the MCP server lists, as a model is shown them: each with its description and the schema of its arguments. */
export function toolsOfMcp(dir: string): Promise<Array<{ name: string; description?: string; inputSchema: { properties?: Record<string, any> } }>> {
  return withMcp(dir, async (client) => (await client.listTools()).tools)
}

/** A fresh copy of the ticket line's workspace, after `before`: a batch of operations that makes the state a test starts from. */
export async function freshWorkspace(before: readonly unknown[] = []): Promise<string> {
  const dir = await copyOf(await seedWorkspace())
  if (before.length > 0) {
    const prepared = await byApi(dir, { method: 'POST', route: '/ops', body: { ops: before } })
    if (!prepared.ok) throw new Error(`the state before the request could not be made: ${prepared.text}`)
  }
  return dir
}

/**
 * Sends one request through the three doors, each on a fresh copy of the ticket line (after `before`, a batch
 * of operations that makes the state the request starts from), and gives back the three answers with the
 * three documents.
 */
export async function threeDoors(asked: Asked, before: readonly unknown[] = []): Promise<ThreeDoors> {
  const from = await freshWorkspace(before)
  const through = async (door: (dir: string) => Promise<Answered>): Promise<Door> => {
    const dir = await copyOf(from)
    return { ...(await door(dir)), document: await documentIn(dir) }
  }
  return {
    api: await through((dir) => byApi(dir, asked.api)),
    cli: await through((dir) => byCli(dir, asked.cli)),
    mcp: await through((dir) => byMcp(dir, asked.mcp)),
  }
}

/** Removes every folder the helper made: for a test file's `afterAll`. */
export async function closeThreeDoors(): Promise<void> {
  const made = root
  root = undefined
  seed = undefined
  if (made) await rm(await made, { recursive: true, force: true })
}

/* ------------------------------------------------------------ the usual requests */

/**
 * `setScenario` with these fields: the operation over HTTP (what it tells is `results[0].say`), the tool
 * set_scenario, and `superglass scenario` with the same JSON on standard input, or with `flags` where the command
 * line has flags that say the same.
 */
export function setScenarioAsked(fields: Record<string, unknown>, flags?: readonly string[], scenario = SCENARIO): Asked {
  return {
    api: { method: 'POST', route: '/ops', body: { ops: [{ op: 'setScenario', scenario, ...fields }] }, text: (body) => String(body.results?.[0]?.say ?? '') },
    cli: flags ? { args: ['scenario', DIAGRAM, scenario, ...flags] } : { args: ['scenario', DIAGRAM, scenario, '--from', '-'], stdin: JSON.stringify(fields) },
    mcp: { tool: 'set_scenario', args: { scenario, ...fields } },
  }
}

/** A run: `POST …/runs`, the tool run_scenario, and `superglass run` with the flags that ask the same. */
export function runAsked(request: Record<string, unknown>, flags: readonly string[], scenario = SCENARIO): Asked {
  return {
    api: { method: 'POST', route: '/runs', body: { scenario, ...request } },
    cli: { args: ['run', DIAGRAM, scenario, ...flags] },
    mcp: { tool: 'run_scenario', args: { scenario, ...request } },
  }
}

/** A text of the diagram (`what`: "story", "trace", "bottleneck" …) as Markdown: `POST …/export`, the tool export_diagram, `superglass export --out -`. */
export function exportAsked(what: string, options: Record<string, unknown>, flags: readonly string[]): Asked {
  return {
    api: { method: 'POST', route: '/export', body: { format: 'md', options: { what, ...options } }, text: (body) => String(body) },
    cli: { args: ['export', DIAGRAM, '--what', what, '--format', 'md', '--out', '-', ...flags] },
    mcp: { tool: 'export_diagram', args: { what, format: 'md', options } },
  }
}

/** One scenario read: its text in `GET …/scenarios` and by `superglass scenario <diagram> <name>`; the tool get_diagram, whose outline numbers its steps. */
export function scenarioAsked(scenario = SCENARIO): Asked {
  return {
    api: { method: 'GET', route: '/scenarios', text: (body) => String(body.scenarios?.find((one: { name: string }) => one.name === scenario)?.text ?? '') },
    cli: { args: ['scenario', DIAGRAM, scenario] },
    mcp: { tool: 'get_diagram' },
  }
}
