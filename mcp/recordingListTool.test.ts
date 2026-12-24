import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { keepTake } from '../server/recordings'
import type { ListedTake } from '../server/recordings'
import { recordingsListed } from '../server/recordingsOfDrawing'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * `export_diagram` with `what: "recording"`: the list of the recordings that a server keeps of a drawing, asked
 * by the SDK's own client of a server of these cases on a workspace of their own, in which five are kept.
 */

let root: string
let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

const call = async (name: string, args: Record<string, unknown>): Promise<Answer> => (await client.callTool({ name, arguments: args })) as Answer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'recording-list-tool-'))
  dir = path.join(root, 'ws')
  const appDir = path.join(root, 'app')
  await mkdir(dir)
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  backend = new Backend({ server: running.url, env: {}, home: path.join(root, 'home') })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'recording-list-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect((await call('create_diagram', { name: 'Canal basin' })).isError).toBeFalsy()
  for (const [name, second] of [['Canal basin', 1], ['Canal basin', 2], ['Canal basin', 3], ['Tow path', 4], ['Tow path', 5]] as const) {
    keepTake(dir, new Uint8Array(2048), { name, made: `2026-05-17T09:30:0${second}.000Z`, ms: 2500 })
  }
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('export_diagram with what "recording"', () => {
  it('writes the list to its file and hands it back as the server writes it, with no word of a run', async () => {
    const list = await call('export_diagram', { id: 'canal-basin', format: 'md', what: 'recording' })
    expect(list.isError).toBeFalsy()
    expect(list.content).toHaveLength(2)
    expect(list.content[0].text).toMatch(/^Wrote .*canal-basin-recording\.md \(md, [^)]*, rendered in Node\)\.$/)
    expect(list.content[1].text).toBe(recordingsListed(dir, 'Canal basin'))
    expect(list.content[1].text?.split('\n').filter((line) => line.startsWith('- '))).toHaveLength(3)
  })

  it('refuses an option beside it by its word', async () => {
    const ofARun = await call('export_diagram', { id: 'canal-basin', format: 'md', what: 'recording', options: { scenario: 'A busy day' } })
    expect(ofARun.isError).toBe(true)
    expect(ofARun.content[0].text).toContain('The list of kept recordings is of the drawing, not of a run: leave "options.scenario" out.')
    const other = await call('export_diagram', { id: 'canal-basin', format: 'md', what: 'recording', options: { movie: 'Launch film' } })
    expect(other.isError).toBe(true)
    expect(other.content[0].text).toContain('The list of kept recordings takes no option: leave "options.movie" out.')
  })

  it('is said in the description of the tool and in the words of "what"', async () => {
    const { description, inputSchema } = (await client.listTools()).tools.find(({ name }) => name === 'export_diagram') ?? { inputSchema: {} }
    expect(description).toContain('or "recording" (md: the list of the recordings that the server keeps of the drawing, the one made last first, with no option; mp4, gif or webm: the film of ONE as it was recorded, the one made last or the one that "take" in "options" names; it needs a server on this computer)')
    const said = inputSchema.properties as Record<string, { description?: string; properties?: Record<string, { description?: string }> }> | undefined
    expect(said?.what?.description).toContain('"recording" (the list of the recordings that the server keeps of the drawing as md, or the film of one of them as mp4, gif or webm)')
    expect(said?.options?.properties?.take?.description).toBe('With "what": "recording" as mp4, gif or webm: the recording to film, by the name that the list gives it. Default: the one made last.')
  })
})

describe('export_diagram with what "recording" as a film, asked of a server whose app is not built', () => {
  let bare: RunningServer
  let reach: Backend
  let tools: McpServer
  let asker: Client
  let kept: ListedTake

  /** A film of the drawing asked of that server, with what stands inside options. */
  const film = async (format: string, options: Record<string, unknown>): Promise<Answer> =>
    (await asker.callTool({ name: 'export_diagram', arguments: { id: 'lock-gates', format, what: 'recording', options, path: path.join(root, `film.${format}`) } })) as Answer

  beforeAll(async () => {
    const [folder, noApp] = [path.join(root, 'ws-film'), path.join(root, 'no-app')]
    for (const made of [folder, noApp]) await mkdir(made)
    bare = await startServer({ dir: folder, port: 0, appDir: noApp, agents: false })
    reach = new Backend({ server: bare.url, env: {}, home: path.join(root, 'home') })
    tools = createMcpServer(reach, { launch: () => true })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    asker = new Client({ name: 'recording-film-test', version: '1.0.0' })
    await Promise.all([tools.connect(serverSide), asker.connect(clientSide)])
    expect(((await asker.callTool({ name: 'create_diagram', arguments: { name: 'Lock gates' } })) as Answer).isError).toBeFalsy()
    const listed = keepTake(folder, new Uint8Array(2048), { name: 'Lock gates', made: '2026-08-09T07:11:00.000Z', ms: 2500 })
    if (typeof listed === 'string') throw new Error(`The recording was not kept: ${listed}.`)
    kept = listed
  })

  afterAll(async () => {
    await asker.close()
    await tools.close()
    await reach.close()
    await bare.close()
  })

  it.each(['mp4', 'gif', 'webm'])('reaches the server with its kind and the name of a recording inside options, and passes every check there: %s', async (format) => {
    const asked = await film(format, { take: kept.take })
    expect(asked.isError).toBe(true)
    expect(asked.content[0].text).toContain(`A ${format} export is rendered by the web app, which has not been built yet.`)
  })

  it('is refused in the sentence of the server where take is no name of a recording', async () => {
    const asked = await film('webm', { take: 'the-last-one' })
    expect(asked.isError).toBe(true)
    expect(asked.content[0].text).toContain('"options.take" must be the name that the list of kept recordings gives a recording.')
  })
})
