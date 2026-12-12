// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { MAX_SCALE } from './constants'
import { mount, stageForEachCase, text, TO_REST } from './testing/keptViewStage'
import type { Kit } from './testing/keptViewStage'

/**
 * What the rig says of each of its frames to whoever asks whether the view has only been zoomed since the hand
 * pointed (`viewDrawn`, ../interaction/viewAtHand.ts): the person zoomed in it, or not. On a real rig.
 */

const said = vi.hoisted(() => [] as boolean[])
vi.mock('../interaction/viewAtHand', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../interaction/viewAtHand')>()),
  viewDrawn: (zoomed: boolean) => said.push(zoomed),
}))

/** How often the rig has slid its focus back along the line of sight. */
const slid = vi.hoisted(() => ({ times: 0 }))
vi.mock('./rig/focus', async (importOriginal) => {
  const real = await importOriginal<typeof import('./rig/focus')>()
  return {
    ...real,
    keepFocusOnContent: (...args: Parameters<typeof real.keepFocusOnContent>) => {
      slid.times++
      real.keepFocusOnContent(...args)
    },
  }
})

stageForEachCase()

interface Drawn {
  moved: boolean
  zoomed: boolean
  /** The rig slid its focus back in this frame. */
  slid: boolean
}

/** Draws frames one by one: whether each moved the view, and what the rig said of it. */
function drawn(made: Kit, count = TO_REST): Drawn[] {
  const frames: Drawn[] = []
  for (let i = 0; i < count; i++) {
    const before = text(made.cam.getPose())
    const slidBefore = slid.times
    said.length = 0
    made.frames(1)
    expect(said).toHaveLength(1)
    frames.push({ moved: text(made.cam.getPose()) !== before, zoomed: said[0], slid: slid.times > slidBefore })
  }
  return frames
}

const moving = (frames: readonly Drawn[]): Drawn[] => frames.filter((frame) => frame.moved)

describe('what the rig says of a frame: the person zoomed in it', () => {
  it('says so of every frame in which a key of the zoom moves the view, the last one too, and of none at rest', () => {
    const made = mount('3d')
    made.cam.zoomBy(1.25)
    const frames = drawn(made)
    expect(moving(frames).length).toBeGreaterThan(1)
    expect(moving(frames).every((frame) => frame.zoomed)).toBe(true)
    expect(frames[frames.length - 1]).toEqual({ moved: false, zoomed: false, slid: false })
  })

  it('says so of the frame in which it slides its focus back along the line of sight, once a zoom has ended', () => {
    const made = mount('3d')
    made.rig.wheel(0.2, 640, 360)
    const slides = drawn(made, 60).filter((frame) => frame.slid)
    expect(slides).toHaveLength(1)
    expect(slides[0].zoomed).toBe(true)
  })

  it('says so of a zoom that is made at once, and of "Zoom to 100%"', () => {
    const made = mount('3d')
    made.cam.zoomBy(0.8, { animate: false })
    expect(drawn(made, 1)[0].zoomed).toBe(true)
    made.cam.zoomTo(made.cam.getZoomPercent() === 100 ? 50 : 100)
    expect(moving(drawn(made)).every((frame) => frame.zoomed)).toBe(true)
  })

  it('says so of every frame in which a turn of the wheel moves the view', () => {
    const made = mount('3d')
    made.rig.wheel(0.2, 640, 360)
    const frames = drawn(made, 40)
    expect(moving(frames).length).toBeGreaterThan(1)
    expect(moving(frames).every((frame) => frame.zoomed)).toBe(true)
    expect(frames[frames.length - 1].zoomed).toBe(false)
  })

  it('says so while two fingers slide and their pinch still glides', () => {
    const made = mount('3d')
    made.rig.wheel(0.2, 640, 360)
    drawn(made, 1)
    made.cam.panBy(30, 10, { animate: false })
    expect(drawn(made, 1)[0]).toEqual({ moved: true, zoomed: true, slid: false })
  })

  it.each([
    ['a pan', (cam: Kit['cam']) => cam.panBy(40, 0)],
    ['a turn', (cam: Kit['cam']) => cam.orbitBy(15, 0)],
    ['Fit', (cam: Kit['cam']) => cam.fit(['b'])],
    ['a view that is set', (cam: Kit['cam']) => cam.setView('top')],
  ])('says no zoom of any frame in which %s moves the view', (_what, move) => {
    const made = mount('3d')
    move(made.cam)
    const frames = drawn(made)
    expect(moving(frames).length).toBeGreaterThan(0)
    expect(frames.some((frame) => frame.zoomed && !frame.slid)).toBe(false)
  })

  it('says no zoom once a key that pans has taken over a zoom by a key that still glides', () => {
    const made = mount('3d')
    made.cam.zoomBy(1.25)
    expect(drawn(made, 1)[0].zoomed).toBe(true)
    made.cam.panBy(40, 0)
    const frames = drawn(made)
    expect(moving(frames).length).toBeGreaterThan(0)
    expect(frames.some((frame) => frame.zoomed && !frame.slid)).toBe(false)
  })

  it('says no zoom of a key of the zoom that the limit stops', () => {
    const made = mount('3d')
    made.cam.zoomBy(MAX_SCALE * 1000, { animate: false })
    drawn(made, 2)
    made.cam.zoomBy(1.25)
    expect(drawn(made).some((frame) => frame.zoomed && !frame.slid)).toBe(false)
  })
})
