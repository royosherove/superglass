import { describe, expect, it } from 'vitest'
import { PLATE_ASIDE } from '../handles/metrics'
import { TAB } from '../stage/sheets/tabSlide'
import { cardStands } from './cardStands'

const STAGE = { left: 0, top: 0, right: 800, bottom: 600 }

describe('where the card stands for a pointer on the page', () => {
  it('over the dragged name, to the right of the pointer', () => {
    expect(cardStands({ x: 300, y: 300 }, STAGE, 20, null)).toEqual({ x: 300, y: 300 - TAB.height, place: 'above' })
  })

  it('to the left of the pointer where the stage ends before the plate would', () => {
    expect(cardStands({ x: 780, y: 300 }, STAGE, 20, null).place).toBe('aboveLeft')
    expect(cardStands({ x: 800 - PLATE_ASIDE - 184, y: 300 }, STAGE, 20, null).place).toBe('above')
  })

  it('under the name where the top of the stage leaves no room over it: lower for more lines, and on the same two sides', () => {
    const one = cardStands({ x: 300, y: 10 }, STAGE, 20, null)
    const three = cardStands({ x: 780, y: 10 }, STAGE, 60, null)
    expect(one.y).toBeGreaterThan(10 + TAB.height)
    expect(three.y).toBeGreaterThan(one.y)
    expect([one.place, three.place]).toEqual(['above', 'aboveLeft'])
  })

  it('under the pointer where over it the plate would lie on the dragged name: a layer at its stop leaves its name a little over the pointer', () => {
    const stopped = { top: 240, bottom: 262 }
    const under = cardStands({ x: 300, y: 300 }, STAGE, 20, stopped)
    expect(under.y - 12 - 24).toBeGreaterThanOrEqual(300 + TAB.height)
    // The name under the pointer, and a name left far behind it, leave the plate over the pointer.
    expect(cardStands({ x: 300, y: 300 }, STAGE, 20, { top: 290, bottom: 312 }).y).toBe(300 - TAB.height)
    expect(cardStands({ x: 300, y: 400 }, STAGE, 20, stopped).y).toBe(400 - TAB.height)
  })

  it('for a pointer that has left the stage the plate stays whole on the stage, at the edge where the pointer left', () => {
    // One line of words: 24 px tall, hung 12 px over its point.
    const [overTheTop, underTheFoot, pastTheRight] = [cardStands({ x: 300, y: -40 }, STAGE, 20, null), cardStands({ x: 300, y: 700 }, STAGE, 20, null), cardStands({ x: 900, y: 300 }, STAGE, 20, null)]
    expect(overTheTop.y - 12 - 24).toBeGreaterThanOrEqual(0)
    expect(underTheFoot.y - 12).toBeLessThanOrEqual(600)
    expect([pastTheRight.x, pastTheRight.place]).toEqual([800, 'aboveLeft'])
  })

  it('at the least height that leaves room over the name the plate begins at the top of the stage or under it', () => {
    const letters = 20
    const least = Array.from({ length: 200 }, (_, y) => y).find((y) => cardStands({ x: 300, y }, STAGE, letters, null).y < y)!
    expect(least).toBeGreaterThan(TAB.height)
    expect(cardStands({ x: 300, y: least - 1 }, STAGE, letters, null).y).toBeGreaterThan(least)
  })
})
