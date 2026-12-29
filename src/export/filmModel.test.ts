import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { poseAt, stillTake } from '../record/takeWrittenTestkit'
import type { At, Take } from '../record/take'
import type { ModelNoted } from '../record/takeModel'
import { loadSample } from '../samples'
import { GO_MS, GONE_MS, GROW_MS, POP_MS, REST_MS } from '../scene/miniature/measures'
import { goSize, popSize } from '../scene/miniature/motion'
import { modelAt } from './filmModel'

const doc = loadSample('ai-software-factory') as ArchDocument
const [first, second] = Object.values(doc.nodes).filter((shape) => shape.explodesTo).map(({ id }) => id)
const plain = Object.values(doc.nodes).find((shape) => !shape.explodesTo && shape.kind !== 'zone')!.id

/** A take in 3D on that drawing, in which nothing happened yet. */
const quiet = (): Take => ({ ...stillTake(doc), look: { flat: false, projection: 'perspective' }, length: 6000 })
const over = (ms: number, shape: string, inHand = false): At<ModelNoted> => ({ ms, is: { shape, inHand } })
const none = (ms: number): At<null> => ({ ms, is: null })
const noted = (...model: Array<At<ModelNoted | null>>): Take => ({ ...quiet(), model })
const PICTURES = Array.from({ length: 180 }, (_, index) => (index * 1000) / 30)
/** Over which shape a model stands in the pictures of a film: each stretch by its shape and its first and last picture. */
function stretches(take: Take): Array<[shape: string, from: number, to: number]> {
  const out: Array<[string, number, number]> = []
  let was: string | null = null
  for (const ms of PICTURES) {
    const shape = modelAt(take, ms)?.shape ?? null
    if (shape !== null && shape === was) out[out.length - 1][2] = Math.round(ms)
    else if (shape !== null) out.push([shape, Math.round(ms), Math.round(ms)])
    was = shape
  }
  return out
}

describe('the small model of a take that notes it', () => {
  it('stands from the millisecond at which it came, swells and is then whole', () => {
    const take = noted(over(410, first))
    expect(modelAt(take, 409)).toBeNull()
    expect(modelAt(take, 410)).toMatchObject({ shape: first, came: 410, size: popSize(0, false), turned: 0, grown: 0, inHand: false, goes: false, selected: false })
    expect(modelAt(take, 510)?.size).toBe(popSize(100, false))
    expect(modelAt(take, 410 + POP_MS)?.size).toBe(1)
  })

  it('turns from the moment it is whole, by the milliseconds of the take alone, and turns no more once it goes', () => {
    const take = noted(over(410, first), none(3000))
    expect([410 + POP_MS, 1650, 2650].map((ms) => modelAt(take, ms)?.turned)).toEqual([0, 1000, 2000])
    expect(modelAt(take, 3050)?.turned).toBe(modelAt(take, 2999)!.turned + 1)
  })

  it('shrinks away from the note that it went, and is then none', () => {
    const take = noted(over(410, first), none(3000))
    expect(modelAt(take, 3060)).toMatchObject({ shape: first, came: 410, size: goSize(60, false), goes: true, inHand: false })
    expect(modelAt(take, 3000 + GO_MS)).toBeNull()
  })

  it('gives way at once to the model of another shape', () => {
    const take = noted(over(410, first), over(1000, second))
    expect([modelAt(take, 999)?.shape, modelAt(take, 1000)?.shape, modelAt(take, 1000)?.came]).toEqual([first, second, 1000])
  })

  it('is another one where it comes again over the same shape', () => {
    const take = noted(over(410, first), none(1000), over(1500, first))
    expect([modelAt(take, 900)?.came, modelAt(take, 1600)?.came]).toEqual([410, 1500])
  })

  it('grows in hand, and moves on from as far as it was grown where the hand lets it go half-way', () => {
    const take = noted(over(410, first), over(1000, first, true), over(1090, first), none(4000))
    const grown = (ms: number): number => modelAt(take, ms)!.grown
    expect([grown(1000), modelAt(take, 1050)?.inHand, modelAt(take, 1050)?.came]).toEqual([0, true, 410])
    expect(grown(1050)).toBeGreaterThan(0)
    expect(grown(1089)).toBeGreaterThan(grown(1050))
    expect(grown(1089)).toBeLessThan(1)
    expect(Math.abs(grown(1090) - grown(1089))).toBeLessThan(0.02)
    expect([grown(1090 + GROW_MS), modelAt(take, 1090)?.inHand]).toEqual([0, false])
    expect(modelAt(noted(over(410, first), over(1000, first, true)), 1000 + GROW_MS)?.grown).toBe(1)
  })

  it('is the same at a millisecond in two films, and after the film was pulled back', () => {
    const take = noted(over(410, first), over(1000, first, true), over(1400, first), none(3000), over(3500, second))
    const all = PICTURES.map((ms) => modelAt(take, ms))
    expect(PICTURES.map((ms) => modelAt({ ...take }, ms))).toEqual(all)
    expect([...PICTURES].reverse().map((ms) => modelAt(take, ms)).reverse()).toEqual(all)
  })

  it('is none where the take says that none ever stood, however long the pointer rested', () => {
    expect(stretches({ ...rested(3000), model: [none(0)] })).toEqual([])
  })

  it('knows whether its shape was selected in the take', () => {
    const take: Take = { ...noted(over(410, first)), selection: [{ ms: 800, is: { nodeIds: [first], edgeIds: [] } }] }
    expect([modelAt(take, 700)?.selected, modelAt(take, 900)?.selected]).toEqual([false, true])
  })
})

/** A take without a track of the model: the hand comes onto a shape at 500 and leaves it after so long. */
function rested(long: number, shape = first): Take {
  const at = (ms: number, x: number, down = false) => ({ ms, is: { x, y: 0.5, down } })
  const hover = (ms: number, nodeId: string | null) => ({ ms, is: { nodeId, edgeId: null, loopId: null } })
  return { ...quiet(), pointer: [at(400, 0.2), at(500, 0.4), at(500 + long, 0.6)], hover: [hover(500, shape), hover(500 + long, null)] }
}
/** The first and the last picture of a stretch of the take, as the film counts them. */
const pictures = (from: number, to: number): [number, number] => {
  const shown = PICTURES.filter((ms) => ms >= from && ms < to)
  return [Math.round(shown[0]), Math.round(shown[shown.length - 1])]
}

describe('the small model of a take that was made before it was noted', () => {
  it('comes once the pointer has rested on a shape with a diagram inside, and goes a moment after it left', () => {
    expect(stretches(rested(2000))).toEqual([[first, ...pictures(500 + REST_MS, 2500 + GONE_MS + GO_MS)]])
  })

  it.each<[string, () => Take]>([
    ['a rest of 200 ms', () => rested(200)],
    ['a long rest on a shape with no diagram inside', () => rested(2000, plain)],
    ['a long rest in the flat view', () => ({ ...rested(2000), look: { flat: true, projection: 'perspective' } })],
    ['a take with no hover', quiet],
  ])('is none for %s', (_, take) => {
    expect(stretches(take())).toEqual([])
  })

  it('keeps standing under a pointer that leaves the shape for a moment', () => {
    const take = rested(2000)
    const [onto, left] = take.hover!
    const hover = [onto, { ...left, ms: 1500 }, { ...onto, ms: 1500 + GONE_MS - 50 }, left]
    expect(stretches({ ...take, hover })).toEqual(stretches(take))
  })

  it.each<[string, (take: Take) => Take]>([
    ['a press', (take) => ({ ...take, pointer: [...take.pointer!.slice(0, 2), { ms: 1500, is: { x: 0.4, y: 0.5, down: true } }, { ms: 1550, is: { x: 0.4, y: 0.5, down: false } }, take.pointer![2]] })],
    ['a key that ran a command', (take) => ({ ...take, commands: [{ ms: 1500, is: { id: 'view.fit', byKey: true } }] })],
    ['a camera that moves', (take) => ({ ...take, poses: [{ ms: 1500, is: poseAt(300) }] })],
  ])('goes with %s, and does not come again before the hand has moved', (_, happens) => {
    expect(stretches(happens(rested(2000)))).toEqual([[first, ...pictures(500 + REST_MS, 1500 + GO_MS)]])
  })

  it('comes again when the hand moves after that, never before what took the last one away', () => {
    const take = rested(3000)
    const moved = { ms: 2000, is: { x: 0.401, y: 0.5, down: false } }
    const shown = stretches({ ...take, commands: [{ ms: 1500, is: { id: 'view.fit', byKey: true } }], pointer: [...take.pointer!.slice(0, 2), moved, take.pointer![2]] })
    expect(shown.map(([, from]) => from)).toEqual([pictures(500 + REST_MS, 1500)[0], pictures(2000, 3500)[0]])
  })
})
