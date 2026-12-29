import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArchClient } from '../cli/client'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { FILM_TICKS } from '../src/export/keptRecordingFilm'
import type { FilmTick } from '../src/export/keptRecordingFilm'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * `hover`, `pointer`, `canvasTools` and `labels` in the options of `export_diagram`: what the tool says of them, which
 * values it hands to the server as they were sent, and which end at the tool. The asking of the server is
 * counted and its options are held; no browser is started: the stand-in of these cases has none to launch.
 */

vi.mock('playwright-core', () => ({
  chromium: {
    launch: async () => {
      throw new Error('These cases start no browser.')
    },
  },
}))

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

/** The sentence of each option in the schema of the tool, to the letter. */
const SAID: Record<FilmTick, string> = {
  hover: 'With "what": "recording" as mp4, gif or webm and no "script": the highlight, the card and the moving dots of what the pointer was on are drawn. On where it is left out; false leaves them out.',
  pointer: 'With "what": "recording" as mp4, gif or webm and no "script": true draws an arrow where the pointer was, with a ring at each press. Off where it is left out.',
  canvasTools:
    'With "what": "recording" as mp4, gif or webm and no "script": true draws the tools of the canvas: the grid of the drawing, the outline and the handles of what was selected, the dots to connect from, and the view cube in the 3D view. Off where it is left out.',
  labels:
    'With "what": "recording" as mp4, gif or webm and no "script": true writes, on a panel at the bottom, the name of the phase that was in hand and the title of a command that was chosen. Off where it is left out. Beside a 3D model (glb) it is the text of the model, true where it is left out.',
}

/** The clause of the description, to the letter. */
const CLAUSE = '; the film of a kept recording shows what the pointer brought up unless "hover" in "options" is false, and more where "pointer", "canvasTools" or "labels" in "options" is true'

/** A text that no answer may say back: its letters and its digits are looked for apart. */
const MARK = `weir${String.fromCodePoint(0x202e)}8126`
const WRONG: readonly unknown[] = [MARK, 7, null, [true]]

let root: string
let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client
/** Every asking of the door for an export, with the options that it was sent. */
const door = vi.spyOn(ArchClient.prototype, 'export')

const exported = async (format: string, what: string | undefined, options: Record<string, unknown>): Promise<Answer> =>
  (await client.callTool({ name: 'export_diagram', arguments: { id: 'hop-kiln', format, ...(what === undefined ? {} : { what }), options } })) as Answer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'ticks-of-the-tool-'))
  dir = path.join(root, 'ws')
  await mkdir(dir)
  running = await startServer({ dir, port: 0, agents: false })
  backend = new Backend({ server: running.url, env: {}, home: path.join(root, 'home') })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'ticks-of-the-tool-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect(((await client.callTool({ name: 'create_diagram', arguments: { name: 'Hop kiln' } })) as Answer).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

// In braces: what a hook hands back is run after the case, and the spy is the method itself.
beforeEach(() => {
  door.mockClear()
})

describe('hover, pointer, canvasTools and labels in the options of export_diagram', () => {
  it('stand in the schema, each true or false with one sentence of 300 letters at the most', async () => {
    const tool = (await client.listTools()).tools.find(({ name }) => name === 'export_diagram')
    const options = (tool?.inputSchema.properties as Record<string, { properties?: Record<string, { type?: string; description?: string }> }> | undefined)?.options
    for (const tick of FILM_TICKS) {
      expect(options?.properties?.[tick]).toEqual({ type: 'boolean', description: SAID[tick] })
      expect(SAID[tick].length).toBeLessThanOrEqual(300)
    }
  })

  it('are named in one clause of the description', async () => {
    const description = (await client.listTools()).tools.find(({ name }) => name === 'export_diagram')?.description ?? ''
    expect(description.split(CLAUSE)).toHaveLength(2)
    for (const tick of FILM_TICKS) expect(CLAUSE).toContain(`"${tick}"`)
  })

  it.each([true, false])('go to the server as they were sent beside a kept recording: every one %s', async (value) => {
    const sent = Object.fromEntries(FILM_TICKS.map((tick) => [tick, value]))
    const answer = await exported('gif', 'recording', sent)
    expect(door).toHaveBeenCalledTimes(1)
    expect(door.mock.calls[0].slice(0, 3)).toEqual(['hop-kiln', 'gif', { ...sent, what: 'recording' }])
    // No recording is kept of the drawing: the server says so, and nothing of the options.
    expect(answer.isError).toBe(true)
    expect(answer.content[0].text).not.toMatch(/options/)
  })

  it.each(FILM_TICKS.flatMap((tick) => WRONG.map((value) => [tick, value] as const)))('end at the tool by the name of the field where they are no true and no false: %s %j', async (tick, value) => {
    const answer = await exported('gif', 'recording', { [tick]: value })
    expect(answer.isError).toBe(true)
    expect(answer.content[0].text).toMatch(new RegExp(`options[\\s\\S]*${tick}`))
    expect(answer.content[0].text).toContain('expected boolean')
    expect(answer.content[0].text).not.toMatch(/weir|8126/)
    expect(door).toHaveBeenCalledTimes(0)
  })

  it.each([true, false])('hand labels beside a 3D model to the server as it was sent: %s', async (labels) => {
    await exported('glb', undefined, { labels })
    expect(door).toHaveBeenCalledTimes(1)
    expect(door.mock.calls[0].slice(0, 3)).toEqual(['hop-kiln', 'glb', { labels }])
  })

  it('are refused by the server beside an export that has nothing to show for them, and no file is written', async () => {
    const answer = await exported('md', 'story', { pointer: true })
    expect(answer.isError).toBe(true)
    expect(answer.content[0].text).toContain('"options.pointer" goes with the film of a kept recording alone: leave it out.')
    expect(door).toHaveBeenCalledTimes(1)
    expect(existsSync(path.join(dir, 'exports'))).toBe(false)
  })
})
