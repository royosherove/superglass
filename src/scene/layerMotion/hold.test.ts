import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ID } from '../../model/types'
import { RELEASE_MS, RELEASE_SPEED_MOST } from '../layerCarry/feel'
import type { Held } from '../layerCarry/feel'
import { beginLayerMotion, holdShapes, layerMotionActive, layerMotionFrame, layersToGo, letGoOfShapes, nodeRise, onLayerMotion, onShapesInHand, placeLeft, resetLayerMotion, shapesInHand, travelsNow, TRAVEL_MS } from './motion'

/**
 * What a hand holds (scene/layerCarry/carry.ts tells the keeper at every pointer move), on a clock passed in. The
 * shape `a` stands on a layer at 240; the layer above is at 480. A hold says how far over the shape's place in the
 * document it is drawn.
 */
const hold = (units: number, layers: number, id: ID = 'a'): Map<ID, Held> => new Map([[id, { units, layers }]])
/** In the jelly of its own layer, a third of the way up. */
const GIVEN = hold(80, 1 / 3)
/** Held by the layer above, a little short of it. */
const SHORT = hold(226, 226 / 240)
/** On the layer above. */
const ON_IT = hold(240, 1)

/** The frames the stage draws from `from` on, 16 ms apart, until the keeper wants no more: where each drew the shape. */
function frames(from: number, id: ID = 'a'): number[] {
  const drawn: number[] = []
  for (let now = from; layerMotionFrame(now) && drawn.length < 200; now += 16) drawn.push(nodeRise(id))
  return drawn
}

/** The greatest step between two frames. */
const greatestStep = (drawn: readonly number[]): number => Math.max(0, ...drawn.slice(1).map((rise, index) => Math.abs(rise - drawn[index])))

afterEach(() => {
  resetLayerMotion()
  vi.restoreAllMocks()
})

describe('a shape that a hand holds', () => {
  it('is drawn where the hand holds it, in units and in layers, and follows the hand', () => {
    holdShapes(GIVEN, 'at once', 1000)
    expect([nodeRise('a'), layersToGo('a')]).toEqual([80, 1 / 3])
    holdShapes(hold(96, 0.4), null, 1010)
    expect([nodeRise('a'), layersToGo('a')]).toEqual([96, 0.4])
    expect(nodeRise('b')).toBe(0)
  })

  it('leaves the stage at rest and tells nobody: no frame is wanted while the hand is still', () => {
    const told = vi.fn()
    const stop = onLayerMotion(told)
    holdShapes(GIVEN, 'at once', 1000)
    holdShapes(hold(96, 0.4), null, 1010)
    expect(layerMotionActive()).toBe(false)
    expect(layerMotionFrame(1020)).toBe(false)
    expect(told).not.toHaveBeenCalled()
    expect([travelsNow(), placeLeft('a')]).toEqual([[], null])
    stop()
  })

  it('is at its place again when everything is put where the document has it, and held again at the next move', () => {
    holdShapes(GIVEN, 'at once', 1000)
    resetLayerMotion()
    expect(nodeRise('a')).toBe(0)
    holdShapes(hold(96, 0.4), null, 1010)
    expect(nodeRise('a')).toBe(96)
  })
})

describe('a change of the layer that holds the shape', () => {
  it('draws no jump: the shape flies from where the eye has it to its new held place in a quarter of a second', () => {
    holdShapes(GIVEN, 'at once', 1000)
    holdShapes(SHORT, 'spring', 1100)
    // Until a frame has drawn it the shape is where it was.
    expect(nodeRise('a', 1100)).toBe(80)
    expect(layerMotionActive()).toBe(true)
    const drawn = frames(1100)
    expect(drawn[0]).toBe(80)
    expect(drawn.at(-1)).toBe(226)
    // Never more in a frame than the release's speed as it sets off allows.
    expect(greatestStep(drawn)).toBeLessThanOrEqual((226 - 80) * RELEASE_SPEED_MOST * 16 + 1e-9)
    expect(nodeRise('a', 1100 + RELEASE_MS)).toBe(226)
    expect(layerMotionActive()).toBe(false)
  })

  it('flies a little past the new held place and comes back: an eighth of the jump', () => {
    holdShapes(GIVEN, 'at once', 1000)
    holdShapes(SHORT, 'spring', 1100)
    const furthest = Math.max(...frames(1100))
    expect(furthest - 226).toBeGreaterThan(0.11 * 146)
    expect(furthest - 226).toBeLessThan(0.13 * 146)
  })

  it('draws as much of that swing as it is told: a long flight is kept from swinging', () => {
    holdShapes(GIVEN, 'at once', 1000)
    holdShapes(SHORT, 'spring', 1100, 0.25)
    const drawn = frames(1100)
    expect(Math.max(...drawn) - 226).toBeGreaterThan(0.11 * 0.25 * 146)
    expect(Math.max(...drawn) - 226).toBeLessThan(0.13 * 0.25 * 146)
    expect(drawn.at(-1)).toBe(226)
  })

  it('goes on toward a held place that moves with the hand meanwhile', () => {
    holdShapes(GIVEN, 'at once', 1000)
    holdShapes(SHORT, 'spring', 1100)
    layerMotionFrame(1100)
    layerMotionFrame(1150)
    const before = nodeRise('a')
    holdShapes(hold(232, 232 / 240), null, 1150)
    expect(nodeRise('a')).toBeCloseTo(before + 6, 9)
    expect(nodeRise('a', 1100 + RELEASE_MS)).toBe(232)
  })

  it('joins a release that runs: the next one begins where the eye has the shape', () => {
    holdShapes(GIVEN, 'at once', 1000)
    holdShapes(SHORT, 'spring', 1100)
    layerMotionFrame(1100)
    layerMotionFrame(1180)
    const seen = nodeRise('a')
    expect(seen).toBeGreaterThan(80)
    holdShapes(GIVEN, 'spring', 1180)
    expect(nodeRise('a', 1180)).toBeCloseTo(seen, 9)
    expect(frames(1180).at(-1)).toBe(80)
  })

  it('is there at once for a person who asked for less motion: no course, no frame between', () => {
    holdShapes(GIVEN, 'at once', 1000)
    holdShapes(SHORT, 'at once', 1100)
    expect(nodeRise('a', 1100)).toBe(226)
    expect(layerMotionActive()).toBe(false)
  })

  it('takes up a lean with no wobble: toward the held place and never past it', () => {
    holdShapes(hold(12, 0.05), 'plain', 1000)
    const drawn = frames(1000)
    expect(drawn[0]).toBe(0)
    expect(drawn.at(-1)).toBe(12)
    expect(Math.max(...drawn)).toBe(12)
    drawn.slice(1).forEach((rise, index) => expect(rise).toBeGreaterThanOrEqual(drawn[index]))
  })
})

describe('the hand lets go', () => {
  it('springs the shape back onto its layer where nothing is sent (Escape, a lost window, its own layer): no jump, no mark', () => {
    holdShapes(GIVEN, 'at once', 1000)
    letGoOfShapes(['a'], 'spring', 1100)
    expect(nodeRise('a', 1100)).toBe(80)
    const drawn = frames(1100)
    expect(drawn[0]).toBe(80)
    expect(drawn.at(-1)).toBe(0)
    expect(greatestStep(drawn)).toBeLessThanOrEqual(80 * RELEASE_SPEED_MOST * 16 + 1e-9)
    // It passes its place by an eighth of the way at the most.
    expect(Math.min(...drawn)).toBeGreaterThan(-0.13 * 80)
    expect([travelsNow(), placeLeft('a', 1150)]).toEqual([[], null])
    expect(layerMotionActive()).toBe(false)
  })

  it('lets a lean go with no wobble', () => {
    holdShapes(hold(12, 0.05), 'at once', 1000)
    letGoOfShapes(['a'], 'plain', 1100)
    const drawn = frames(1100)
    expect([drawn[0], drawn.at(-1), Math.min(...drawn)]).toEqual([12, 0, 0])
  })

  it('puts the shape at its place at once for a person who asked for less motion', () => {
    holdShapes(GIVEN, 'at once', 1000)
    letGoOfShapes(['a'], 'at once', 1100)
    expect(nodeRise('a', 1100)).toBe(0)
    layerMotionFrame(1100)
    expect(layerMotionActive()).toBe(false)
  })

  it('leaves a shape alone that no hand holds', () => {
    beginLayerMotion({ travels: [{ id: 'b', from: 240, to: 480, layers: 1 }] }, 1000)
    letGoOfShapes(['b'], 'spring', 1000)
    expect(nodeRise('b', 1000)).toBe(-240)
    expect(travelsNow()).toEqual(['b'])
  })
})

describe('the send that follows a letting go: nothing is seen twice', () => {
  /** The act of the send, told as the letting go is: the document has the shape one layer up from now on. */
  const send = (now: number, lift = 0) => beginLayerMotion({ travels: [{ id: 'a', from: 240 + lift, to: 480 + lift, layers: 1 }] }, now)

  it('begins no course for a shape let go on its layer: it is drawn where it stands, in every frame', () => {
    holdShapes(ON_IT, 'at once', 1000)
    letGoOfShapes(['a'], 'travel', 1100)
    send(1100)
    expect([nodeRise('a', 1100), layersToGo('a', 1100)]).toEqual([0, 0])
    expect(frames(1100).every((rise) => rise === 0)).toBe(true)
    expect([travelsNow(), placeLeft('a')]).toEqual([[], null])
    expect(layerMotionActive()).toBe(false)
  })

  it('holds the same for a shape lifted 60 off its sheet: held, it is drawn 60 over the sheet above, and the send moves it nowhere', () => {
    holdShapes(ON_IT, 'at once', 1000)
    // The document has it at 240 + 60; the hold counts from there: 540, the sheet above and its lift.
    expect(240 + 60 + nodeRise('a')).toBe(480 + 60)
    letGoOfShapes(['a'], 'travel', 1100)
    send(1100, 60)
    expect(frames(1100).every((rise) => rise === 0)).toBe(true)
    expect(travelsNow()).toEqual([])
  })

  it('settles a shape let go a little short of its layer the rest of the way, once, toward the layer, with no mark of a place left', () => {
    holdShapes(SHORT, 'at once', 1000)
    letGoOfShapes(['a'], 'travel', 1100)
    send(1100)
    // Before the send the document had it 226 over its place; after it, 14 under: the same place on the stage.
    expect(nodeRise('a', 1100)).toBe(-14)
    layerMotionFrame(1100)
    // The keeper's ordinary course from rest: half way at half time. No mark of a place left.
    expect(nodeRise('a', 1100 + TRAVEL_MS / 2)).toBeCloseTo(-7, 9)
    expect([travelsNow(), placeLeft('a', 1150)]).toEqual([[], null])
    const drawn = frames(1100)
    expect([drawn[0], drawn.at(-1)]).toEqual([-14, 0])
    drawn.slice(1).forEach((rise, index) => expect(rise).toBeGreaterThanOrEqual(drawn[index]))
  })

  it('goes on from where a release had the shape when the button came up in the middle of it', () => {
    holdShapes(GIVEN, 'at once', 1000)
    holdShapes(SHORT, 'spring', 1100)
    layerMotionFrame(1100)
    layerMotionFrame(1150)
    const seen = nodeRise('a')
    letGoOfShapes(['a'], 'travel', 1150)
    send(1150)
    expect(nodeRise('a', 1150)).toBeCloseTo(seen - 240, 9)
    expect(frames(1150).at(-1)).toBe(0)
    expect(travelsNow()).toEqual([])
  })
})

describe('the shapes in hand, for what is drawn on them and reads no frame (their connectors)', () => {
  it('are none at rest; then each held shape with how far over its place the last frame drew it', () => {
    expect(shapesInHand()).toBeNull()
    holdShapes(GIVEN, 'at once', 1000)
    // No frame has drawn the hold yet.
    expect(shapesInHand()).toBeNull()
    layerMotionFrame(1010)
    expect([...shapesInHand()!]).toEqual([['a', 80]])
  })

  it('are the same object until a frame draws a shape elsewhere, and whoever listens is told then and only then', () => {
    const told = vi.fn()
    const stop = onShapesInHand(told)
    holdShapes(GIVEN, 'at once', 1000)
    layerMotionFrame(1010)
    const drawn = shapesInHand()
    expect(told).toHaveBeenCalledTimes(1)
    // A frame with the hand still, and a move of the pointer that no frame has drawn yet.
    layerMotionFrame(1026)
    holdShapes(hold(96, 0.4), null, 1030)
    expect(shapesInHand()).toBe(drawn)
    expect(told).toHaveBeenCalledTimes(1)
    layerMotionFrame(1042)
    expect(shapesInHand()).not.toBe(drawn)
    expect([...shapesInHand()!]).toEqual([['a', 96]])
    expect(told).toHaveBeenCalledTimes(2)
    stop()
  })

  it('follow a release frame by frame: what they say is what that frame draws', () => {
    holdShapes(GIVEN, 'at once', 1000)
    layerMotionFrame(1010)
    holdShapes(SHORT, 'spring', 1020)
    for (let now = 1030; layerMotionFrame(now); now += 16) expect(shapesInHand()!.get('a')).toBe(nodeRise('a'))
    expect(shapesInHand()!.get('a')).toBe(226)
  })

  it('name a shape the hand let go of until a frame draws it at rest, through the send that follows too', () => {
    const told = vi.fn()
    holdShapes(SHORT, 'at once', 1000)
    layerMotionFrame(1010)
    letGoOfShapes(['a'], 'travel', 1100)
    const stop = onShapesInHand(told)
    // The send: the document has the shape on the layer above now, 14 under which it is drawn. Told with the send, then by every frame that draws it elsewhere.
    beginLayerMotion({ travels: [{ id: 'a', from: 240, to: 480, layers: 1 }] }, 1100)
    const drawn = frames(1110)
    expect(drawn[0]).toBe(-14)
    expect(told).toHaveBeenCalledTimes(drawn.length)
    expect(shapesInHand()).toBeNull()
    stop()
  })

  it('say at the send itself how far over its NEW place a shape let go of is drawn: its connectors are drawn by the new document before any frame', () => {
    const told = vi.fn()
    holdShapes(SHORT, 'at once', 1000)
    layerMotionFrame(1010)
    expect(shapesInHand()!.get('a')).toBe(226)
    letGoOfShapes(['a'], 'travel', 1100)
    const stop = onShapesInHand(told)
    beginLayerMotion({ travels: [{ id: 'a', from: 240, to: 480, layers: 1 }] }, 1100)
    expect([...shapesInHand()!]).toEqual([['a', -14]])
    expect(told).toHaveBeenCalledTimes(1)
    // The first frame draws it there: the same object, and nobody is told again.
    const noted = shapesInHand()
    layerMotionFrame(1110)
    expect(shapesInHand()).toBe(noted)
    expect(told).toHaveBeenCalledTimes(1)
    stop()
  })

  it('are none at the send of a shape let go of ON its new layer: it has no way to go', () => {
    holdShapes(hold(240, 1), 'at once', 1000)
    layerMotionFrame(1010)
    letGoOfShapes(['a'], 'travel', 1100)
    beginLayerMotion({ travels: [{ id: 'a', from: 240, to: 480, layers: 1 }] }, 1100)
    expect(shapesInHand()).toBeNull()
  })

  it('are none once the shape springs back onto its layer, and none after everything is put where the document has it', () => {
    holdShapes(GIVEN, 'at once', 1000)
    layerMotionFrame(1010)
    letGoOfShapes(['a'], 'spring', 1020)
    frames(1030)
    expect(shapesInHand()).toBeNull()
    holdShapes(GIVEN, 'at once', 2000)
    layerMotionFrame(2010)
    resetLayerMotion()
    expect(shapesInHand()).toBeNull()
  })
})
