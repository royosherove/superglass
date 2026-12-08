// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { IN_WINDOW, standInWindow } from './inWindow'

/*
 * The card that stands in the window while the pointer rests on it: the mark and the stage's corner as
 * ./inWindow.ts lays them on the card. What the sheet makes of them is ./inWindow.css.test.ts; that the hook
 * lays them when the pointer comes to rest on the card is ./usePlace.test.tsx.
 */
const laidOn = (card: HTMLElement): [boolean, string, string] => [card.hasAttribute(IN_WINDOW.mark), card.style.getPropertyValue(IN_WINDOW.left), card.style.getPropertyValue(IN_WINDOW.top)]

describe('standInWindow', () => {
  it('lays the mark on the card with the stage’s corner in the window', () => {
    const card = document.createElement('div')
    standInWindow(card, { left: 52, top: 80 })

    expect(laidOn(card)).toEqual([true, '52px', '80px'])
  })

  it('lifts the mark and the corner again: the card stands on the stage', () => {
    const card = document.createElement('div')
    standInWindow(card, { left: 52, top: 80 })
    standInWindow(card, null)

    expect(laidOn(card)).toEqual([false, '', ''])
  })

  it('leaves where the card stands as it is written', () => {
    const card = document.createElement('div')
    card.style.left = '152px'
    standInWindow(card, { left: 52, top: 80 })
    standInWindow(card, null)

    expect(card.style.left).toBe('152px')
  })
})
