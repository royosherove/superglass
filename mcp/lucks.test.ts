import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ArchClient, ServerUnreachable } from '../cli/client'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { serializeDocument } from '../src/model/validate'
import { loadSample } from '../src/samples'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * Many lucks at once through the MCP server: `run_scenario`
 * with "lucks". The tool hands the field to the server's route with the others, the server counts, and the
 * answer's text carries the count's block before its last line. Held through the SDK's own client.
 */

const MAIL = 'Every email, then in batches'
const TICKETS = 'A ticket becomes a merged pull request'

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

/** Every request the server gets while a test runs: its method, its address and its body. */
const asked: Array<{ method: string; url: string; body: string }> = []

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-lucks-'))
  await mkdir(dir, { recursive: true })
  // The examples as they ship, saved under their ids.
  for (const id of ['agent-platform-2027', 'ticket-to-pull-request']) {
    const doc = loadSample(id)
    if (!doc) throw new Error(`no example ${id}`)
    await writeFile(path.join(dir, `${id}.superglass.json`), serializeDocument(doc))
  }
  // A server of the test's own, so that what the MCP server asks of it can be held.
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app') })
  running.server.on('request', (request) => {
    const entry = { method: request.method ?? '', url: request.url ?? '', body: '' }
    asked.push(entry)
    request.on('data', (chunk: Buffer) => {
      entry.body += chunk.toString('utf8')
    })
  })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('run_scenario with "lucks"', () => {
  it('reaches the route with the field, and answers the block before the last line of the run\'s text', async () => {
    const plain = await call('run_scenario', { id: 'agent-platform-2027', scenario: MAIL })
    asked.length = 0
    const counted = await call('run_scenario', { id: 'agent-platform-2027', scenario: MAIL, lucks: 40 })
    expect(counted.isError).toBeFalsy()
    // The server was asked for one run, with the number of lucks in its request.
    const runs = asked.filter((request) => request.method === 'POST' && request.url === '/api/diagrams/agent-platform-2027/runs')
    expect(runs).toHaveLength(1)
    expect(JSON.parse(runs[0].body)).toEqual({ scenario: MAIL, lucks: 40 })
    const lines = counted.text.split('\n')
    const from = lines.indexOf('Over 40 runs (1 to 40):')
    expect(lines.slice(from)).toEqual([
      'Over 40 runs (1 to 40):',
      '- Keeps up on 37; falls behind at Inbox on 3 (runs 4, 15, 20).',
      '- Expected: Times a person was needed under 20: met on all 40.',
      '- Expected: Cost for each one done under $0.60: met on 39 (not on run 20).',
      '- Lead time 13 min to 4.9 h typical; cost $0.40 to $1.21 each.',
      '- Run 1, the one above: better than 26 of the 40, by the slow lead time (1.3 h). The worst is run 20, the typical one run 24, the best run 32.',
      '',
      'Simulated in Superglass, run 1. 30 of 39 shapes run on usual numbers.',
      '(id "agent-platform-2027")',
    ])
    // Without the block it is the answer of a call with no "lucks", to the letter, but for the one sentence that
    // sent its reader to try another luck: an answer that counts forty does not say it.
    expect(plain.text).toContain('\nCannot say: One run. Different chances change this: run it again. ')
    expect(counted.text).not.toContain('Different chances change this')
    expect([...lines.slice(0, from), ...lines.slice(from + 7)].join('\n')).toBe(plain.text.replace('\nCannot say: One run. Different chances change this: run it again. ', '\nCannot say: ').replace(' Few pieces of work: different chances change this a good deal.', ''))
    expect(plain.text).not.toContain('lucks')
  })

  it('with "seed" the run is that luck\'s and the count the same forty\'s; a lead says that nothing was counted', async () => {
    const four = await call('run_scenario', { id: 'agent-platform-2027', scenario: MAIL, seed: 4, lucks: 40 })
    expect(four.isError).toBeFalsy()
    expect(four.text).toContain('- Keeps up on 37; falls behind at Inbox on 3 (runs 4, 15, 20).')
    expect(four.text).toContain('- Run 4, the one above: better than 2 of the 40, by how much gets done (10 of 30 done).')
    expect(four.text).toMatch(/\nSimulated in Superglass, run 4\.[^\n]*\n\(id "agent-platform-2027"\)$/)
    const lead = await call('run_scenario', { id: 'agent-platform-2027', scenario: MAIL, part: 'lead', lucks: 40 })
    expect(lead.isError).toBeFalsy()
    expect(lead.text).toContain('\n\nNo runs were counted. One piece of work goes the main way: chance plays no part.\n\nSimulated in Superglass, run 1.')
  })

  it('the schema says a whole number from 2 to 200, and the description when to ask for it', async () => {
    const { tools } = await client.listTools()
    const tool = tools.find((one) => one.name === 'run_scenario')
    if (!tool) throw new Error('no tool run_scenario')
    const lucks = (tool.inputSchema.properties as Record<string, any>).lucks
    expect([lucks.type, lucks.minimum, lucks.maximum]).toEqual(['integer', 2, 200])
    expect(lucks.description).toContain('the scenario\'s own run and the ones after it, whatever "seed" says')
    // How long it may take, and that a second count waits for the first: so an agent asks for one at a time.
    expect(lucks.description).toContain('Counts are worked out one after the other: ask for one at a time. Forty runs of a large load take some seconds; 200 with a what-if can take half a minute.')
    expect(tool.inputSchema.required ?? []).not.toContain('lucks')
    expect(tool.description).toContain('With "lucks": 40 the answer says on how many of forty runs the verdict and each expectation hold, before its last line and with the runs by number: ask for it before you call a factory safe on one run.')
    // A number that is not allowed is refused before the server is asked, and names the field.
    for (const wrong of [500, 1, 2.5, '40']) {
      asked.length = 0
      const refused = await call('run_scenario', { id: 'agent-platform-2027', scenario: MAIL, lucks: wrong }).catch((error: unknown) => ({ isError: true, text: String((error as Error)?.message ?? error) }))
      expect(refused.isError).toBe(true)
      expect(refused.text).toContain('lucks')
      expect(asked.filter((request) => request.method === 'POST')).toEqual([])
    }
    // A recorded run is read as it happened: beside "import" the field is refused by its name.
    const recorded = await call('run_scenario', { id: 'agent-platform-2027', import: { text: '{}', name: 'a.json' }, lucks: 40 })
    expect(recorded.isError).toBe(true)
    expect(recorded.text).toContain('A recorded run is read as it happened: "lucks" reads a simulated run. With "import" send "trace" or nothing.')
  })

  /**
   * A client that gives up: the tool hands the signal of its call to its request to the
   * app's server, so that request is closed with the call, and the server, which calls a count off when its
   * asker's connection has closed (server/lucks.test.ts), does not work out to its end a count nobody reads.
   */
  it('a client that gives up ends the count it asked for: its request to the server is closed, and the next count is answered', async () => {
    // 200 runs with a what-if, and so the same 200 with none too: four hundred runs, many seconds of work.
    const long = { id: 'ticket-to-pull-request', scenario: TICKETS, whatIf: 'Twice the tickets', lucks: 200 }
    asked.length = 0
    // The connection of the request the server gets for it, and whether it has closed.
    let closed = false
    const hungUp = new Promise<void>((resolve) => {
      running.server.once('request', (request) => {
        request.socket.once('close', () => {
          closed = true
          resolve()
        })
      })
    })
    // The client gives up after a moment: the SDK then tells the MCP server that the call is cancelled.
    const gaveUp = await client.callTool({ name: 'run_scenario', arguments: long }, undefined, { timeout: 400 }).then(() => 'answered', (error: unknown) => String((error as Error)?.message ?? error))
    expect(gaveUp).toContain('Request timed out')
    // The request it made is closed with it, long before the count could have been worked out: five seconds are
    // allowed for the one event, where four hundred runs take many times that.
    await Promise.race([hungUp, new Promise((resolve) => setTimeout(resolve, 5000))])
    expect(closed).toBe(true)
    const runs = asked.filter((request) => request.method === 'POST')
    expect(runs.map((request) => request.url)).toEqual(['/api/diagrams/ticket-to-pull-request/runs'])
    expect(JSON.parse(runs[0].body)).toEqual({ scenario: TICKETS, whatIf: 'Twice the tickets', lucks: 200 })
    // So the count asked next is answered, and is whole: it did not wait for four hundred runs nobody reads.
    const next = await call('run_scenario', { id: 'agent-platform-2027', scenario: MAIL, lucks: 2 })
    expect(next.isError).toBeFalsy()
    expect(next.text).toContain('\nOver 2 runs (1 to 2):\n')
    // And the request was not made a second time behind the client's back.
    expect(asked.filter((request) => request.method === 'POST' && request.url === '/api/diagrams/ticket-to-pull-request/runs')).toHaveLength(1)

    // The same one step down, the client of the app's server that the MCP server asks through: a request that
    // is called off ends as called off, never as "no server is answering" (which would send the MCP server to
    // look for another server and ask again).
    const gone = new AbortController()
    const direct = new ArchClient(running.url, 'test').run('ticket-to-pull-request', { scenario: TICKETS, whatIf: 'Twice the tickets', lucks: 200 }, gone.signal).then(() => null, (error: unknown) => error as Error)
    setTimeout(() => gone.abort(), 200)
    const error = await direct
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ServerUnreachable)
    expect(error?.name).toBe('AbortError')
    // A signal that never fires changes nothing of an answer.
    const quiet = await new ArchClient(running.url, 'test').run('agent-platform-2027', { scenario: MAIL, lucks: 2 }, new AbortController().signal)
    expect(quiet.text).toBe((await new ArchClient(running.url, 'test').run('agent-platform-2027', { scenario: MAIL, lucks: 2 })).text)
  })
})
