// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keepingKeyboard, keepKeyboard, SHOWN } from './keepKeyboard'

/**
 * The keyboard an entry of the stage's menu put somewhere, kept there through the end of the click that chose
 * the entry. The kit's own release (ui/kit/focus.ts) is played by hand here: a blur a moment after the focus.
 * That the two work together in a browser is checked in the running app.
 */

let row: HTMLButtonElement
let other: HTMLInputElement

beforeEach(() => {
  vi.useFakeTimers()
  row = document.createElement('button')
  other = document.createElement('input')
  document.body.append(row, other)
})

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

/** What the kit does when the click is over: the control the pointer "focused" lets go. */
const clickIsOver = () => (document.activeElement as HTMLElement | null)?.blur()

describe('keepKeyboard', () => {
  it('gives the keyboard back to a control that lost it to nothing when the click was over', () => {
    row.focus()
    keepKeyboard(row)
    clickIsOver()
    expect(document.activeElement).toBe(document.body)
    vi.runAllTimers()
    expect(document.activeElement).toBe(row)
  })

  it('asks for the focus to be shown', () => {
    const focus = vi.spyOn(row, 'focus')
    row.focus()
    keepKeyboard(row)
    clickIsOver()
    vi.runAllTimers()
    expect(focus).toHaveBeenLastCalledWith(SHOWN)
    expect(SHOWN).toEqual({ focusVisible: true })
  })

  it('changes nothing for a control that kept the keyboard: an entry chosen with the arrows and Enter', () => {
    row.focus()
    const focus = vi.spyOn(row, 'focus')
    keepKeyboard(row)
    vi.runAllTimers()
    expect(document.activeElement).toBe(row)
    expect(focus).not.toHaveBeenCalled()
  })

  it('leaves the keyboard alone once a key was pressed: Esc hands it back to the stage', () => {
    row.focus()
    keepKeyboard(row)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    row.blur()
    vi.runAllTimers()
    expect(document.activeElement).toBe(document.body)
  })

  it('leaves it alone once something else was pressed', () => {
    row.focus()
    keepKeyboard(row)
    window.dispatchEvent(new Event('pointerdown'))
    row.blur()
    vi.runAllTimers()
    expect(document.activeElement).toBe(document.body)
  })

  it('leaves it where it went when it went somewhere of its own', () => {
    row.focus()
    keepKeyboard(row)
    other.focus()
    vi.runAllTimers()
    expect(document.activeElement).toBe(other)
  })

  it('does nothing for a control that is gone by then', () => {
    row.focus()
    keepKeyboard(row)
    row.remove()
    expect(() => vi.runAllTimers()).not.toThrow()
    expect(document.activeElement).toBe(document.body)
  })

  it('looks once, and then listens no more', () => {
    const removed = vi.spyOn(window, 'removeEventListener')
    row.focus()
    keepKeyboard(row)
    clickIsOver()
    vi.runAllTimers()
    expect(removed.mock.calls.map(([type]) => type).sort()).toEqual(['keydown', 'pointerdown'])
    // A blur long after is the person's own: the control is not chased.
    row.blur()
    vi.runAllTimers()
    expect(document.activeElement).toBe(document.body)
    removed.mockRestore()
  })
})

describe('keepingKeyboard', () => {
  it('keeps the keyboard where the action put it', () => {
    keepingKeyboard(() => row.focus())
    clickIsOver()
    vi.runAllTimers()
    expect(document.activeElement).toBe(row)
  })

  it('does nothing for an action that moves no keyboard', () => {
    const listened = vi.spyOn(window, 'addEventListener')
    let ran = 0
    keepingKeyboard(() => void (ran += 1))
    expect(ran).toBe(1)
    expect(listened).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    listened.mockRestore()
  })

  it('does nothing when the keyboard was there already', () => {
    row.focus()
    const listened = vi.spyOn(window, 'addEventListener')
    keepingKeyboard(() => row.focus())
    expect(listened).not.toHaveBeenCalled()
    listened.mockRestore()
  })

  it('runs the action exactly once, and lets what it throws through', () => {
    expect(() =>
      keepingKeyboard(() => {
        throw new Error('no')
      }),
    ).toThrow('no')
  })
})
