import { beforeEach, describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { advancePlayback, openScenario, playhead, playheadRested, runBeats, runNamesGraph, runReader, useRun } from '../factory'
import { movieOfRun, movieOfStory } from '../factory/movie/auto'
import { filmShowsCaptions, showFilmOf } from '../factory/movie/driving'
import { toldStory } from '../factory/movie/testkit'
import { filmSecond, filmTimes } from '../factory/movie/times'
import { startCaption } from '../factory/story/captions'
import { dressFor } from '../factory/story/dress'
import { factoryOf } from '../model/factory'
import type { CameraPose } from '../model/types'
import { loadSample } from '../samples'
import { aiSoftwareFactory } from '../samples/softwareFactory'
import { cameraAt, planPath } from '../scene/movie/path'
import { poseOnStage } from '../scene/movie/views'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { stopsOnStage } from '../ui/factory/movie/stops'
import { filmOf, stopsThatFit } from './movie'
import { captureFraming, filmOnStage, filmTooLong, followPath, planStory, planVideo, storyOpenFor, tellStory } from './video'
import type { FilmHead, PlaybackFacts } from './video'

const FPS = 30
const told = toldStory(aiSoftwareFactory(), 'A chat message becomes a release')
const movie = movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' })
const times = filmTimes(told.beats, movie, told.title)
/** A stage as a window of 1280 x 720 leaves it in Story, and the film's first choice of size. */
const STAGE = { width: 932, height: 614 }
const CLIP = { width: 1920, height: 1080 }
const framed = captureFraming(movie.shape, STAGE, CLIP)
const path = planPath(movie, told.beats, told.doc, { picture: framed.picture, times })
/** What the model's functions say for a playhead: the one thing a frame's pose may be. */
const poseFor = (head: Parameters<typeof filmSecond>[1]): CameraPose => poseOnStage(cameraAt(path, filmSecond(times, head)), framed)
const TITLE: FilmHead = { beat: -1, progress: 0, rested: 0, playing: false }
const lastBeat = times.beats[times.beats.length - 1]

const distance = (pose: CameraPose): number => Math.hypot(...pose.position.map((value, axis) => value - pose.target[axis]))

describe('the camera of a movie in a clip, frame by frame', () => {
  it('opens on the path: frame n of the opening is cameraAt(plan, filmSecond(…, stood n / fps)), and frame 0 is the path\'s first pose', () => {
    const camera = followPath(times, path, framed, FPS)
    expect(camera.frame(TITLE)).toEqual(poseOnStage(cameraAt(path, 0), framed))
    for (let n = 1; n <= 40; n++) expect(camera.frame(TITLE)).toEqual(poseFor({ beat: -1, progress: 0, rested: 0, stood: n / FPS }))
  })

  it('moves through the opening and stands at its end for as long as the story has not begun', () => {
    const camera = followPath(times, path, framed, FPS)
    const poses = Array.from({ length: Math.ceil(times.before * FPS) + 20 }, () => camera.frame(TITLE))
    expect(poses[30]).not.toEqual(poses[0])
    expect(poses[poses.length - 1]).toEqual(poseOnStage(cameraAt(path, times.before), framed))
    expect(poses[poses.length - 1]).toEqual(poses[poses.length - 2])
  })

  it('follows a step\'s glide by the playhead\'s own progress', () => {
    const camera = followPath(times, path, framed, FPS)
    for (const progress of [0, 0.25, 0.5, 0.75]) {
      expect(camera.frame({ beat: 3, progress, rested: 0, playing: true })).toEqual(poseFor({ beat: 3, progress, rested: 0, stood: 0 }))
    }
  })

  it('follows a step\'s rest by the playback\'s own rest', () => {
    const camera = followPath(times, path, framed, FPS)
    camera.frame({ beat: 3, progress: 0.9, rested: 0, playing: true })
    for (let n = 0; n <= 20; n++) expect(camera.frame({ beat: 3, progress: 1, rested: n / FPS, playing: true })).toEqual(poseFor({ beat: 3, progress: 1, rested: n / FPS, stood: 0 }))
  })

  it('stands at the rest\'s end while the telling rests longer than planned, or waits where it is', () => {
    const camera = followPath(times, path, framed, FPS)
    const beat = times.beats[3]
    const planned = beat.ends - beat.arrives
    const atEnd = poseOnStage(cameraAt(path, beat.ends), framed)
    // A caption that is read longer: the rest goes on past the planned one.
    for (let n = 0; n < 60; n++) expect(camera.frame({ beat: beat.index, progress: 1, rested: planned + n / FPS, playing: true })).toEqual(atEnd)
    // A diagram inside opens: the playhead stands, and frames go by.
    const waits = Array.from({ length: 30 }, () => camera.frame({ beat: beat.index + 1, progress: 0, rested: 0, playing: true }))
    expect(waits[29]).toEqual(waits[0])
    expect(waits[0]).toEqual(poseFor({ beat: beat.index + 1, progress: 0, rested: 0, stood: 0 }))
  })

  it('plays the ending out once the playback has stopped on the last step, and is over when the ending is: as many frames as the ending lasts', () => {
    const camera = followPath(times, path, framed, FPS)
    // The playback ends its last rest up to a frame short of the planned one: the rest is over all the same.
    const short = lastBeat.ends - lastBeat.arrives - 0.02
    camera.frame({ beat: lastBeat.index, progress: 1, rested: short, playing: true })
    const stopped: FilmHead = { beat: lastBeat.index, progress: 1, rested: short, playing: false }
    const ending: Array<CameraPose | null> = []
    for (let n = 0; n < times.ending * FPS + 5; n++) ending.push(camera.frame(stopped))
    expect(ending[0]).toEqual(poseOnStage(cameraAt(path, lastBeat.ends), framed))
    expect(ending[45]).toEqual(poseFor({ beat: lastBeat.index, progress: 1, rested: lastBeat.ends - lastBeat.arrives, stood: 45 / FPS }))
    expect(ending.filter((pose) => pose !== null)).toHaveLength(Math.round(times.ending * FPS))
    expect(ending[Math.round(times.ending * FPS)]).toBeNull()
  })

  it('holds the second through a rest on the last step that outlasts its plan, and plays the whole ending out once the playback has stopped', () => {
    const camera = followPath(times, path, framed, FPS)
    const planned = lastBeat.ends - lastBeat.arrives
    const atEnd = poseOnStage(cameraAt(path, lastBeat.ends), framed)
    // The words on the stage take longer to read than the time line took them to: two seconds more of rest.
    for (let n = 0; n < 2 * FPS; n++) expect(camera.frame({ beat: lastBeat.index, progress: 1, rested: planned + n / FPS, playing: true })).toEqual(atEnd)
    const stopped: FilmHead = { beat: lastBeat.index, progress: 1, rested: planned + 2, playing: false }
    const ending = Array.from({ length: Math.round(times.ending * FPS) + 5 }, () => camera.frame(stopped))
    expect(ending.filter((pose) => pose !== null)).toHaveLength(Math.round(times.ending * FPS))
  })

  it('is over where the telling has stopped on a step and no second passes any more', () => {
    const camera = followPath(times, path, framed, FPS)
    camera.frame({ beat: 3, progress: 0.4, rested: 0, playing: true })
    expect(camera.frame({ beat: 3, progress: 0.4, rested: 0, playing: false })).not.toBeNull()
    expect(camera.frame({ beat: 3, progress: 0.4, rested: 0, playing: false })).toBeNull()
  })
})

describe('the playhead\'s rest, as a film reads it', () => {
  beforeEach(() => {
    const doc = loadSample('ticket-to-pull-request', CLASSIC_THEME)
    if (!doc) throw new Error('The example did not load')
    useUI.getState().setAppMode('factory')
    useUI.getState().setFactoryView('story')
    useDoc.getState().setDocument(doc)
    useUI.getState().setScenario('s_told')
    const run = useRun.getState()
    run.setSpeed(1)
    run.wantPart('lead')
    run.rerun()
    run.restart()
    expect(useRun.getState().status).toBe('ready')
  })

  it('is nothing while a step glides, then a thirtieth of a second for each frame the playback rests', () => {
    useRun.getState().play()
    const progress = (): number => {
      const { cursor } = playhead()
      return cursor.at === 'beat' ? cursor.progress : 0
    }
    // (Before the first step Play calls the rest over, so that the story leaves at once: no film reads it there.)
    advancePlayback(1 / FPS, true)
    let frames = 1
    for (; progress() < 1 && frames < 100; frames++) {
      expect(playheadRested()).toBe(0)
      advancePlayback(1 / FPS, true)
    }
    expect(frames).toBeGreaterThan(20)
    const began = playheadRested()
    expect(began).toBeLessThan(1 / FPS)
    for (let n = 1; n <= 10; n++) {
      advancePlayback(1 / FPS, true)
      expect(playheadRested()).toBeCloseTo(began + n / FPS, 9)
    }
    useRun.getState().pause()
  })
})

describe('a movie\'s film as a story\'s plan', () => {
  const facts: PlaybackFacts = { motion: 'beats', beats: told.beats.length, captions: told.beats.map((beat) => beat.say), title: told.title, ended: 0, time: 0 }
  const story = planStory(undefined, facts)
  const doc = structuredClone(told.doc)
  if (doc.factory) doc.factory.movies = [movie]
  const film = filmOf(doc)
  if ('refused' in film) throw new Error(film.refused)

  it('is as long as the film: the title is held inside the opening and not a second time, and the ending is counted', () => {
    const { told: plan } = filmOnStage(film, story, told.beats, told.title, 'mp4')
    expect(plan.seconds).toBe(times.seconds)
    expect(plan.story?.title).toBe(times.before)
    expect(plan.cut).toBe(false)
    // The frames before the first step are the opening's length times the rate.
    expect(Math.round((plan.story?.title ?? 0) * FPS)).toBe(Math.round(Math.max(movie.opening ?? 0, story?.story?.title ?? 0) * FPS))
    // And the rest of the film is the story's own stops and the ending: nothing is held after the opening.
    expect(plan.seconds - times.before - times.ending).toBeCloseTo((story?.seconds ?? 0) - (story?.story?.title ?? 0), 9)
  })

  it('gives the clip the film\'s frames, with no turn, no dive and no zoom of the stack', () => {
    const { told: plan } = filmOnStage(film, story, told.beats, told.title, 'mp4')
    const video = planVideo({ format: 'mp4', motion: { playback: 'story' } }, { viewMode: '3d', hasFlow: false, canDive: true, factory: true, playback: plan })
    expect(video.frames).toBe(Math.ceil(times.seconds * FPS - 1e-6))
    expect([video.orbit, video.dive, video.spread]).toEqual([0, false, false])
  })

  it('refuses a film that is longer than a clip may be in a movie\'s sentence, with the stops that fit: a GIF names MP4 and WebM, and nobody is told to choose a range', () => {
    const fits = stopsThatFit(times, 60)
    expect(fits).not.toBeNull()
    if (!fits) return
    expect(filmTooLong('gif', fits)).toBe(`This movie is longer than a GIF can be (1 minute). Steps ${fits.first} to ${fits.last} fit. Export it as MP4 or WebM, or make a shorter movie.`)
    expect(filmTooLong('mp4', { first: 1, last: 40 })).toBe('This movie is longer than an MP4 can be (10 minutes). Steps 1 to 40 fit. Make a shorter movie.')
    expect(() => filmOnStage(film, story, told.beats, told.title, 'gif')).toThrow(filmTooLong('gif', fits))
  })

  it('refuses a movie whose story has no step', () => {
    expect(() => filmOnStage(film, null, [], '', 'mp4')).toThrow('The story of the movie "Launch film" has no steps yet: there is nothing to film.')
  })

  it('refuses a movie of a run where nothing runs in a sentence that names the movie and no story', () => {
    expect(() => filmOnStage({ ...film, run: true }, null, [], '', 'mp4')).toThrow('Nothing of this drawing runs yet: there is nothing to film for the movie "Launch film".')
  })

  it('says of a movie of a run that is longer than a clip may be the stops that fit in the word of its playback bar, and tells nobody to make a shorter movie', () => {
    const stops = { one: 'stop', many: 'stops' }
    expect(filmTooLong('gif', { first: 1, last: 9 }, { run: true }, stops)).toBe('This movie is longer than a GIF can be (1 minute). Stops 1 to 9 fit. Export it as MP4 or WebM.')
    expect(filmTooLong('gif', { first: 1, last: 1 }, { run: true }, stops)).toBe('This movie is longer than a GIF can be (1 minute). Stop 1 fits. Export it as MP4 or WebM.')
    expect(filmTooLong('webm', { first: 1, last: 40 }, { run: true }, stops)).toBe('This movie is longer than a WebM can be (10 minutes). Stops 1 to 40 fit. A movie of a run plays every stop, so this one cannot be exported.')
    expect(filmTooLong('mp4', { first: 1, last: 40 }, { run: true })).toBe('This movie is longer than an MP4 can be (10 minutes). Steps 1 to 40 fit. A movie of a run plays every stop, so this one cannot be exported.')
    const fits = stopsThatFit(times, 60)
    if (!fits) throw new Error('The film of the test fits a GIF.')
    expect(() => filmOnStage({ ...film, run: true }, story, told.beats, told.title, 'gif')).toThrow(`This movie is longer than a GIF can be (1 minute). Steps ${fits.first} to ${fits.last} fit. Export it as MP4 or WebM.`)
  })

  it('leaves the plan of a clip that names no movie as it was: a path is not read by the plan', () => {
    const context = { viewMode: '3d' as const, hasFlow: true, canDive: true }
    expect(planVideo({ format: 'mp4', motion: { orbit: 90, path: 'mv_1' } }, context)).toEqual(planVideo({ format: 'mp4', motion: { orbit: 90 } }, context))
  })
})

describe('where a film\'s frame lies in a capture', () => {
  const pose = cameraAt(path, 0)

  it('is as high as the stage where the clip is the wider of the two, and a pose keeps its distance', () => {
    expect(framed.place).toEqual(STAGE)
    expect(framed.frame.height).toBeCloseTo(STAGE.height, 9)
    expect(framed.frame.width).toBeCloseTo((STAGE.height * 16) / 9, 9)
    expect(framed.frame.x).toBeCloseTo((STAGE.width - (STAGE.height * 16) / 9) / 2, 9)
    expect(distance(poseOnStage(pose, framed))).toBeCloseTo(distance(pose), 6)
  })

  it('is higher than the stage where the stage is the wider of the two: the camera comes nearer so that the clip shows the film\'s picture and no more', () => {
    const wide = captureFraming(movie.shape, { width: 1600, height: 600 }, CLIP)
    expect(wide.frame.width).toBeCloseTo(1600, 9)
    expect(wide.frame.height).toBeCloseTo(900, 9)
    expect(distance(poseOnStage(pose, wide)) / distance(pose)).toBeCloseTo(600 / 900, 6)
  })

  it('lies inside a clip of another shape than the movie\'s', () => {
    const square = captureFraming('16:9', { width: 1000, height: 1000 }, { width: 1080, height: 1080 })
    expect(square.frame.width).toBeCloseTo(1000, 9)
    expect(square.frame.height).toBeCloseTo(562.5, 9)
  })
})

describe('the film a clip says to the stage', () => {
  it('is told without its captions where the movie leaves them out, though the Movie view closes for the capture and takes its own film off; the view\'s own film is on the stage again after it', async () => {
    const silent = { ...movie, captions: false as const }
    // The Movie view is open on that movie, as its `enter` says it; its `leave` takes the film off again.
    let viewOff = showFilmOf(() => silent)
    const back = await storyOpenFor({ movie: silent }, async () => {
      viewOff()
      return async () => {
        viewOff = showFilmOf(() => silent)
      }
    })
    expect(filmShowsCaptions()).toBe(false)
    await back()
    expect(filmShowsCaptions()).toBe(false)
    viewOff()
    expect(filmShowsCaptions()).toBe(true)
  })

  it('says no film for a clip that is no movie\'s: a story is told with its captions, and the view is given back', async () => {
    let given = false
    const back = await storyOpenFor(null, async () => async () => {
      given = true
    })
    expect(filmShowsCaptions()).toBe(true)
    await back()
    expect(given).toBe(true)
  })
})

describe('a film made frame by frame of the playback\'s own clock', () => {
  /**
   * The frames a clip of the first movie of the example gets, as the recorder makes them: the title held, the
   * story set going, the camera asked of the playhead before every frame, the playback moved a frame on after
   * it. The stage is stood in for by the pure half that dresses it: each stop wears the caption `dressFor` gives.
   */
  function filmed(sample: string, scenario: string | null, run: boolean): { frames: number; seconds: number; playing: boolean; story: string } {
    const doc = loadSample(sample, CLASSIC_THEME)
    if (!doc) throw new Error('The example did not load')
    useUI.getState().setAppMode('factory')
    useUI.getState().setFactoryView('story')
    useDoc.getState().setDocument(doc)
    if (scenario) useUI.getState().setScenario(scenario)
    const playback = useRun.getState()
    playback.setSpeed(1)
    playback.wantPart('lead')
    playback.rerun()
    playback.restart()
    const beats = runBeats()
    const story = openScenario()
    const made = run ? movieOfRun(story, { id: 'mv_1', name: 'A day' }) : movieOfStory(story, beats, { id: 'mv_1', name: 'A day' })
    const film = filmOf({ ...doc, factory: { ...factoryOf(doc), movies: [made] } })
    const reader = runReader()
    const record = useRun.getState().run
    if ('refused' in film || !reader || !record) throw new Error('There is nothing to film')
    const worn = (beat: number): string =>
      beat < 0
        ? startCaption(story, beats.length, true).text
        : (dressFor(doc, runNamesGraph(), record, reader, story, beats[beat], { beats, scope: '', nameTag: true, arrived: true, capture: true }).caption?.text ?? '')
    const facts: PlaybackFacts = { motion: 'beats', beats: beats.length, captions: beats.map((beat) => beat.say), title: worn(-1), ended: 0, time: 0 }
    const { times: line, told: plan } = filmOnStage(film, planStory(undefined, facts), stopsOnStage(), worn(-1), 'mp4')
    const shape = captureFraming(made.shape, STAGE, CLIP)
    const camera = followPath(line, planPath(made, beats, doc, { picture: shape.picture, times: line }), shape, FPS)
    const telling = tellStory(plan, FPS)
    let frames = 0
    for (; frames < 2 * line.seconds * FPS; frames++) {
      telling.frame(frames)
      const { cursor } = playhead()
      const at = cursor.at === 'beat' ? { beat: cursor.beat.index, progress: cursor.progress } : { beat: -1, progress: 0 }
      useRun.getState().setCaption({ text: worn(at.beat) })
      if (camera.frame({ ...at, rested: playheadRested(), playing: useRun.getState().playing }) === null) break
      advancePlayback(1 / FPS, true)
    }
    const { playing } = useRun.getState()
    useRun.getState().pause()
    return { frames, seconds: line.seconds, playing, story: story.name }
  }

  it('films a movie of a run that nobody told to the end of its time line, its ending with it: every stop rests for the words the stage shows there', () => {
    const { frames, seconds, playing } = filmed('line-to-finish', null, true)
    // The playback has told the run out before the film ends: nothing of the last rest or of the ending is lost.
    expect(playing).toBe(false)
    // A rest ends up to a frame short of its plan, and the title is held a frame over: a frame a stop at the most.
    expect(Math.abs(frames - seconds * FPS)).toBeLessThan(8)
  })

  it('films a movie of a told story as long as its time line, which is the one its own words make', () => {
    const { frames, seconds, playing, story } = filmed('ticket-to-pull-request', 's_told', false)
    expect(playing).toBe(false)
    expect(Math.abs(frames - seconds * FPS)).toBeLessThan(16)
    const kept = toldStory(loadSample('ticket-to-pull-request', CLASSIC_THEME) ?? told.doc, story)
    expect(seconds).toBe(filmTimes(kept.beats, movieOfStory(kept.scenario, kept.beats, { id: 'mv_1', name: 'A day' }), kept.title).seconds)
  })
})
