import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { layerPresence, layerStrengths, presenceTargets, resetDive, stepDive } from '../scene/layerDive'
import type { DiveCamera, DiveLatch, LayerStrength, StrengthsNow } from '../scene/layerDive'
import type { Take } from './take'
import { noteStrengths, strengthsAt, TAKE_STRENGTH_LAYERS_MOST, TAKE_STRENGTHS_MOST } from './takeStrength'
import { stillTake } from './takeWrittenTestkit'

/** Three layers of a drawing that is about 1000 wide, 300 apart. */
function stack(): ArchDocument {
  const doc = createDocument()
  doc.settings.layerSpacing = 300
  doc.layers[0].id = 'bottom'
  doc.groundLayerId = 'bottom'
  doc.layers.push(createLayer('Middle', 1, 'middle'), createLayer('Top', 2, 'top'))
  return doc
}
const LAYERS = ['bottom', 'middle', 'top']
const FAR: DiveCamera = { y: 9000, forwardY: -1 }
const NEAR: DiveCamera = { y: 620, forwardY: -1 }

/** A stage and a recorder of its layers on one clock: frame by frame, and what the stage showed at each. */
function recorded(doc: ArchDocument, reveal = false) {
  const noting = noteStrengths()
  let ms = 0
  const seen: Array<{ ms: number; presence: number[] }> = []
  stepDive(doc, FAR, { dive: true, reveal }, 10, { clean: true }, 0)
  noting.looked(0, layerStrengths(), false)
  return {
    noting,
    seen,
    /** The camera stands here for so many frames, each as long as `frame`. */
    frames(many: number, camera: DiveCamera, latch: DiveLatch, frame = 1000 / 60) {
      for (let at = 0; at < many; at += 1) {
        ms += frame
        stepDive(doc, camera, { dive: true, reveal }, frame / 1000, at === 0 ? latch : { ...latch, zoom: null, clean: false }, ms)
        seen.push({ ms, presence: LAYERS.map(layerPresence) })
        noting.looked(ms, layerStrengths(), false)
      }
    },
    take: (): Take => ({ ...stillTake(), length: ms, strengths: noting.track() }),
  }
}
const presenceAt = (take: Take, ms: number): number[] => {
  const strengths = strengthsAt(take, ms)!
  return LAYERS.map((id) => strengths.filter(({ layer }) => layer === id).reduce((_, one) => one.fade * one.shown, 1))
}
/** The most by which the take differs from the stage in any of its frames. */
const apart = ({ seen, take }: ReturnType<typeof recorded>): number => Math.max(...seen.flatMap(({ ms, presence }) => presenceAt(take(), ms).map((value, at) => Math.abs(value - presence[at]))))

const one = (layer: string, fade: number, fadeTo = fade, shown = 1, shownTo = shown): LayerStrength => ({ layer, fade, fadeTo, shown, shownTo })
const stood = (at: number, ...strengths: LayerStrength[]): StrengthsNow => ({ at, strengths })

beforeEach(resetDive)
afterEach(resetDive)

describe('how strong the layers of a take were', () => {
  it('is one entry at the press where nothing fades, however long the take', () => {
    const stage = recorded(stack())
    stage.frames(600, FAR, {})
    expect(stage.noting.track()).toEqual([{ ms: 0, is: [] }])
    expect(strengthsAt(stage.take(), 5000)).toEqual([])
  })

  it('is one entry for a fade that takes many pictures, and says each of them', () => {
    const stage = recorded(stack())
    stage.frames(6, FAR, {})
    stage.frames(120, NEAR, { zoom: 'in' })
    expect(layerPresence('top')).toBeLessThan(0.01)
    expect(stage.noting.track()).toHaveLength(2)
    expect(apart(stage)).toBeLessThan(0.02)
  })

  it('keeps the layers whole where the camera was put close in, and faint where only a zoom left them so', () => {
    const doc = stack()
    expect(presenceTargets(doc, NEAR).get('top')).toBe(0)
    const stage = recorded(doc)
    stage.frames(60, NEAR, { clean: true })
    expect(presenceAt(stage.take(), 900)).toEqual([1, 1, 1])
    stage.frames(60, NEAR, { zoom: 'in', protect: new Set(['bottom', 'middle']) })
    const end = stage.seen.at(-1)!
    expect([end.presence[1], end.presence[2] < 0.01]).toEqual([1, true])
    expect(apart(stage)).toBeLessThan(0.02)
    expect(presenceAt(stage.take(), end.ms)).toEqual(end.presence)
  })

  it('says how far a layer was revealed beside how faint it was', () => {
    const stage = recorded(stack(), true)
    expect(stage.noting.track()[0].is).toEqual([one('bottom', 1, 1, 0), one('middle', 1, 1, 0)])
    stage.frames(6, FAR, {})
    stage.frames(90, NEAR, { zoom: 'in' })
    const end = strengthsAt(stage.take(), stage.seen.at(-1)!.ms)!
    expect(end.find(({ layer }) => layer === 'middle')?.shown).toBe(1)
    expect(end.find(({ layer }) => layer === 'top')).toEqual(one('top', 0))
    expect(apart(stage)).toBeLessThan(0.02)
  })

  it('follows a page that draws few frames, which eases more slowly than the clock', () => {
    const stage = recorded(stack())
    for (let turn = 0; turn < 12; turn += 1) stage.frames(1, NEAR, { zoom: 'in' }, 1000 / 60)
    const slow = noteStrengths()
    slow.looked(0, stood(0), false)
    slow.looked(300, stood(300, one('top', 0.7, 0)), false)
    slow.looked(700, stood(700, one('top', 0.5, 0)), false)
    expect(slow.track().map(({ ms }) => ms)).toEqual([0, 300, 700])
  })

  it('is the same at a moment that is pulled to from either side', () => {
    const stage = recorded(stack())
    stage.frames(40, NEAR, { zoom: 'in' })
    stage.frames(40, FAR, { zoom: 'out' })
    const [take, moments] = [stage.take(), stage.seen.map(({ ms }) => ms)]
    const forth = moments.map((ms) => presenceAt(take, ms))
    expect(moments.toReversed().map((ms) => presenceAt(take, ms)).toReversed()).toEqual(forth)
  })

  it('is not said by a take without the track', () => {
    expect([strengthsAt(stillTake(), 100), strengthsAt({ ...stillTake(), strengths: [] }, 100)]).toEqual([null, null])
  })
})

describe('when an entry is made', () => {
  it('is never twice in a thirtieth of a second, but at Stop', () => {
    const noting = noteStrengths()
    noting.looked(0, stood(-500), false)
    noting.looked(20, stood(20, one('top', 0.5)), false)
    expect(noting.track()).toHaveLength(1)
    noting.looked(30, stood(20, one('top', 0.5)), true)
    expect(noting.track()).toEqual([{ ms: 0, is: [] }, { ms: 20, is: [one('top', 0.5)] }])
  })

  it('is where the layers come to rest at another number, however near it is', () => {
    const noting = noteStrengths()
    noting.looked(0, stood(0, one('top', 0.5, 0.41)), false)
    noting.looked(900, stood(900, one('top', 0.405)), false)
    noting.looked(1000, stood(900, one('top', 0.405)), false)
    expect(noting.track().map(({ ms }) => ms)).toEqual([0, 900])
  })

  it('is the moment at which a drawing came, once the stage has drawn it, however short the gap', () => {
    const noting = noteStrengths()
    noting.looked(0, stood(0, one('top', 0)), false)
    noting.looked(20, null, false)
    noting.looked(36, null, false)
    noting.looked(52, stood(50, one('shelf', 1, 1, 0)), false)
    expect(noting.track()).toEqual([{ ms: 0, is: [one('top', 0)] }, { ms: 20, is: [one('shelf', 1, 1, 0)] }])
    noting.looked(100, null, false)
    noting.looked(116, stood(110, one('shelf', 1, 1, 0)), false)
    noting.looked(400, stood(400), false)
    expect(noting.track().at(-1)).toEqual({ ms: 400, is: [] })
  })

  it('leaves no track of a take that met a bound', () => {
    const rows = noteStrengths()
    for (let at = 0; at < TAKE_STRENGTHS_MOST; at += 1) rows.looked(at * 40, stood(at * 40, one('top', at % 2)), false)
    expect(rows.track()).toHaveLength(TAKE_STRENGTHS_MOST)
    rows.looked(1e6, stood(1e6, one('top', 0.5)), false)
    expect(rows.track()).toEqual([])
    const layers = noteStrengths()
    const many = (fade: number) => Array.from({ length: 200 }, (_, at) => one(`l${at}`, fade))
    for (let at = 0; at * 200 < TAKE_STRENGTH_LAYERS_MOST; at += 1) layers.looked(at * 40, stood(at * 40, ...many((at % 2) / 2)), false)
    expect(layers.track()).toEqual([])
  })
})
