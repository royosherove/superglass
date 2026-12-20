import { describe, expect, it, vi } from 'vitest'
import type { SimulateOptions } from '../factory/engine'
import { factoryDoc, scenario } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import type { RunReport, RunRequest } from './factory'
import { runScenarioInSlices } from './runInSlices'
import { seeAnew } from './testing/recordsCounted'
import type { RecordsSeen } from './testing/recordsCounted'

const NOW = '2026-01-01T00:00:00.000Z'

const seen = vi.hoisted((): RecordsSeen => ({ records: [], alive: [], first: undefined }))

vi.mock('../factory/engine', async (actual) => (await import('./testing/recordsCounted')).withRecordsCounted(await actual<typeof import('../factory/engine')>(), seen))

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
  seeAnew(seen, first)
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
