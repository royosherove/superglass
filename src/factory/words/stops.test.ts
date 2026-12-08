import { describe, expect, it } from 'vitest'
import { stopOf, stopWords } from './stops'

describe('what a stop of the stage is called', () => {
  const step = { id: 's1', hops: [], say: 'It begins.' }

  it('is a step where the scenario has steps of its own, a story as a tour', () => {
    expect(stopWords({ steps: [step] })).toEqual({ one: 'step', many: 'steps' })
  })

  it('is a stop where it has none: the stage then steps through the work\'s own path, and nobody told a step of it', () => {
    expect(stopWords({ steps: [] })).toEqual({ one: 'stop', many: 'stops' })
    // A scenario written by hand, or kept before steps were, has no list at all.
    expect(stopWords({})).toEqual({ one: 'stop', many: 'stops' })
  })

  it('says where the stage stands among them as a title does, and is one object for every scenario of a kind', () => {
    expect(stopOf(stopWords({ steps: [step] }), 3, 12)).toBe('Step 3 of 12')
    expect(stopOf(stopWords({}), 3, 52)).toBe('Stop 3 of 52')
    expect(stopWords({ steps: [step] })).toBe(stopWords({ steps: [step, step] }))
    expect(stopWords({})).toBe(stopWords({ steps: [] }))
  })
})
