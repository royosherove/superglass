import { Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ID } from '../../model/types'
import { DURATION } from '../stage/constants'
import type { View } from '../stage/math'
import { Motion } from '../stage/rig/Motion'
import type { RigCamera } from '../stage/rig/RigCamera'
import { PULSE_MS } from '../stage/sheets/pulse'
import type { Travel } from './changes'
import { beginLayerMotion, layerMotionActive, layerMotionFrame, layersToGo, nodeRise, onLayerMotion, placeLeft, resetLayerMotion, travelsNow, TRAVEL_MS } from './motion'

/** One layer up, 240 units: the shape stood at 240 and lands on 480. */
const up = (id: ID = 'a'): Travel => ({ id, from: 240, to: 480, layers: 1 })
const down = (id: ID = 'a'): Travel => ({ id, from: 480, to: 240, layers: -1 })
/** An act is told at `now`; the stage has drawn no frame of it yet. */
const tell = (now: number, ...travels: Travel[]) => beginLayerMotion({ travels }, now)
/** An act is told at `now` and the stage draws its first frame of it in the same moment: there its course's time begins. */
const begin = (now: number, ...travels: Travel[]) => {
  const began = tell(now, ...travels)
  layerMotionFrame(now)
  return began
}

/** How far the shape went between two moments, towards its end place. */
const covered = (id: ID, from: number, to: number) => Math.abs(nodeRise(id, from)) - Math.abs(nodeRise(id, to))

/** The wall's clock stands at this moment, for whoever reads it. */
const wall = (now: number) => vi.spyOn(performance, 'now').mockReturnValue(now)

afterEach(() => {
  resetLayerMotion()
  vi.restoreAllMocks()
})

describe('the course of a shape that was sent to another layer', () => {
  it('takes as long as the pulse of the sheet it lands on', () => {
    expect(TRAVEL_MS).toBe(PULSE_MS)
  })

  it('begins where the shape stood, is half way at half time and has landed when its time is up', () => {
    begin(1000, up())
    expect(nodeRise('a', 1000)).toBe(-240)
    expect(nodeRise('a', 1000 + TRAVEL_MS / 2)).toBeCloseTo(-120, 6)
    expect(nodeRise('a', 1000 + TRAVEL_MS)).toBe(0)
    expect(nodeRise('a', 1000 + TRAVEL_MS * 3)).toBe(0)
  })

  it('starts gently and never goes back', () => {
    begin(1000, up())
    expect(covered('a', 1000, 1016)).toBeLessThan(1)
    for (let t = 0; t < TRAVEL_MS + 20; t += 4) expect(Math.abs(nodeRise('a', 1000 + t + 4))).toBeLessThanOrEqual(Math.abs(nodeRise('a', 1000 + t)))
  })

  it('is 0 for a shape that is not on its way', () => {
    expect(nodeRise('a', 1000)).toBe(0)
    expect(layersToGo('a', 1000)).toBe(0)
  })

  it.each([100, 170, 250])('goes on at speed when a second act comes after %i ms: it never halts and lands a whole course after it', (second) => {
    begin(1000, down())
    const at = 1000 + second
    const before = covered('a', at - 16, at)
    const had = nodeRise('a', at)
    begin(at, { id: 'a', from: 240, to: 0, layers: -1 })
    // From where the eye had it: nothing jumps.
    expect(nodeRise('a', at)).toBeCloseTo(had + 240, 9)
    expect(covered('a', at, at + 16)).toBeGreaterThanOrEqual(before / 2)
    for (let t = 0; t < TRAVEL_MS; t += 4) expect(nodeRise('a', at + t + 4)).toBeLessThanOrEqual(nodeRise('a', at + t))
    expect(nodeRise('a', at + TRAVEL_MS - 1)).toBeGreaterThan(0)
    expect(nodeRise('a', at + TRAVEL_MS)).toBe(0)
  })

  it('starts gently again when the second act comes after the shape has landed', () => {
    begin(1000, down())
    begin(1000 + TRAVEL_MS, { id: 'a', from: 240, to: 0, layers: -1 })
    expect(nodeRise('a', 1000 + TRAVEL_MS)).toBe(240)
    expect(covered('a', 1000 + TRAVEL_MS, 1016 + TRAVEL_MS)).toBeLessThan(1)
  })

  it('turns round from where it is drawn when the second act goes the other way', () => {
    begin(1000, up())
    const drawn = 480 + nodeRise('a', 1170)
    begin(1170, down())
    // The end place is 240 again, and the shape is drawn where the eye had it: above it.
    expect(240 + nodeRise('a', 1170)).toBeCloseTo(drawn, 6)
    expect(nodeRise('a', 1180)).toBeLessThan(nodeRise('a', 1170))
    expect(nodeRise('a', 1170 + TRAVEL_MS)).toBe(0)
  })

  it('keeps nothing for a shape that the second act puts back where it is drawn', () => {
    begin(1000, up())
    begin(1000, down())
    expect(travelsNow()).toEqual([])
    expect(nodeRise('a', 1000)).toBe(0)
  })

  it('takes the shapes of one act by one clock: each has the same share of its way behind it', () => {
    begin(1000, up('a'), { id: 'b', from: 0, to: 480, layers: 2 }, down('c'))
    for (const t of [0, 60, 170, 300]) {
      const share = nodeRise('a', 1000 + t) / -240
      expect(nodeRise('b', 1000 + t) / -480).toBeCloseTo(share, 9)
      expect(nodeRise('c', 1000 + t) / 240).toBeCloseTo(share, 9)
    }
  })

  it('begins its time with the first frame that draws it: the shape waits where its course begins and lands a whole course after that frame', () => {
    tell(1000, up())
    // The app's own work for the key: no frame for 90 ms. Nothing of the course is spent in it.
    expect(nodeRise('a', 1090)).toBe(-240)
    expect(layersToGo('a', 1090)).toBe(-1)
    layerMotionFrame(1090)
    expect(nodeRise('a', 1090)).toBe(-240)
    expect(nodeRise('a', 1090 + TRAVEL_MS / 2)).toBeCloseTo(-120, 6)
    expect(nodeRise('a', 1090 + TRAVEL_MS - 1)).toBeLessThan(0)
    expect(nodeRise('a', 1090 + TRAVEL_MS)).toBe(0)
  })

  it('does not jump at a second act, however late the first frame after it comes: it goes on at speed from where the eye has it', () => {
    begin(1000, down())
    const fastest = covered('a', 1154, 1170)
    const had = nodeRise('a', 1170)
    tell(1170, { id: 'a', from: 240, to: 0, layers: -1 })
    // No frame for 130 ms, as where the app is served for development: the shape is drawn where it was, not most of its way on.
    expect(nodeRise('a', 1300)).toBeCloseTo(had + 240, 9)
    layerMotionFrame(1300)
    expect(nodeRise('a', 1300)).toBeCloseTo(had + 240, 9)
    expect(covered('a', 1300, 1316)).toBeGreaterThan(fastest)
    for (let t = 0; t < TRAVEL_MS; t += 4) expect(nodeRise('a', 1300 + t + 4)).toBeLessThanOrEqual(nodeRise('a', 1300 + t))
    expect(nodeRise('a', 1300 + TRAVEL_MS)).toBe(0)
  })

  it('makes one course from rest of two acts that no frame came between: it starts gently, for the whole way', () => {
    tell(1000, down())
    tell(1070, { id: 'a', from: 240, to: 0, layers: -1 })
    layerMotionFrame(1200)
    expect(nodeRise('a', 1200)).toBe(480)
    expect(layersToGo('a', 1200)).toBe(2)
    expect(covered('a', 1200, 1216)).toBeLessThan(1)
    expect(nodeRise('a', 1200 + TRAVEL_MS / 2)).toBeCloseTo(240, 6)
    expect(nodeRise('a', 1200 + TRAVEL_MS)).toBe(0)
  })

  it('stays at speed through a third act that comes before a frame showed the second', () => {
    begin(1000, down())
    tell(1170, { id: 'a', from: 240, to: 0, layers: -1 })
    tell(1240, { id: 'a', from: 0, to: -240, layers: -1 })
    layerMotionFrame(1300)
    expect(nodeRise('a', 1300)).toBeCloseTo(120 + 480, 6)
    expect(covered('a', 1300, 1316)).toBeGreaterThan(60)
  })

  it('says how many layers a shape still has to go, at a spread of 0 too', () => {
    begin(1000, { id: 'a', from: 0, to: 0, layers: 2 })
    expect(nodeRise('a', 1000)).toBe(0)
    expect(layersToGo('a', 1000)).toBe(-2)
    expect(layersToGo('a', 1000 + TRAVEL_MS / 2)).toBeCloseTo(-1, 6)
    expect(layersToGo('a', 1000 + TRAVEL_MS)).toBe(0)
    // A second act adds its layers to the ones still to go.
    begin(2000, up('b'))
    begin(2170, up('b'))
    expect(layersToGo('b', 2170)).toBeCloseTo(-1.5, 6)
  })
})

describe('the moment a frame is a picture of', () => {
  it('is one for whoever asks in that frame without naming a moment, however far the wall\'s clock runs on while the frame is drawn', () => {
    begin(1000, up('a'), { id: 'b', from: 0, to: 480, layers: 2 })
    layerMotionFrame(1100)
    // The shapes, the marks and the bar ask one after another: the clock does not stand still for them.
    wall(1104)
    expect(nodeRise('a')).toBe(nodeRise('a', 1100))
    expect(nodeRise('b') / -480).toBe(nodeRise('a') / -240)
    expect(layersToGo('b')).toBe(layersToGo('b', 1100))
    expect(placeLeft('a')).toBe(240)
  })

  it("is not where an act finds a shape that is on its way: it finds it where the wall's clock has it by then, so the first frame after the act shows the shape further on and never the picture before it again", () => {
    begin(1000, down())
    layerMotionFrame(1170)
    const had = nodeRise('a', 1170)
    // The app works on the second key for 90 ms and draws nothing; by the wall's clock the first course has run on.
    wall(1260)
    const ranOn = nodeRise('a', 1260)
    expect(ranOn).toBeLessThan(had - 60)
    beginLayerMotion({ travels: [{ id: 'a', from: 240, to: 0, layers: -1 }] })
    layerMotionFrame(1266)
    expect(nodeRise('a', 1266)).toBeCloseTo(ranOn + 240, 9)
    for (let t = 0; t < TRAVEL_MS; t += 4) expect(nodeRise('a', 1266 + t + 4)).toBeLessThan(nodeRise('a', 1266 + t))
    expect(nodeRise('a', 1266 + TRAVEL_MS)).toBe(0)
  })

  it("finds a shape at rest once the wall's clock has ended its course, drawn at rest or not: it sets out from the place it landed at", () => {
    begin(1000, down())
    layerMotionFrame(1300)
    expect(nodeRise('a', 1300)).toBeGreaterThan(0)
    wall(1400)
    beginLayerMotion({ travels: [{ id: 'a', from: 240, to: 0, layers: -1 }] })
    layerMotionFrame(1410)
    expect(nodeRise('a', 1410)).toBe(240)
    expect(placeLeft('a', 1410)).toBe(240)
  })
})

describe('a course whose send the view follows', () => {
  const takes = DURATION.fit * 1000

  /** The camera's clock: it counts the frame that first draws its move as a sixtieth of a second. */
  const camera = (frame: number) => frame - 1000 / 60

  it("takes as long as the camera's own move and runs its curve by the camera's clock: half way when the camera is, landed when the camera has", () => {
    beginLayerMotion({ travels: [up()], withTheView: true }, 1000)
    layerMotionFrame(1000)
    expect(takes).toBeGreaterThan(TRAVEL_MS)
    expect(nodeRise('a', 1000 + TRAVEL_MS)).toBeLessThan(0)
    expect(nodeRise('a', camera(1000) + takes / 2)).toBeCloseTo(-120, 6)
    expect(nodeRise('a', camera(1000) + takes - 1)).toBeLessThan(0)
    expect(nodeRise('a', camera(1000) + takes)).toBe(0)
  })

  it('starts gently with the camera at a later act too, from where the shape is: the camera sets out anew from where it stands', () => {
    begin(1000, up())
    const had = nodeRise('a', 1170)
    beginLayerMotion({ travels: [{ id: 'a', from: 480, to: 720, layers: 1 }], withTheView: true }, 1170)
    layerMotionFrame(1170)
    expect(nodeRise('a', 1170)).toBeCloseTo(had - 240, 0)
    expect(covered('a', 1170, 1186)).toBeLessThan(1)
    for (let t = 0; t < takes; t += 4) expect(nodeRise('a', 1170 + t + 4)).toBeGreaterThanOrEqual(nodeRise('a', 1170 + t))
    expect(nodeRise('a', camera(1170) + takes)).toBe(0)
  })

  it('is the travel of its own length again for the next act that the view does not follow', () => {
    beginLayerMotion({ travels: [up()], withTheView: true }, 1000)
    layerMotionFrame(1000)
    begin(2000, down())
    expect(nodeRise('a', 2000 + TRAVEL_MS)).toBe(0)
  })

  it("stays with the camera's own move however slowly frames come: in every frame the shape has the share of its way behind it that the camera has of its own", () => {
    const view = (height: number): View => ({ target: new Vector3(0, height, 0), azimuth: 0, polar: 0, scale: 1, perspective: 0, flat: 1 })
    for (const gap of [1000 / 60, 80, 150, 400]) {
      // The camera's own move over the way the shape goes, told its frames as the stage's loop tells them (stage/rig/Motion.ts).
      let seen = view(0)
      const camera = { kind: 'orthographic', read: () => seen, write: (to: View) => void (seen = to), invalidate: () => {} }
      const move = new Motion(camera as unknown as RigCamera, { lock: () => {}, arrived: () => {} })
      void move.go(view(240), DURATION.fit)
      beginLayerMotion({ travels: [up()], withTheView: true }, 1000)

      // The first frame after an idle spell is told the whole spell.
      let took = 5000
      let now = 1000
      while (move.moving) {
        move.step(took / 1000)
        layerMotionFrame(now, took)
        expect(240 + nodeRise('a')).toBeCloseTo(seen.target.y, 6)
        took = gap
        now += gap
      }
      // The shape has landed with the camera, at the latest in the frame after the one the camera landed in.
      layerMotionFrame(now, took)
      expect(nodeRise('a')).toBe(0)
      resetLayerMotion()
    }
  })
})

describe('the place a shape on its way left', () => {
  it('is where the shape stood at rest, from the telling until it has landed', () => {
    tell(1000, up())
    expect(placeLeft('a', 1090)).toBe(240)
    layerMotionFrame(1090)
    expect(placeLeft('a', 1090 + TRAVEL_MS / 2)).toBe(240)
    expect(placeLeft('a', 1090 + TRAVEL_MS - 1)).toBe(240)
    expect(placeLeft('a', 1090 + TRAVEL_MS)).toBeNull()
  })

  it('is none for a shape that is not on its way', () => {
    expect(placeLeft('a', 1000)).toBeNull()
  })

  it('stays the place the shape first left when a second act sends it on, seen moving or not', () => {
    begin(1000, down('a'))
    begin(1170, { id: 'a', from: 240, to: 0, layers: -1 })
    expect(placeLeft('a', 1170)).toBe(480)
    tell(1000, down('b'))
    tell(1070, { id: 'b', from: 240, to: 0, layers: -1 })
    expect(placeLeft('b', 1070)).toBe(480)
  })

  it('is the place the shape goes back to when an act sends it back, to the last digit after three acts', () => {
    // Three ways that do not add up to nothing by a computer's sums: the place left is kept, never summed.
    expect(0.1 - 0.2 + (0.2 - -0.1) + (-0.1 - 0.1)).not.toBe(0)
    begin(1000, { id: 'a', from: 0.1, to: 0.2, layers: 1 })
    begin(1100, { id: 'a', from: 0.2, to: -0.1, layers: -2 })
    begin(1200, { id: 'a', from: -0.1, to: 0.1, layers: 1 })
    expect(nodeRise('a', 1200)).not.toBe(0)
    expect(placeLeft('a', 1200)).toBe(0.1)
  })

  it('is the place the shape last rested at when it is sent again after it has landed', () => {
    begin(1000, down())
    begin(1000 + TRAVEL_MS, { id: 'a', from: 240, to: 0, layers: -1 })
    expect(placeLeft('a', 1000 + TRAVEL_MS)).toBe(240)
  })
})

describe('what is on its way, for whoever draws it', () => {
  it('is the same list until something begins or ends, and tells its listeners at both', () => {
    let told = 0
    const stop = onLayerMotion(() => told++)
    const atRest = travelsNow()
    expect(atRest).toEqual([])
    begin(1000, up('a'), up('b'))
    const two = travelsNow()
    expect(two).toEqual(['a', 'b'])
    expect(told).toBe(1)
    // Frames while they travel change nothing.
    expect(layerMotionFrame(1100)).toBe(true)
    expect(travelsNow()).toBe(two)
    expect(told).toBe(1)
    // A second act for one of them is a beginning.
    begin(1200, up('a'))
    expect(travelsNow()).not.toBe(two)
    expect(told).toBe(2)
    // "b" lands first; the frame that finds it landed lets go of it.
    layerMotionFrame(1000 + TRAVEL_MS)
    expect(travelsNow()).toEqual(['a'])
    expect(told).toBe(3)
    layerMotionFrame(1200 + TRAVEL_MS)
    expect(travelsNow()).toEqual([])
    expect(told).toBe(4)
    stop()
    begin(3000, up('a'))
    expect(told).toBe(4)
  })

  it('says whether anything began, and tells nobody of an act that sent no shape', () => {
    let told = 0
    const stop = onLayerMotion(() => told++)
    expect(begin(1000)).toBe(false)
    expect(begin(1000, up())).toBe(true)
    resetLayerMotion()
    told = 0
    begin(1000)
    expect(told).toBe(0)
    expect(layerMotionActive()).toBe(false)
    stop()
  })
})

describe('the frames a travel asks for', () => {
  it('asks for none at rest', () => {
    expect(layerMotionFrame(1000)).toBe(false)
    expect(layerMotionActive()).toBe(false)
  })

  it('is under way from the telling, before any frame has drawn it', () => {
    tell(1000, up())
    expect(layerMotionActive()).toBe(true)
    expect(travelsNow()).toEqual(['a'])
    // Long after the telling and still no frame: nothing is over by the clock alone.
    expect(layerMotionActive()).toBe(true)
    expect(layerMotionFrame(5000)).toBe(true)
    expect(nodeRise('a', 5000)).toBe(-240)
  })

  it('asks for one in every frame while a shape is on its way, and for one more after', () => {
    tell(1000, up())
    expect(layerMotionActive()).toBe(true)
    expect(layerMotionFrame(1000)).toBe(true)
    expect(layerMotionFrame(1170)).toBe(true)
    expect(layerMotionFrame(1339)).toBe(true)
    // The clock alone ends nothing: the stage has not drawn the shape at rest yet.
    expect(nodeRise('a', 1341)).toBe(0)
    expect(layerMotionActive()).toBe(true)
    // The frame that first finds nothing on its way asks for the frame at rest…
    expect(layerMotionFrame(1341)).toBe(true)
    expect(layerMotionActive()).toBe(true)
    // …and when that one has run, the stage is at rest.
    expect(layerMotionFrame(1345)).toBe(false)
    expect(layerMotionActive()).toBe(false)
    expect(layerMotionFrame(1350)).toBe(false)
  })

  it('goes on when a second act comes while the frame at rest is awaited', () => {
    begin(1000, up())
    layerMotionFrame(1341)
    begin(1342, up())
    expect(layerMotionFrame(1343)).toBe(true)
    expect(nodeRise('a', 1343)).toBeLessThan(0)
    expect(layerMotionActive()).toBe(true)
  })

  it('is over at once after a reset: every shape is where the document has it', () => {
    let told = 0
    const stop = onLayerMotion(() => told++)
    begin(1000, up())
    resetLayerMotion()
    expect(nodeRise('a', 1001)).toBe(0)
    expect(layersToGo('a', 1001)).toBe(0)
    expect(travelsNow()).toEqual([])
    expect(layerMotionActive()).toBe(false)
    expect(layerMotionFrame(1001)).toBe(false)
    expect(told).toBe(2)
    stop()
  })
})
