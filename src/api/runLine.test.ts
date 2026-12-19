import { describe, expect, it } from 'vitest'
import { DAY, factoryDoc, scenario } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { FactoryRequestError } from './factory'
import { LINE_FULL, LINE_HOLDS, LINE_WAITED, LINE_WAITS, LineFullError } from './inTurn'
import { runScenarioInSlices } from './runInSlices'

/** A day of a source that sends somewhat more than its line takes: a run of many slices that ends by itself. */
function busyDay(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'end' }],
  )
  return { ...doc, factory: { ...doc.factory!, scenarios: [scenario({ id: 'day', name: 'A day', load: 'stream', clock: { lasts: DAY } })] } }
}

/** A drawing that counts how often its shapes are read. */
function watched(): { doc: ArchDocument; reads: () => number } {
  const doc = busyDay()
  const { nodes } = doc
  let reads = 0
  Object.defineProperty(doc, 'nodes', { get: () => (reads++, nodes), enumerable: true })
  return { doc, reads: () => reads }
}

/** Askers that never get their answer read: each holds a place until `leave` is called. */
function askers(count: number): { answers: Array<Promise<unknown>>; leave: () => void } {
  let left = false
  const answers = Array.from({ length: count }, () => runScenarioInSlices(busyDay(), {}, { gone: () => left }))
  return { answers, leave: () => (left = true) }
}

describe('the line of runs that wait their turn', () => {
  it('reads nothing of a drawing before its turn, and all of it then', async () => {
    const first = runScenarioInSlices(busyDay())
    const { doc, reads } = watched()
    let handed = 0
    const second = runScenarioInSlices(doc)
    const third = runScenarioInSlices(() => (handed++, Promise.resolve(busyDay())))
    expect([reads(), handed]).toEqual([0, 0])
    await first
    expect([reads(), handed]).toEqual([0, 0])
    await Promise.all([second, third])
    expect(reads()).toBeGreaterThan(0)
    expect(handed).toBe(1)
  })

  it('refuses a request for its form at once, while another run is worked out', async () => {
    const first = runScenarioInSlices(busyDay())
    let refused: unknown = null
    const second = runScenarioInSlices(busyDay(), { part: 'neither' } as never).catch((error: unknown) => (refused = error))
    // A turn of the promises, not of the line: the first run has not ended.
    await second
    expect(refused).toBeInstanceOf(FactoryRequestError)
    let done = false
    void first.then(() => (done = true))
    await Promise.resolve()
    expect(done).toBe(false)
    await first
  })

  it(`holds ${LINE_HOLDS}, tells one more at once that it is busy, and takes the next once a run is answered`, async () => {
    const held = askers(LINE_HOLDS)
    await expect(runScenarioInSlices(busyDay())).rejects.toThrow(LINE_FULL)
    await held.answers[0]
    held.leave()
    expect(await runScenarioInSlices(busyDay())).not.toBeNull()
    await Promise.all(held.answers)
  })

  it('gives the place of an asker that went away to the next, and reads nothing for the one that went', async () => {
    const first = runScenarioInSlices(busyDay())
    let read = 0
    let left = false
    const gone = Array.from({ length: LINE_HOLDS - 1 }, () => runScenarioInSlices(() => (read++, Promise.resolve(busyDay())), {}, { gone: () => left }))
    left = true
    const next = runScenarioInSlices(busyDay())
    expect(await Promise.all(gone)).toEqual(gone.map(() => null))
    expect(read).toBe(0)
    expect(await next).not.toBeNull()
    await first
  })

  it(`tells a request that has waited ${LINE_WAITS} seconds for its turn to ask again while the one before it is still worked out, and begins nothing for it`, async () => {
    const first = runScenarioInSlices(busyDay())
    // The second waits on a clock of its own, which this row moves.
    let now = 0
    let read = 0
    let told: unknown = null
    const second = runScenarioInSlices(() => (read++, Promise.resolve(busyDay())), {}, { clock: () => now }).catch((error: unknown) => (told = error))
    now = LINE_WAITS * 1_000 + 1
    await second
    expect(told).toBeInstanceOf(LineFullError)
    expect((told as Error).message).toBe('Too many runs are asked at once: this one waited 60 seconds for its turn and was not begun. Ask again in a few seconds.')
    expect((told as Error).message).toBe(LINE_WAITED)
    let done = false
    void first.then(() => (done = true))
    await Promise.resolve()
    expect([done, read]).toEqual([false, 0])
    await first
    expect(read).toBe(0)
    // Its place was given back: the line holds as many as ever.
    const held = askers(LINE_HOLDS)
    held.leave()
    expect(await Promise.all(held.answers)).toEqual(held.answers.map(() => null))
  })

  it('begins a request that has waited less, however long the one before it was worked out', async () => {
    const first = runScenarioInSlices(busyDay())
    let now = 0
    const second = runScenarioInSlices(busyDay(), {}, { clock: () => now })
    now = LINE_WAITS * 1_000
    await first
    expect(await second).not.toBeNull()
  })
})
