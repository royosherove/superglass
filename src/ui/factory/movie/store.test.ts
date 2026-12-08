// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openScenario } from '../../../factory'
import { scenariosOf } from '../../../model/factory'
import type { Movie } from '../../../model/movie'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { MOVIE_KEY, movieInHand, movieLastChosen, useMovie } from './store'
import { stageAway, stageWithStory } from './testkit'

const movieOf = (id: string, story: string): Movie => ({ id, name: `Film ${id}`, plays: { story }, marks: [] })

describe('which movie is in hand', () => {
  beforeEach(() => {
    stageWithStory()
    localStorage.removeItem(MOVIE_KEY)
  })
  afterEach(stageAway)

  it('is none where the document has no movie of the story in hand', () => {
    expect(movieInHand()).toBeNull()
    useDoc.getState().setMovies([movieOf('a', 'some other story')])
    expect(movieInHand()).toBeNull()
    expect(movieLastChosen()?.id).toBe('a')
  })

  it('is the first movie of the story in hand until this browser chooses another, and the choice is kept by the document\'s id', () => {
    const story = openScenario().id
    useDoc.getState().setMovies([movieOf('a', story), movieOf('b', story)])
    expect(movieInHand()?.id).toBe('a')
    const doc = useDoc.getState().doc.id
    useMovie.getState().choose(doc, 'b')
    expect(movieInHand()?.id).toBe('b')
    expect(JSON.parse(localStorage.getItem(MOVIE_KEY) ?? '{}')).toEqual({ [doc]: 'b' })
  })

  it('follows the story in hand: a movie chosen for another story is not in hand while this one is', () => {
    const [first, second] = scenariosOf(useDoc.getState().doc)
    expect(second).toBeDefined()
    useDoc.getState().setMovies([movieOf('a', first.id), movieOf('b', second.id)])
    useMovie.getState().choose(useDoc.getState().doc.id, 'b')
    useUI.getState().setScenario(first.id)
    expect(movieInHand()?.id).toBe('a')
    useUI.getState().setScenario(second.id)
    expect(movieInHand()?.id).toBe('b')
  })

  it('is the movie the address names until one is chosen', () => {
    const story = openScenario().id
    useDoc.getState().setMovies([movieOf('a', story), movieOf('b', story)])
    useMovie.setState({ named: 'Film b' })
    expect(movieInHand()?.id).toBe('b')
  })
})
