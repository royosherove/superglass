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
import { UI_ACTION_TYPES } from '../src/api/view'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * Zoom, a step sideways, a layer as an area, the zoom kept, a layer hidden with nothing saved and a plain
 * "show all": ONE REQUEST, THREE DOORS. Each row is sent over HTTP, by the command line and by the MCP
 * server's tool to one server with a stand-in for a page; the page is relayed the same actions each time, and
 * each door ends with what the person now sees.
 *
 * The three sends stand here and not in ./threeDoors.ts: that helper gives each door a workspace folder of its
 * own with no page on it, and a view command needs a server and a page that follows the diagram.
 */

let dir: string
let backend: Backend
let server: McpServer
let client: Client
let base: string
let page: AnsweringPage

const SEES = 'The person now sees: the 3D view, from iso, at 85 %, 2 of 5 shapes in the window.'

async function byMcp(tool: string, args: Record<string, unknown>): Promise<string> {
  const result = (await client.callTool({ name: tool, arguments: { id: 'factory', ...args } })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  const text = result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n')
  if (result.isError) throw new Error(text)
  return text
}

async function byCli(args: string[]): Promise<string> {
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
  const code = await run(['view', 'factory', ...args, '--server', base], io)
  if (code !== 0) throw new Error(err.join('\n'))
  return out.join('\n')
}

async function byApi(action: Record<string, unknown>): Promise<string> {
  const response = await fetch(`${base}/api/diagrams/factory/ui`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actions: [action], report: true }) })
  const body = (await response.json()) as { sees?: string; error?: string }
  if (!response.ok) throw new Error(body.error)
  return body.sees ?? ''
}

/** One door's send, with what the page was relayed for it. */
async function through(send: () => Promise<string>): Promise<{ actions: unknown[]; told: string }> {
  const [told, taken] = await Promise.all([send(), page.takes()])
  return { actions: taken.actions, told }
}

/** The same request by the three doors: what the page was relayed by each, and how each answer ends. */
async function threeDoors(asked: { api: Record<string, unknown>; cli: string[]; mcp: { tool: string; args: Record<string, unknown> } }) {
  return {
    api: await through(() => byApi(asked.api)),
    cli: await through(() => byCli(asked.cli)),
    mcp: await through(() => byMcp(asked.mcp.tool, asked.mcp.args)),
  }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-view-reach-'))
  backend = new Backend({ dir, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  base = (await backend.connect()).client.url
  await client.callTool({
    name: 'create_diagram',
    arguments: {
      name: 'Factory',
      layers: ['Agents', 'Data'],
      ops: [
        { op: 'addShape', concept: 'orchestrator', label: 'Planner', layer: 'Agents' },
        { op: 'addShape', concept: 'ephemeral-agent', label: 'Coder', layer: 'Agents' },
        { op: 'addShape', concept: 'database', label: 'Orders DB' },
        { op: 'saveView', name: 'Overview', look: 'top' },
      ],
    },
  })
  page = await answeringPage(base, 'factory')
})

afterAll(async () => {
  page.close()
  await client.close()
  await server.close()
  await backend.close()
  await rm(dir, { recursive: true, force: true })
})

describe('one request, three doors: the page is relayed the same actions, and each door says what the person now sees', () => {
  const rows: Array<{ name: string; api: Record<string, unknown>; cli: string[]; mcp: { tool: string; args: Record<string, unknown> }; relayed: unknown[] }> = [
    { name: 'zoom in', api: { type: 'view', zoom: 'in' }, cli: ['zoom', 'in'], mcp: { tool: 'set_view', args: { zoom: 'in' } }, relayed: [{ type: 'view', zoom: 'in' }] },
    { name: 'zoom to a percent', api: { type: 'view', zoom: 100 }, cli: ['zoom', '100'], mcp: { tool: 'set_view', args: { zoom: 100 } }, relayed: [{ type: 'view', zoom: 100 }] },
    { name: 'a step sideways', api: { type: 'view', pan: 'left' }, cli: ['pan', 'left'], mcp: { tool: 'set_view', args: { pan: 'left' } }, relayed: [{ type: 'view', pan: 'left' }] },
    { name: 'a layer as an area', api: { type: 'view', layers: ['Data'] }, cli: ['frame', '--layer', 'Data'], mcp: { tool: 'set_view', args: { layers: ['Data'] } }, relayed: [{ type: 'view', layers: ['l1'] }] },
    {
      name: 'a shape with the zoom kept',
      api: { type: 'view', fit: ['Coder'], keepZoom: true },
      cli: ['frame', 'Coder', '--keep-zoom'],
      mcp: { tool: 'set_view', args: { frame: ['Coder'], keepZoom: true } },
      relayed: [{ type: 'view', fit: ['n2'], keepZoom: true }],
    },
    { name: 'a shape framed at a percent', api: { type: 'view', fit: ['Coder'], zoom: 100 }, cli: ['frame', 'Coder', '--zoom', '100'], mcp: { tool: 'set_view', args: { frame: ['Coder'], zoom: 100 } }, relayed: [{ type: 'view', fit: ['n2'], zoom: 100 }] },
    { name: 'a saved view', api: { type: 'view', saved: 'Overview' }, cli: ['frame', '--saved', 'Overview'], mcp: { tool: 'set_view', args: { saved: 'Overview' } }, relayed: [{ type: 'view', saved: 'v1' }] },
    { name: 'a layer hidden with nothing saved', api: { type: 'focusLayers', hide: ['Agents'] }, cli: ['hide', 'Agents'], mcp: { tool: 'focus_layers', args: { hide: ['Agents'] } }, relayed: [{ type: 'focusLayers', hide: ['l2'] }] },
    { name: 'a plain show-all', api: { type: 'showAll' }, cli: ['show-all'], mcp: { tool: 'show_all', args: {} }, relayed: [{ type: 'showAll' }] },
  ]

  it.each(rows)('$name', async ({ api, cli, mcp, relayed }) => {
    const doors = await threeDoors({ api, cli, mcp })
    expect(doors.api.actions).toEqual(relayed)
    expect(doors.cli.actions).toEqual(relayed)
    expect(doors.mcp.actions).toEqual(relayed)
    expect(doors.api.told).toBe(SEES)
    expect(doors.cli.told.endsWith(SEES)).toBe(true)
    expect(doors.mcp.told.endsWith(SEES)).toBe(true)
  })

  it('the diagram is what it was after all of them: its revision did not move', async () => {
    const outline = (await (await fetch(`${base}/api/diagrams/factory`)).json()) as { revision: number; document: { layers: Array<{ name: string; visible: boolean }> } }
    expect(outline.document.layers.every((layer) => layer.visible)).toBe(true)
    const again = (await (await fetch(`${base}/api/diagrams/factory`)).json()) as { revision: number }
    expect(again.revision).toBe(outline.revision)
  })
})

describe('what the three doors say alike', () => {
  it('a zoom outside the range is refused by each door with the whole range', async () => {
    const range = /"zoom" must be "in" or "out" \(one step, as the person's key\) or a percent from 5 to 800 \(what the status bar shows\), not 9000\./
    await expect(byApi({ type: 'view', zoom: 9000 })).rejects.toThrow(range)
    await expect(byCli(['zoom', '9000'])).rejects.toThrow(range)
    await expect(byMcp('set_view', { zoom: 9000 })).rejects.toThrow(range)
  })

  it('2D asked with a viewpoint: the first line of the MCP answer does not say 2D, for the page ends in 3D', async () => {
    const [told] = await Promise.all([byMcp('set_view', { mode: '2d', viewpoint: 'front' }), page.takes()])
    expect(told.split('\n')[0]).toBe('The view is now: the 3D view (a viewpoint is of the 3D view, so not 2D), from front.')
    const [plain] = await Promise.all([byMcp('set_view', { mode: '2d' }), page.takes()])
    expect(plain.split('\n')[0]).toBe('The view is now: the 2D view.')
  })
})

describe('what the tools say of a hand that is busy', () => {
  it('a list that waited says so, and one that was dropped says that nothing was changed and nothing else', async () => {
    const [waited] = await Promise.all([byMcp('set_view', { mode: '3d' }), page.takes(() => ['waited then done'])])
    expect(waited).toContain("Waited for the person's hand, then done.\nThe person now sees:")
    const busy = "The person's hand was busy (dragging): nothing was changed. Try again."
    const [dropped] = await Promise.all([byMcp('set_view', { mode: '3d' }), page.takes(() => [`dropped: the hand was busy. ${busy}`])])
    expect(dropped).toBe(busy)
  })
})

describe('the surface stays what it was', () => {
  it('thirty-four tools, ten action types, and the new words are arguments of the tools that were there', async () => {
    const { tools } = await client.listTools()
    expect(tools).toHaveLength(34)
    expect(UI_ACTION_TYPES).toHaveLength(10)
    const args = (name: string): string[] => Object.keys(tools.find((tool) => tool.name === name)?.inputSchema.properties ?? {})
    expect(args('set_view')).toEqual(['id', 'mode', 'viewpoint', 'frame', 'layers', 'keepZoom', 'saved', 'zoom', 'pan', 'diagram'])
    expect(args('focus_layers')).toEqual(['id', 'layers', 'hide', 'diagram'])
    expect(args('show_all')).toEqual(['id', 'layers', 'frame'])
  })

  it('the two ways to hide a layer name each other', async () => {
    const { tools } = await client.listTools()
    expect(tools.find((tool) => tool.name === 'focus_layers')?.description).toMatch(/NOTHING SAVED.*updateLayer visible: false/s)
    expect(tools.find((tool) => tool.name === 'show_all')?.description).toContain('focus_layers took off the screen with "hide"')
  })
})
