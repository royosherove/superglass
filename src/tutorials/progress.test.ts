import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { leftAt, noProgress, noteDone, noteOffered, noteTask, offerDue, parseProgress, readProgress, TUTORIALS_KEY } from './progress'
import type { OfferFacts } from './progress'

/*
 * What this browser remembers of the tutorials: one key, read with care. What is found there and is not this
 * shape is not read, part by part.
 */

describe('parseProgress: what a kept text says', () => {
  it('reads what this build writes', () => {
    const kept = JSON.stringify({ v: 1, offered: true, done: ['firstSteps'], left: { drawing: 4 }, last: 'drawing' })
    expect(parseProgress(kept)).toEqual({ v: 1, offered: true, done: ['firstSteps'], left: { drawing: 4 }, last: 'drawing' })
  })

  it('answers nothing finished for nothing kept, a text that is no JSON and a value that is no object', () => {
    for (const kept of [null, undefined, '', 'not json', '{', '3', '"text"', 'null', '[1,2]', 'true']) expect(parseProgress(kept), String(kept)).toEqual(noProgress())
  })

  it('does not read another version', () => {
    expect(parseProgress(JSON.stringify({ v: 2, done: ['firstSteps'] }))).toEqual(noProgress())
    expect(parseProgress(JSON.stringify({ done: ['firstSteps'] }))).toEqual(noProgress())
  })

  it('leaves out each part that is not what this build writes, and reads the rest', () => {
    const kept = JSON.stringify({ v: 1, offered: 'yes', done: ['firstSteps', 7, '', 'firstSteps', null], left: { drawing: 4, story: '3', layers: 0, observe: 2.5, firstSteps: 6 }, last: 12 })
    // A finished tutorial is left at no task; a task is a whole number from 1.
    expect(parseProgress(kept)).toEqual({ v: 1, offered: false, done: ['firstSteps'], left: { drawing: 4 }, last: null })
    expect(parseProgress(JSON.stringify({ v: 1, done: 'firstSteps', left: [1, 2], last: 'drawing' }))).toEqual({ ...noProgress(), last: 'drawing' })
  })
})

describe('what is remembered as a tutorial goes on', () => {
  const kept = new Map<string, string>()
  beforeEach(() => {
    kept.clear()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('writes the task of each tutorial by itself, so each is taken up again where IT was left', () => {
    noteTask('firstSteps', 3)
    noteTask('drawing', 5)
    expect(readProgress()).toEqual({ v: 1, offered: false, done: [], left: { firstSteps: 3, drawing: 5 }, last: 'drawing' })
    expect(leftAt('firstSteps')).toBe(3)
    expect(leftAt('story')).toBeNull()
  })

  it('takes a finished tutorial out of what was left, and lists it once', () => {
    noteTask('firstSteps', 9)
    noteTask('drawing', 2)
    noteDone('firstSteps')
    noteDone('firstSteps')
    expect(readProgress()).toEqual({ v: 1, offered: false, done: ['firstSteps'], left: { drawing: 2 }, last: 'firstSteps' })
  })

  it('opens a finished tutorial again when it is taken once more', () => {
    noteDone('firstSteps')
    noteTask('firstSteps', 1)
    expect(readProgress()).toEqual({ v: 1, offered: false, done: [], left: { firstSteps: 1 }, last: 'firstSteps' })
  })

  it('remembers the offer and keeps the rest', () => {
    noteTask('firstSteps', 2)
    noteOffered()
    expect(readProgress()).toEqual({ v: 1, offered: true, done: [], left: { firstSteps: 2 }, last: 'firstSteps' })
  })

  it('starts anew over a broken value: the next note is this build\'s own', () => {
    kept.set(TUTORIALS_KEY, '{"v":1,"left":')
    expect(readProgress()).toEqual(noProgress())
    noteTask('firstSteps', 4)
    expect(JSON.parse(kept.get(TUTORIALS_KEY)!)).toEqual({ v: 1, offered: false, done: [], left: { firstSteps: 4 }, last: 'firstSteps' })
  })

  it('answers nothing finished in a browser that keeps nothing, and writes nothing', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    expect(readProgress()).toEqual(noProgress())
    expect(() => noteTask('firstSteps', 2)).not.toThrow()
  })
})

describe('offerDue: whether the offer of a first run is due in a page load, and which', () => {
  /** A browser that never ran the app, not scripted, in AI factory, on the first-run example. */
  const fresh: OfferFacts = { asked: false, factory: true, start: 'firstRun', welcome: () => false, offered: false, quiet: false, scripted: false, agentCard: false }
  const due = (facts: Partial<OfferFacts>) => offerDue({ ...fresh, ...facts })

  it('is due to a newcomer on the first-run example, and once in a browser', () => {
    expect(due({})).toBe('firstRun')
    expect(due({ offered: true })).toBeNull()
  })

  it('is due on a person\'s own drawing only where the welcome card is not due in this load: never two cards at once', () => {
    expect(due({ start: 'own' })).toBe('own')
    expect(due({ start: 'own', welcome: () => true })).toBeNull()
    expect(due({ start: 'own', offered: true })).toBeNull()
  })

  it('asks about the welcome card only on a person\'s own drawing where everything else says the offer is due', () => {
    let asked = 0
    const welcome = (): boolean => (asked++, false)
    for (const facts of [{}, { start: 'other' as const }, { start: 'own' as const, factory: false }, { start: 'own' as const, quiet: true }, { start: 'own' as const, offered: true }, { start: 'own' as const, scripted: true }]) due({ ...facts, welcome })
    expect(asked).toBe(0)
    due({ start: 'own', welcome })
    expect(asked).toBe(1)
  })

  it('is never due in Basic, to a script, on an example from a link or in a practice session, or where the address asks for something else', () => {
    expect(due({ factory: false })).toBeNull()
    expect(due({ scripted: true })).toBeNull()
    expect(due({ start: 'other' })).toBeNull()
    expect(due({ quiet: true })).toBeNull()
  })

  it('waits for the next load where the card that says the app is agent native is this load’s card: never two cards at once', () => {
    expect(due({ agentCard: true })).toBeNull()
    expect(due({ agentCard: true, start: 'own' })).toBeNull()
    let asked = 0
    due({ agentCard: true, start: 'own', welcome: () => (asked++, false) })
    expect(asked).toBe(0)
  })

  it('is shown at ?tutorial=offer whatever was remembered, to a script too, and still never beside the welcome card, in Basic or over a bare stage', () => {
    expect(due({ asked: true, offered: true, scripted: true })).toBe('firstRun')
    expect(due({ asked: true, offered: true, scripted: true, start: 'own' })).toBe('own')
    expect(due({ asked: true, start: 'own', welcome: () => true })).toBeNull()
    expect(due({ asked: true, factory: false })).toBeNull()
    expect(due({ asked: true, quiet: true })).toBeNull()
    expect(due({ asked: true, start: 'other' })).toBeNull()
  })
})
