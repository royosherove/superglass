import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import type { Take } from '../../record/take'
import { stillTake, yard } from '../../record/takeWrittenTestkit'
import { takeShowsGrid } from './takeGrid'

/** The yard with its grid shown or not. */
const drawn = (showGrid: boolean): ArchDocument => ({ ...yard(), settings: { ...yard().settings, showGrid } })
/** A take on a drawing at the press, with a state after each hundred milliseconds. */
const take = (press: boolean, ...later: boolean[]): Take => ({ ...stillTake(drawn(press)), states: later.map((showGrid, index) => ({ ms: (index + 1) * 100, is: drawn(showGrid) })) })

describe('whether the film of a take can show a grid', () => {
  it.each([
    ['its drawing showed its grid at the press', take(true), true],
    ['its drawing showed its grid at the press and hid it later', take(true, false), true],
    ['its drawing showed its grid in a later state alone', take(false, false, true, false), true],
    ['its drawing never showed its grid', take(false, false, false), false],
    ['its drawing showed no grid at the press and it holds no later state', take(false), false],
  ])('where %s', (_, of, shows) => {
    expect(takeShowsGrid(of)).toBe(shows)
  })

  it('is found once a take: asked again, no state of the take is read', () => {
    let read = 0
    const counted = take(false, ...Array.from({ length: 400 }, () => false))
    const states = counted.states.map((state) => ({
      ms: state.ms,
      get is() {
        read += 1
        return state.is
      },
    }))
    const of: Take = { ...counted, states }
    expect(takeShowsGrid(of)).toBe(false)
    expect(read).toBe(400)
    expect([takeShowsGrid(of), takeShowsGrid(of), read]).toEqual([false, false, 400])
  })
})
