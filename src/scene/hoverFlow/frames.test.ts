import { describe, expect, it } from 'vitest'
import { flowingPlace } from '../../hoverFlow/flowing'
import { flowFrames } from './frames'
import { cameraAbove, HEIGHT, stage } from './testing'

/*
 * Who asks the stage for a frame, and when: a place with its own writers, the mesh with everything handed in,
 * and a stage that draws a frame only when a row says so and counts the frames it is asked for. No WebGL, and
 * the time is handed in.
 */

/** The place and the mesh of "hub" on a stage that draws on demand; the place is told first whether less motion is asked. */
function onDemand(lessMotion: boolean) {
  const { dots, flow, seen } = stage()
  const place = flowingPlace(() => seen.now)
  place.tellLessMotion(lessMotion)
  const frames = flowFrames(place, dots)
  const on = { asked: 0, moving: false }
  frames.listen(() => on.asked++)
  const camera = cameraAbove(4)
  /** One frame of the stage; answers whether it asked for the next. */
  const draw = () => frames.frame(on.moving, camera, HEIGHT)
  return { place, frames, dots, flow, seen, on, draw }
}

/** The same with the card of "hub" up and its frame drawn: one frame was asked. */
function cardUp(lessMotion: boolean) {
  const all = onDemand(lessMotion)
  all.place.tellShown({ shape: 'hub' })
  all.draw()
  return all
}

describe('the frames of still arrowheads, where less motion is asked', () => {
  it('the card comes: one frame is asked, it shows the arrowheads and asks for none', () => {
    const { place, dots, flow, on, draw } = onDemand(true)

    place.tellShown({ shape: 'hub' })

    expect(on.asked).toBe(1)
    expect(draw()).toBe(false)
    expect(dots.mesh.visible).toBe(true)
    expect(flow).toMatchObject({ still: true, dots: 2, asked: 0 })
    expect(on.asked).toBe(1)
  })

  it('they stand through 120 frames that others asked for and ask for none', () => {
    const { dots, on, draw } = cardUp(true)

    const asked = Array.from({ length: 120 }, draw)

    expect(asked).not.toContain(true)
    expect(on.asked).toBe(1)
    expect(dots.mesh.visible).toBe(true)
  })

  it('the card goes: one frame is asked, and it hides them', () => {
    const { place, dots, flow, on, draw } = cardUp(true)

    place.tellShown(null)

    expect(on.asked).toBe(2)
    expect(draw()).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(flow.still).toBe(false)
    expect(on.asked).toBe(2)
  })

  it('a run begins to play: one frame is asked, and it hides them', () => {
    const { place, dots, on, draw } = cardUp(true)

    place.tellPlaying(true)

    expect(on.asked).toBe(2)
    expect(draw()).toBe(false)
    expect(dots.mesh.visible).toBe(false)
  })

  it('a step of a run moves: the frame that tells the place hides them, and none is asked; the step ends: that frame shows them, and none is asked', () => {
    const { dots, flow, on, draw } = cardUp(true)

    on.moving = true
    expect(draw()).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(on.asked).toBe(1)

    on.moving = false
    expect(draw()).toBe(false)
    expect(dots.mesh.visible).toBe(true)
    expect(flow.still).toBe(true)
    expect(on.asked).toBe(1)
  })

  it('a picture is taken: its first frame hides them, the frame after it shows them, and neither asks for one', () => {
    const { dots, seen, on, draw } = cardUp(true)

    seen.drawn = false
    expect(draw()).toBe(false)
    expect(dots.mesh.visible).toBe(false)

    seen.drawn = true
    expect(draw()).toBe(false)
    expect(dots.mesh.visible).toBe(true)
    expect(on.asked).toBe(1)
  })

  it('less motion is asked no longer while the card is up: one frame is asked, and the dots run from it', () => {
    const { place, flow, on, draw } = cardUp(true)

    place.tellLessMotion(false)

    expect(on.asked).toBe(2)
    expect(draw()).toBe(true)
    expect(flow.still).toBe(false)
    expect(flow.dots).toBeGreaterThan(2)
  })

  it('less motion is asked while dots run: one frame is asked, the arrowheads stand in it and it asks for none', () => {
    const { place, flow, on, draw } = cardUp(false)

    place.tellLessMotion(true)

    expect(on.asked).toBe(2)
    expect(draw()).toBe(false)
    expect(flow).toMatchObject({ still: true, dots: 2 })
    expect(on.asked).toBe(2)
  })
})

describe('the frames of the dots, with motion allowed', () => {
  it('the card comes: one frame is asked; the card goes: none, the dots had asked for their own', () => {
    const { place, dots, on, draw } = onDemand(false)

    place.tellShown({ shape: 'hub' })
    expect(on.asked).toBe(1)
    expect(draw()).toBe(true)

    place.tellShown(null)
    expect(on.asked).toBe(1)
    expect(draw()).toBe(false)
    expect(dots.mesh.visible).toBe(false)
  })

  it('a step of a run ends under a card: its frame is asked for one more, and the dots that run from it ask for theirs', () => {
    const { on, draw } = cardUp(false)
    on.moving = true
    expect(draw()).toBe(false)

    on.moving = false

    expect(draw()).toBe(true)
    expect(on.asked).toBe(2)
  })
})

describe('the stage goes', () => {
  it('the place is told that no step moves: it answers for the card again', () => {
    const { place, frames, on, draw } = cardUp(true)
    on.moving = true
    draw()
    expect(place.flowingNow()).toBeNull()

    frames.end()

    expect(place.flowingNow()).not.toBeNull()
  })
})
