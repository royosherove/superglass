// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openScenario, runBeats, useRun } from '../../../factory'
import { movieOfRun } from '../../../factory/movie/auto'
import { editableScenario } from '../../../factory/runStore'
import { createDocument } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { addThisView, makeMovie, makeRunMovie } from './actions'
import { moviesOf, movieInHand, useMovie } from './store'
import { stageAway, stageWithRun, stageWithStory, steppedFrames } from './testkit'
import type { StandIn } from './testkit'

/** The document with its movies left out: what no command of the view may change. */
function butMovies(doc: ArchDocument): unknown {
  const { movies: _movies, ...factory } = doc.factory ?? {}
  return { ...doc, factory }
}

describe('what the card\'s buttons do to the document', () => {
  let camera: StandIn
  let frames: ReturnType<typeof steppedFrames>
  beforeEach(() => {
    camera = stageWithStory()
    frames = steppedFrames()
  })
  afterEach(() => {
    stageAway()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('the one press makes a movie of the story in hand: one camera mark a beat and the two ends, in hand at once, nothing else changed, one undo', () => {
    const before = useDoc.getState().doc
    const undo = useDoc.getState().past.length
    makeMovie()
    const movie = movieInHand()
    expect(movie?.plays).toEqual({ story: openScenario().id })
    expect(movie?.name).toBe(`${openScenario().name}, movie`)
    expect(movie?.marks).toHaveLength(runBeats().length + 2)
    expect(movie?.mode).toBe('3d')
    expect(butMovies(useDoc.getState().doc)).toEqual(butMovies(before))
    expect(useDoc.getState().past.length).toBe(undo + 1)
    useDoc.getState().undo()
    expect(moviesOf(useDoc.getState().doc)).toEqual([])
    expect(movieInHand()).toBeNull()
  })

  it('"Add this view" at a step that has the one press\'s camera mark changes that mark\'s view: the same count, the card says the step, one undo', () => {
    makeMovie()
    useRun.getState().seekBeat(1)
    frames(4)
    const made = movieInHand()
    const before = useDoc.getState().doc
    camera.pose = { position: [900, 700, 300], target: [10, 0, 20], projection: 'perspective', zoom: 1 }
    addThisView()
    const now = movieInHand()
    expect(now?.marks).toHaveLength(made?.marks.length ?? -1)
    expect(now?.marks.filter((mark) => typeof mark.view === 'object' && 'position' in mark.view)).toHaveLength(1)
    expect(useMovie.getState().said).toBe('Step 2 now has your view.')
    expect(butMovies(useDoc.getState().doc)).toEqual(butMovies(before))
    useDoc.getState().undo()
    expect(movieInHand()).toEqual(made)
  })

  it('makes nothing of a story that has no step told', () => {
    useRun.setState({ run: null })
    useDoc.getState().apply((doc) => {
      for (const scenario of doc.factory?.scenarios ?? []) scenario.steps = []
    })
    makeMovie()
    expect(moviesOf(useDoc.getState().doc)).toEqual([])
  })
})

describe('the press that films the run on the stage', () => {
  afterEach(stageAway)

  it('makes the movie of a run of the scenario in hand on a drawing with no story: in hand at once, nothing else changed, one undo', () => {
    stageWithRun()
    const before = useDoc.getState().doc
    const undo = useDoc.getState().past.length
    makeRunMovie()
    const movie = movieInHand()
    expect(movie?.plays).toEqual({ run: openScenario().id })
    expect(movie).toEqual(movieOfRun(openScenario(), { id: movie?.id ?? '', name: `${openScenario().name}, run movie`, mode: '3d', angle: movie?.angle }))
    expect(movie?.angle).toBeDefined()
    expect(butMovies(useDoc.getState().doc)).toEqual(butMovies(before))
    expect(useDoc.getState().past.length).toBe(undo + 1)
    useDoc.getState().undo()
    expect(moviesOf(useDoc.getState().doc)).toEqual([])
    expect(movieInHand()).toBeNull()
  })

  it('films a run of a told scenario too, beside a movie of its story, under a name of its own', () => {
    stageWithStory()
    makeMovie()
    makeRunMovie()
    expect(moviesOf(useDoc.getState().doc).map((movie) => movie.name)).toEqual([`${openScenario().name}, movie`, `${openScenario().name}, run movie`])
    expect(movieInHand()?.plays).toEqual({ run: openScenario().id })
  })

  it('makes nothing where the view has no stop to play', () => {
    stageWithRun()
    useDoc.getState().setDocument(createDocument())
    expect(runBeats()).toEqual([])
    makeRunMovie()
    expect(moviesOf(useDoc.getState().doc)).toEqual([])
  })

  it('keeps a movie of the built-in scenario in hand once an edit copies that scenario into the drawing: the movie plays the copy, and one undo gives it the built-in scenario back', () => {
    stageWithRun()
    makeRunMovie()
    const builtIn = openScenario().id
    const made = movieInHand()
    const copy = editableScenario(builtIn)
    expect(copy).not.toBe(builtIn)
    expect(openScenario().id).toBe(copy)
    expect(movieInHand()).toEqual({ ...made, plays: { run: copy } })
    expect(moviesOf(useDoc.getState().doc)).toHaveLength(1)
    useDoc.getState().undo()
    expect(useDoc.getState().doc.factory?.scenarios ?? []).toEqual([])
    expect(moviesOf(useDoc.getState().doc)).toEqual([made])
    expect(movieInHand()).toEqual(made)
  })
})
