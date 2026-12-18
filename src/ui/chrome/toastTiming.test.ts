import { describe, expect, it } from 'vitest'
import { messageLife } from '../../store/uiStore'
import { MAX_READING_MS, MIN_READING_MS, OFFER_READING_MS, overflow, readingTime, wasPushedOut, wasTakenBack } from './toastTiming'

describe('readingTime', () => {
  it('gives a short message the minimum, well over the three seconds it used to get', () => {
    expect(readingTime('Copied.', 'info')).toBe(MIN_READING_MS)
    expect(readingTime('Copied.', 'success')).toBe(4000)
  })

  it('gives a message that offers a command twelve seconds at the least, as long as the store keeps it', () => {
    expect(readingTime('Made a Sankey from 8 rows.', 'info', true)).toBe(OFFER_READING_MS)
    expect(OFFER_READING_MS).toBe(messageLife('Made a Sankey from 8 rows.', 'info', true))
    expect(readingTime('x'.repeat(1000), 'info', true)).toBe(MAX_READING_MS)
    expect(readingTime('Made a Sankey from 8 rows.', 'info')).toBe(MIN_READING_MS)
  })

  it('grows with the length of the message', () => {
    const hidden = 'The interface is hidden. Press Cmd+\\ to bring it back.'
    const throwaway =
      'Changes to this example are not kept in the browser, because it was opened from a link. Save it to a file (Cmd+S) to keep them.'
    expect(readingTime(hidden, 'info')).toBe(4000)
    expect(readingTime(throwaway, 'info')).toBe(throwaway.length * 60)
    // 26 words: about six and a half seconds to read at 238 words a minute.
    expect(readingTime(throwaway, 'info')).toBeGreaterThan(6500)
  })

  it('stops growing at some point', () => {
    expect(readingTime('word '.repeat(400), 'info')).toBe(MAX_READING_MS)
  })

  it('keeps an error until it is dismissed, whatever its length', () => {
    expect(readingTime('No.', 'error')).toBeNull()
    expect(readingTime('This browser is not letting Superglass keep your work between visits.', 'error')).toBeNull()
  })
})

describe('wasTakenBack', () => {
  it('tells a message that was replaced or dismissed from one the store timed out, by how long the store held it, where nobody heard the store as it left', () => {
    expect(wasTakenBack(0)).toBe(true)
    expect(wasTakenBack(1200)).toBe(true)
    expect(wasTakenBack(3200)).toBe(false)
    expect(wasTakenBack(6000)).toBe(false)
  })

  it('takes a message of any age for taken back when the store’s own timer did not let go of it', () => {
    expect(wasTakenBack(400, false)).toBe(true)
    expect(wasTakenBack(5000, false)).toBe(true)
    expect(wasTakenBack(60_000, false)).toBe(true)
  })

  it('takes a message the store’s own timer let go of for run out, whatever the clocks make of its age', () => {
    expect(wasTakenBack(3100, true)).toBe(false)
    expect(wasTakenBack(3200, true)).toBe(false)
    expect(wasTakenBack(11_950, true)).toBe(false)
  })
})

describe('wasPushedOut', () => {
  it('tells a message that made way in a full store from one that was taken back', () => {
    // An error (1), then four more messages: the store holds four, all newer.
    expect(wasPushedOut(1, [2, 3, 4, 5], 4)).toBe(true)
    expect(wasPushedOut(1, [2, 3, 4, 5], 1)).toBe(true)
    // Replaced by a newer message (the theme switch does this): the store is not full.
    expect(wasPushedOut(1, [2], 1)).toBe(false)
    // Dismissed with nothing new: taken back.
    expect(wasPushedOut(4, [1, 2, 3], 0)).toBe(false)
    // Taken out of the middle of a full store while a new one came in: older ones are still there.
    expect(wasPushedOut(3, [1, 2, 4, 5], 1)).toBe(false)
  })
})

describe('overflow', () => {
  const plain = { leaving: false, sticky: false }
  const sticky = { leaving: false, sticky: true }
  const leaving = { leaving: true, sticky: false }
  const error = { leaving: false, sticky: true, error: true }

  it('lets everything stay while there is room', () => {
    expect(overflow([plain, sticky, plain, plain])).toEqual([])
    expect(overflow([leaving, plain, plain, plain, plain])).toEqual([])
  })

  it('lets go of the oldest message that goes by itself first', () => {
    expect(overflow([plain, plain, plain, plain, plain])).toEqual([0])
    expect(overflow([sticky, plain, plain, plain, plain])).toEqual([1])
    expect(overflow([sticky, plain, sticky, plain, plain, plain])).toEqual([1, 3])
  })

  it('lets go of the oldest waiting message only when all of them wait', () => {
    expect(overflow([sticky, sticky, sticky, sticky, sticky])).toEqual([0])
    expect(overflow([sticky, sticky, plain, sticky, sticky, sticky])).toEqual([0, 2])
  })

  it('keeps an error to the last, however old it is', () => {
    // Five messages brought back to be read again, the oldest of them an error.
    expect(overflow([error, sticky, sticky, sticky, sticky])).toEqual([1])
    expect(overflow([error, plain, plain, plain, plain])).toEqual([1])
    // Only errors left to choose from: the oldest goes.
    expect(overflow([error, error, error, error, error])).toEqual([0])
  })
})
