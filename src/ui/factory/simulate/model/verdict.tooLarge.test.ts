import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../../../../factory/engine'
import { scenario } from '../../../../factory/engine/testkit'
import { TOO_LARGE_TO_RUN } from '../../../../factory/words/tooLarge'
import { tooLarge } from '../../../../testing/tooLarge'
import { notes } from './verdict'

const stream = scenario({ load: 'stream', clock: { lasts: 3600 } })

describe('the note on the card of a run, of a drawing too large to run', () => {
  it('says that the drawing is too large, and nothing of a limit that a run reached', () => {
    const graph = readFactory(tooLarge())
    const run = simulate(graph, stream)
    expect(run.stopped).toBe('tooBig')
    expect(notes(run, graph, false)).toEqual([TOO_LARGE_TO_RUN])
  })

  it('is as it was with one shape fewer opening the diagram', () => {
    const graph = readFactory(tooLarge(299))
    expect(notes(simulate(graph, stream), graph, false)).toEqual(['Few pieces of work: different chances change this a good deal.'])
  })
})
