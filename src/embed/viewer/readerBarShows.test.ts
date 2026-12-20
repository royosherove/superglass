import { describe, expect, it } from 'vitest'
import { barStands, hearing, NOTHING_HEARD } from './readerBarShows'
import type { Heard } from './readerBarShows'

/** Whether the bar stands after it has heard these, one after the other. */
const standsAfter = (...heard: Heard[]): boolean => barStands(heard.reduce(hearing, NOTHING_HEARD))

describe('when the bar of a reader stands', () => {
  it('not before it has heard anything', () => {
    expect(standsAfter()).toBe(false)
  })

  it('while the pointer is over the frame, and no longer', () => {
    expect([standsAfter('pointer over'), standsAfter('pointer over', 'pointer away')]).toEqual([true, false])
  })

  it('while a control has the focus that the keyboard gave it, wherever the pointer is', () => {
    expect([standsAfter('focus by the keyboard'), standsAfter('focus by the keyboard', 'focus gone')]).toEqual([true, false])
  })

  it('after a touch until it has rested', () => {
    expect([standsAfter('touch'), standsAfter('touch', 'touch rested')]).toEqual([true, false])
  })

  it('for any one of the three: the pointer that leaves does not take a bar away that the keyboard holds', () => {
    expect(standsAfter('pointer over', 'focus by the keyboard', 'pointer away')).toBe(true)
  })

  it('counts each touch, so that the rest is reckoned from the last', () => {
    expect(['touch', 'touch', 'touch'].reduce((heard, next) => hearing(heard, next as Heard), NOTHING_HEARD).touches).toBe(3)
  })

  it('answers with what it was handed where a thing heard changes nothing', () => {
    const over = hearing(NOTHING_HEARD, 'pointer over')
    expect([hearing(over, 'pointer over') === over, hearing(NOTHING_HEARD, 'pointer away') === NOTHING_HEARD]).toEqual([true, true])
  })
})
