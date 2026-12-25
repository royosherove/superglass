import { describe, expect, it } from 'vitest'
import { SETUP_CAUSES } from './agentSetup'
import { TRIAL_WHY, trialWhyOf } from './trialWhy'

describe('why an agent that was tried does not answer, in everyday words', () => {
  it('has words for each cause that the server names, and for no other', () => {
    expect(Object.keys(TRIAL_WHY).toSorted()).toEqual([...SETUP_CAUSES].toSorted())
    expect(SETUP_CAUSES).toHaveLength(17)
    for (const cause of SETUP_CAUSES) {
      expect(trialWhyOf(cause)).toBe(TRIAL_WHY[cause])
      // Each is the end of a sentence: it begins small and brings no full stop of its own.
      expect(TRIAL_WHY[cause]).toMatch(/^[a-z][^.]+$/)
    }
  })

  it('has none for a word that is no cause, a name of every object among them', () => {
    for (const word of ['toString', '__proto__', 'constructor', 'hasOwnProperty', 'No-Key', 'no-key ', '']) expect(trialWhyOf(word), word).toBeUndefined()
  })
})
