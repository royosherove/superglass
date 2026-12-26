// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../../../scene/bridge'
import type { CameraPose } from '../../../model/types'
import { makeMovie } from './actions'
import { playFilm, watch } from './driver'
import { stageAway, stageWithStory, steppedFrames } from './testkit'
import type { StandIn } from './testkit'

/**
 * The view that a film gives back when it ends, by where the stage's own framing of everything lands at that
 * moment: on the place of the press of Play, the framing is left to the stage; elsewhere, the camera is put
 * back where it stood at the press.
 */
describe('the view a film gives back when Escape ends it', () => {
  let camera: StandIn
  let frames: ReturnType<typeof steppedFrames>
  let unwatch: () => void

  /** The stage's own framing of everything lands here from now on. */
  function stageFramesAt(position: CameraPose['position']): void {
    if (!bridge.camera) throw new Error('The test has no camera')
    bridge.camera.fit = () => {
      camera.pose = { ...camera.pose, position }
    }
  }

  function filmEndedByEscape(): void {
    playFilm()
    frames(10)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  }

  beforeEach(() => {
    camera = stageWithStory()
    frames = steppedFrames()
    makeMovie()
    unwatch = watch()
  })
  afterEach(() => {
    unwatch()
    stageAway()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('is the place of the press of Play, set last, where the stage\'s own framing lands elsewhere: a view that the person had set, or a stage that a card has come onto since', () => {
    const theirs = camera.pose
    stageFramesAt([theirs.position[0] + 21, theirs.position[1] - 55, theirs.position[2] + 32])
    filmEndedByEscape()
    expect(camera.pose).toEqual(theirs)
    expect(camera.placed[camera.placed.length - 1]).toEqual(theirs)
  })

  it('is left to the stage where its own framing lands on the place of the press of Play: nothing is set after that framing', () => {
    const theirs = camera.pose
    let setAfterTheFraming = 0
    if (!bridge.camera) throw new Error('The test has no camera')
    bridge.camera.fit = () => {
      setAfterTheFraming = -camera.placed.length
    }
    filmEndedByEscape()
    setAfterTheFraming += camera.placed.length
    expect(camera.pose).toEqual(theirs)
    expect(setAfterTheFraming).toBe(0)
  })
})
