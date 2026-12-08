import { describe, expect, it } from 'vitest'
import { legendHasRoom, LEGEND_LEAST, LEGEND_LINE } from '../legendContent'
import { standsIn } from './room'

/**
 * What of the count stands on Simulate's short card, by the room the legend under it is left.
 * The numbers are the app's own at 1280 x 720: the count's sentence on two lines is 36.4 px, the small line
 * about the expectations 15.4, and the card keeps 4 px between two of its parts.
 */
const SAY = 36.4
const SMALL = 15.4
const GAP = 4
const both = { all: SAY + SMALL, say: SAY }
const one = { all: SAY, say: SAY }

describe('what of the count stands beside the legend (standsIn)', () => {
  it('the legend shows its rows from 64 px: the shell\'s own number', () => {
    expect(LEGEND_LINE + LEGEND_LEAST).toBe(64)
    expect(legendHasRoom(64)).toBe(true)
    expect(legendHasRoom(63)).toBe(false)
  })

  it('everything stands where nothing is measured: a test, the interface hidden, no legend on the stage', () => {
    expect(standsIn(null, GAP, both)).toBe('all')
    expect(standsIn(null, 0, {})).toBe('all')
  })

  it('everything stands where the card with all of it leaves the legend 64 px, to the pixel', () => {
    expect(standsIn(64 + SAY + SMALL + GAP, GAP, both)).toBe('all')
    expect(standsIn(64 + SAY + GAP, GAP, one)).toBe('all')
    expect(standsIn(400, GAP, both)).toBe('all')
  })

  it('the small line gives way first, and the count\'s own sentence stays', () => {
    // A sixty-fourth of a pixel under: the legend floors its room, and 63 px is its title alone.
    expect(standsIn(64 + SAY + SMALL + GAP - 1 / 64, GAP, both)).toBe('say')
    expect(standsIn(64 + SAY + GAP, GAP, both)).toBe('say')
  })

  it('then the block: nothing of the count stands on the short card', () => {
    expect(standsIn(64 + SAY + GAP - 1 / 64, GAP, both)).toBe('none')
    expect(standsIn(64 + SAY + GAP - 1 / 64, GAP, one)).toBe('none')
    expect(standsIn(0, GAP, both)).toBe('none')
    expect(standsIn(-20, GAP, one)).toBe('none')
  })

  it('the second checker\'s two states: with the block out the legend has 92 px, with it 51: the block gives way', () => {
    // emails-filtered after an edit (two sentences, an offer line of two rows), and the mail day at run 4 compared with a what-if.
    expect(standsIn(92, GAP, one)).toBe('none')
    expect(Math.floor(92 - SAY - GAP)).toBe(51)
  })

  it('the state the rule was made for stays as it is: the mail day at run 4 keeps its count beside a legend of 70 px', () => {
    expect(standsIn(70 + SAY + GAP, GAP, one)).toBe('all')
    // And on run 1, where the legend has 123 px beside the count with its small line, nothing gives way.
    expect(standsIn(123 + SAY + SMALL + GAP, GAP, both)).toBe('all')
  })

  it('a form whose height is not known yet is the answer, the fuller first: it is drawn so and measured', () => {
    expect(standsIn(10, GAP, {})).toBe('all')
    expect(standsIn(10, GAP, { all: SAY + SMALL })).toBe('say')
    expect(standsIn(10, GAP, both)).toBe('none')
    // What is known and fits is not asked past.
    expect(standsIn(400, GAP, { all: SAY + SMALL })).toBe('all')
  })

  it('two measures of one length that differ in their last digit give one answer', () => {
    const without = 64 + SAY + GAP
    expect(standsIn(without - 1e-9, GAP, one)).toBe('all')
    expect(standsIn(0.1 + 0.2 + 63.7 + SAY + GAP, GAP, one)).toBe('all')
  })

  it('answers the same whichever form is drawn while it is asked: the block never comes and goes by turns', () => {
    for (let tenth = 0; tenth <= 1400; tenth++) {
      // The legend's room with no block in the card.
      const without = tenth / 10
      const answer = standsIn(without, GAP, both)
      // Drawn as answered, the room is read off the page with the block in, and the block's height put back.
      const drawn = answer === 'all' ? SAY + SMALL + GAP : answer === 'say' ? SAY + GAP : 0
      const read = without - drawn
      expect(standsIn(read + drawn, GAP, both)).toBe(answer)
      // And what stands leaves the legend its rows, or nothing stands.
      if (answer !== 'none') expect(legendHasRoom(Math.floor(read + 0.01))).toBe(true)
    }
  })
})
