import { afterEach, describe, expect, it } from 'vitest'
import type { CameraPose } from '../model/types'
import { REST_MS } from '../peek/rule'
import type { At, Take } from '../record/take'
import { stillTake } from '../record/takeWrittenTestkit'
import { diveWay, setDiveWay } from '../scene/layerDive'
import { viewOutLaid, viewsOut } from './viewOut'

const pose = (x: number, y: number): CameraPose => ({ position: [x, y, 100], target: [x, 0, 0], projection: 'perspective', zoom: 1 })
const HOME = pose(0, 1000)
const noted = (ms: number, x: number, y = 400): At<CameraPose> => ({ ms, is: pose(x, y) })
const homeAt = (ms: number): At<CameraPose> => ({ ms, is: pose(0, 1000) })
const card = (ms: number, neighbour: string | null = null): NonNullable<Take['card']>[number] => ({ ms, is: { kind: 'shape', id: 'crane', stands: 'corner', neighbour } })
const gone = (ms: number): NonNullable<Take['card']>[number] => ({ ms, is: null })
const takeOf = (over: Partial<Take>): Take => ({ ...stillTake(), look: { flat: false, projection: 'perspective' }, pose: HOME, length: 6000, ...over })

/** The hand is on a neighbour from 1,000 to 2,000; the view goes out at 1,320 and is home at 2,460. */
const OUT = [noted(1320, 5), noted(1700, 80), noted(2030, 80), noted(2250, 20), homeAt(2460)]
const went = takeOf({ card: [card(500), card(1000, 'shed'), card(2000), gone(2900)], poses: OUT })

afterEach(() => setDiveWay(null))

describe('when the view was out in a recording', () => {
  it('is from the first pose after the rest of the hand until the camera is home', () => {
    expect(viewsOut(went)).toEqual([{ from: 1320, until: 2460 }])
  })

  it('is so where the card went with the hand, and the view came home after it', () => {
    expect(viewsOut({ ...went, card: [card(500), card(1000, 'shed'), gone(2000)] })).toEqual([{ from: 1320, until: 2460 }])
  })

  it('is one time where the hand goes from one neighbour to the next, and where it is back before the view is home', () => {
    const next = { ...went, card: [card(500), card(1000, 'shed'), card(1500, 'dock'), card(2000), gone(2900)] }
    expect(viewsOut(next)).toEqual([{ from: 1320, until: 2460 }])
    const again = { ...went, card: [card(1000, 'shed'), card(1500), card(1650, 'shed'), card(2000)] }
    expect(viewsOut(again)).toEqual([{ from: 1320, until: 2460 }])
  })

  it('is twice where the view was home between', () => {
    const twice = { ...went, card: [...went.card!, card(3000, 'shed'), card(4000)], poses: [...OUT, noted(3400, 9), homeAt(4300)] }
    expect(viewsOut(twice)).toEqual([{ from: 1320, until: 2460 }, { from: 3400, until: 4300 }])
  })

  it('is never where the hand only crossed a neighbour, and the camera moved later', () => {
    expect(viewsOut({ ...went, card: [card(1000, 'shed'), card(1000 + REST_MS - 50), gone(1290)], poses: [noted(1320, 5), noted(1700, 80)] })).toEqual([])
  })

  it('ends with the pointing where the camera does not come home: the person took it', () => {
    expect(viewsOut({ ...went, poses: [noted(1320, 5), noted(1700, 80), noted(2050, 90), noted(3000, 95)] })).toEqual([{ from: 1320, until: 2000 }])
  })

  it('lasts to the end where Stop was pressed with the view out, or on its way home', () => {
    expect(viewsOut({ ...went, length: 1900, card: [card(500), card(1000, 'shed')], poses: OUT.slice(0, 2) })).toEqual([{ from: 1320, until: Infinity }])
    expect(viewsOut({ ...went, length: 2300, card: [card(500), card(1000, 'shed'), gone(2000)], poses: OUT.slice(0, 4) })).toEqual([{ from: 1320, until: Infinity }])
  })

  it('looks at no pose more than a few times, however often the hand comes and goes', () => {
    let looks = 0
    const COUNT = 2000
    const poses = Array.from({ length: COUNT }, (_, at) => ({
      ms: 1301 + at / COUNT,
      get is() {
        looks += 1
        return pose(5 + at, 400)
      },
    }))
    const often = Array.from({ length: COUNT }, (_, at) => card(1000 + Math.floor((at * 900) / COUNT), at % 2 ? null : 'shed'))
    expect(viewsOut({ ...went, card: often, poses })).toEqual([{ from: 1301, until: 1899 }])
    expect(looks).toBeLessThan(COUNT * 3)
  })

  it('is never in a recording that names no neighbour or holds no card', () => {
    expect(viewsOut({ ...went, card: [card(500), gone(2900)] })).toEqual([])
    expect(viewsOut({ ...went, card: undefined })).toEqual([])
  })
})

describe('the way of the camera laid for each picture', () => {
  it('leaves the places out at the neighbour out, and says while they stand that the view is out', () => {
    const laid = viewOutLaid({ ...went, poses: [noted(700, 0, 900), ...OUT.slice(0, 4), { ms: 2460, is: pose(0, 900) }, noted(4000, 0, 300)] })!
    const at = (ms: number) => {
      laid.at(ms)
      const way = diveWay()!
      return [Math.round(way.stood[way.upTo - 1].y), way.upTo, way.out]
    }
    expect([0, 700, 1319, 1320, 2459, 2460, 4000].map(at)).toEqual([[1000, 1, false], [900, 2, false], [900, 2, false], [900, 2, true], [900, 2, true], [900, 3, false], [300, 4, false]])
    // A moment that is pulled back to is laid as it was.
    expect(at(1700)).toEqual([900, 2, true])
    laid.back()
    expect(diveWay()).toBeNull()
  })

  it('is one object for as long as nothing of it changes', () => {
    const laid = viewOutLaid(went)!
    laid.at(1400)
    const way = diveWay()
    laid.at(1500)
    expect(diveWay()).toBe(way)
    laid.back()
  })

  it('says how far the camera looks down', () => {
    const laid = viewOutLaid({ ...went, pose: { ...HOME, position: [0, 300, 400] }, poses: [...OUT.slice(0, 4)] })!
    laid.at(0)
    expect(diveWay()!.stood[0]).toEqual({ y: 300, forwardY: -0.6 })
    laid.back()
  })

  it('is nothing for a recording in which no view went out', () => {
    expect(viewOutLaid({ ...went, card: [card(500), gone(2900)] })).toBeNull()
  })
})
