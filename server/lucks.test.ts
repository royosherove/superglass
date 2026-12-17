import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { withLucks } from '../src/api'
import { itByTheClock } from '../src/testing/time'
import { runScenario } from '../src/testing/workedRun'
import type { LucksCounted, RunReport, RunRequest } from '../src/api'
import type { ArchDocument, RunSummary } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { loadSample } from '../src/samples'
import { systemPrompt } from './agent/context'
import { CHAT_TOOLS } from './agent/harnesses'
import { startServer } from './app'
import type { RunningServer } from './app'
import { readRunAsked } from './runs'

/**
 * Many lucks at once and the local server: `POST …/runs`
 * with "lucks". The route works the one run out in its own turn and writes a kept run as it always did; then it
 * counts, a slice of a run at a time, so that other requests are answered meanwhile, one count at a time; and
 * the answer is of the run as it was read, whatever was changed while the count was worked out.
 */

/**
 * This file's hand on the server's count. How long a count takes is the machine's pace, and a case that makes a
 * change before a count has ended must not take that pace for granted. The server reads
 * `withLucks` from `../src/api`, as this file does: the count asked after `holdNextCount()` says that it was
 * asked for and is worked out only once the case lets it begin. Every other count is the function's own.
 */
const door = vi.hoisted(() => ({ next: null as { asked: () => void; begin: Promise<void> } | null }))

vi.mock('../src/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/api')>()
  const withLucks: typeof original.withLucks = async (report, lucks, gone) => {
    const held = door.next
    door.next = null
    if (held) {
      held.asked()
      await held.begin
    }
    return original.withLucks(report, lucks, gone)
  }
  return { ...original, withLucks }
})

/** Holds the count asked next at its door: `asked` is kept once the server asks for that count, `begin` lets it be worked out. */
function holdNextCount(): { asked: Promise<void>; begin: () => void } {
  let begin = (): void => {}
  let say = (): void => {}
  const asked = new Promise<void>((resolve) => {
    say = resolve
  })
  door.next = {
    asked: say,
    begin: new Promise<void>((resolve) => {
      begin = resolve
    }),
  }
  return { asked, begin }
}

const MAIL = 'Every email, then in batches'
const TICKETS = 'A ticket becomes a merged pull request'

let root: string
let running: RunningServer

async function call(method: string, pathname: string, body?: unknown): Promise<{ status: number; body: any }> {
  const response = await fetch(running.url + pathname, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

const documentOf = async (id: string): Promise<ArchDocument> => (await call('GET', `/api/diagrams/${id}`)).body.document as ArchDocument

/** What the route answers, worked out in this process on the document as the server hands it out: the one run, then the count. */
async function here(id: string, request: RunRequest): Promise<RunReport> {
  const asked = readRunAsked(request)
  return withLucks(runScenario(await documentOf(id), asked), asked.lucks)
}

/**
 * A run's own text as an answer says it that says what other lucks give: its line "Cannot say:" no longer sends
 * the reader to try another luck. The sentence is the bottleneck's block's own.
 */
const noTry = (text: string): string => text.replace('\nCannot say: One run. Different chances change this: run it again. ', '\nCannot say: ').replace(' Few pieces of work: different chances change this a good deal.', '')

/** A kept run without what differs between two keeps of one run: its id and the moment it was kept at. */
const summed = ({ id: _id, keptAt: _keptAt, ...rest }: RunSummary): Omit<RunSummary, 'id' | 'keptAt'> => rest

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-server-lucks-'))
  const dir = path.join(root, 'ws')
  await mkdir(dir, { recursive: true })
  // The examples as they ship, saved under their ids; the reference a second and a third time, to keep runs in.
  for (const [id, sample] of [['agent-platform-2027', 'agent-platform-2027'], ['kept-plain', 'agent-platform-2027'], ['kept-counted', 'agent-platform-2027'], ['ticket-to-pull-request', 'ticket-to-pull-request']]) {
    const doc = loadSample(sample)
    if (!doc) throw new Error(`no example ${sample}`)
    await writeFile(path.join(dir, `${id}.superglass.json`), serializeDocument(doc))
  }
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('POST /api/diagrams/:id/runs with "lucks"', () => {
  it('answers the one run as before, and the count with its block before the last line', async () => {
    const plain = await call('POST', '/api/diagrams/agent-platform-2027/runs', { scenario: MAIL })
    const counted = await call('POST', '/api/diagrams/agent-platform-2027/runs', { scenario: MAIL, lucks: 40 })
    expect([plain.status, counted.status]).toEqual([200, 200])
    expect('lucks' in plain.body).toBe(false)
    const lucks = counted.body.lucks as LucksCounted
    expect([lucks.of, lucks.from, lucks.to]).toEqual([40, 1, 40])
    expect(lucks.verdict.map((row) => [row.group, row.count])).toEqual([['keepsUp', 37], ['fallsBehind', 3]])
    expect(lucks.verdict[1].lucks).toEqual([4, 15, 20])
    expect(lucks.verdict[1].at).toEqual([{ shape: 'n_inbox', name: 'Inbox', count: 3 }])
    const lines = (counted.body.text as string).trimEnd().split('\n')
    const from = lines.indexOf('Over 40 runs (1 to 40):')
    expect(lines.slice(from, from + 6)).toEqual([
      'Over 40 runs (1 to 40):',
      '- Keeps up on 37; falls behind at Inbox on 3 (runs 4, 15, 20).',
      '- Expected: Times a person was needed under 20: met on all 40.',
      '- Expected: Cost for each one done under $0.60: met on 39 (not on run 20).',
      '- Lead time 13 min to 4.9 h typical; cost $0.40 to $1.21 each.',
      '- Run 1, the one above: better than 26 of the 40, by the slow lead time (1.3 h). The worst is run 20, the typical one run 24, the best run 32.',
    ])
    expect(lines.slice(from + 6)).toEqual(['', 'Simulated in Superglass, run 1. 30 of 39 shapes run on usual numbers.'])
    // Without the block and the count it is the answer of a request with no "lucks", to the letter, but for the
    // one sentence that sent its reader to try another luck: an answer that counts forty does not say it.
    expect(plain.body.text).toContain('\nCannot say: One run. Different chances change this: run it again. ')
    expect(counted.body.text).not.toContain('Different chances change this')
    expect([...lines.slice(0, from), ...lines.slice(from + 7)].join('\n')).toBe(noTry(plain.body.text as string).trimEnd())
    const { lucks: _lucks, text: _text, ...rest } = counted.body
    const { text: _plainText, ...plainRest } = plain.body
    expect(rest).toEqual(plainRest)
    // And it is what the one function answers in a process of its own.
    const own = await here('agent-platform-2027', { scenario: MAIL, lucks: 40 })
    expect(counted.body.text).toBe(own.text)
    expect(counted.body.lucks).toEqual(JSON.parse(JSON.stringify(own.lucks)))
  })

  it('with a what-if counts the same lucks with none too; where chance plays no part it says why', async () => {
    const tried = await call('POST', '/api/diagrams/ticket-to-pull-request/runs', { scenario: TICKETS, whatIf: 'A second reviewer', lucks: 4 })
    expect(tried.status).toBe(200)
    expect(tried.body.comparison.what).toBe('noWhatIf')
    const lucks = tried.body.lucks as LucksCounted
    expect([lucks.of, lucks.from, lucks.to]).toEqual([4, 1, 4])
    expect(lucks.without?.verdict.reduce((sum, row) => sum + row.count, 0)).toBe(4)
    expect(Object.keys(lucks.without?.pair ?? {})).toEqual(['number', 'more', 'less', 'same', 'unknown'])
    expect(tried.body.text).toBe((await here('ticket-to-pull-request', { scenario: TICKETS, whatIf: 'A second reviewer', lucks: 4 })).text)

    const lead = await call('POST', '/api/diagrams/agent-platform-2027/runs', { scenario: MAIL, part: 'lead', lucks: 40 })
    expect(lead.status).toBe(200)
    expect(lead.body.lucks).toEqual({ of: 0, why: 'One piece of work goes the main way: chance plays no part.' })
    expect(lead.body.text).toContain('\n\nNo runs were counted. One piece of work goes the main way: chance plays no part.\n\nSimulated in Superglass, run 1.')
  })

  it('refuses a number of lucks that is not one, with what is allowed; an unknown field still, and its list names "lucks"', async () => {
    const refused = async (lucks: unknown): Promise<unknown> => {
      const answer = await call('POST', '/api/diagrams/agent-platform-2027/runs', { scenario: MAIL, lucks })
      expect(answer.status).toBe(400)
      return answer.body.error
    }
    expect(await refused(0)).toBe('"lucks" must be a whole number from 2 to 200, not 0.')
    expect(await refused('40')).toBe('"lucks" must be a whole number from 2 to 200, not "40".')
    expect(await refused(1)).toBe('"lucks" must be a whole number from 2 to 200, not 1.')
    expect(await refused(500)).toBe('"lucks" must be a whole number from 2 to 200, not 500.')
    expect(await refused(40.5)).toBe('"lucks" must be a whole number from 2 to 200, not 40.5.')
    const unknown = await call('POST', '/api/diagrams/agent-platform-2027/runs', { scenario: MAIL, luck: 40 })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error).toBe('Unknown field "luck". Fields here: "scenario", "seed", "asDrawn", "part", "whatIf", "compare", "keep", "trace", "plays", "at", "prove", "lucks", "import", "phase".')
    // A recorded run is read as it happened: beside "import" the field is refused by its name.
    const recorded = await call('POST', '/api/diagrams/agent-platform-2027/runs', { import: { text: '{}', name: 'a.json' }, lucks: 40 })
    expect(recorded.status).toBe(400)
    expect(recorded.body.error).toBe('A recorded run is read as it happened: "lucks" reads a simulated run. With "import" send "trace" or nothing.')
  })

  /** Ten requests for the list of scenarios, one after the other, each asked while a count of 200 runs is worked out. */
  const tenWhileCounting = async () => {
    let counting = true
    const started = Date.now()
    const count = call('POST', '/api/diagrams/agent-platform-2027/runs', { scenario: MAIL, lucks: 200 }).then((answer) => {
      counting = false
      return { answer, took: Date.now() - started }
    })
    const listed: Array<Awaited<ReturnType<typeof call>>> = []
    const waits: number[] = []
    const during: boolean[] = []
    for (let index = 0; index < 10; index += 1) {
      const asked = Date.now()
      listed.push(await call('GET', '/api/diagrams/ticket-to-pull-request/scenarios'))
      waits.push(Date.now() - asked)
      during.push(counting)
    }
    return { ...(await count), listed, waits, during }
  }

  it('answers other requests while a count of 200 runs is worked out', async () => {
    const { answer, listed, during } = await tenWhileCounting()
    for (const list of listed) {
      expect(list.status).toBe(200)
      expect(list.body.scenarios.length).toBeGreaterThan(0)
    }
    expect(answer.status).toBe(200)
    expect((answer.body.lucks as LucksCounted).of).toBe(200)
    expect(answer.body.text).toContain('Over 200 runs (1 to 200):')
    // Every one of the ten was answered before the count was: the count gave way.
    expect(during).toEqual(Array.from({ length: 10 }, () => true))
  })

  itByTheClock('answers other requests while a count of 200 runs is worked out: none of them later than half a second, and all ten in less time than the count took', async () => {
    const { took, waits } = await tenWhileCounting()
    // By the clock: real requests to a real server, and who waited for whom is what is held.
    expect(Math.max(...waits)).toBeLessThan(500)
    expect(waits.reduce((sum, wait) => sum + wait, 0)).toBeLessThan(took)
  })

  it('works two counts asked at once out one after the other, and both are right', async () => {
    const order: string[] = []
    // The long one is asked first; the short one, asked a moment later, would be answered long before it if the
    // two were worked out side by side.
    const long = call('POST', '/api/diagrams/agent-platform-2027/runs', { scenario: MAIL, lucks: 120 }).then((answer) => {
      order.push('long')
      return answer
    })
    await new Promise((resolve) => setTimeout(resolve, 30))
    const short = call('POST', '/api/diagrams/ticket-to-pull-request/runs', { scenario: TICKETS, lucks: 2 }).then((answer) => {
      order.push('short')
      return answer
    })
    const [a, b] = await Promise.all([long, short])
    expect(order).toEqual(['long', 'short'])
    expect([a.status, b.status]).toEqual([200, 200])
    const ownA = await here('agent-platform-2027', { scenario: MAIL, lucks: 120 })
    const ownB = await here('ticket-to-pull-request', { scenario: TICKETS, lucks: 2 })
    expect(a.body.lucks).toEqual(JSON.parse(JSON.stringify(ownA.lucks)))
    expect(a.body.text).toBe(ownA.text)
    expect(b.body.lucks).toEqual(JSON.parse(JSON.stringify(ownB.lucks)))
    expect(b.body.text).toBe(ownB.text)
  })

  /**
   * A small count asked right after three long counts whose askers have gone: what the small count takes alone,
   * what the three were answered, and the small count's answer with how long it waited.
   */
  const smallCountAfterThreeGone = async () => {
    // A small count, and what it takes with nothing before it, on this machine, now.
    const smallCount = (): Promise<{ status: number; body: any }> => call('POST', '/api/diagrams/ticket-to-pull-request/runs', { scenario: TICKETS, lucks: 2 })
    const idle = Date.now()
    const first = await smallCount()
    const alone = Date.now() - idle
    // A count that takes some hundred times that: 200 runs with a what-if, and so the same 200 with none too
    // (four hundred runs where the small count works out two). It is never worked out whole here. Three times
    // over, and each asker goes away a moment after asking: the first is being worked out by then, or is about
    // to be, and the other two wait their turn.
    const gone = new AbortController()
    const left = [1, 2, 3].map(() =>
      fetch(`${running.url}/api/diagrams/ticket-to-pull-request/runs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scenario: TICKETS, whatIf: 'Twice the tickets', lucks: 200 }), signal: gone.signal }).then(() => 'answered', () => 'gone'),
    )
    await new Promise((resolve) => setTimeout(resolve, 150))
    gone.abort()
    const went = await Promise.all(left)
    const asked = Date.now()
    const small = await smallCount()
    return { first, alone, went, small, waited: Date.now() - asked }
  }

  it('calls a count off when its asker has gone: the count asked next is answered, and right', async () => {
    const { first, went, small } = await smallCountAfterThreeGone()
    expect(first.status).toBe(200)
    expect(went).toEqual(['gone', 'gone', 'gone'])
    expect(small.status).toBe(200)
    const own = await here('ticket-to-pull-request', { scenario: TICKETS, lucks: 2 })
    expect(small.body.lucks).toEqual(JSON.parse(JSON.stringify(own.lucks)))
    expect(small.body.text).toBe(own.text)
    // And a whole count asked after it is whole.
    const again = await call('POST', '/api/diagrams/agent-platform-2027/runs', { scenario: MAIL, lucks: 40 })
    expect((again.body.lucks as LucksCounted).verdict.map((row) => [row.group, row.count])).toEqual([['keepsUp', 37], ['fallsBehind', 3]])
  })

  itByTheClock('calls a count off when its asker has gone: the count asked next does not wait behind it', async () => {
    const { alone, waited } = await smallCountAfterThreeGone()
    // Within thirty times what the small count takes alone. Called off, the three leave it the one run each of
    // them is answered with before its count: 2 to 5 times the small count's own time, as measured. Not called
    // off, the three are worked out whole before it: some hundreds of times its own time. So the bound stands six
    // times or more from either, whatever else this machine is doing (no time here is held against a clock, only
    // against the other).
    expect(waited).toBeLessThan(30 * Math.max(alone, 50))
  })

  it('writes a kept run before it counts, as a plain keep does; a change made meanwhile moves neither it nor the answer', async () => {
    // A plain keep on a twin of the diagram: what the answer and the document hold.
    const plainBefore = (await call('GET', '/api/diagrams/kept-plain')).body.revision as number
    const plain = await call('POST', '/api/diagrams/kept-plain/runs', { scenario: MAIL, keep: 'baseline' })
    expect(plain.status).toBe(200)
    expect(plain.body.revision).toBe(plainBefore + 1)
    const plainKept = (await documentOf('kept-plain')).factory?.kept ?? []

    // The same with a count, on a document as it was when the run was asked.
    const before = (await call('GET', '/api/diagrams/kept-counted')).body.revision as number
    const expected = await here('kept-counted', { scenario: MAIL, lucks: 200 })
    // The count is held at its door by this case's hand: at any pace of the machine it has not ended when the
    // document is read and the change is made, and every run of it is worked out after the change.
    const held = holdNextCount()
    onTestFinished(held.begin)
    let counting = true
    const counted = call('POST', '/api/diagrams/kept-counted/runs', { scenario: MAIL, keep: 'baseline', lucks: 200 }).then((answer) => {
      counting = false
      return answer
    })
    await Promise.race([held.asked, counted])
    expect(counting).toBe(true)
    // The server has asked for the count and not one run of it is worked out: the kept run is in the document already.
    const seen = await documentOf('kept-counted')
    expect((seen.factory?.kept ?? []).map(summed)).toEqual(plainKept.map(summed))
    // An operation changes the diagram, and is answered before the count is.
    const changed = await call('POST', '/api/diagrams/kept-counted/ops', { ops: [{ op: 'updateShape', shape: 'Reviewer', factory: { workers: 9 } }, { op: 'removeScenario', scenario: MAIL }] })
    expect(changed.status).toBe(200)
    expect(changed.body.revision).toBe(before + 2)
    expect(counting).toBe(true)
    held.begin()

    const answer = await counted
    expect(answer.status).toBe(200)
    // The revision the keep gave, not the one the change made since; the kept run as a plain keep answers it.
    expect(answer.body.revision).toBe(before + 1)
    expect(summed(answer.body.kept as RunSummary)).toEqual(summed(plain.body.kept as RunSummary))
    // The count is of the run as it was asked: nine reviewers and no scenario came too late for it.
    expect(answer.body.lucks).toEqual(JSON.parse(JSON.stringify(expected.lucks)))
    expect((answer.body.text as string).replace(/\nKept as [^\n]*\n$/, '')).toBe(expected.text)
    expect(answer.body.text).toMatch(/\nSimulated in Superglass, run 1\.[^\n]*\n\nKept as "baseline": [^\n]*\n$/)
    // In the document: the kept run a plain keep writes, nothing of a count, and the change that was made.
    const after = await documentOf('kept-counted')
    expect((after.factory?.kept ?? []).map(summed)).toEqual(plainKept.map(summed))
    expect(JSON.stringify(after.factory?.kept)).not.toContain('lucks')
    expect((after.factory?.scenarios ?? []).some((scenario) => scenario.name === MAIL)).toBe(false)
  })
})

/**
 * The chat's agent and the field: its standing instructions say in one sentence that a
 * run can be asked over many lucks. Held end to end, as the chat panel does it: a server of its own, a workspace
 * whose `agent.json` names the stand-in agent (agent/fake-harness.mjs) in place of a language model, one turn
 * over HTTP, and what that agent was started with.
 */
describe('the chat\'s agent is told of "lucks"', () => {
  const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'agent', 'fake-harness.mjs')
  const SENTENCE = 'With "lucks": 40 the answer says on how many of forty runs the verdict and each expectation hold: ask for it before you call a factory safe on one run.'
  let chat: RunningServer

  beforeAll(async () => {
    const dir = path.join(root, 'chat')
    await mkdir(dir, { recursive: true })
    const fake = { id: 'fake', name: 'Fake agent', program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], resumeArgs: [FAKE, '--resume', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }
    await writeFile(path.join(dir, 'agent.json'), JSON.stringify({ default: 'fake', limits: { turnSeconds: 20, maxRunning: 1, messageChars: 2000, outputBytes: 200_000 }, harnesses: [fake] }))
    chat = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app') })
    await chat.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
  })

  afterAll(async () => {
    await chat.close()
  })

  /** One turn of the chat with the stand-in agent, and everything that agent said in it. */
  async function said(message: string): Promise<string> {
    const stop = new AbortController()
    const stream = await fetch(`${chat.url}/api/agent/chats/lucks/events`, { signal: stop.signal })
    const reader = (stream.body as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    const next = async (): Promise<{ event: string; data: any }> => {
      for (;;) {
        const end = buffer.indexOf('\n\n')
        if (end >= 0) {
          const block = buffer.slice(0, end)
          buffer = buffer.slice(end + 2)
          const event = /^event: (.*)$/m.exec(block)?.[1]
          const data = /^data: (.*)$/m.exec(block)?.[1]
          if (event !== undefined && data !== undefined) return { event, data: JSON.parse(data) }
          continue
        }
        const { done, value } = await reader.read()
        if (done) throw new Error('The event stream ended before the turn did.')
        buffer += decoder.decode(value, { stream: true })
      }
    }
    expect((await next()).event).toBe('hello')
    const started = await fetch(`${chat.url}/api/agent/chats/lucks/turns`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ diagram: 'flow', harness: 'fake', message }) })
    expect(started.status).toBe(202)
    let text = ''
    for (;;) {
      const sent = await next()
      if (sent.event === 'text') text += sent.data.delta
      if (sent.event === 'done') break
    }
    stop.abort()
    return text
  }

  it('the standing instructions the agent is started with say it once, under the point on running a design before vouching for it', async () => {
    const echoed = await said('fake:echo does this factory keep up?')
    // The stand-in answered, and no other agent: it says what it was started with, then what it was asked.
    expect(echoed.startsWith('ARGS [')).toBe(true)
    expect(echoed).toContain('does this factory keep up?')
    const args = JSON.parse(/^ARGS (.*)$/m.exec(echoed)?.[1] ?? '[]') as string[]
    const standing = args[args.indexOf('--system') + 1]
    expect(standing).toBe(systemPrompt())
    const lines = standing.split('\n')
    const at = lines.findIndex((line) => line.startsWith('- Before saying a design works, run it and read what comes back (run_scenario): '))
    expect(at).toBeGreaterThan(0)
    expect(lines[at + 1]).toBe(`- ${SENTENCE}`)
    // Said once; and what stood under that point stands under the new line.
    expect(lines.filter((line) => /lucks/i.test(line))).toEqual([`- ${SENTENCE}`])
    expect(lines[at + 2]).toBe('- When you report a result, say that it is simulated: a run is worked out from the numbers on the shapes, it is not a measurement of a real factory.')
    // What it names is there to ask for: the chat's agent has the tool, and a run request takes the field with that number.
    expect(CHAT_TOOLS).toContain('run_scenario')
    expect(readRunAsked({ lucks: 40 }).lucks).toBe(40)
  })
})
