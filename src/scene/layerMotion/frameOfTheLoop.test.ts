import { Clock, Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DURATION } from '../stage/constants'
import type { View } from '../stage/math'
import { Motion } from '../stage/rig/Motion'
import type { RigCamera } from '../stage/rig/RigCamera'
import { layerMotionFrameOfTheLoop } from './frameOfTheLoop'
import { beginLayerMotion, nodeRise, resetLayerMotion } from './motion'

/** One layer up: the way of the shape, and of the view that goes with it, in units of the diagram. */
const WAY = 240
/** From the head of one frame to the head of the next, in ms, where nothing holds the page's thread longer. */
const FRAME_MS = 1000 / 60

const view = (height: number): View => ({ target: new Vector3(0, height, 0), azimuth: 0, polar: 0, scale: 1, perspective: 0, flat: 1 })

/**
 * A send that the view follows, drawn frame by frame as a loop that runs by itself draws it, by one wall's clock
 * that is moved by hand: the loop reads the clock, the camera takes its turn, `heldFor(frame)` ms pass, the sheets
 * take theirs. Answers the farthest the shape was drawn from its place in the view, in units of the diagram.
 */
function farthestFromTheView(heldFor: (frame: number) => number): number {
  let wall = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => wall)
  const loop = new Clock()
  loop.start()
  let seen = view(0)
  const camera = { kind: 'orthographic', read: () => seen, write: (to: View) => void (seen = to), invalidate: () => {} }
  const move = new Motion(camera as unknown as RigCamera, { lock: () => {}, arrived: () => {} })
  void move.go(view(WAY), DURATION.fit)
  beginLayerMotion({ travels: [{ id: 'a', from: WAY, to: 2 * WAY, layers: 1 }], withTheView: true })

  // The stage stood idle until the act: its first frame is told the whole spell.
  wall += 5000
  let farthest = 0
  for (let frame = 0; move.moving; frame++) {
    const delta = loop.getDelta()
    move.step(delta)
    const held = heldFor(frame)
    wall += held
    layerMotionFrameOfTheLoop({ clock: loop, frameloop: 'demand' }, delta)
    farthest = Math.max(farthest, Math.abs(WAY + nodeRise('a') - seen.target.y))
    wall += Math.max(0, FRAME_MS - held)
  }
  return farthest
}

afterEach(() => {
  vi.restoreAllMocks()
  resetLayerMotion()
})

describe('a shape that goes to another layer with the view', () => {
  it.each([
    ['nothing', () => 0],
    ['6 ms in the twelfth frame', (frame: number) => (frame === 11 ? 6 : 0)],
    ['10 ms in the twelfth frame', (frame: number) => (frame === 11 ? 10 : 0)],
    ['40 ms in the first frame', (frame: number) => (frame === 0 ? 40 : 0)],
    ['another while in every frame', (frame: number) => (frame * 7) % 12],
  ])("is drawn where the view has it in every frame, with %s between the loop's reading of the clock and the sheets' turn", (_held, heldFor) => {
    expect(farthestFromTheView(heldFor)).toBeLessThan(1e-6)
  })
})
