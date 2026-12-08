import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * One height of the tutorial's card within a tutorial, as the sheets say it: the words in hand and the room of
 * every task's words (./Room.tsx) stand in one cell of the card, with a film in the card and without. How tall
 * the card then is at each task is measured in the running app.
 */
const CSS = sheet('ui/tutorials/tutorials.css')
const CLIP = sheet('ui/tutorials/clip.css')
const WITHOUT_FILM = declarations(CSS, '.tutorial-card[data-tutorial-card]:not(:has(> .tutorial-clip))')
const WITH_FILM = declarations(CLIP, '.tutorial-card:has(> .tutorial-clip)')
const WORDS = declarations(CSS, '.tutorial-card__words')
const ROOM = declarations(CSS, '.tutorial-card__room')

describe('one height of the tutorial’s card within a tutorial', () => {
  it('lays the words in hand and the room of every task’s words in the same cell', () => {
    expect(WORDS.get('grid-area')).toBe('3 / 1')
    expect(ROOM.get('grid-area')).toBe(WORDS.get('grid-area'))
  })

  it('makes the card a grid whose first column is the words’, with a film in it and without', () => {
    expect([WITHOUT_FILM.get('display'), WITH_FILM.get('display')]).toEqual(['grid', 'grid'])
    expect([WITHOUT_FILM.get('grid-template-columns'), WITH_FILM.get('grid-template-columns')?.startsWith('minmax(0, 1fr) ')]).toEqual(['minmax(0, 1fr)', true])
  })

  it('keeps the cell over the foot of a card with a film: the film’s rows end at the foot, the eighth', () => {
    expect(WITH_FILM.get('grid-template-rows')).toBe('repeat(6, auto) 1fr auto')
    expect(Number(WORDS.get('grid-area')?.split('/')[0])).toBeLessThan(7)
  })

  it('shows nothing of the room: it is laid out and not painted, and takes no press', () => {
    expect(ROOM.get('visibility')).toBe('hidden')
    expect(ROOM.has('display')).toBe(false)
  })
})
