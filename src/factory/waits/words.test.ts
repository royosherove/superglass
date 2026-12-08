import { describe, expect, it } from 'vitest'
import { CAUSE_WORD, signWords, STOP_WORDS, WAIT_WORDS } from './words'
import type { WaitCause } from './types'

/**
 * The words for why work waits (ai-factory-toc.md, T6 and T2.5), word for word. Story's `waitWords` and
 * Observe's `HELD` read this table: the tests beside those two hold that (this folder imports no view, in a test
 * either).
 */
describe('the words for why work waits', () => {
  it('are the nine of T6, as they are said after how long', () => {
    expect(WAIT_WORDS).toEqual({
      line: 'in line',
      answer: 'for an answer',
      machine: 'for a machine',
      hours: 'for opening hours',
      parts: 'for the other parts',
      batch: 'for the rest of a batch',
      budget: 'for the budget',
      crash: 'after a crash',
      timer: 'for a timer',
    })
  })

  it('say the cause in a word, as it stands beside a sign before the count', () => {
    expect(CAUSE_WORD).toEqual({
      closed: 'closed',
      full: 'busy',
      machine: 'no machine',
      answer: 'no answer',
      parts: 'parts missing',
      batch: 'batch',
      timer: 'timer',
      crash: 'crash',
      budget: 'spent',
    })
    // A word, or two: it stands before a dot and a count, "closed · 403 wait".
    for (const word of Object.values(CAUSE_WORD)) expect(word.split(' ').length).toBeLessThanOrEqual(2)
    // One word for every cause the other table has, and no other.
    expect(Object.keys(CAUSE_WORD).sort()).toEqual(Object.keys(STOP_WORDS).sort())
  })

  it('write the short text beside a sign: the two ends of a tie in different words (b and d)', () => {
    // What holds work up: the cause in a word, then how much it holds up; "wait" stands at the other end alone.
    expect(signWords('holds', 'closed', { count: 403 })).toBe('closed · holds up 403')
    expect(signWords('holds', 'machine', { count: 730 })).toBe('no machine · holds up 730')
    expect(signWords('holds', 'timer', { count: 1 })).toBe('timer · holds up 1')
    expect(signWords('holds', 'closed', { count: 1234 })).toBe('closed · holds up 1,234')
    // "full" was read by one viewer of three: a full shape says how many places are busy, "busy" where it has one or they are not known.
    expect(signWords('holds', 'full', { count: 186, places: 6 })).toBe('all 6 busy · holds up 186')
    expect(signWords('holds', 'full', { count: 83, places: 1 })).toBe('busy · holds up 83')
    expect(signWords('holds', 'full', { count: 83 })).toBe('busy · holds up 83')
    // What holds ONE piece of work up says so too ("closed" alone, beside the inbox's "in line", was doubted by six viewers of six).
    expect(signWords('holds', 'closed', { count: 1 })).toBe('closed · holds up 1')
    expect(signWords('holds', 'full', { count: 1, places: 2 })).toBe('all 2 busy · holds up 1')
    // With no count the cause alone: the stage asks so for a wait the lead has passed, and says how long it lasted after it.
    expect(signWords('holds', 'closed')).toBe('closed')
    expect(signWords('holds', 'full', { places: 2 })).toBe('all 2 busy')
    // What waits: how many; with no number, its cause in a word, and a line is "in line" whatever it waits for.
    expect(signWords('waits', 'machine', { count: 733 })).toBe('733 wait')
    expect(signWords('waits', 'answer', { count: 1 })).toBe('1 waits')
    expect(signWords('waits', 'closed', { line: true })).toBe('in line')
    expect(signWords('waits', 'full', { line: true })).toBe('in line')
    expect(signWords('waits', 'answer')).toBe('for an answer')
    expect(signWords('waits', 'machine', { line: false })).toBe('for a machine')
    // "wait" never stands at both ends, and every cause has its words at either end.
    for (const cause of Object.keys(CAUSE_WORD) as WaitCause[]) {
      expect(signWords('holds', cause, { count: 5, places: 3 })).toMatch(/ · holds up 5$/)
      expect(signWords('holds', cause, { count: 5, places: 3 })).not.toMatch(/wait/)
      expect(signWords('waits', cause).length).toBeGreaterThan(0)
      expect(signWords('waits', cause, { line: true })).toBe(WAIT_WORDS.line)
    }
  })

  it('name what holds work up as the legend names each glyph (T2.5)', () => {
    expect(STOP_WORDS).toEqual({
      closed: 'closed',
      full: 'every place taken',
      machine: 'every machine out',
      answer: 'an answer',
      parts: 'the other parts',
      batch: 'a batch that fills',
      timer: 'held on purpose',
      crash: 'a crash',
      budget: 'the budget',
    })
  })
})
