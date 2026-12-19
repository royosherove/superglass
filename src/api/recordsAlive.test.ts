import { describe, expect, it, vi } from 'vitest'
import type { SimulateOptions } from '../factory/engine'
import { factoryDoc, scenario } from '../factory/engine/testkit'
import type { ArchDocument, FactoryRun } from '../model/types'
import type { RunReport, RunRequest } from './factory'
import { runScenarioInSlices } from './runInSlices'

const NOW = '2026-01-01T00:00:00.000Z'

/** The records of the runs that were worked out, each as long as something holds it, and how many were held as each run began. */
const seen = vi.hoisted(() => ({ records: [] as WeakRef<object>[], alive: [] as number[], first: undefined as object | undefined }))

// Every run of a request begins here: the records worked out before it are counted then, after collections asked
// for by name, so that what nothing holds any more is gone. The first run takes the bounds of `seen.first`.
vi.mock('../factory/engine', async (actual) => {
  const engine = await actual<typeof import('../factory/engine')>()
  const v8 = await import('node:v8')
  const vm = await import('node:vm')
  v8.setFlagsFromString('--expose-gc')
  const collect = vm.runInNewContext('gc') as () => void
  const held = (): number => {
    // Twice: a collection that was under way already keeps what it had marked while that was still held.
    collect()
    collect()
    return seen.records.filter((record) => record.deref() !== undefined).length
  }
  const startSimulation: typeof engine.startSimulation = (graph, of, options) => {
    seen.alive.push(held())
    const limits = seen.alive.length === 1 ? (seen.first as SimulateOptions['limits']) : undefined
    const made = engine.startSimulation(graph, of, limits ? { ...options, limits } : options)
    let told = false
    return {
      get computedTo() {
        return made.computedTo
      },
      get done() {
        return made.done
      },
      advance: (until, most) => made.advance(until, most),
      get run(): FactoryRun {
        if (made.done && !told) seen.records.push(new WeakRef(made.run))
        told ||= made.done
        return made.run
      },
    }
  }
  return { ...engine, startSimulation }
})

/** Two hours of a line that falls somewhat behind, with two what-ifs. */
function line(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 20, workers: 3 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'b' }, { id: 'e3', from: 'b', to: 'end' }],
  )
  const tried = scenario({
    id: 'hours',
    name: 'Two hours',
    load: 'stream',
    clock: { lasts: 7200 },
    whatIfs: [
      { id: 'more', name: 'More at a', changes: [{ target: { node: 'a' }, set: { workers: 8 } }] },
      { id: 'faster', name: 'Faster b', changes: [{ target: { node: 'b' }, set: { takes: 8 } }] },
    ],
  })
  return { ...doc, factory: { ...doc.factory!, scenarios: [tried] } }
}

/** A request answered at the door of a server, the first of its runs under `first` where that is given: how many records were held as each of its runs began. */
async function heldAsEachRunBegan(asked: RunRequest, first?: SimulateOptions['limits']): Promise<{ held: number[]; answer: RunReport }> {
  seen.records.length = 0
  seen.alive.length = 0
  seen.first = first
  const answer = await runScenarioInSlices(line(), asked, {}, NOW)
  return { held: [...seen.alive], answer: answer! }
}

describe('the records that a request for a run holds', () => {
  it.each<[string, RunRequest, number]>([
    ['the factory as drawn', { compare: 'asDrawn' }, 2],
    ['no what-if', { whatIf: 'More at a' }, 2],
    ['another what-if, with what was tried', { whatIf: 'More at a', compare: 'Faster b', plays: true }, 3],
    ['the factory as drawn, with every trial', { compare: 'asDrawn', plays: true, prove: true }, 6],
  ])('are its own and no other as each further run begins: set beside %s', async (_name, asked, runs) => {
    const { held, answer } = await heldAsEachRunBegan(asked)
    expect(answer.comparison?.rows.length).toBeGreaterThan(0)
    expect(held.length).toBeGreaterThanOrEqual(runs)
    // Its own record, and at most one more that the collector has not let go yet. A request that kept every run
    // held three and four of them here.
    expect(held[0]).toBe(0)
    expect(Math.min(...held.slice(1))).toBeGreaterThanOrEqual(1)
    expect(Math.max(...held)).toBeLessThanOrEqual(2)
  })

  it.each<[string, RunRequest]>([
    ['a comparison', { compare: 'asDrawn' }],
    ['a what-if', { whatIf: 'More at a' }],
    ['what to try and every trial', { plays: true, prove: true }],
  ])('are one where the run of the request ended too big: no run is worked out for %s', async (_name, asked) => {
    const { held, answer } = await heldAsEachRunBegan(asked, { items: 300 })
    expect(answer.stopped).toBe('tooBig')
    expect(held).toEqual([0])
  })
})
