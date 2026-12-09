// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { MAX_SCALE } from './constants'
import { mount, stageForEachCase, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/**
 * A zoom by a key that still glides when another key takes the move over, through the lens, on a real rig. A pan
 * or an orbit goes on to where the zoom was going, so the read-out follows the rest of the zoom on that move (it
 * is carried frame by frame: zoomGlide.test.ts). The layers' fade is told of a zoom in the zoom's own frames
 * alone: the move that takes over is a move to it, as any pan or orbit is.
 */

const told = vi.hoisted(() => [] as { zoom: string | null; travelling: boolean }[])
vi.mock('./rig/dive', async (importOriginal) => {
  const real = await importOriginal<typeof import('./rig/dive')>()
  return {
    ...real,
    driveDive: (...args: Parameters<typeof real.driveDive>) => {
      told.push({ zoom: args[1].zoom, travelling: args[1].travelling })
      real.driveDive(...args)
    },
  }
})

stageForEachCase()

/** One step of a zoom key, nearer. */
const NEARER = 1.25

interface Start {
  made: Kit
  shown: number
  scale: number
}

/** A stage in 3D at rest, with what its read-out and its camera say there. */
function atStart(): Start {
  const made = mount('3d')
  return { made, shown: made.cam.getZoomPercent(), scale: made.inside.camera.scale }
}

/** By how much the read-out and the camera's own zoom have moved since the start, once whatever moves has landed. */
function movedBy({ made, shown, scale }: Start): { readout: number; camera: number } {
  made.frames(TO_REST)
  return { readout: made.cam.getZoomPercent() / shown, camera: made.inside.camera.scale / scale }
}

const TAKES_OVER: [string, (cam: Kit['cam']) => void][] = [
  ['a pan', (cam) => cam.panBy(40, 0)],
  ['an orbit', (cam) => cam.orbitBy(15, 0)],
]

describe.each(TAKES_OVER)('%s by a key that takes over a zoom by a key that still glides, through the lens', (_what, takeOver) => {
  it.each([0, 1])('asked %i frames into the zoom, leaves the read-out at the zoom the view rests at', (frames) => {
    const start = atStart()
    start.made.cam.zoomBy(NEARER)
    start.made.frames(frames)
    takeOver(start.made.cam)
    const by = movedBy(start)
    expect(by.camera).toBeCloseTo(NEARER, 6)
    expect(by.readout).toBeCloseTo(NEARER, 6)
  })

  it("tells the layers' fade of a zoom in the zoom's own frame, and of a move in every frame after it", () => {
    const { made } = atStart()
    made.cam.zoomBy(NEARER)
    told.length = 0
    made.frames(1)
    takeOver(made.cam)
    made.frames(TO_REST)
    const [own, first, ...later] = told
    expect(own).toEqual({ zoom: 'in', travelling: false })
    expect(first).toEqual({ zoom: null, travelling: true })
    expect(later.map((frame) => frame.zoom)).toEqual(later.map(() => null))
    expect(later.at(-1)?.travelling).toBe(false)
  })
})

describe('a zoom by a key under a zoom by a key that still glides, through the lens', () => {
  it('asked a frame into a pan that took the first zoom over, carries the read-out by both zooms', () => {
    const start = atStart()
    start.made.cam.zoomBy(NEARER)
    start.made.frames(1)
    start.made.cam.panBy(40, 0)
    start.made.frames(1)
    start.made.cam.zoomBy(NEARER)
    const by = movedBy(start)
    expect(by.camera).toBeCloseTo(NEARER * NEARER, 6)
    expect(by.readout).toBeCloseTo(NEARER * NEARER, 6)
  })

  it('stopped by the limit, leaves the read-out at the limit that the first zoom reaches', () => {
    const { made } = atStart()
    made.cam.zoomTo(MAX_SCALE * 80, { animate: false })
    made.frames(TO_REST)
    made.cam.zoomBy(NEARER)
    made.frames(1)
    made.cam.zoomBy(NEARER)
    made.frames(TO_REST)
    expect(made.inside.camera.scale).toBeCloseTo(MAX_SCALE, 6)
    expect(made.cam.getZoomPercent()).toBeCloseTo(MAX_SCALE * 100, 6)
  })
})
