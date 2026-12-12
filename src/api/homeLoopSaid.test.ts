import { describe, expect, it } from 'vitest'
import { homeLoopRefusalSays } from '../ui/chrome/hints'
import { homeLoopRefused, NO_MORE_LOOPS_FIT } from './homeLoopSaid'

/** A sentence as a person reads it on a line of its own: with a capital letter first. */
const capital = (sentence: string): string => sentence[0].toUpperCase() + sentence.slice(1)

describe('why an operation lays no loop', () => {
  it('says a pair that has its loop, and a full diagram, in the words a hand reads: one refusal has one wording', () => {
    const shapes = { home: '"Client"', end: '"Route"', selfConnects: true }
    expect(capital(homeLoopRefused({ why: 'full' }, shapes))).toBe(homeLoopRefusalSays('full', 'Client', 'Route'))
    // An agent is also told which loop took the pair: it reads no stage.
    expect(capital(homeLoopRefused({ why: 'taken', by: 'h1' }, shapes))).toBe(homeLoopRefusalSays('taken', 'Client', 'Route').replace(/\.$/, ' (h1).'))
  })

  it('has a sentence for every reason of the model, and for a loop that the model made none of without one: its colour', () => {
    const shapes = { home: '"A" (a)', end: '"A" (a)', selfConnects: true }
    expect(homeLoopRefused({ why: 'same' }, shapes)).toBe('a loop goes from one shape out to another and back. To connect "A" (a) to itself, use "connect" with "from" and "to" the same.')
    expect(homeLoopRefused({ why: 'same' }, { ...shapes, selfConnects: false })).toBe('a loop goes from one shape out to another and back: "home" and "end" are both "A" (a).')
    expect(homeLoopRefused({ why: 'noHome' }, shapes)).toBe('"home" is not a shape of this diagram.')
    expect(homeLoopRefused({ why: 'noEnd' }, shapes)).toBe('"end" is not a shape of this diagram.')
    expect(homeLoopRefused(null, shapes)).toBe('"color" must be a colour like "#41e0ff".')
  })

  it('says that no more fit in one sentence: of one more at a full diagram, and of a batch that would leave more', () => {
    expect(NO_MORE_LOOPS_FIT).toBe('no more loops fit: a diagram keeps 2,000 and a document 20,000.')
    expect(homeLoopRefused({ why: 'full' }, { home: '"A" (a)', end: '"B" (b)', selfConnects: true })).toBe(NO_MORE_LOOPS_FIT)
  })
})
