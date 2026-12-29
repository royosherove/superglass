import { afterEach, describe, expect, it } from 'vitest'
import type { CameraPose } from '../model/types'
import { REST_MS } from '../peek/rule'
import type { At, Take } from '../record/take'
import { stillTake } from '../record/takeWrittenTestkit'
import { diveWay, layersLaid as laidNow, setDiveWay, setLayersLaid } from '../scene/layerDive'
import { layersLaid, viewOutLaid, viewsOut } from './viewOut'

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

afterEach(() => (setDiveWay(null), setLayersLaid(null)))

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

describe('what the layers of a recording are drawn by', () => {
  const faint = { layer: went.drawing.layers[0].id, fade: 0.5, fadeTo: 0, shown: 1, shownTo: 1 }

  it('is how strong each was where the recording notes it, and the way of its camera is not asked', () => {
    const laid = layersLaid({ ...went, strengths: [{ ms: 0, is: [] }, { ms: 1000, is: [faint] }] })!
    laid.at(1400)
    expect([diveWay(), laidNow()![0].fade < 0.05]).toEqual([null, true])
    laid.at(1000)
    expect(laidNow()).toEqual([faint])
    laid.at(200)
    expect(laidNow()).toEqual([])
    laid.back()
    expect(laidNow()).toBeNull()
  })

  it('is one object for as long as nothing of it changes', () => {
    const laid = layersLaid({ ...went, strengths: [{ ms: 0, is: [{ ...faint, fadeTo: 0.5 }] }] })!
    laid.at(100)
    const now = laidNow()
    laid.at(3000)
    expect(laidNow()).toBe(now)
  })

  it('is the way of the camera where the recording does not note it, and nothing where no view went out', () => {
    layersLaid(went)!.at(1400)
    expect([diveWay()?.out, laidNow()]).toEqual([true, null])
    expect(layersLaid({ ...went, card: undefined })).toBeNull()
  })

  it('stands for the diagram before and the one that comes too, a frame round the change between them', () => {
    const drawing = went.drawing
    const inside = { ...drawing, openDiagramId: 'g', layers: [{ ...drawing.layers[0], id: 'shelf' }] }
    const shelf = { ...faint, layer: 'shelf', fade: 0, fadeTo: 0 }
    const laid = layersLaid({ ...went, states: [{ ms: 1000.5, is: inside }], strengths: [{ ms: 0, is: [{ ...faint, fadeTo: 0.5 }] }, { ms: 1000, is: [shelf] }] })!
    const names = (ms: number) => (laid.at(ms), laidNow()!.map(({ layer, fade }) => [layer, fade]))
    const [outer, inner] = [[faint.layer, 0.5], ['shelf', 0]]
    expect([names(500), names(950), names(1010)]).toEqual([[outer], [outer, inner], [inner, outer]])
    laid.back()
    expect(names(1010)).toEqual([inner])
  })

  it('lets the layers of a diagram go once another diagram than the one after it is shown', () => {
    const drawing = went.drawing
    const inside = (id: string) => ({ ...drawing, openDiagramId: id, layers: [{ ...drawing.layers[0], id }] })
    const faintest = (layer: string) => ({ ...faint, layer })
    const ways = ['one', 'two', 'three']
    const laid = layersLaid({ ...went, states: ways.map((id, at) => ({ ms: 1000 * (at + 1), is: inside(id) })), strengths: [{ ms: 0, is: [faint] }, ...ways.map((id, at) => ({ ms: 1000 * (at + 1), is: [faintest(id)] }))] })!
    const names = (ms: number) => (laid.at(ms), laidNow()!.map(({ layer }) => layer))
    expect([names(500), names(1500), names(2500), names(2600), names(3500)]).toEqual([[faint.layer], ['one', faint.layer], ['two', 'one'], ['two', 'one'], ['three', 'two']])
    laid.back()
  })
})
