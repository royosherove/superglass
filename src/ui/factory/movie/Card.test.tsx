// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMovieChosen } from '../../../export/dialog/movieChosen'
import { openScenario } from '../../../factory'
import { movieOfRun } from '../../../factory/movie/auto'
import { NOTHING_TO_RUN } from '../../../factory/words/headline'
import { createDocument } from '../../../model/defaults'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { makeMovie, makeRunMovie } from './actions'
import { Card } from './Card'
import { useMovie } from './store'
import { stageAway, stageWithRun, stageWithStory } from './testkit'
import { ADD_VIEW, BACK_TO_PATH, EXPORT, GO_TO_STORY, MAKE_MOVIE, MAKE_RUN_MOVIE, NO_MOVIE, PLAY } from './words'

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * Runs a row as a browser answers after a press of the pointer: what takes the keyboard then shows no ring. This
 * DOM shows a ring on whatever has the keyboard, so for that row alone it is made to say no.
 */
function afterThePointer(row: () => void): void {
  const matches = HTMLElement.prototype.matches
  const spy = vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector: string) {
    return selector === ':focus-visible' ? false : matches.call(this, selector)
  })
  try {
    row()
  } finally {
    spy.mockRestore()
  }
}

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
    useMovie.setState({ taken: false })
  })

  describe.each([
    { of: 'a story', stage: stageWithStory, make: makeMovie },
    { of: 'a run', stage: stageWithRun, make: makeRunMovie },
  ])('with a movie of $of in hand', ({ stage, make }) => {
    beforeEach(() => {
      stage()
      make()
    })

    it('stands its buttons in the page in the order in which the card is read, so that Tab walks them in that order: Play, Add this view, Export, then Back to the path once the camera is turned by hand', () => {
      show()
      expect(buttons()).toEqual([PLAY, ADD_VIEW, EXPORT])
      act(() => useMovie.setState({ taken: true }))
      expect(buttons()).toEqual([PLAY, ADD_VIEW, EXPORT, BACK_TO_PATH])
      // The order of Tab is the order of the page: no button names a place of its own in it, and none is left out of it.
      expect(all().map((one) => [one.getAttribute('tabindex'), one.disabled])).toEqual(all().map(() => [null, false]))
    })

    it('leaves the keyboard on a control outside the card, as the tab of the strip that opened the view is, and takes it where the page has it', () => {
      const tab = document.body.appendChild(document.createElement('button'))
      tab.focus()
      show()
      expect(document.activeElement).toBe(tab)
      act(() => root.unmount())
      tab.remove()
      show()
      expect(document.activeElement).toBe(button(PLAY))
    })

    it('leaves the keyboard with the page where the pointer opened the view: Play would show no ring, so it does not hold the keys', () => {
      afterThePointer(() => {
        show()
        expect(button(PLAY)).toBeDefined()
        expect(document.activeElement).toBe(document.body)
      })
    })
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

    it('leaves the keyboard with the page where the pointer opened the view: the button that makes the movie would show no ring, so it does not hold the keys', () => {
      afterThePointer(() => {
        show()
        expect(button(MAKE_RUN_MOVIE)).toBeDefined()
        expect(document.activeElement).toBe(document.body)
      })
    })

    it('leaves the keys with the drawing where a movie comes or goes while no control has the keyboard, as after one Undo', () => {
      // The view is opened by the pointer: the tab that was pressed has the keyboard as the card comes, and lets it go.
      const tab = document.body.appendChild(document.createElement('button'))
      tab.focus()
      show()
      tab.remove()
      expect(document.activeElement).toBe(document.body)
      act(() => makeRunMovie())
      expect(state()).toBe('movie')
      expect(document.activeElement).toBe(document.body)
      act(() => useDoc.getState().undo())
      expect(state()).toBe('no-story')
      expect(document.activeElement).toBe(document.body)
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
