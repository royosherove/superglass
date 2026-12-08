// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOUBLE_CLICK_MS } from '../turnInto/secondPress'
import { keepNextDeleteOut } from './lastDelete'

const heard: string[] = []
const hear = (event: KeyboardEvent): void => void heard.push(event.key)
let now = 0
/** A key down that the page hears now; `pressedAt`: when the hand pressed it, where the page was held and heard it later. */
function press(key: string, repeat = false, pressedAt = now): boolean {
  const event = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true })
  Object.defineProperty(event, 'timeStamp', { value: pressedAt })
  return document.body.dispatchEvent(event)
}

beforeEach(() => {
  heard.length = 0
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  window.addEventListener('keydown', hear)
})

afterEach(() => {
  // A press of the pointer ends whatever listening a case left.
  window.dispatchEvent(new Event('pointerdown'))
  window.removeEventListener('keydown', hear)
  vi.restoreAllMocks()
})

describe('the Delete after the one that took the strip away', () => {
  it('reaches nothing while the key is held, however long', () => {
    keepNextDeleteOut()
    now += 5000
    expect(press('Delete', true)).toBe(false)
    expect(press('Backspace', true)).toBe(false)
    expect(heard).toEqual([])
  })

  it('reaches nothing as a new press within the time of a double click, and is a person’s own after it', () => {
    keepNextDeleteOut()
    now += DOUBLE_CLICK_MS - 1
    press('Delete')
    expect(heard).toEqual([])
    now += 1
    press('Delete')
    expect(heard).toEqual(['Delete'])
  })

  it('reaches nothing as a press made within that time that the page hears after it (a long frame held the page)', () => {
    keepNextDeleteOut()
    const pressedAt = now + 2
    now += DOUBLE_CLICK_MS + 300
    press('Delete', false, pressedAt)
    expect(heard).toEqual([])
  })

  it('ends at any other key and at a press of the pointer', () => {
    keepNextDeleteOut()
    press('a')
    press('Delete')
    expect(heard).toEqual(['a', 'Delete'])
    keepNextDeleteOut()
    window.dispatchEvent(new Event('pointerdown'))
    press('Delete')
    expect(heard).toEqual(['a', 'Delete', 'Delete'])
  })
})
