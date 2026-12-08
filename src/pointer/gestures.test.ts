import { describe, expect, it } from 'vitest'
import { ACTIONS, areDefaults, CLICK_TRAVEL, DEFAULT_GESTURES, give, holder, leftDragOnEmpty, offered, read, rightDragDoes, stillAClick } from './gestures'
import type { Action, Gesture, Gestures } from './gestures'

const GESTURES: readonly Gesture[] = ['drag', 'modDrag', 'rightDrag']

/** Every way of writing three gestures on three actions, valid or not: twenty-seven. */
const EVERY_TABLE: Gestures[] = GESTURES.flatMap((pan) => GESTURES.flatMap((orbit) => GESTURES.map((box) => ({ pan, orbit, box }))))

function valid(gestures: Gestures): boolean {
  return new Set(Object.values(gestures)).size === 3 && gestures.box !== 'rightDrag'
}

const ARRANGEMENTS = EVERY_TABLE.filter(valid)

describe('the table of gestures', () => {
  it('has the owner’s defaults: a drag pans, a right drag orbits, Cmd + drag draws the box', () => {
    expect(DEFAULT_GESTURES).toEqual({ pan: 'drag', orbit: 'rightDrag', box: 'modDrag' })
  })

  it('has four arrangements: every one with three gestures on three actions and the box on the left button', () => {
    expect(ARRANGEMENTS).toHaveLength(4)
    expect(ARRANGEMENTS).toContainEqual(DEFAULT_GESTURES)
  })

  it('offers the box the two left gestures only, and the other two actions all three', () => {
    expect(offered('box')).toEqual(['drag', 'modDrag'])
    expect(offered('pan')).toEqual(GESTURES)
    expect(offered('orbit')).toEqual(GESTURES)
  })

  it('knows the defaults from the three other arrangements, however the table was made', () => {
    expect(ARRANGEMENTS.filter(areDefaults)).toEqual([DEFAULT_GESTURES])
    expect(areDefaults({ ...DEFAULT_GESTURES })).toBe(true)
  })

  it('names the one action that stands on each gesture, in every arrangement', () => {
    for (const gestures of ARRANGEMENTS) for (const action of ACTIONS) expect(holder(gestures, gestures[action])).toBe(action)
  })
})

describe('read', () => {
  it('answers each of the twenty-seven tables as itself when it is an arrangement, and as the defaults otherwise', () => {
    for (const table of EVERY_TABLE) expect(read(table)).toEqual(valid(table) ? table : DEFAULT_GESTURES)
  })

  it('answers the defaults for what is no table at all', () => {
    for (const kept of [null, undefined, 'drag', 7, [], {}, { pan: 'drag' }, { pan: 'drag', orbit: 'rightDrag', box: 'wheel' }]) {
      expect(read(kept)).toBe(DEFAULT_GESTURES)
    }
  })

  it('keeps nothing but the three actions of what was kept', () => {
    expect(read({ ...DEFAULT_GESTURES, zoom: 'wheel' })).toEqual(DEFAULT_GESTURES)
  })
})

describe('give', () => {
  const everyGift = ARRANGEMENTS.flatMap((from) => ACTIONS.flatMap((action) => GESTURES.map((gesture) => ({ from, action, gesture }))))

  it('always answers an arrangement: never two actions on one gesture, never the box on the right button', () => {
    for (const { from, action, gesture } of everyGift) expect(valid(give(from, action, gesture).gestures)).toBe(true)
  })

  it('puts the action on the gesture it was given whenever that gesture is offered to it', () => {
    for (const { from, action, gesture } of everyGift) {
      const expected = offered(action).includes(gesture) ? gesture : from[action]
      expect(give(from, action, gesture).gestures[action]).toBe(expected)
    }
  })

  it('names exactly the other actions that stand on another gesture than before', () => {
    for (const { from, action, gesture } of everyGift) {
      const { gestures, moved } = give(from, action, gesture)
      expect(moved).toEqual(ACTIONS.filter((other) => other !== action && gestures[other] !== from[other]))
    }
  })

  it('changes nothing, and says nothing moved, for the gesture an action has already and for one it is not offered', () => {
    for (const from of ARRANGEMENTS) {
      for (const action of ACTIONS) expect(give(from, action, from[action])).toEqual({ gestures: from, moved: [] })
      expect(give(from, 'box', 'rightDrag')).toEqual({ gestures: from, moved: [] })
    }
  })

  it('swaps: the action that held the gesture takes the giver’s old one', () => {
    expect(give(DEFAULT_GESTURES, 'box', 'drag')).toEqual({ gestures: { pan: 'modDrag', orbit: 'rightDrag', box: 'drag' }, moved: ['pan'] })
    expect(give(DEFAULT_GESTURES, 'pan', 'rightDrag')).toEqual({ gestures: { pan: 'rightDrag', orbit: 'drag', box: 'modDrag' }, moved: ['orbit'] })
  })

  it('moves all three where a swap would put the box on the right button', () => {
    expect(give(DEFAULT_GESTURES, 'orbit', 'modDrag')).toEqual({ gestures: { pan: 'rightDrag', orbit: 'modDrag', box: 'drag' }, moved: ['pan', 'box'] })
  })

  it('reaches every arrangement from the defaults, and the defaults from every arrangement', () => {
    const reach = (from: Gestures): Gestures[] => {
      const seen = [from]
      for (const table of seen) {
        for (const action of ACTIONS) {
          for (const gesture of GESTURES) {
            const next = give(table, action, gesture).gestures
            if (!seen.some((other) => JSON.stringify(other) === JSON.stringify(next))) seen.push(next)
          }
        }
      }
      return seen
    }
    expect(reach(DEFAULT_GESTURES)).toHaveLength(ARRANGEMENTS.length)
    for (const from of ARRANGEMENTS) expect(reach(from)).toContainEqual(DEFAULT_GESTURES)
  })
})

describe('what a press begins', () => {
  it('begins, for the left button on an empty place, the action on the plain drag, or with Cmd the one on Cmd + drag', () => {
    for (const table of ARRANGEMENTS) {
      const on = (gesture: Gesture): Action => ACTIONS.find((action) => table[action] === gesture) as Action
      expect(leftDragOnEmpty(table, false)).toBe(on('drag'))
      expect(leftDragOnEmpty(table, true)).toBe(on('modDrag'))
    }
    expect(leftDragOnEmpty(DEFAULT_GESTURES, false)).toBe('pan')
    expect(leftDragOnEmpty(DEFAULT_GESTURES, true)).toBe('box')
  })

  it('gives the right button the action that stands on it, which is never the box', () => {
    expect(rightDragDoes(DEFAULT_GESTURES)).toBe('orbit')
    expect(rightDragDoes({ pan: 'rightDrag', orbit: 'drag', box: 'modDrag' })).toBe('pan')
    for (const table of ARRANGEMENTS) expect(table[rightDragDoes(table)]).toBe('rightDrag')
  })
})

describe('a click', () => {
  it('is a press that travelled no more than 4 px', () => {
    expect(CLICK_TRAVEL).toBe(4)
    expect([0, 3, 4].map(stillAClick)).toEqual([true, true, true])
    expect([4.01, 5, 140].map(stillAClick)).toEqual([false, false, false])
  })
})
