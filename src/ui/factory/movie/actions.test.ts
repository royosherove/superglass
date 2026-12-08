// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openScenario, runBeats, useRun } from '../../../factory'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { addThisView, makeMovie } from './actions'
import { moviesOf, movieInHand, useMovie } from './store'
import { stageAway, stageWithStory, steppedFrames } from './testkit'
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
