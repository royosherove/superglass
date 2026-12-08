// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOUBLE_CLICK_MS } from '../turnInto/secondPress'
import { isSurprise, keepSurprisesOut, lookedAt } from './pressKept'
import type { Pressed } from './pressKept'

/*
 * The press that would land on a button the card put under a resting pointer: when it is one (pure), and that
 * every event of it ends on the window, ahead of whatever lies there. Which button lies at a place is given
 * here: a DOM without layout cannot say.
 */

const AT = { x: 716, y: 604 }
/** "Do it for me" was pressed at that place a while ago, and still lies there. */
const ON_DO_IT: Pressed = { place: AT, button: 'doIt', under: 'doIt', since: 1000 }

describe('isSurprise', () => {
  it('is no press on the button that was pressed, however soon it comes', () => {
    expect(isSurprise(AT, ON_DO_IT, 1001)).toBe(false)
  })

  it('is a press at that place on another button that came there less than the time of a double click ago', () => {
    const ended = lookedAt(ON_DO_IT, 'next', 5000)

    expect([isSurprise(AT, ended, 5000), isSurprise(AT, ended, 5000 + DOUBLE_CLICK_MS - 1)]).toEqual([true, true])
  })

  it('is a press at that place on nothing of the card, where the card left it that short a while ago', () => {
    expect(isSurprise(AT, lookedAt(ON_DO_IT, null, 5000), 5100)).toBe(true)
  })

  it('is no press once the other button has lain there for the time of a double click: the person has seen it', () => {
    expect(isSurprise(AT, lookedAt(ON_DO_IT, 'next', 5000), 5000 + DOUBLE_CLICK_MS)).toBe(false)
  })

  it('is no press anywhere else: the pointer moved, the person aimed', () => {
    expect(isSurprise({ x: AT.x + 40, y: AT.y }, lookedAt(ON_DO_IT, 'next', 5000), 5001)).toBe(false)
  })

  it('is no press where no button of the card was pressed before', () => {
    expect(isSurprise(AT, null, 5001)).toBe(false)
  })

  it('counts from when the other thing came, not from each look at it', () => {
    const came = lookedAt(ON_DO_IT, 'next', 5000)

    expect(lookedAt(came, 'next', 5400)).toBe(came)
    expect(lookedAt(came, 'doIt', 5400)).toEqual({ ...ON_DO_IT, since: 5400 })
  })
})

describe('keepSurprisesOut', () => {
  let under: string | null
  let memory: { pressed: Pressed | null }
  let stop: () => void
  /** The events of presses that reached the page: what was not kept out. */
  let reached: string[]
  const hears = (e: Event): void => void reached.push(e.type)
  /** One press of the main button at a place: whether its click reached the page. */
  const press = (at = AT): boolean => {
    reached = []
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) document.body.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: at.x, clientY: at.y }))
    return reached.includes('click')
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] })
    under = 'doIt'
    memory = { pressed: null }
    stop = keepSurprisesOut(window, () => under, memory)
    for (const type of ['pointerdown', 'click']) document.body.addEventListener(type, hears)
  })

  afterEach(() => {
    stop()
    for (const type of ['pointerdown', 'click']) document.body.removeEventListener(type, hears)
    vi.useRealTimers()
  })

  it('lets “Do it for me” be pressed again and again where it lies', () => {
    expect([press(), press(), press()]).toEqual([true, true, true])
  })

  it('keeps every event of a press out that comes as the tutorial ends: “Next: …” lies where “Do it for me” was', () => {
    press()
    under = 'next'

    expect(press()).toBe(false)
    expect(reached).toEqual([])
  })

  it('lets that press through once the new button has lain there for the time of a double click', () => {
    press()
    under = 'next'
    vi.advanceTimersByTime(40)
    vi.advanceTimersByTime(DOUBLE_CLICK_MS)

    expect(press()).toBe(true)
  })

  it('keeps a press out that would land on the stage where the card has just left', () => {
    press()
    under = null

    expect(press()).toBe(false)
  })

  it('lets a press through after the pointer has moved, and a press of another button of the mouse', () => {
    press()
    under = 'next'
    document.body.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: AT.x + 30, clientY: AT.y }))

    expect(press()).toBe(true)
    expect(memory.pressed?.button).toBe('next')
  })

  it('remembers nothing of a press that was on no button of the card', () => {
    under = null
    press()

    expect(memory.pressed).toBeNull()
  })

  it('goes on from the press the card remembers when the card is drawn anew', () => {
    press()
    stop()
    under = 'next'
    stop = keepSurprisesOut(window, () => under, memory)

    expect(press()).toBe(false)
  })
})
