import { describe, expect, it } from 'vitest'
import { DAY, factoryDoc, scenario } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { runScenario } from './factory'
import type { RunRequest } from './factory'
import { REQUEST_SECONDS } from './inTurn'
import { runScenarioInSlices } from './runInSlices'

const NOW = '2026-01-01T00:00:00.000Z'
const platform = loadSample('agent-platform-2027') as ArchDocument

/** A day of a source that sends somewhat more than its line takes: a run of many slices that ends by itself. */
function busyDay(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every: 5 }, { id: 'a', takes: 30, workers: 4 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'end' }],
  )
  return { ...doc, factory: { ...doc.factory!, scenarios: [scenario({ id: 'day', name: 'A day', load: 'stream', clock: { lasts: DAY } })] } }
}

describe('a run worked out in slices', () => {
  it('is answered as runScenario answers it, to the byte', async () => {
    const requests: RunRequest[] = [{}, { part: 'lead' }, { scenario: 's_swarm' }, { scenario: 's_swarm', plays: true }, { scenario: 's_swarm', prove: true }, { scenario: 's_swarm', compare: 'asDrawn' }, { scenario: 's_swarm', whatIf: 'Sixteen agents', plays: true }, { scenario: 's_swarm', keep: 'A kept run' }, { scenario: 's_month_end', at: 'worst', seed: 7 }]
    for (const request of requests) expect(JSON.stringify(await runScenarioInSlices(platform, request, {}, NOW))).toBe(JSON.stringify(runScenario(platform, request, NOW)))
    expect(JSON.stringify(await runScenarioInSlices(busyDay(), {}, {}, NOW))).toBe(JSON.stringify(runScenario(busyDay(), {}, NOW)))
  })

  it('is refused as runScenario refuses it, in the same words', async () => {
    const refusal = (() => {
      try {
        runScenario(platform, { scenario: 'no such scenario' })
        return ''
      } catch (error) {
        return (error as Error).message
      }
    })()
    expect(refusal).not.toBe('')
    await expect(runScenarioInSlices(platform, { scenario: 'no such scenario' })).rejects.toThrow(refusal)
  })

  it('ends as too big once the request has worked for longer than it may, by the clock handed in', async () => {
    let at = 0
    // Every stretch between two readings of this clock takes a second: making the drawing ready, and each slice.
    const answer = await runScenarioInSlices(busyDay(), {}, { clock: () => (at += 1_000) }, NOW)
    expect(answer && 'stopped' in answer && answer.stopped).toBe('tooBig')
    expect(answer?.text).toContain(`Stopped on day 1: it takes more than ${REQUEST_SECONDS} seconds to work out here.`)
    // The clock is read when the place is taken, when its turn comes and when the work begins, and twice at each
    // giving way: after the drawing is made ready, after each of ten slices, and after the eleventh, which ends at its head.
    expect(at).toBe((3 + (REQUEST_SECONDS + 2) * 2) * 1_000)
  })

  it('lets a run go whose asker went away, and works no slice of it after that', async () => {
    let asked = 0
    expect(await runScenarioInSlices(busyDay(), {}, { gone: () => ++asked > 2 })).toBeNull()
    expect(asked).toBe(3)
  })

  it('works one run at a time: the second begins once the first is done', async () => {
    const slices: string[] = []
    const seen = (name: string) => ({ gone: () => (slices.push(name), false) })
    await Promise.all([runScenarioInSlices(busyDay(), {}, seen('a')), runScenarioInSlices(busyDay(), {}, seen('b'))])
    expect(slices.join('')).toMatch(/^a{2,}b{2,}$/)
  })
})
