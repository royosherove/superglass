// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../../factory'
import { movieDrives } from '../../../factory/movie/driving'
import { runInternals } from '../../../factory/runStore'
import { endPresenting, startPresenting } from '../../../commands/present'
import { nextSlide } from '../../../commands/slides'
import type { CameraPose } from '../../../model/types'
import { diveFollowsCamera, setDiveFollowsCamera } from '../../../scene/layerDive'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { makeMovie } from './actions'
import { filmInHand, filmMoves, playFilm, poseAt, secondNow, watch } from './driver'
import type { Film } from './driver'
import { Frame } from './Frame'
import { useMovie } from './store'
import { stageAway, stageWithStory, steppedFrames } from './testkit'
import type { StandIn } from './testkit'

/*
 * A movie shown to a room (the view's brief, rule 8): presenting from the Movie view with a film in hand. The
 * stores, the playhead and presenting are the app's own; the camera and the frames are this folder's stand-ins.
 * A browser under test has no whole screen: presenting goes on in the window.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** A view no film of the example passes through: where a person turned the camera by hand. */
const BY_HAND: CameraPose = { position: [-340, 410, 95], target: [12, 0, -8], projection: 'perspective', zoom: 1 }

describe('a movie shown to a room', () => {
  let camera: StandIn
  let frames: ReturnType<typeof steppedFrames>
  let unwatch: () => void
  const run = () => useRun.getState()
  const ui = () => useUI.getState()
  const film = (): Film => {
    const one = filmInHand()
    if (!one) throw new Error('The test has no film')
    return one
  }
  /** The rig's trip says that it landed: what waits on it runs. */
  const landed = async (): Promise<void> => {
    await Promise.resolve()
    await Promise.resolve()
  }

  beforeEach(() => {
    camera = stageWithStory()
    frames = steppedFrames()
    unwatch = watch()
  })
  afterEach(() => {
    endPresenting()
    unwatch()
    stageAway()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('with a film in hand', () => {
    beforeEach(makeMovie)

    it('gives the camera to the film as presenting begins, paused on the step in hand, and keeps it after a step on', async () => {
      // A step is in hand that the driver was not told of: nobody has the camera when Present is pressed.
      unwatch()
      run().seekBeat(1)
      unwatch = watch()
      expect(movieDrives()).toBe(false)
      startPresenting()
      frames(5)
      expect(ui().presenting).toBe(true)
      expect(run().playing).toBe(false)
      expect(run().beat).toBe(1)
      expect(movieDrives()).toBe(true)
      expect(camera.pose).toEqual(poseAt(film(), secondNow(film())))
      nextSlide()
      frames(5)
      await landed()
      frames(70)
      expect(run().beat).toBe(2)
      expect(movieDrives()).toBe(true)
      expect(useMovie.getState().taken).toBe(false)
      expect(camera.pose).toEqual(poseAt(film(), secondNow(film())))
    })

    it('holds the playback for the film\'s opening when Play is pressed before the first step, and a second press pauses', () => {
      startPresenting()
      frames(3)
      const before = film().times.before
      expect(before).toBeGreaterThan(1)
      run().toggle()
      expect(run().playing).toBe(false)
      expect(filmMoves()).toBe(true)
      frames(10)
      run().toggle()
      expect(filmMoves()).toBe(false)
      frames(Math.ceil(before / 0.05) + 5)
      expect(run().playing).toBe(false)
      expect(run().beat).toBe(-1)
      run().toggle()
      frames(Math.ceil(before / 0.05))
      expect(run().playing).toBe(true)
      expect(ui().presenting).toBe(true)
    })

    it('travels to the view of a step gone to while paused, in one trip that is not cut short and is no hand of the person\'s', async () => {
      startPresenting()
      frames(3)
      expect(camera.flown).toBe(0)
      const asked = camera.placed.length
      nextSlide()
      frames(1)
      expect(camera.flown).toBe(1)
      expect(camera.placed.length).toBe(asked + 1)
      expect(camera.placed[asked]).toEqual(poseAt(film(), secondNow(film())))
      // On its way the camera is somewhere between the two views: the film keeps it.
      camera.pose = BY_HAND
      frames(20)
      expect(camera.placed.length).toBe(asked + 1)
      expect(movieDrives()).toBe(true)
      camera.pose = camera.placed[asked]
      await landed()
      frames(70)
      expect(camera.flown).toBe(1)
      expect(movieDrives()).toBe(true)
      expect(useMovie.getState().taken).toBe(false)
    })

    it('places the view of a step at once where less motion is asked, and cuts while the film plays', () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }))
      startPresenting()
      frames(3)
      const asked = camera.placed.length
      nextSlide()
      frames(2)
      expect(camera.placed.length).toBeGreaterThan(asked)
      expect(camera.flown).toBe(0)
      vi.stubGlobal('matchMedia', () => ({ matches: false }))
      useRun.setState({ playing: true })
      run().seekBeat(3)
      frames(3)
      expect(camera.flown).toBe(0)
      expect(camera.pose).toEqual(poseAt(film(), secondNow(film())))
    })

    it('puts out what lies outside the picture and draws no edge while presenting; the working frame is back after', () => {
      vi.stubGlobal('ResizeObserver', class {
        observe(): void {}
        disconnect(): void {}
      })
      const stage = document.createElement('div')
      Object.defineProperties(stage, { clientWidth: { value: 1200 }, clientHeight: { value: 500 } })
      const host = document.body.appendChild(document.createElement('div'))
      const root = createRoot(host)
      act(() => root.render(createElement(Frame, { stage })))
      const seen = () => ({ edge: host.querySelectorAll('.movie-frame__edge').length, bands: host.querySelectorAll('.movie-frame__band').length, out: host.querySelectorAll('.movie-frame__band--film').length })
      const bands = seen().bands
      expect(bands).toBeGreaterThan(0)
      expect(seen()).toEqual({ edge: 1, bands, out: 0 })
      act(() => startPresenting())
      expect(seen()).toEqual({ edge: 0, bands, out: bands })
      act(() => endPresenting())
      expect(seen()).toEqual({ edge: 1, bands, out: 0 })
      act(() => root.unmount())
    })

    it('leaves the last picture on the stage at the film\'s end: presenting goes on and the interface stays hidden', () => {
      startPresenting()
      frames(3)
      const lastBeat = film().times.beats[film().times.beats.length - 1]
      run().seekBeat(lastBeat.index)
      runInternals.head.progress = 1
      runInternals.head.rested = lastBeat.ends - lastBeat.arrives - 0.02
      // The playback plays its last rest out and stops, as it does at a story's end.
      useRun.setState({ playing: true })
      useRun.setState({ playing: false })
      frames(Math.ceil(film().times.ending / 0.05) + 10)
      expect(filmMoves()).toBe(false)
      expect(ui().presenting).toBe(true)
      expect(ui().showUI).toBe(false)
      expect(movieDrives()).toBe(true)
      expect(camera.pose).toEqual(poseAt(film(), lastBeat.ends + film().times.ending))
      // A step on from the last goes nowhere.
      nextSlide()
      frames(3)
      expect(run().beat).toBe(lastBeat.index)
      expect(ui().presenting).toBe(true)
    })

    /** The six things a person has before Present, read one by one. */
    const sixThings = () => ({ pose: camera.pose, viewMode: ui().viewMode, projection: ui().projection, speed: run().speed, held: run().cameraHeld, fade: diveFollowsCamera() })

    it('gives back the view, the view mode, the projection, the speed, the hold and the fade when presenting ends, and hears no Escape after', () => {
      run().setSpeed(2)
      setDiveFollowsCamera(false)
      useUI.setState({ viewMode: '2d', projection: 'orthographic' })
      camera.pose = { ...BY_HAND, projection: 'orthographic' }
      const before = sixThings()
      startPresenting()
      frames(5)
      nextSlide()
      frames(5)
      expect(run().cameraHeld).toBe(true)
      expect(movieDrives()).toBe(true)
      endPresenting()
      frames(40)
      expect(movieDrives()).toBe(false)
      expect(run().playing).toBe(false)
      const after = sixThings()
      expect(after.pose).toEqual(before.pose)
      expect(after.viewMode).toBe(before.viewMode)
      expect(after.projection).toBe(before.projection)
      expect(after.speed).toBe(before.speed)
      expect(after.held).toBe(before.held)
      expect(after.fade).toBe(before.fade)
      expect(ui().showUI).toBe(true)
      const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
      window.dispatchEvent(escape)
      expect(escape.defaultPrevented).toBe(false)
    })

    it('gives the same back after the person turned the view and went one step more: the hold is off where they had it off', async () => {
      const before = sixThings()
      expect(before.held).toBe(false)
      startPresenting()
      frames(70)
      camera.pose = BY_HAND
      frames(5)
      expect(useMovie.getState().taken).toBe(true)
      expect(movieDrives()).toBe(false)
      expect(camera.pose).toEqual(BY_HAND)
      nextSlide()
      frames(3)
      await landed()
      frames(3)
      expect(movieDrives()).toBe(true)
      endPresenting()
      frames(40)
      expect(sixThings()).toEqual(before)
    })

    it('ends the card\'s Play without showing the interface when presenting begins over it, and shows it when presenting ends', () => {
      playFilm()
      frames(5)
      expect(ui().showUI).toBe(false)
      startPresenting()
      frames(5)
      expect(useMovie.getState().filming).toBe(false)
      expect(ui().presenting).toBe(true)
      expect(ui().showUI).toBe(false)
      expect(movieDrives()).toBe(true)
      const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
      window.dispatchEvent(escape)
      expect(escape.defaultPrevented).toBe(false)
      expect(ui().presenting).toBe(true)
      endPresenting()
      frames(40)
      expect(ui().showUI).toBe(true)
      expect(movieDrives()).toBe(false)
    })

    it('reads the drawing and writes nothing: Present, Play, three steps and the end leave it and its undo stack as they were', () => {
      const doc = useDoc.getState().doc
      const said = JSON.stringify(doc)
      const undo = useDoc.getState().past.length
      startPresenting()
      frames(3)
      run().toggle()
      frames(10)
      run().toggle()
      for (let step = 0; step < 3; step++) {
        nextSlide()
        frames(3)
      }
      endPresenting()
      frames(40)
      expect(useDoc.getState().doc).toBe(doc)
      expect(JSON.stringify(useDoc.getState().doc)).toBe(said)
      expect(useDoc.getState().past.length).toBe(undo)
    })
  })

  it('leaves presenting as it is with no film in hand: the hold is asked and the driver never takes the camera', () => {
    startPresenting()
    frames(5)
    nextSlide()
    frames(5)
    expect(ui().presenting).toBe(true)
    expect(run().cameraHeld).toBe(true)
    expect(movieDrives()).toBe(false)
    expect(camera.placed).toEqual([])
  })

  it('leaves presenting from Story as it is though the story has a movie', () => {
    makeMovie()
    // The Movie view is left: nothing of it watches.
    unwatch()
    useUI.setState({ factoryView: 'story' })
    startPresenting()
    frames(5)
    nextSlide()
    frames(5)
    expect(run().cameraHeld).toBe(true)
    expect(movieDrives()).toBe(false)
    expect(camera.placed).toEqual([])
  })
})
