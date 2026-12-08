// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { layRow, rowKeeper } from './rowKeeper'

/* The keeper of the card's row on the page; that the hook lays it where placeCard puts the card is ./usePlace.test.tsx. */

afterEach(() => document.body.replaceChildren())

describe('the keeper of the card’s row', () => {
  it('is an empty box of the overlay that says it floats there, and is there for no reader of the page', () => {
    const keeper = rowKeeper(document.body)

    expect([keeper.parentElement, keeper.childNodes.length]).toEqual([document.body, 0])
    expect([keeper.getAttribute('data-stage-bar'), keeper.hasAttribute('data-tutorial-row'), keeper.getAttribute('aria-hidden')]).toEqual(['', true, 'true'])
  })

  it('is laid where the row is, as tall as the card is at the row’s width, and written anew only when that changes', () => {
    const keeper = rowKeeper(document.body)
    layRow(keeper, { left: 206, top: 12, width: 520 }, () => 138)
    const written = keeper.style.cssText
    keeper.style.cssText = 'left: 1px'
    layRow(keeper, { left: 206, top: 12, width: 520 }, () => 138)

    expect(written.replace(/\s/g, '')).toBe('left:206px;top:12px;width:520px;height:138px;')
    // The same row a second time: nothing was written over what the page holds.
    expect(keeper.style.cssText.replace(/\s/g, '')).toBe('left:1px;')
    layRow(keeper, { left: 206, top: 12, width: 520 }, () => 120)
    expect(keeper.style.height).toBe('120px')
  })
})
