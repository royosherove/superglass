import { describe, expect, it } from 'vitest'
import { homeLoopRefusalSays } from '../ui/chrome/hints'
import { HIDDEN_WORDS, homeLoopLine, homeLoopRefused, homeLoopUpdated, noHiddenTrip, NO_MORE_LOOPS_FIT, NOTHING_TO_CHANGE } from './homeLoopSaid'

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

describe('the hidden trip of a loop, as it is said', () => {
  const loop = { id: 'h1', home: 'a', end: 'b', color: '#41e0ff' }
  const name = (shape: string) => shape.toUpperCase()

  it('the refusal of what is no word names every word that the field takes, and the sentence of nothing to change names the field', () => {
    expect(HIDDEN_WORDS).toEqual(['out', 'back', 'none'])
    expect(noHiddenTrip('"both"')).toBe('"hidden" must be "out", "back" or "none", not "both".')
    for (const word of HIDDEN_WORDS) expect(noHiddenTrip('7')).toContain(`"${word}"`)
    expect(NOTHING_TO_CHANGE).toContain('"hidden"')
  })

  it('an answer says the trip that is hidden or that both are shown, only where the operation said so; the outline says a hidden trip after the loop', () => {
    expect(homeLoopUpdated({ ...loop, hidden: 'out' }, undefined, undefined, true)).toBe('Updated the loop (h1): the trip out hidden.')
    expect(homeLoopUpdated({ ...loop, hidden: 'back' }, undefined, '#123456', true)).toBe('Updated the loop (h1): colour #123456, the trip back hidden.')
    expect(homeLoopUpdated(loop, undefined, undefined, true)).toBe('Updated the loop (h1): both trips shown.')
    expect(homeLoopUpdated({ ...loop, hidden: 'out' }, undefined, '#123456', false)).toBe('Updated the loop (h1): colour #123456.')
    expect(homeLoopLine({ ...loop, hidden: 'back' }, name)).toBe('loop to B and back (h1), the trip back hidden')
    expect(homeLoopLine(loop, name)).toBe('loop to B and back (h1)')
  })
})
