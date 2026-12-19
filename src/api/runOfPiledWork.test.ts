import { describe, expect, it } from 'vitest'
import { ENGINE_LIMITS } from '../factory/engine'
import { DAY, factoryDoc, scenario } from '../factory/engine/testkit'
import { runFor } from './document/runs'
import { runScenario } from './factory'

/**
 * A small drawing whose source sends far more often than its line can take, over a whole day: every door of a
 * run answers it as a run that is too big, in the words that door has for one, and works on no further.
 */
const MOST = ENGINE_LIMITS.alive.toLocaleString('en-US')

function piling(every: number) {
  const doc = factoryDoc(
    [{ id: 'in', role: 'source', every }, { id: 'a', takes: 30, workers: 4 }, { id: 'b', takes: 10, workers: 4 }, { id: 'end' }],
    [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'b' }, { id: 'e3', from: 'b', to: 'end' }],
  )
  const day = scenario({ id: 'day', name: 'A day', load: 'stream', clock: { lasts: DAY } })
  return { doc: { ...doc, factory: { ...doc.factory!, scenarios: [day] } }, day }
}

describe('a run of work that piles up, at the doors', () => {
  it('is answered by the door of a run as too big, and its text says at which count it stopped', () => {
    const answer = runScenario(piling(0.0864).doc, {})
    expect('stopped' in answer && answer.stopped).toBe('tooBig')
    expect(answer.text).toContain(`Stopped at its limit of ${MOST} pieces of work and calls under way at once, on day 1: most of them waiting at a (124,992).`)
    expect(answer.text).toContain(`The run stopped because it grew too big to work out whole. ${MOST} pieces of work were still inside.`)
    expect('totals' in answer && answer.totals.started).toBeLessThan(ENGINE_LIMITS.alive + 2_000)
  })

  it('is answered the same way with its lead asked by name: the lead finishes', () => {
    const answer = runScenario(piling(0.0864).doc, { part: 'lead' })
    expect(answer.stopped).toBe('finished')
  })

  it('is the run that a document and a business case are made of, ended as too big', () => {
    const { doc, day } = piling(0.0864)
    const made = runFor(doc, day)
    expect(made.ran?.run.stopped ?? made.refused).toBe('tooBig')
  })
})
