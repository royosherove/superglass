import { mkdirSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RunningServer } from '../../server'
import { ArchClient } from '../client'
import { EXIT } from '../errors'
import { ableAgent } from './agent'
import { EXAMPLES } from './examples'
import type { BenchResult } from './result'
import { ABSENT, agentAtWork, bench, benchServer, STAND_IN } from './testing'

/**
 * `superglass agent bench` on a server whose every agent is the stand-in (fake-harness.mjs: it plays the script its
 * message names and asks no model). This proves the bench, not an agent: what a real one takes is for a person to measure.
 */

let server: RunningServer
let root: string
let client: ArchClient

/** Two asks of the stand-in's own scripts: "add" reads the outline and adds one shape, "hello" says a line and does nothing. */
const ASKS = 'asks.json'

beforeAll(async () => {
  ;({ server, root } = await benchServer())
  client = new ArchClient(server.url)
  await writeFile(path.join(root, ASKS), JSON.stringify([{ message: 'fake:add', example: 'review-bottleneck' }, { message: 'fake:hello' }]))
})

afterAll(async () => {
  await server.close()
})

const chats = async (): Promise<unknown> => (await client.request('GET', '/api/agent/chats')).body
const benchDiagrams = async (): Promise<string[]> => (await client.list()).map((diagram) => diagram.name).filter((name) => name.startsWith('Bench: '))
const nothingLeft = async (): Promise<void> => {
  expect(await benchDiagrams()).toEqual([])
  expect(await chats()).toMatchObject({ chats: [] })
}
const json = (out: string): BenchResult & { before?: BenchResult } => JSON.parse(out) as BenchResult & { before?: BenchResult }

describe('whom it asks', () => {
  it('asks nobody without --agent: it names the agents there are', async () => {
    const ran = await bench(server, root, ['--asks', ASKS, '--yes'])
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.err).toContain(`Say which agent to ask: --agent <id>. This server has: ${STAND_IN.id} (${STAND_IN.name}), claude (Stand-in for claude)`)
    await nothingLeft()
  })

  it('refuses an agent the server does not have, and one whose program is not there', async () => {
    const unknown = await bench(server, root, ['--agent', 'nobody', '--yes'])
    expect(unknown.code).toBe(EXIT.usage)
    expect(unknown.err).toContain('This server has no agent called "nobody". It has: fake (Stand-in agent)')
    const absent = await bench(server, root, ['--agent', ABSENT.id, '--yes'])
    expect(absent.code).toBe(EXIT.unavailable)
    expect(absent.err).toContain(`${ABSENT.name} cannot answer on the server's machine`)
    await nothingLeft()
  })

  it('stops on a mistake in the server\'s file of agents, whoever was named', () => {
    const look = { agents: [{ ...STAND_IN, installed: true }], configError: 'agent.json: "harnesses" must be a list.', seconds: 0 }
    expect(() => ableAgent(look, STAND_IN.id)).toThrow('The server\'s list of agents has a mistake, so nobody is asked: agent.json: "harnesses" must be a list.')
    expect(ableAgent({ ...look, configError: undefined }, STAND_IN.id)).toMatchObject(STAND_IN)
  })

  it.each(['n', '', 'yes please'])('says how many questions of whom, on copies of what, and asks nothing after "%s"', async (typed) => {
    const ran = await bench(server, root, ['--agent', STAND_IN.id, '--asks', ASKS, '--times', '3'], typed)
    expect(ran.err).toContain(`This asks ${STAND_IN.name} 6 questions on copies of "${EXAMPLES['review-bottleneck']().name}", an empty diagram. Go on?`)
    expect(ran).toMatchObject({ code: EXIT.ok, out: 'Nothing was asked.' })
    await nothingLeft()
  })

  it('refuses a wrong command line before anything is asked', async () => {
    for (const args of [['--care', 'careful'], ['--times', '0'], ['--asks', 'no-such-table'], ['--compare', 'no-such-file.json'], ['--out', 'no-such-folder/a.json']]) {
      const ran = await bench(server, root, ['--agent', STAND_IN.id, '--yes', ...args])
      expect(ran.code, args.join(' ')).toBe(EXIT.usage)
    }
    await nothingLeft()
  })
})

describe('a run', () => {
  let result: BenchResult

  beforeAll(async () => {
    const ran = await bench(server, root, ['--agent', STAND_IN.id, '--asks', ASKS, '--out', 'a.json', '--json'], 'y\n')
    expect(ran.code).toBe(EXIT.ok)
    result = json(ran.out)
  })

  it('goes on after "y", and says which ask it is at on standard error', async () => {
    expect(result.rows.map((row) => row.ask)).toEqual(['fake:add', 'fake:hello'])
    expect(result).toMatchObject({ bench: 1, server: server.url, agent: STAND_IN, asked: {}, times: 1, page: false })
  })

  it('gives the seconds by its own clock, the first act, the calls and the words of each turn', () => {
    const [add, hello] = result.rows.map((row) => row.runs[0])
    expect(add).toMatchObject({ calls: 2, answer: 'Added a queue called Fake queue.', words: 6, model: null, effort: null })
    expect(add.firstAct).toBeGreaterThan(0)
    expect(add.seconds).toBeGreaterThanOrEqual(add.firstAct ?? Infinity)
    // The turn's own time leaves out the way to the server and back.
    expect(add.seconds).toBeGreaterThanOrEqual(add.turnSeconds ?? Infinity)
    expect(hello).toMatchObject({ calls: 0, firstAct: null })
    expect(hello.words).toBe(hello.answer.split(/\s+/).length)
  })

  it('reads the document itself: an ask of a file has no proof, what its turn added is its own, and the check counts what it left', () => {
    const [add, hello] = result.rows.map((row) => row.runs[0])
    expect(add).toMatchObject({ done: null, differ: 0 })
    expect(Number.isInteger(add.clean)).toBe(true)
    expect(hello).toMatchObject({ done: null, differ: 0, clean: 0 })
  })

  it('looks at the agent afresh before every ask', () => {
    expect(result.looks).toHaveLength(2)
    for (const seconds of result.looks) expect(seconds).toBeGreaterThan(0)
  })

  it('keeps the figures in the file --out names and deletes the copies and the chats it made', async () => {
    expect(JSON.parse(await readFile(path.join(root, 'a.json'), 'utf8'))).toEqual(result)
    await nothingLeft()
  })

  it('prints a row for each ask, the sums and the look, and says that no page was open', async () => {
    const ran = await bench(server, root, ['--agent', STAND_IN.id, '--asks', ASKS, '--yes'])
    const lines = ran.out.split('\n')
    expect(lines[0]).toBe(`${STAND_IN.name} on ${server.url}: 2 asks; no page was open, so nothing was selected and nothing was shown.`)
    expect(lines[1]).toBe('Model: as set up; effort: as set up.')
    expect(lines[3]).toMatch(/^Ask +Seconds +First act +Calls +Words +Done +Nothing else +Clean$/)
    expect(lines[4]).toMatch(/^fake:add +\d+\.\d +\d+\.\d +2 +6 +- +yes +-?\d+$/)
    expect(lines[5]).toMatch(/^fake:hello +\d+\.\d +- +0 +\d+ +- +yes +0$/)
    expect(lines[6]).toMatch(/^All +\d+\.\d +\d+\.\d +2 +\d+ +- +yes +-?\d+$/)
    expect(lines.at(-1)).toMatch(new RegExp(`^the look at ${STAND_IN.name}: \\d+\\.\\d\\d s$`))
    expect(ran.err).toBe('1 of 2: fake:add\n2 of 2: fake:hello')
  })

  it('--times asks each thing that often: a row is the middle value with the least and the most', async () => {
    const ran = await bench(server, root, ['--agent', STAND_IN.id, '--asks', ASKS, '--times', '3', '--yes', '--json'])
    const rows = json(ran.out).rows
    expect(rows.map((row) => row.runs.length)).toEqual([3, 3])
    expect(json(ran.out).looks).toHaveLength(6)
    await nothingLeft()
  })

  it('--keep leaves the copies, named "Bench: …", and says so', async () => {
    const ran = await bench(server, root, ['--agent', STAND_IN.id, '--asks', ASKS, '--yes', '--keep'])
    expect(ran.out).toContain('Left on the server: 2 diagrams named "Bench: …" and their chats.')
    expect(await benchDiagrams()).toEqual(['Bench: fake:add', 'Bench: fake:hello'])
    for (const diagram of await client.list()) await client.remove(diagram.id)
    await client.request('DELETE', '/api/agent/chats')
  })

  it('--compare prints the kept run and this one in two columns, and says whether agent, model and effort are the same', async () => {
    const same = await bench(server, root, ['--agent', STAND_IN.id, '--asks', ASKS, '--yes', '--compare', 'a.json'])
    const lines = same.out.split('\n')
    expect(lines.slice(1, 3)).toEqual(['Model: as set up; effort: as set up.', `Before: ${STAND_IN.name} on ${server.url} at ${result.at} (${path.join(root, 'a.json')}). Both runs had the same agent, model and effort, and the same asks.`])
    expect(lines[4]).toMatch(/^ +Seconds +First act +Calls +Words +Done +Nothing else +Clean$/)
    expect(lines[5]).toMatch(/^Ask +(was +now *){7}$/)
    expect(lines[6]).toMatch(/^fake:add +\d+\.\d +\d+\.\d +\d+\.\d +\d+\.\d +2 +2 +6 +6 +- +- +yes +yes +-?\d+ +-?\d+$/)
    expect(lines.at(-1)).toMatch(/^the look at Stand-in agent: \d+\.\d\d s \(before, at Stand-in agent: \d+\.\d\d s\)$/)

    const other = await bench(server, root, ['--agent', 'claude', '--asks', ASKS, '--yes', '--compare', 'a.json', '--json'])
    expect(json(other.out).before).toEqual(result)
    const said = await bench(server, root, ['--agent', 'claude', '--asks', ASKS, '--yes', '--compare', 'a.json'])
    expect(said.out).toContain('The two runs differ in the agent (Stand-in agent before, Stand-in for claude after): a before and after is one with the same agent, model, effort and asks.')
  })

  it('sends the model, the effort and the care only where they are given, and a turn the server refuses is said in its row while the bench goes on', async () => {
    const careful = await bench(server, root, ['--agent', STAND_IN.id, '--asks', ASKS, '--yes', '--json', '--care', 'thorough'])
    expect(json(careful.out)).toMatchObject({ asked: { care: 'thorough' } })
    expect(careful.code).toBe(EXIT.ok)

    const refused = await bench(server, root, ['--agent', STAND_IN.id, '--asks', ASKS, '--yes', '--model', 'no-such-model'])
    expect(refused.code).toBe(EXIT.failed)
    const why = 'failed: Stand-in agent offers no choice of model'
    expect(refused.out).toContain(`fake:add    1 of 1 turn ${why}`)
    expect(refused.out).toContain(`fake:hello  1 of 1 turn ${why}`)
    expect(refused.out).toMatch(/^All +- +- +- +- +- +- +-$/m)
    await nothingLeft()
  })

  it('prints the figures even when the file --out names cannot be written after all, and says so', async () => {
    // The file can be written when the bench starts; a folder stands in its place when the run has ended.
    const ran = await bench(server, root, ['--agent', STAND_IN.id, '--asks', ASKS, '--yes', '--out', 'late.json'], '', (line) => {
      if (line.startsWith('1 of 2')) mkdirSync(path.join(root, 'late.json'))
    })
    expect(ran.out).toMatch(/^fake:add +\d+\.\d /m)
    expect(ran.out).toContain(`NOT kept in ${path.join(root, 'late.json')}: EISDIR`)
    expect(ran.code).toBe(EXIT.failed)
    await nothingLeft()
  })

  it('interrupted in the middle of a turn, stops that turn, takes away what it made and prints the rows it has', async () => {
    await writeFile(path.join(root, 'hang.json'), JSON.stringify([{ message: 'fake:hello' }, { message: 'fake:hang' }]))
    const listeners = process.listenerCount('SIGINT')
    const ran = await bench(server, root, ['--agent', STAND_IN.id, '--asks', 'hang.json', '--yes', '--out', 'cut.json'], '', (line) => {
      if (line.startsWith('2 of 2')) void agentAtWork(server).then(() => process.emit('SIGINT', 'SIGINT'))
    })
    expect(ran.err).toContain('Interrupted: stopping the turn in hand and taking away what the bench made. Interrupt once more to end at once and leave it on the server.')
    expect(ran.out).toMatch(/^fake:hello +\d+\.\d /m)
    expect(ran.out).toMatch(/^fake:hang +1 of 1 turn failed: /m)
    expect(ran.out).toContain('\nInterrupted at ask 2 of 2.\n')
    expect(ran.out).toContain(`NOT kept in ${path.join(root, 'cut.json')}: the run was interrupted.`)
    expect(ran.code).toBe(EXIT.failed)
    expect(process.listenerCount('SIGINT')).toBe(listeners)
    await nothingLeft()
  })
})

describe('where the server stops answering in the middle of a run', () => {
  let other: Awaited<ReturnType<typeof benchServer>>
  let ran: Awaited<ReturnType<typeof bench>>

  beforeAll(async () => {
    other = await benchServer()
    await writeFile(path.join(other.root, 'hang.json'), JSON.stringify([{ message: 'fake:hang' }]))
    const running = bench(other.server, other.root, ['--agent', STAND_IN.id, '--asks', 'hang.json', '--yes'])
    await agentAtWork(other.server)
    // It goes as a server that is killed does: every connection breaks at once and no new one is taken. One that is
    // closed in good order answers a moment longer, and whether the bench got its copies away in that moment would
    // be the machine's luck.
    other.server.server.close()
    other.server.server.closeAllConnections()
    ran = await running
  })

  afterAll(async () => {
    // The stand-in's program and the server's own folders go with it.
    await other.server.close()
  })

  it('says what may be left on it', () => {
    expect(ran.err).toContain(`${other.server.url} no longer answers, so what the bench made may be left on it: 1 diagram named "Bench: …" and its chat.`)
  })

  it('says in the client\'s words that no server answers there, and ends as it does for a server that cannot be reached', () => {
    expect(ran.err).toContain(`No Superglass server is answering at ${other.server.url}`)
    expect(ran.code).toBe(EXIT.unavailable)
  })
})
