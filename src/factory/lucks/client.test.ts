import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lineWithReviewer } from '../engine/testcases'
import { factory, HOUR, scenario } from '../engine/testkit'
import type { FromWorker, ToWorker } from './lucks.worker'
import { summaryOf } from './one'
import type { LuckSummary, RunAsk, RunKey } from './types'

/**
 * The page's end of the worker, with a worker of the test's own in the worker's place (Node has none): when
 * the one worker is made, what is thrown away, what a drop does when it is obeyed and when it is not, and the
 * page's own thread taking over where a worker cannot be made or fails before its first answer. Every test
 * loads the module anew: it keeps the worker, the asks and the counts for the whole page.
 */

type Client = typeof import('./client')

/** It keeps what it is sent, and answers only what a test makes it answer. */
class FakeWorker {
  static made: FakeWorker[] = []
  /** True: no worker can be made here. */
  static refuse = false
  sent: ToWorker[] = []
  ended = false
  private listeners: Record<string, Array<(event: { data?: FromWorker }) => void>> = { message: [], error: [] }

  constructor() {
    if (FakeWorker.refuse) throw new Error('no worker can be made here')
    FakeWorker.made.push(this)
  }

  addEventListener(type: string, listener: (event: { data?: FromWorker }) => void): void {
    this.listeners[type]?.push(listener)
  }

  postMessage(message: ToWorker): void {
    this.sent.push(message)
  }

  terminate(): void {
    this.ended = true
  }

  answer(message: FromWorker): void {
    for (const listener of this.listeners.message) listener({ data: message })
  }

  fail(): void {
    for (const listener of this.listeners.error) listener({})
  }
}

const spec = lineWithReviewer()
const graph = factory(spec.shapes, spec.connectors, spec.inner)
const told = scenario({ name: 'A working day', load: 'stream', clock: { lasts: 8 * HOUR } })
const asks = (...seeds: number[]): RunAsk[] => seeds.map((seed) => ({ key: seed, options: { seed } }))
const run = (n: number, key: RunKey): FromWorker => ({ type: 'run', n, key, summary: null })

let client: Client

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  FakeWorker.made = []
  FakeWorker.refuse = false
  vi.stubGlobal('Worker', FakeWorker)
  client = await import('./client')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the one worker beside the stage', () => {
  it('is made at the first ask and not before, serves the asks after it, and is let go when nothing is worked out', async () => {
    expect(client.canAsk()).toBe(true)
    expect(FakeWorker.made).toHaveLength(0)
    const got: RunKey[] = []
    const first = client.ask(graph, told, asks(1, 2), (key) => got.push(key))
    expect(FakeWorker.made).toHaveLength(1)
    const worker = FakeWorker.made[0]
    expect(worker.sent).toHaveLength(1)
    expect(worker.sent[0]).toMatchObject({ type: 'ask', n: first.n, asks: asks(1, 2) })
    worker.answer(run(first.n, 1))
    worker.answer(run(first.n, 2))
    worker.answer({ type: 'done', n: first.n })
    expect(await first.done).toBe(true)
    expect(got).toEqual([1, 2])
    // While something is worked out the worker stays; then it is let go, and the next ask makes another.
    const second = client.ask(graph, told, asks(3), () => {})
    expect(second.n).toBe(first.n + 1)
    expect(FakeWorker.made).toHaveLength(1)
    client.letWorkerGo()
    expect(worker.ended).toBe(false)
    worker.answer(run(second.n, 3))
    worker.answer({ type: 'done', n: second.n })
    expect(await second.done).toBe(true)
    client.letWorkerGo()
    expect(worker.ended).toBe(true)
    client.ask(graph, told, asks(4), () => {})
    expect(FakeWorker.made).toHaveLength(2)
    expect(client.counts).toEqual({ asks: 3, runs: 3, dropped: 0, workers: 2 })
  })

  it('throws an answer under an older number away: a newer ask of the same kind drops the one before it', async () => {
    const got: string[] = []
    const older = client.ask(graph, told, asks(1, 2), (key) => got.push(`older ${key}`))
    const worker = FakeWorker.made[0]
    const newer = client.ask(graph, told, asks(3), (key) => got.push(`newer ${key}`))
    expect(worker.sent.map((message) => message.type)).toEqual(['ask', 'drop', 'ask'])
    expect(worker.sent[1]).toEqual({ type: 'drop', n: older.n })
    expect(await older.done).toBe(false)
    // What the worker had on its way under the older number comes back late, and is not taken in.
    worker.answer(run(older.n, 1))
    worker.answer({ type: 'dropped', n: older.n })
    expect(got).toEqual([])
    worker.answer(run(newer.n, 3))
    worker.answer({ type: 'done', n: newer.n })
    expect(await newer.done).toBe(true)
    expect(got).toEqual(['newer 3'])
    expect(client.counts).toEqual({ asks: 2, runs: 1, dropped: 1, workers: 1 })
  })

  it('an ask of another kind waits its turn and drops nothing', async () => {
    const got: string[] = []
    const count = client.ask(graph, told, asks(1), (key) => got.push(`count ${key}`))
    const other = client.ask(graph, told, asks(7), (key) => got.push(`other ${key}`), 'runs:1')
    const worker = FakeWorker.made[0]
    expect(worker.sent).toHaveLength(1)
    worker.answer(run(count.n, 1))
    worker.answer({ type: 'done', n: count.n })
    expect(await count.done).toBe(true)
    expect(worker.sent[1]).toMatchObject({ type: 'ask', n: other.n })
    worker.answer(run(other.n, 7))
    worker.answer({ type: 'done', n: other.n })
    expect(await other.done).toBe(true)
    expect(got).toEqual(['count 1', 'other 7'])
    expect(client.counts.dropped).toBe(0)
  })

  it('keeps the worker when a drop is obeyed, ends it when a drop is not obeyed within two seconds, and makes another at the next ask', async () => {
    const obeyed = client.ask(graph, told, asks(1, 2, 3), () => {})
    const worker = FakeWorker.made[0]
    obeyed.drop()
    expect(worker.sent[worker.sent.length - 1]).toEqual({ type: 'drop', n: obeyed.n })
    expect(await obeyed.done).toBe(false)
    worker.answer({ type: 'dropped', n: obeyed.n })
    await vi.advanceTimersByTimeAsync(5000)
    expect(worker.ended).toBe(false)
    // This one the worker does not answer: it is ended two seconds later, not before.
    const ignored = client.ask(graph, told, asks(4), () => {})
    expect(FakeWorker.made).toHaveLength(1)
    ignored.drop()
    await vi.advanceTimersByTimeAsync(1900)
    expect(worker.ended).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(worker.ended).toBe(true)
    const next = client.ask(graph, told, asks(5), () => {})
    expect(FakeWorker.made).toHaveLength(2)
    expect(FakeWorker.made[1].sent[0]).toMatchObject({ type: 'ask', n: next.n })
    expect(client.counts).toEqual({ asks: 3, runs: 0, dropped: 2, workers: 2 })
  })

  it('an ask that waits behind a drop the worker does not obey is sent to the next worker when that one is ended', async () => {
    const first = client.ask(graph, told, asks(1), () => {})
    const got: RunKey[] = []
    const second = client.ask(graph, told, asks(2), (key) => got.push(key))
    expect(await first.done).toBe(false)
    await vi.advanceTimersByTimeAsync(2100)
    expect(FakeWorker.made[0].ended).toBe(true)
    expect(FakeWorker.made).toHaveLength(2)
    expect(FakeWorker.made[1].sent[0]).toMatchObject({ type: 'ask', n: second.n })
    FakeWorker.made[1].answer(run(second.n, 2))
    FakeWorker.made[1].answer({ type: 'done', n: second.n })
    expect(await second.done).toBe(true)
    expect(got).toEqual([2])
  })

  it('a drop that is not obeyed ends the worker it was sent to and no other: the next worker is never ended for a drop it did not get', async () => {
    // Three asks a second apart (two edits while a worker is slow to start): each drops the one before it, and the worker obeys neither drop.
    const first = client.ask(graph, told, asks(1, 2), () => {})
    const slow = FakeWorker.made[0]
    const second = client.ask(graph, told, asks(3, 4), () => {})
    await vi.advanceTimersByTimeAsync(1000)
    const got: RunKey[] = []
    const third = client.ask(graph, told, asks(5, 6), (key) => got.push(key))
    expect(slow.sent.map((message) => message.type)).toEqual(['ask', 'drop', 'ask', 'drop', 'ask'])
    expect(await first.done).toBe(false)
    expect(await second.done).toBe(false)
    // Two seconds after the first drop the worker is ended, and the ask in hand goes whole to the next one.
    await vi.advanceTimersByTimeAsync(1000)
    expect(slow.ended).toBe(true)
    expect(FakeWorker.made).toHaveLength(2)
    const next = FakeWorker.made[1]
    expect(next.sent.map((message) => [message.type, message.n])).toEqual([['ask', third.n]])
    next.answer(run(third.n, 5))
    // Two seconds after the second drop, and long after: that drop went with the worker it was sent to. The next one disobeyed nothing and works on.
    await vi.advanceTimersByTimeAsync(1000)
    expect(next.ended).toBe(false)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(next.ended).toBe(false)
    expect(FakeWorker.made).toHaveLength(2)
    expect(next.sent).toHaveLength(1)
    next.answer(run(third.n, 6))
    next.answer({ type: 'done', n: third.n })
    expect(await third.done).toBe(true)
    expect(got).toEqual([5, 6])
    expect(client.counts).toEqual({ asks: 3, runs: 2, dropped: 2, workers: 2 })
    // The rule holds for the next worker as it did for the first: a drop of its own that it does not obey ends it, two seconds later and not before.
    const fourth = client.ask(graph, told, asks(7), () => {})
    fourth.drop()
    await vi.advanceTimersByTimeAsync(1900)
    expect(next.ended).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(next.ended).toBe(true)
  })

  it('a worker that is let go takes the drops it had not obeyed with it: the worker made next is not ended for them', async () => {
    const first = client.ask(graph, told, asks(1), () => {})
    const worker = FakeWorker.made[0]
    first.drop()
    // Nothing is being worked out: the worker is let go a second later, before the drop's two seconds are over.
    await vi.advanceTimersByTimeAsync(1000)
    client.letWorkerGo()
    expect(worker.ended).toBe(true)
    const got: RunKey[] = []
    const second = client.ask(graph, told, asks(2), (key) => got.push(key))
    const next = FakeWorker.made[1]
    await vi.advanceTimersByTimeAsync(5000)
    expect(next.ended).toBe(false)
    next.answer(run(second.n, 2))
    next.answer({ type: 'done', n: second.n })
    expect(await second.done).toBe(true)
    expect(got).toEqual([2])
    expect(FakeWorker.made).toHaveLength(2)
  })
})

describe('where the worker cannot do it, the page\'s own thread', () => {
  it('works the ask out where a worker cannot be made, and every ask after it', async () => {
    FakeWorker.refuse = true
    const got = new Map<RunKey, LuckSummary | null>()
    const asked = client.ask(graph, told, asks(1, 2, 3), (key, summary) => got.set(key, summary))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await asked.done).toBe(true)
    expect([...got.keys()]).toEqual([1, 2, 3])
    // The same loop, so the same run: what the pure half gives for that luck.
    expect(got.get(2)).toEqual(summaryOf(graph, told, { seed: 2 }))
    expect(FakeWorker.made).toHaveLength(0)
    // A worker can be made again: it is not tried a second time.
    FakeWorker.refuse = false
    const again = client.ask(graph, told, asks(4), (key, summary) => got.set(key, summary))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await again.done).toBe(true)
    expect(got.get(4)?.seed).toBe(4)
    expect(FakeWorker.made).toHaveLength(0)
    expect(client.counts).toEqual({ asks: 2, runs: 4, dropped: 0, workers: 0 })
  })

  it('takes over from a worker that fails before its first answer, for the ask in hand and for good', async () => {
    const got = new Map<RunKey, LuckSummary | null>()
    const asked = client.ask(graph, told, asks(1, 2), (key, summary) => got.set(key, summary))
    const worker = FakeWorker.made[0]
    worker.fail()
    expect(worker.ended).toBe(true)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await asked.done).toBe(true)
    expect(got.get(1)).toEqual(summaryOf(graph, told, { seed: 1 }))
    expect([...got.keys()]).toEqual([1, 2])
    const again = client.ask(graph, told, asks(3), (key, summary) => got.set(key, summary))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await again.done).toBe(true)
    expect(FakeWorker.made).toHaveLength(1)
    expect(client.counts).toEqual({ asks: 2, runs: 3, dropped: 0, workers: 1 })
  })

  it('a worker that fails after it has answered is made again, and the ask in hand goes to the new one', async () => {
    const asked = client.ask(graph, told, asks(1, 2), () => {})
    FakeWorker.made[0].answer(run(asked.n, 1))
    FakeWorker.made[0].fail()
    expect(FakeWorker.made).toHaveLength(2)
    expect(FakeWorker.made[1].sent[0]).toMatchObject({ type: 'ask', n: asked.n })
    FakeWorker.made[1].answer(run(asked.n, 2))
    FakeWorker.made[1].answer({ type: 'done', n: asked.n })
    expect(await asked.done).toBe(true)
  })

  it('a drop on the page\'s own thread ends the work between two slices, and what waited goes on', async () => {
    FakeWorker.refuse = true
    const got: RunKey[] = []
    const first = client.ask(graph, told, asks(1, 2, 3, 4, 5, 6, 7, 8), (key) => got.push(key))
    first.drop()
    const second = client.ask(graph, told, asks(9), (key) => got.push(key))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await first.done).toBe(false)
    expect(await second.done).toBe(true)
    expect(got).toEqual([9])
    expect(client.counts.dropped).toBe(1)
  })
})

describe('where nothing can be worked out', () => {
  it('nothing is asked with no Worker and the page\'s own thread off, and a test can turn that thread on', async () => {
    vi.unstubAllGlobals()
    expect(client.canAsk()).toBe(false)
    const asked = client.ask(graph, told, asks(1), () => {})
    expect(asked.n).toBe(0)
    expect(await asked.done).toBe(false)
    expect(client.counts).toEqual({ asks: 0, runs: 0, dropped: 0, workers: 0 })
    client.countHere(true)
    expect(client.canAsk()).toBe(true)
    const got: RunKey[] = []
    const here = client.ask(graph, told, asks(1), (key) => got.push(key))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await here.done).toBe(true)
    expect(got).toEqual([1])
    client.countHere(false)
  })
})
