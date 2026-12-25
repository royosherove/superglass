import { describe, expect, it } from 'vitest'
import type { Take, TakeLook } from '../../record/take'
import { stillTake } from '../../record/takeWrittenTestkit'
import { takeShowsCube } from './takeCube'

const looked = (flat: boolean): TakeLook => ({ flat, projection: 'perspective' })
/** A take that stood flat or in the 3D view at the press, with a look after each hundred milliseconds. */
const take = (press: boolean, ...later: boolean[]): Take => ({ ...stillTake(), look: looked(press), looks: later.map((flat, index) => ({ ms: (index + 1) * 100, is: looked(flat) })) })
const FLAT = true
const IN_3D = false

describe('whether the film of a take can show the view cube', () => {
  it.each([
    ['it stood in the 3D view at the press', take(IN_3D), true],
    ['it stood in the 3D view at the press and turned flat later', take(IN_3D, FLAT), true],
    ['it turned to the 3D view at a later look alone, and back', take(FLAT, FLAT, IN_3D, FLAT), true],
    ['it stood in the 3D view at the press with no camera noted', { ...take(IN_3D), pose: null }, true],
    ['it never stood in the 3D view', take(FLAT, FLAT, FLAT), false],
    ['it stood flat at the press and holds no later look', take(FLAT), false],
  ])('where %s', (_, of, shows) => {
    expect(takeShowsCube(of)).toBe(shows)
  })

  it('is found once a take: a take of 18,000 looks is walked once, and asked a thousand times no look of it is read again', () => {
    let read = 0
    const counted = take(FLAT, ...Array.from({ length: 18_000 }, () => FLAT))
    const looks = counted.looks.map((look) => ({
      ms: look.ms,
      get is() {
        read += 1
        return look.is
      },
    }))
    const of: Take = { ...counted, looks }
    expect([takeShowsCube(of), read]).toEqual([false, 18_000])
    for (let asked = 0; asked < 1000; asked++) takeShowsCube(of)
    expect(read).toBe(18_000)
  })

  it('stops at the first look in the 3D view', () => {
    let read = 0
    const counted = take(FLAT, FLAT, IN_3D, ...Array.from({ length: 500 }, () => FLAT))
    const looks = counted.looks.map((look) => ({
      ms: look.ms,
      get is() {
        read += 1
        return look.is
      },
    }))
    expect([takeShowsCube({ ...counted, looks }), read]).toEqual([true, 2])
  })
})
