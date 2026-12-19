import { describe, expect, it, vi } from 'vitest'
import { simulate } from '../../factory/engine'
import { example, MADE } from '../../factory/case/testkit'
import { factoryOf, scenariosOf } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { caseOf, ranFor } from './make'
import { MARKED_SAYS } from './words'

vi.mock('../../factory/engine', async (original) => {
  const real = await original<typeof import('../../factory/engine')>()
  return { ...real, simulate: vi.fn(real.simulate) }
})

const asked = vi.mocked(simulate)

/** How many runs the engine is asked for while the business case looks for the run of a drawing's first scenario. */
function runsAskedFor(doc: ArchDocument): { ran: ReturnType<typeof ranFor>; runs: number } {
  asked.mockClear()
  const ran = ranFor(doc, scenariosOf(doc)[0])
  return { ran, runs: asked.mock.calls.length }
}

describe('the run of the business case on a drawing that is marked as not meant to run', () => {
  it('asks the engine for no run, and the page says the sentence of the mark', () => {
    const plain = example('ai-software-factory')
    const marked: ArchDocument = { ...plain, factory: { ...factoryOf(plain), picture: true } }
    const { ran, runs } = runsAskedFor(marked)
    expect([ran, runs]).toEqual([{ refused: '' }, 0])
    expect(caseOf(marked, ran, MADE)).toEqual({ missing: MARKED_SAYS })
  })

  it('still runs a drawing without the mark', () => {
    const { ran, runs } = runsAskedFor(example('ai-software-factory'))
    expect(['run' in ran, runs > 0]).toEqual([true, true])
  })
})
