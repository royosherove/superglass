import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { commandName } from '../cli/host/installed'
import { checkReport } from '../src/api/check'
import { headersSaying } from '../src/api/wire.mjs'
import { createDocument } from '../src/model/defaults'
import { NAME, TECH } from '../src/name.mjs'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The two picture tools hand on a picture that was asked with "only" where the server says that it took the
 * option. The server here is a stand-in on 127.0.0.1 that answers as a server does: of a build that knows the
 * option, which says in a header how many shapes its picture shows alone, or of a build from before the option,
 * which says nothing of it.
 */

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

const DOCUMENT = createDocument('Plan')

let server: Server
let address: string
let place: string
let backend: Backend
let client: Client
let tools: ReturnType<typeof createMcpServer>
/** Whether the stand-in is of a build that knows "only", and how many shapes it says its picture shows alone. */
let knows = true
let shows = 1
/** The options of every export that the stand-in was asked for, in order. */
const asked: Array<Record<string, unknown>> = []

beforeAll(async () => {
  place = await mkdtemp(path.join(tmpdir(), 'mcp-picture-only-'))
  server = createServer((req, res) => {
    const sent: Buffer[] = []
    req.on('data', (part: Buffer) => sent.push(part))
    req.on('end', () => {
      const json = (body: unknown): void => void res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
      const route = (req.url ?? '').split('?')[0]
      if (route === '/api/health') return json({ ok: true, name: TECH.healthName.read[0], api: 1, workspace: place, diagrams: 1, app: true })
      if (route === '/api/diagrams/plan') return json({ id: 'plan', revision: 1, document: DOCUMENT, warnings: [] })
      if (route === '/api/diagrams/plan/check') return json({ id: 'plan', revision: 1, ...checkReport(DOCUMENT) })
      const { options } = JSON.parse(Buffer.concat(sent).toString('utf8')) as { options: Record<string, unknown> }
      asked.push(options)
      const mark = knows && options.only !== undefined ? headersSaying({ only: String(shows) }) : {}
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="plan.png"', ...mark }).end('a picture')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  backend = new Backend({ server: address, env: {} })
  tools = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'test', version: '1.0.0' })
  await Promise.all([tools.connect(serverSide), client.connect(clientSide)])
})

beforeEach(() => {
  knows = true
  shows = 1
  asked.length = 0
})

afterAll(async () => {
  await client.close()
  await tools.close()
  await backend.close()
  await new Promise((closed) => (server.close(closed), server.closeAllConnections()))
  await rm(place, { recursive: true, force: true })
})

/** What a tool answers, with its words on their own. */
async function call(name: string, args: Record<string, unknown>): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: { id: 'plan', ...args } })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** The sentence of a server that does not say it took the option, with the option as a tool names it. */
const older = (word: string): string =>
  `The ${NAME.display} server at ${address} runs an older build than this command and does not know ${word}: stop it and start it again (${commandName()} stop --server ${address}, then ${commandName()} serve --background with the port and the folder it was started with).`

describe('screenshot_diagram with "only"', () => {
  it('hands the picture of a server that says it took the option', async () => {
    const answer = await call('screenshot_diagram', { only: ['Ann'] })
    expect(answer.isError).toBeFalsy()
    expect(asked).toHaveLength(1)
    expect(asked[0].only).toEqual(['Ann'])
    expect(answer.content.filter((block) => block.type === 'image')).toHaveLength(1)
  })

  it('says under the picture how many shapes the server says it shows alone, whatever the count of the names', async () => {
    const first = async (only: string[]): Promise<string> => (await call('screenshot_diagram', { only })).text.split('\n')[0]
    shows = 3
    expect(await first(['Ann'])).toBe('"plan" in the 3D view, 3 shapes alone, where they stand in the whole diagram, 1600 x 1000. To keep a picture as a file, use export_diagram.')
    shows = 1
    expect(await first(['Ann', 'n_ann'])).toBe('"plan" in the 3D view, 1 shape alone, where it stands in the whole diagram, 1600 x 1000. To keep a picture as a file, use export_diagram.')
  })

  it('refuses the picture of a server that does not say so, in one sentence that names the server and the field, and hands no picture', async () => {
    knows = false
    const answer = await call('screenshot_diagram', { only: ['Ann'] })
    expect(asked).toHaveLength(1)
    expect(answer.isError).toBe(true)
    expect(answer.text).toBe(older('"only"'))
    expect(answer.content.some((block) => block.type === 'image')).toBe(false)
  })

  it('a picture asked without it is handed on from either server', async () => {
    knows = false
    const answer = await call('screenshot_diagram', {})
    expect(answer.isError).toBeFalsy()
    expect(answer.content.filter((block) => block.type === 'image')).toHaveLength(1)
  })
})

describe('export_diagram with "only" in its options', () => {
  it('writes the picture of a server that says it took the option', async () => {
    const answer = await call('export_diagram', { format: 'png', path: 'known.png', options: { only: ['Ann'] } })
    expect(answer.isError).toBeFalsy()
    expect(asked[0].only).toEqual(['Ann'])
    expect(await readFile(path.join(place, 'known.png'), 'utf8')).toBe('a picture')
  })

  it('refuses the picture of a server that does not say so, in one sentence that names the server and the field, and writes no file', async () => {
    knows = false
    const answer = await call('export_diagram', { format: 'png', path: 'older.png', options: { only: ['Ann'] } })
    expect(asked).toHaveLength(1)
    expect(answer.isError).toBe(true)
    expect(answer.text).toBe(older('"options.only"'))
    expect(existsSync(path.join(place, 'older.png'))).toBe(false)
    expect(existsSync(path.join(place, 'exports'))).toBe(false)
  })

  it('a picture asked without it is written from either server', async () => {
    knows = false
    const answer = await call('export_diagram', { format: 'png', path: 'whole.png' })
    expect(answer.isError).toBeFalsy()
    expect(await readFile(path.join(place, 'whole.png'), 'utf8')).toBe('a picture')
  })
})
