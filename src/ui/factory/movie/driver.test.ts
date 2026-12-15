// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openScenario, runBeats, useRun } from '../../../factory'
import { runInternals } from '../../../factory/runStore'
import { movieOfRun } from '../../../factory/movie/auto'
import { movieDrives } from '../../../factory/movie/driving'
import { diveFollowsCamera, setDiveFollowsCamera } from '../../../scene/layerDive'
import { cubeShown } from '../../../scene/stage/cubeShown'
import { useDoc } from '../../../store/docStore'
import { blocked } from '../../../store/doorTestkit'
import { useUI } from '../../../store/uiStore'
import { addThisView, makeMovie } from './actions'
import { answerMotion, filmInHand, filmMoves, playFilm, poseAt, secondNow, stopFilm, watch } from './driver'
import { MOTION_ASKED_KEY, movieInHand, useMovie } from './store'
import { stageAway, stageWithRun, stageWithStory, steppedFrames } from './testkit'
import type { StandIn } from './testkit'

describe('the movie\'s camera driver', () => {
  let camera: StandIn
  let frames: ReturnType<typeof steppedFrames>
  let unwatch: () => void
  const run = () => useRun.getState()
  beforeEach(() => {
    localStorage.removeItem(MOTION_ASKED_KEY)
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

  it('holds the playback before the first step for the film\'s opening, then lets it play', () => {
    const before = filmInHand()?.times.before ?? 0
    expect(before).toBeGreaterThan(1)
    run().play()
    expect(run().playing).toBe(false)
    expect(filmMoves()).toBe(true)
    frames(Math.floor((before - 0.5) / 0.05))
    expect(run().playing).toBe(false)
    expect(run().beat).toBe(-1)
    frames(12)
    expect(run().playing).toBe(true)
  })

  it('places the camera where the film\'s own functions say for the second the page is at', () => {
    run().play()
    frames(20)
    const film = filmInHand()
    expect(film).not.toBeNull()
    if (!film) return
    expect(secondNow(film)).toBeCloseTo(1, 6)
    expect(camera.pose).toEqual(poseAt(film, secondNow(film)))
    expect(movieDrives()).toBe(true)
  })

  it('takes no hand at the camera while the film moves, and takes it again at a pause', () => {
    run().play()
    frames(3)
    expect(camera.input).toBe(false)
    run().play()
    frames(2)
    expect(filmMoves()).toBe(false)
    expect(camera.input).toBe(true)
  })

  it('lets go when the person moves the camera while the film is paused, and the card says the camera is theirs', () => {
    run().seekBeat(1)
    frames(80)
    expect(movieDrives()).toBe(true)
    camera.pose = { ...camera.pose, position: [camera.pose.position[0] + 50, camera.pose.position[1], camera.pose.position[2]] }
    frames(2)
    expect(movieDrives()).toBe(false)
    expect(useMovie.getState().taken).toBe(true)
    const theirs = camera.pose
    frames(5)
    expect(camera.pose).toBe(theirs)
  })

  it('stands down while a capture has the stage: the playhead an export puts back is no step the person went to, and their view stays theirs', () => {
    const theirs = camera.pose
    useUI.setState({ exporting: true })
    run().seekBeat(1)
    frames(5)
    expect(movieDrives()).toBe(false)
    expect(camera.pose).toBe(theirs)
    useUI.setState({ exporting: false })
    run().seekBeat(0)
    frames(5)
    expect(movieDrives()).toBe(true)
    expect(camera.pose).not.toBe(theirs)
  })

  it('plays at speed 1 with the hold off and the layers\' fade following its camera, and puts all three back when it lets go', () => {
    run().setSpeed(2)
    run().holdCamera(true)
    setDiveFollowsCamera(false)
    run().seekBeat(0)
    frames(2)
    expect([run().speed, run().cameraHeld, diveFollowsCamera()]).toEqual([1, false, true])
    stopFilm()
    expect([run().speed, run().cameraHeld, diveFollowsCamera()]).toEqual([2, true, false])
  })

  it('the card\'s Play hides the interface and starts the film at its beginning; Escape brings back the interface and the view, the view mode and the projection the person had', () => {
    useUI.setState({ viewMode: '2d', projection: 'orthographic' })
    const theirs = { position: [0, 1000, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number], projection: 'orthographic' as const, zoom: 1 }
    camera.pose = theirs
    run().seekBeat(2)
    stopFilm()
    camera.pose = theirs
    playFilm()
    frames(10)
    expect(useUI.getState().showUI).toBe(false)
    expect(run().beat).toBe(-1)
    expect(useUI.getState().viewMode).toBe('3d')
    expect(camera.pose).not.toEqual(theirs)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(useUI.getState().showUI).toBe(true)
    expect(useMovie.getState().filming).toBe(false)
    expect(run().playing).toBe(false)
    expect(camera.pose).toEqual(theirs)
    expect([useUI.getState().viewMode, useUI.getState().projection]).toEqual(['2d', 'orthographic'])
    expect(movieDrives()).toBe(false)
  })

  it('the card\'s Play gives back the view that stood when it was pressed, also one the driver had placed there: not an older view of the person\'s', () => {
    const first = camera.pose
    // A step gone to: the driver takes the camera, keeps the person's view and places the path's.
    run().seekBeat(1)
    frames(10)
    const onPath = camera.pose
    expect(onPath).not.toEqual(first)
    playFilm()
    frames(10)
    expect(camera.pose).not.toEqual(onPath)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(camera.pose).toEqual(onPath)
  })

  it('counts the ending once the story has ended by itself, a frame short of its last rest, and then ends the card\'s Play', () => {
    playFilm()
    const film = filmInHand()
    if (!film) throw new Error('The test has no film')
    const lastBeat = film.times.beats[film.times.beats.length - 1]
    run().seekBeat(lastBeat.index)
    runInternals.head.progress = 1
    runInternals.head.rested = lastBeat.ends - lastBeat.arrives - 0.02
    // The playback plays its last rest out and stops, as it does at a story's end.
    useRun.setState({ playing: true })
    useRun.setState({ playing: false })
    expect(filmMoves()).toBe(true)
    frames(2)
    expect(secondNow(film)).toBeGreaterThan(lastBeat.ends)
    frames(Math.ceil(film.times.ending / 0.05) + 2)
    expect(useMovie.getState().filming).toBe(false)
    expect(useUI.getState().showUI).toBe(true)
    expect(movieDrives()).toBe(false)
  })

  it('goes on with a rest a person paused in: Play holds the playback for what was left of the rest and loses no second of the film', () => {
    const film = filmInHand()
    if (!film) throw new Error('The test has no film')
    const beat = film.times.beats[1]
    expect(beat.ends - beat.arrives).toBeGreaterThan(1)
    run().seekBeat(beat.index)
    runInternals.head.progress = 1
    runInternals.head.rested = 0.5
    useRun.setState({ playing: true })
    run().pause()
    const paused = secondNow(film)
    expect(paused).toBeCloseTo(beat.arrives + 0.5, 6)
    run().play()
    expect([run().playing, filmMoves()]).toEqual([false, true])
    frames(4)
    expect(run().beat).toBe(beat.index)
    expect(secondNow(film)).toBeCloseTo(paused + 0.2, 6)
    // A second press pauses the rest that is counted, and a third goes on with it.
    run().play()
    frames(4)
    expect([filmMoves(), secondNow(film)]).toEqual([false, expect.closeTo(paused + 0.2, 6)])
    run().play()
    frames(Math.ceil((beat.ends - paused - 0.2) / 0.05) + 1)
    expect(run().playing).toBe(true)
  })

  it('places no pose while the stage is drawn at another size than its place on the page has: the film\'s first picture waits for the stage the hidden interface leaves', () => {
    const place = document.querySelector('canvas')?.parentElement
    if (!place) throw new Error('The test has no stage on the page')
    const sized = (width: number, height: number): void => {
      Object.defineProperty(place, 'clientWidth', { configurable: true, value: width })
      Object.defineProperty(place, 'clientHeight', { configurable: true, value: height })
    }
    sized(1600, 900)
    const theirs = camera.pose
    playFilm()
    frames(5)
    const film = filmInHand()
    expect(camera.pose).toBe(theirs)
    expect(film && secondNow(film)).toBe(0)
    sized(1200, 800)
    frames(2)
    expect(camera.pose).not.toBe(theirs)
    expect(film && secondNow(film)).toBeCloseTo(0.1, 6)
  })

  it('takes the view cube off the stage while the card\'s Play hides the interface, and at no other time', () => {
    expect(cubeShown(useUI.getState())).toBe(true)
    run().play()
    frames(2)
    expect(cubeShown(useUI.getState())).toBe(true)
    stopFilm()
    playFilm()
    expect(cubeShown(useUI.getState())).toBe(false)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(cubeShown(useUI.getState())).toBe(true)
  })

  it('moves as always once a person who wants less motion has answered "Play": the story\'s steps glide while the movie drives, and not after', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    expect(runInternals.reducedMotion()).toBe(true)
    playFilm()
    answerMotion(true)
    expect(runInternals.reducedMotion()).toBe(false)
    stopFilm()
    expect(runInternals.reducedMotion()).toBe(true)
  })

  it('asks a person who wants less motion once: "Not now" plays nothing, "Play" plays, and no question comes again', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    playFilm()
    expect(useMovie.getState().asking).toBe('film')
    expect(useUI.getState().showUI).toBe(true)
    answerMotion(false)
    expect([useMovie.getState().asking, useMovie.getState().filming, filmMoves()]).toEqual([null, false, false])
    playFilm()
    expect(useMovie.getState().asking).toBe('film')
    answerMotion(true)
    expect(useMovie.getState().filming).toBe(true)
    stopFilm()
    playFilm()
    expect(useMovie.getState().asking).toBeNull()
    expect(useMovie.getState().filming).toBe(true)
  })

  it('does not ask a person who wants less motion where the browser\'s storage cannot be touched', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    blocked('localStorage')
    playFilm()
    expect(useMovie.getState().asking).toBeNull()
    expect(useMovie.getState().filming).toBe(true)
  })
})

describe('a movie of a run, on a drawing that has no story', () => {
  let camera: StandIn
  let frames: ReturnType<typeof steppedFrames>
  let unwatch: () => void
  beforeEach(() => {
    localStorage.removeItem(MOTION_ASKED_KEY)
    camera = stageWithRun()
    frames = steppedFrames()
    useDoc.getState().setMovies([movieOfRun(openScenario(), { id: 'r', name: 'A run', mode: '3d' })])
    unwatch = watch()
  })
  afterEach(() => {
    unwatch()
    stageAway()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('is a film of every stop of the run and three seconds of ending, and its camera turns along it', () => {
    const film = filmInHand()
    expect(film?.movie.plays).toEqual({ run: openScenario().id })
    if (!film) return
    expect(openScenario().steps).toEqual([])
    expect(film.times.beats).toHaveLength(runBeats().length)
    expect(film.times.ending).toBe(3)
    expect(film.times.seconds).toBeCloseTo(film.times.beats[film.times.beats.length - 1].ends + film.times.ending, 6)
    const places = new Set(Array.from({ length: 9 }, (_, i) => JSON.stringify(poseAt(film, (film.times.seconds * (i + 1)) / 10).position)))
    expect(places.size).toBeGreaterThanOrEqual(3)
  })

  it('plays from the card with the interface away, and Escape brings the interface and the view back', () => {
    const theirs = camera.pose
    playFilm()
    frames(10)
    expect(useUI.getState().showUI).toBe(false)
    expect(filmMoves()).toBe(true)
    expect(camera.pose).not.toEqual(theirs)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(useUI.getState().showUI).toBe(true)
    expect(useMovie.getState().filming).toBe(false)
    expect(camera.pose).toEqual(theirs)
  })

  it('"Add this view" at a stop that nobody told adds a camera mark there and names the stop as the playback bar does', () => {
    useRun.getState().seekBeat(1)
    frames(4)
    camera.pose = { position: [900, 700, 300], target: [10, 0, 20], projection: 'perspective', zoom: 1 }
    addThisView()
    expect(movieInHand()?.marks).toHaveLength(3)
    expect(useMovie.getState().said).toBe('A camera mark was added at stop 2.')
  })
})
