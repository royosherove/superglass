import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { View } from '../math'
import type { CameraHand } from './hand'
import { homeIsAPlace, mayKeepView, owedAtHome, readoutAtGoal, standsAt, wayHome } from './viewKept'
import type { KeepAsk, ReadoutAsk } from './viewKept'

const EITHER = [false, true] as const
const HANDS: readonly CameraHand[] = ['free', 'step', 'work']

/** A camera that is the person's and at rest: the one state in which a view may be kept. */
const AT_REST: KeepAsk = { hand: 'free', exporting: false, arriving: false, dragging: false, gliding: false, easing: false, fingers: 0 }

const view = (over: Partial<View> = {}): View => ({ target: new Vector3(10, 0, -20), azimuth: 0.6, polar: 0.9, scale: 0.5, perspective: 1, flat: 0, ...over })

describe('whether a view may be kept now (rule 2)', () => {
  it('is yes for a camera that is the person’s and at rest', () => {
    expect(mayKeepView(AT_REST)).toBe(true)
  })

  it.each<[string, Partial<KeepAsk>]>([
    ['the playback holds the camera on the step in hand', { hand: 'step' }],
    ['the playback follows a piece of work', { hand: 'work' }],
    ['a capture renders', { exporting: true }],
    ['a diagram is on its way onto the stage', { arriving: true }],
    ['a drag is in hand', { dragging: true }],
    ['a turn of the wheel still glides', { gliding: true }],
    ['the controls still ease after a drag', { easing: true }],
    ['a finger is down on the stage', { fingers: 1 }],
  ])('is no while %s', (_, over) => {
    expect(mayKeepView({ ...AT_REST, ...over })).toBe(false)
  })

  it('is yes in exactly one of the 384 states: no second thing makes up for a first', () => {
    let kept = 0
    for (const hand of HANDS)
      for (const exporting of EITHER)
        for (const arriving of EITHER)
          for (const dragging of EITHER)
            for (const gliding of EITHER)
              for (const easing of EITHER)
                for (const fingers of [0, 1, 2, 3]) {
                  const ask = { hand, exporting, arriving, dragging, gliding, easing, fingers }
                  const atRest = hand === 'free' && !exporting && !arriving && !dragging && !gliding && !easing && fingers === 0
                  expect(mayKeepView(ask), JSON.stringify(ask)).toBe(atRest)
                  if (atRest) kept++
                }
    expect(kept).toBe(1)
  })
})

describe('what the zoom’s read-out says where the camera is going (rule 1)', () => {
  const ask = (over: Partial<ReadoutAsk>): ReadoutAsk => ({ placing: false, parallel: false, zooming: false, shown: 0.4, scaleNow: 0.5, scaleGoal: 0.5, ...over })

  it('is what it says now through the lens at rest, where it is not the camera’s own scale', () => {
    expect(readoutAtGoal(ask({}))).toBe(0.4)
  })

  it('is what it says now with a least move, a pan or an orbit in the air: none of them is a zoom', () => {
    expect(readoutAtGoal(ask({ scaleNow: 0.5, scaleGoal: 0.25 }))).toBe(0.4)
  })

  it('is on its way with a zoom from the keys in the air, by the factor the camera still has to go', () => {
    expect(readoutAtGoal(ask({ zooming: true, scaleNow: 0.5, scaleGoal: 0.75 }))).toBeCloseTo(0.6, 12)
  })

  it('is the camera’s own scale on arrival (null) for a camera that is being sent somewhere and for a parallel one', () => {
    for (const zooming of EITHER) {
      expect(readoutAtGoal(ask({ placing: true, zooming }))).toBeNull()
      expect(readoutAtGoal(ask({ parallel: true, zooming }))).toBeNull()
    }
  })
})

describe('whether home is still a place (rule 5)', () => {
  const kept = { view: view(), stage: { width: 1280, height: 720 } }
  const look = { perspective: 1, flat: 0 }

  it('is yes on a stage of the size and the look it had', () => {
    expect(homeIsAPlace(kept, { width: 1280, height: 720 }, look)).toBe(true)
  })

  it('is no on a stage a pixel wider or lower, in every one of 200 sizes', () => {
    for (let i = 1; i <= 100; i++) {
      expect(homeIsAPlace(kept, { width: 1280 + i, height: 720 }, look)).toBe(false)
      expect(homeIsAPlace(kept, { width: 1280, height: 720 - i }, look)).toBe(false)
    }
  })

  it('is no from another look: the flat view, or without the lens', () => {
    expect(homeIsAPlace(kept, kept.stage, { perspective: 0, flat: 0 })).toBe(false)
    expect(homeIsAPlace(kept, kept.stage, { perspective: 0, flat: 1 })).toBe(false)
  })
})

describe('whether a framing is owed once the view is home (rule 4)', () => {
  it('is owed where shapes arrived while the view was kept and the framing is the automatic one, and only there, but for what was owed already', () => {
    for (const owed of EITHER)
      for (const autoFit of EITHER)
        for (const arrived of EITHER) expect(owedAtHome({ owed, autoFit, arrived }), JSON.stringify({ owed, autoFit, arrived })).toBe(owed || (arrived && autoFit))
  })

  it('leaves a view a person placed owing nothing, whatever arrived', () => {
    expect(owedAtHome({ owed: false, autoFit: false, arrived: true })).toBe(false)
  })
})

describe('whether a camera at rest stands at a view already', () => {
  it('is yes at the view itself, and whole turns apart', () => {
    const home = view()
    expect(standsAt(view(), home)).toBe(true)
    for (let turns = -3; turns <= 3; turns++) expect(standsAt(view({ azimuth: 0.6 + turns * Math.PI * 2 }), home), `${turns} turns`).toBe(true)
  })

  it.each<[string, Partial<View>]>([
    ['a hundredth of a pixel aside', { target: new Vector3(10.02, 0, -20) }],
    ['turned by a millionth', { azimuth: 0.600001 }],
    ['tilted by a millionth', { polar: 0.900001 }],
    ['a millionth closer', { scale: 0.5000005 }],
    ['through another lens', { perspective: 0 }],
    ['in the flat look', { flat: 1 }],
  ])('is no %s', (_, over) => {
    expect(standsAt(view(over), view())).toBe(false)
  })
})

describe('a way home', () => {
  it('is open until it is resolved, and answers whoever waits for it', async () => {
    const home = wayHome()
    let landed = false
    void home.landed.then(() => {
      landed = true
    })
    await Promise.resolve()
    expect(landed).toBe(false)
    home.resolve()
    await home.landed
    expect(landed).toBe(true)
  })
})
