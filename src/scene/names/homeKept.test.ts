import { describe, expect, it } from 'vitest'
import { homeAtRest } from './homeKept'
import type { HomeKept } from './homeKept'
import type { NamePlace } from './nameRules'

const at = (place: NamePlace, more: { out?: number; twoLines?: true } = {}) => ({ place, ...more })
const kept = (home: NamePlace | null, more: Partial<HomeKept> = {}): HomeKept => ({ home, homeOut: 0, homeOnTwo: null, aside: null, ...more })

describe('where a name goes back to from a rest on', () => {
  it('is where it stands, in a drawing with no bar by hand', () => {
    expect(homeAtRest({ was: kept('left'), put: at('right', { out: 2 }), atHome: true, asLaid: undefined })).toEqual(kept('right', { homeOut: 2 }))
    expect(homeAtRest({ was: kept('left', { aside: 'toolbar' }), put: at('right'), atHome: false, asLaid: undefined })).toEqual(kept('right'))
    expect(homeAtRest({ was: kept('left'), put: null, atHome: true, asLaid: undefined })).toEqual(kept(null))
  })

  it('is kept apart for a name that stands on two lines', () => {
    expect(homeAtRest({ was: kept(null), put: at('left', { twoLines: true }), atHome: true, asLaid: undefined })).toEqual(kept(null, { homeOnTwo: 'left' }))
  })

  it('stays the place that a bar by hand keeps from it, whether the name stands elsewhere or does not show', () => {
    for (const put of [at('right'), at('under', { twoLines: true }), null])
      expect(homeAtRest({ was: kept('left', { homeOut: 1 }), put, atHome: true, asLaid: 'left' })).toEqual(kept('left', { homeOut: 1, aside: 'taken' }))
  })

  it('is its own place again once it stands there', () => {
    for (const asLaid of ['left', undefined] as const) expect(homeAtRest({ was: kept('left', { aside: 'taken' }), put: at('left'), atHome: true, asLaid })).toEqual(kept('left'))
  })

  it('is the side as laid in another view for a name that stood aside, and where it stands for one that did not', () => {
    for (const aside of ['toolbar', 'taken'] as const)
      expect(homeAtRest({ was: kept('left', { homeOut: 1, aside }), put: at('right'), atHome: false, asLaid: 'under' })).toEqual(kept('under', { aside: 'taken' }))
    expect(homeAtRest({ was: kept('left'), put: at('right'), atHome: false, asLaid: 'under' })).toEqual(kept('right'))
  })
})
