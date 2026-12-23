import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Io } from '../cli/io'
import { run } from '../cli/run'
import { answeringPage } from '../server/testing/answeringPage'
import type { AnsweringPage } from '../server/testing/answeringPage'
import { Backend } from './backend'
import { createMcpServer } from './server'
import { viewWords } from './viewTools'

/**
 * The words next and back at the three doors of the view: over HTTP, by the command line and by the tool
 * set_view, sent to one server with a stand-in for a page on each of three drawings. The page is handed a step
 * apart from an id, and each door says where the page says it went.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client
let base: string
/** A stand-in page on each drawing: bakery has three phases, roadmap has one named Next, stall has none. */
const pages: Record<string, AnsweringPage> = {}

/** What one door answered: whether it refused, and its words whole. */
interface Answer {
  refused: boolean
  text: string
}

async function byMcp(id: string, phase: string): Promise<Answer> {
  const result = (await client.callTool({ name: 'set_view', arguments: { id, phase } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { refused: result.isError === true, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

async function byCli(id: string, phase: string): Promise<Answer> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: dir,
    home: path.join(dir, 'home'),
  }
  const code = await run(['view', id, 'phase', phase, '--server', base], io)
  return { refused: code !== 0, text: (code === 0 ? out : err).join('\n') }
}

async function byApi(id: string, phase: string): Promise<Answer> {
  const response = await fetch(`${base}/api/diagrams/${id}/ui`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actions: [{ type: 'view', phase }], report: true }) })
  const body = (await response.json()) as { did?: string[]; error?: string }
  return { refused: !response.ok, text: response.ok ? (body.did ?? []).join('\n') : (body.error ?? '') }
}

const DOORS = { api: byApi, cli: byCli, mcp: byMcp }
type Door = keyof typeof DOORS
const EACH_DOOR = Object.keys(DOORS) as Door[]

/** One door's send to a drawing whose page answers `did`: what the page was handed, and what the door answered. */
async function through(door: Door, id: string, phase: string, did: string): Promise<{ handed: unknown[]; answer: Answer }> {
  const [answer, taken] = await Promise.all([DOORS[door](id, phase), pages[id].takes(() => [did])])
  return { handed: taken.actions, answer }
}

const drawing = (name: string, phases: string[]) => client.callTool({ name: 'create_diagram', arguments: { name, ops: [{ op: 'addShape', concept: 'database', label: 'Till' }, ...phases.map((phase) => ({ op: 'setPhase', name: phase }))] } })

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-phase-step-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  base = (await backend.connect()).client.url
  await drawing('Bakery', ['Corner shop', 'Second oven', 'Three towns'])
  await drawing('Roadmap', ['Now', 'Next', 'Later'])
  await drawing('Stall', [])
  for (const [at, id] of ['bakery', 'roadmap', 'stall'].entries()) pages[id] = await answeringPage(base, id, { client: `browser-step0${at}` })
})

afterAll(async () => {
  for (const page of Object.values(pages)) page.close()
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('next and back at the three doors of the view', () => {
  it.each(EACH_DOOR.flatMap((door) => [[door, 'next'], [door, 'Back']] as const))('%s: the word %s reaches the page as a step, and the door says where the page says it went', async (door, word) => {
    const went = 'done; the phase in hand is “Second oven”, phase 2 of 3'
    const { handed, answer } = await through(door, 'bakery', word, went)
    expect(handed).toEqual([{ type: 'view', phase: { step: word.toLowerCase() } }])
    expect(answer.refused).toBe(false)
    expect(answer.text).toContain(door === 'api' ? went : `What became of it: ${went}.`)
  })

  it.each(EACH_DOOR)('%s: a step that stays at the last phase says so', async (door) => {
    const stays = 'nothing to do; “Three towns” is the last phase'
    const { answer } = await through(door, 'bakery', 'next', stays)
    expect(answer.text).toContain(door === 'api' ? stays : `What became of it: ${stays}.`)
  })

  it.each(EACH_DOOR)('%s: on a drawing with no phases the step is refused and nothing reaches the page', async (door) => {
    const answer = await DOORS[door]('stall', 'next')
    expect(answer.refused).toBe(true)
    expect(answer.text).toContain('This drawing has no phases, so there is none to step to. To add one, apply the operation setPhase with a "name".')
    // The next thing that the page is handed is the next thing that is sent: the refused step was never on its way.
    const response = fetch(`${base}/api/diagrams/stall/ui`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actions: [{ type: 'view', zoom: 'in' }], report: true }) })
    expect((await pages.stall.takes()).actions).toEqual([{ type: 'view', zoom: 'in' }])
    expect((await response).ok).toBe(true)
  })

  it.each(EACH_DOOR)('%s: the word Next on a drawing with a phase of that name shows that phase by its id', async (door) => {
    const { handed, answer } = await through(door, 'roadmap', 'Next', 'done')
    expect(handed).toEqual([{ type: 'view', phase: 'p2' }])
    expect(answer.refused).toBe(false)
    expect(answer.text).not.toContain('What became of it')
  })

  it.each(EACH_DOOR)('%s: a mark that turns the direction of the text in what a page answers is written out', async (door) => {
    const turns = String.fromCodePoint(0x202e)
    const { answer } = await through(door, 'bakery', 'next', `done; the phase in hand is “Shop${turns}nwot”, phase 1 of 3`)
    expect(answer.text.includes(turns)).toBe(false)
    expect(answer.text).toContain('“Shop\\u202enwot”')
  })
})

describe('what set_view says of the two words', () => {
  it('its first line is true whether a step or a phase of that name was meant, and a phase by another word reads as before', async () => {
    expect(viewWords({ phase: 'next' })).toEqual(['the next phase (or the phase named "next", if the drawing has one)'])
    expect(viewWords({ phase: ' BACK' })).toEqual(['the phase before (or the phase named " BACK", if the drawing has one)'])
    expect(viewWords({ phase: 'Next week' })).toEqual(['the phase "Next week" in hand'])
    const { answer } = await through('mcp', 'roadmap', 'next', 'done')
    expect(answer.text.split('\n')[0]).toBe('The view is now: the next phase (or the phase named "next", if the drawing has one).')
  })

  it('the description of the tool and of its argument say the two words inside their room', async () => {
    const { tools } = await client.listTools()
    const tool = tools.find((one) => one.name === 'set_view')
    if (!tool) throw new Error('set_view is not among the tools')
    const argument = (tool.inputSchema.properties as Record<string, { description?: string }>).phase.description ?? ''
    expect(tool.description).toMatch(/"next" and "back"/)
    expect(tool.description?.length).toBeLessThan(4096)
    expect(argument).toMatch(/"next" and "back"/)
    expect(argument).toMatch(/comes first/)
    expect(argument.length).toBeLessThan(500)
  })
})
