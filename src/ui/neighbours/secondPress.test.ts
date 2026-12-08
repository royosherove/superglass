// @vitest-environment jsdom
import { act, createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLICK_SLOP } from '../../scene/overlay/rightClick'
import { firstPressBy, pressEveryTime, pressOnce, useNoSecondPress } from './secondPress'

/*
 * Which press is the second of a double click, by its time, its place and what it was made on, on a page that
 * holds one map. That a second press travels nowhere and moves no keyboard in a mounted card is
 * ./travel.test.tsx's, and what a person sees is e2e/card-neighbours.spec.ts's.
 */

/** A map on the page, as far as presses go. */
function Map() {
  useNoSecondPress()
  return null
}

let host: HTMLDivElement
let root: Root
/** When the first press of a case is made, by the page's clock: a case begins long after the last. */
let first = 0
const AT = { clientX: 400, clientY: 300 }

/** A button of the map is clicked at `AT`: by the pointer, or by a key (`detail` 0). */
const clicked = (detail: number) => pressOnce(() => {})({ ...AT, detail, timeStamp: first, target: document.body })

/** The pointer goes down `ms` after the first press, `right` and `down` of it. Answers whether the page under the window heard it. */
function heardUnderTheWindow(ms: number, right = 0, down = 0): boolean {
  vi.setSystemTime(first + ms)
  const hears = vi.fn()
  document.addEventListener('pointerdown', hears)
  document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: AT.clientX + right, clientY: AT.clientY + down, detail: 1 }))
  document.removeEventListener('pointerdown', hears)
  return hears.mock.calls.length > 0
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['Date'] })
  first += 10_000
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(createElement(Map)))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('the second press of a double click on the map', () => {
  it('is a press at the same place for half a second after the first: the page hears nothing of it', () => {
    clicked(1)

    expect(heardUnderTheWindow(150)).toBe(false)
    expect(heardUnderTheWindow(300)).toBe(false)
    expect(heardUnderTheWindow(499)).toBe(false)
  })

  it('is none once that half second is over: a press that comes later is a press', () => {
    clicked(1)

    expect(heardUnderTheWindow(500)).toBe(true)
    expect(heardUnderTheWindow(700)).toBe(true)
  })

  it('is at the same place by the slop a pointer has between two presses, and no further', () => {
    clicked(1)

    expect(heardUnderTheWindow(150, CLICK_SLOP)).toBe(false)
    expect(heardUnderTheWindow(150, -2, 3)).toBe(false)
    expect(heardUnderTheWindow(150, CLICK_SLOP, 1)).toBe(true)
    expect(heardUnderTheWindow(150, 0, -40)).toBe(true)
  })

  it('follows a press of the pointer alone: after a click that a key made, a press there is a press', () => {
    clicked(0)

    expect(heardUnderTheWindow(150)).toBe(true)
  })

  it('is heard while a map is on the page: with none left the window listens no longer', () => {
    clicked(1)
    act(() => root.render(null))

    expect(heardUnderTheWindow(150)).toBe(true)
  })
})

describe('a press that went somewhere with no map on the page (out of a diagram inside)', () => {
  it('is the first press: for half a second a press at that place is not heard, and after it the window listens no longer', async () => {
    act(() => root.render(null))
    vi.useRealTimers()
    vi.useFakeTimers()
    vi.setSystemTime(first)
    firstPressBy({ ...AT, timeStamp: first, target: document.body })

    expect(heardUnderTheWindow(150)).toBe(false)
    expect(heardUnderTheWindow(150, CLICK_SLOP + 1)).toBe(true)
    vi.advanceTimersByTime(500)
    expect(heardUnderTheWindow(150)).toBe(true)
  })
})

describe('a control whose every press counts, as “Back to …” is', () => {
  /** What a press of the pointer is to the page, in its order. */
  const OF_A_PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const
  /** The gaps between two presses that a double click has, in milliseconds, and one that is longer. */
  const SOON = [80, 150, 300, 499]
  const GAPS = [...SOON, 600]
  const walked = vi.fn()
  const hopped = vi.fn()

  /** A map with a way back of `long` places, whose button stands at one place for as long as a place is left, and a tile. */
  function Way({ long }: { long: number }) {
    useNoSecondPress()
    const [left, setLeft] = useState(long)
    const back = () => {
      walked()
      setLeft(left - 1)
    }
    return createElement('div', null, left > 0 && createElement('button', { id: 'back', ...pressEveryTime(back) }, createElement('span', { id: 'back-name' })), createElement('button', { id: 'tile', onClick: pressOnce(hopped) }))
  }
  const way = (long: number) => act(() => root.render(createElement(Way, { long })))
  /** The words on the way back, where a pointer on it stands; null once the way back has ended. */
  const back = () => document.getElementById('back-name')
  const tile = () => document.getElementById('tile')

  /** The pointer presses at `AT`, `ms` after the case began, on what stands there. Answers what of the press the page heard under the window. */
  function presses(on: Element | null, ms: number): string[] {
    vi.setSystemTime(first + ms)
    const heard: string[] = []
    const hears = (event: Event) => void heard.push(event.type)
    for (const type of OF_A_PRESS) document.addEventListener(type, hears)
    act(() => {
      for (const type of OF_A_PRESS) on?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...AT, detail: 1 }))
    })
    for (const type of OF_A_PRESS) document.removeEventListener(type, hears)
    return heard
  }

  beforeEach(() => {
    walked.mockClear()
    hopped.mockClear()
  })

  it.each(GAPS.flatMap((gap) => [2, 5].map((times) => ({ times, gap }))))('pressed $times times at one place, $gap ms apart, walks $times places back', ({ times, gap }) => {
    way(times + 1)

    for (let press = 0; press < times; press++) expect(presses(back(), press * gap)).toEqual(OF_A_PRESS)

    expect(walked).toHaveBeenCalledTimes(times)
  })

  it('pressed five times at one place, now sooner and now later, walks five places back', () => {
    way(6)

    for (const at of [0, 80, 580, 700, 1300]) presses(back(), at)

    expect(walked).toHaveBeenCalledTimes(5)
  })

  it.each(SOON)('then a tile at the same place %i ms later: the tile is not pressed', (gap) => {
    way(3)
    presses(back(), 0)

    expect(presses(tile(), gap)).toEqual([])
    expect(hopped).not.toHaveBeenCalled()
    expect(walked).toHaveBeenCalledTimes(1)
  })

  it.each(SOON)('pressed to the end of the way back: a press %i ms later on the tile that stands there now does nothing', (gap) => {
    way(2)
    presses(back(), 0)
    presses(back(), gap)
    expect(back()).toBeNull()

    expect(presses(tile(), 2 * gap)).toEqual([])
    expect(hopped).not.toHaveBeenCalled()
    expect(walked).toHaveBeenCalledTimes(2)
  })

  it.each(SOON)('pressed to the end of the way back: a press %i ms later where nothing of the map stands now does nothing', (gap) => {
    way(1)
    presses(back(), 0)

    expect(presses(document.body, gap)).toEqual([])
  })

  it('after a tile it is not pressed either: the press on it is the second of a double click on the tile', () => {
    way(3)
    presses(tile(), 0)

    expect(presses(back(), 150)).toEqual([])
    expect(walked).not.toHaveBeenCalled()
    expect(hopped).toHaveBeenCalledTimes(1)
  })

  it('a press on a tile is a press again once half a second is over', () => {
    way(3)
    presses(back(), 0)

    expect(presses(tile(), 600)).toEqual(OF_A_PRESS)
    expect(hopped).toHaveBeenCalledTimes(1)
  })
})
