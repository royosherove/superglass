// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useMovieChosen } from '../../../export/dialog/movieChosen'
import { openScenario } from '../../../factory'
import { movieOfRun } from '../../../factory/movie/auto'
import { NOTHING_TO_RUN } from '../../../factory/words/headline'
import { createDocument } from '../../../model/defaults'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { makeMovie } from './actions'
import { Card } from './Card'
import { stageAway, stageWithRun, stageWithStory } from './testkit'
import { ADD_VIEW, EXPORT, GO_TO_STORY, MAKE_MOVIE, MAKE_RUN_MOVIE, NO_MOVIE, PLAY } from './words'

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The card as the Movie view draws it, in each of its states. */
describe('the Movie view\'s card', () => {
  let host: HTMLDivElement
  let root: Root
  const show = (): void => {
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    act(() => root.render(<Card />))
  }
  const state = () => host.querySelector<HTMLElement>('.movie-card')?.dataset.state
  const line = () => host.querySelector('.movie-card__line')?.textContent
  const all = () => [...(host.querySelector('.movie-card__row')?.querySelectorAll('button') ?? [])]
  const buttons = () => all().map((button) => button.textContent)
  const button = (words: string) => all().find((one) => one.textContent === words)
  afterEach(() => {
    act(() => root.unmount())
    stageAway()
  })

  describe('on a drawing with a story', () => {
    beforeEach(stageWithStory)

    it('offers a movie of the story as its one button, and no movie of the run beside it', () => {
      show()
      expect([state(), line()]).toEqual(['no-movie', NO_MOVIE])
      expect(buttons()).toEqual([MAKE_MOVIE])
      expect(document.activeElement).toBe(button(MAKE_MOVIE))
      expect(button(MAKE_RUN_MOVIE)).toBeUndefined()
    })

    it('says a movie of the story in steps and has Play, Add this view and Export', () => {
      makeMovie()
      show()
      expect(state()).toBe('movie')
      expect(line()).toMatch(new RegExp(`^${openScenario().name}, movie: ${openScenario().steps.length} steps, about .+, \\d+ camera marks$`))
      expect(buttons()).toEqual([PLAY, ADD_VIEW, EXPORT])
    })
  })

  describe('on a drawing with a run and no story', () => {
    beforeEach(stageWithRun)

    it('offers a movie of the run as its main button, with the keyboard on it, and the way to Story beside it; one press and the card says the movie', () => {
      show()
      expect([state(), line()]).toEqual(['no-story', NO_MOVIE])
      expect(buttons()).toEqual([MAKE_RUN_MOVIE, GO_TO_STORY])
      expect(document.activeElement).toBe(button(MAKE_RUN_MOVIE))
      act(() => button(MAKE_RUN_MOVIE)?.click())
      expect(state()).toBe('movie')
      expect(line()).toMatch(/^A working day, run movie: \d+ stops, about .+, 2 camera marks$/)
      expect(buttons()).toEqual([PLAY, ADD_VIEW, EXPORT])
      expect(document.activeElement).toBe(button(PLAY))
    })

    it('greys the button where nothing runs, its words unturned, and its line says why as the chip of the run does', () => {
      useDoc.getState().setDocument(createDocument())
      show()
      expect(line()).toBe(NOTHING_TO_RUN)
      expect(buttons()).toEqual([MAKE_RUN_MOVIE, GO_TO_STORY])
      expect(button(MAKE_RUN_MOVIE)?.disabled).toBe(true)
    })

    it('says a movie of the run in the stops that the playback bar counts and has Play, Add this view and Export, which opens the export dialog on that movie', () => {
      useDoc.getState().setMovies([movieOfRun(openScenario(), { id: 'r', name: 'A run', mode: '3d' })])
      show()
      expect(state()).toBe('movie')
      expect(line()).toMatch(/^A run: \d+ stops, about .+, 2 camera marks$/)
      expect(buttons()).toEqual([PLAY, ADD_VIEW, EXPORT])
      act(() => button(EXPORT)?.click())
      expect([useUI.getState().dialog, useMovieChosen.getState().movieId, useMovieChosen.getState().asked]).toEqual(['export', 'r', true])
      act(() => useUI.getState().openDialog(null))
    })
  })
})
