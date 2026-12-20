import { describe, expect, it, vi } from 'vitest'
import { simulate } from '../../factory/engine'
import { example, MADE } from '../../factory/case/testkit'
import { factoryOf, scenariosOf } from '../../model/factory'
import { madeToSayNothing } from '../../model/testing/madeToSayNothing'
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

describe('the run of the business case on a drawing in which nothing says how work runs', () => {
  it('asks the engine for no run, and the page says what gives the drawing one', () => {
    const quiet = madeToSayNothing(example('ai-software-factory'))
    const { ran, runs } = runsAskedFor(quiet)
    expect([ran, runs]).toEqual([{ refused: '' }, 0])
    expect(caseOf(quiet, ran, MADE)).toEqual({ missing: MARKED_SAYS })
  })

  it('still runs a drawing that says work, with the key of an older file stored too', () => {
    const plain = example('ai-software-factory')
    for (const doc of [plain, { ...plain, factory: { ...factoryOf(plain), picture: true } } as ArchDocument]) {
      const { ran, runs } = runsAskedFor(doc)
      expect(['run' in ran, runs > 0]).toEqual([true, true])
    }
  })
})
