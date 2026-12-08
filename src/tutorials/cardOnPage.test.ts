// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cardIsPlacedBy, cardsOwnKey, toCard, toLeave } from './cardOnPage'
import { NO_TUTORIAL, useTutorial } from './store'
import type { Phase } from './store'

/*
 * The keyboard's way into the tutorial's card and back, by the key of "Tutorials": while a task is in hand, and at
 * the card of a tutorial that has ended; never at one that was left, which is no longer in the way of the list.
 */

/** The card on the page as the tutorial stands, with the two buttons of its foot. */
function cardAt(phase: Phase): void {
  useTutorial.setState({ phase })
  document.body.innerHTML = '<canvas tabindex="0"></canvas><div data-tutorial-card="firstSteps"><button data-tutorial-button="first">First</button><button data-tutorial-button="second">Second</button></div>'
  document.querySelector<HTMLElement>('canvas')?.focus()
}
const keyboardOn = (): string | null => document.activeElement?.getAttribute('data-tutorial-button') ?? document.activeElement?.tagName.toLowerCase() ?? null

beforeEach(() => useTutorial.setState(NO_TUTORIAL))
afterEach(() => {
  useTutorial.setState(NO_TUTORIAL)
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('the key that moves the keyboard into the card', () => {
  it('puts it on the card’s first button while a task is in hand and while the drawing is put back, and gives it back when pressed again', () => {
    const ways = (['task', 'opening'] as const).map((phase) => {
      cardAt(phase)
      return [toCard(), keyboardOn(), toCard(), keyboardOn()]
    })

    expect(ways).toEqual([
      [true, 'first', true, 'body'],
      [true, 'first', true, 'body'],
    ])
  })

  it('does the same at the card of a tutorial that has ended: its buttons are all that is left to press', () => {
    cardAt('ended')

    expect([toCard(), keyboardOn(), toCard(), keyboardOn()]).toEqual([true, 'first', true, 'body'])
  })

  it('does nothing for a tutorial that was left, nor with none in hand: the list is what the key opens then', () => {
    const ways = (['left', 'none'] as const).map((phase) => {
      cardAt(phase)
      return [toCard(), keyboardOn()]
    })

    expect(ways).toEqual([
      [false, 'canvas'],
      [false, 'canvas'],
    ])
  })

  it('answers that the keyboard did not come where a dialog holds it: the list of tutorials opens in that dialog’s place', () => {
    cardAt('ended')
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    // As the kit's dialog keeps the keyboard: whatever takes it outside gives it back at once.
    document.addEventListener('focusin', () => field.focus(), { once: true })

    expect([toCard(), document.activeElement === field]).toEqual([false, true])
  })
})

describe('a key that moves the keyboard into a card that waits for its place', () => {
  /** The card as it comes onto the page: its sheet does not draw a card without a place, and what is not drawn takes no keyboard. */
  function cardWithNoPlace(phase: Phase): HTMLElement {
    cardAt(phase)
    const focus = HTMLElement.prototype.focus
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, options?: FocusOptions) {
      if (this.closest('[data-tutorial-card]:not([data-placed])') === null) focus.call(this, options)
    })
    return document.querySelector<HTMLElement>('[data-tutorial-card]')!
  }
  /** The card's placing, as it says how such a card is given its place at once (src/ui/tutorials/usePlace.ts). */
  const placedBy = (card: HTMLElement): (() => void) => cardIsPlacedBy(() => card.setAttribute('data-placed', ''))

  it('the key of “Tutorials”: the card is given its place within the press, and the keyboard is on its first button', () => {
    const takeBack = placedBy(cardWithNoPlace('task'))
    const way = [toCard(), keyboardOn()]
    takeBack()

    expect(way).toEqual([true, 'first'])
  })

  it('Escape with nothing else to do: the card is given its place within the press, and the keyboard is on “Leave”', () => {
    const card = cardWithNoPlace('task')
    card.insertAdjacentHTML('beforeend', '<button data-tutorial-button="leave">Leave</button>')
    const takeBack = placedBy(card)
    const way = [toLeave(), keyboardOn(), useTutorial.getState().asking]
    takeBack()

    expect(way).toEqual([true, 'leave', true])
  })

  it('says that the keyboard did not come, with no placing on the page to give the card its place: nothing is claimed that was not done', () => {
    cardWithNoPlace('task')

    expect([toCard(), keyboardOn()]).toEqual([false, 'canvas'])
  })

  it('asks nothing of the placing for a card that has its place', () => {
    const card = cardWithNoPlace('task')
    card.setAttribute('data-placed', '')
    const place = vi.fn()
    const takeBack = cardIsPlacedBy(place)
    const way = [toCard(), keyboardOn()]
    takeBack()

    expect([way, place.mock.calls.length]).toEqual([[true, 'first'], 0])
  })
})

describe('a key that comes with the keyboard in the card', () => {
  const button = (name: string): HTMLButtonElement => document.querySelector<HTMLButtonElement>(`[data-tutorial-button="${name}"]`)!
  /** A key as the page hears it on its way down to a control. */
  const keyOn = (control: Element, key: string, held: KeyboardEventInit = {}): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, ...held })
    control.dispatchEvent(event)
    return event
  }

  it('is the card’s own where a live control of the card answers it by itself: Tab moves the keyboard on, Enter and Space press the button', () => {
    cardAt('opening')
    const live = button('first')
    expect([keyOn(live, 'Tab'), keyOn(live, 'Tab', { shiftKey: true }), keyOn(live, 'Enter'), keyOn(live, ' ')].map(cardsOwnKey)).toEqual([true, true, true, true])
  })

  it('is the person’s own where it goes on to the app, as from anywhere: a chord, a letter, an arrow, Escape', () => {
    cardAt('opening')
    const live = button('first')
    const theirs = [keyOn(live, 'k', { metaKey: true }), keyOn(live, 'k', { ctrlKey: true }), keyOn(live, 'Enter', { altKey: true }), keyOn(live, 'o'), keyOn(live, 'ArrowLeft'), keyOn(live, 'Escape')]
    expect(theirs.map(cardsOwnKey)).toEqual([false, false, false, false, false, false])
  })

  it('is the person’s own on a button that waits (a browser may keep the keyboard on it: it answers nothing there), and outside the card', () => {
    cardAt('opening')
    button('second').disabled = true
    expect([keyOn(button('second'), 'Enter'), keyOn(document.querySelector('canvas')!, 'Enter')].map(cardsOwnKey)).toEqual([false, false])
  })
})
