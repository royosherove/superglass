import { describe, expect, it } from 'vitest'
import { DOUBLE_CLICK_MS, isSecondPress } from './secondPress'

/**
 * Which press is the second one of the hand that asked for the dialog (./secondPress.ts). That such a press
 * reaches nothing on the page is held on the real dialog (./TurnIntoDialog.dom.test.tsx).
 */

const door = { x: 300, y: 200 }

describe('the second press of a hand that double-clicks the door', () => {
  it('is a press where the door was pressed, while the time of a double click runs from the list’s first frame', () => {
    expect(isSecondPress(door, door, 0)).toBe(true)
    expect(isSecondPress({ x: 302, y: 198 }, door, 180)).toBe(true)
    expect(isSecondPress(door, door, DOUBLE_CLICK_MS - 1)).toBe(true)
  })

  it('is a press there for as long as the list is not on the screen: nobody has seen what it would choose', () => {
    expect(isSecondPress(door, door, null)).toBe(true)
  })

  it('is not a press once that time is over: the pointer may rest on the very row a person wants', () => {
    expect(isSecondPress(door, door, DOUBLE_CLICK_MS)).toBe(false)
  })

  it('is not a press somewhere else, however soon: the pointer was moved there', () => {
    expect(isSecondPress({ x: 305, y: 200 }, door, 0)).toBe(false)
    expect(isSecondPress({ x: 420, y: 330 }, door, 60)).toBe(false)
    expect(isSecondPress({ x: 420, y: 330 }, door, null)).toBe(false)
  })

  it('is no press at all where a key asked for the dialog', () => {
    expect(isSecondPress(door, null, 0)).toBe(false)
    expect(isSecondPress(door, null, null)).toBe(false)
  })
})
