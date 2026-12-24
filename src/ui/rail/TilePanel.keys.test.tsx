// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { LibraryEntry } from './library'
import { TilePanel } from './TilePanel'

/**
 * The keys of a tile panel, pressed in its search field: the arrows walk the tiles, and a page key is not the panel's.
 * Eleven made-up tiles in two groups, four to a row:
 *
 *    0  1  2  3           Ponds
 *    4  5
 *    6  7  8  9           Rivers
 *   10
 */
const tile = (group: string, name: string): LibraryEntry => ({ id: name.toLowerCase(), name, hint: `A ${name.toLowerCase()} of the ${group.toLowerCase()}.`, group, kind: 'roundedBox', aliases: '' })
const TILES = [
  ...['Alder', 'Birch', 'Cedar', 'Dogwood', 'Elm', 'Fir'].map((name) => tile('Ponds', name)),
  ...['Gorse', 'Hazel', 'Ivy', 'Juniper', 'Kelp'].map((name) => tile('Rivers', name)),
]

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  // No layout here: a tile that is "kept in view" has nowhere to scroll, and a press captures no pointer.
  Element.prototype.scrollIntoView = () => {}
  Element.prototype.hasPointerCapture = () => false
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<TilePanel title="Waters" entries={TILES} layout="grid" armedId={null} startId={null} onArm={() => {}} close={() => {}} />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const field = () => document.querySelector<HTMLInputElement>('input[aria-label="Search in Waters"]')!
const tiles = () => [...document.querySelectorAll('[data-pick]')]
/** The place of the lit tile in the picture above, -1 where none is lit. */
const lit = () => tiles().findIndex((one) => one.hasAttribute('data-active'))

/** Presses a key in the search field and hands the event back: a key that the panel takes is prevented. */
function key(name: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => void field().dispatchEvent(event))
  return event
}

/** Presses the keys one after another and says which tile each lit. */
const walk = (...keys: string[]) => keys.map((name) => (key(name), lit()))

describe('the keys of a tile panel', () => {
  it('lays the tiles as the picture says and lights the first', () => {
    expect(tiles().map((one) => one.getAttribute('data-pick'))).toEqual(TILES.map((entry) => entry.id))
    expect([...document.querySelectorAll('[data-section]')].map((section) => section.querySelectorAll('[data-pick]').length)).toEqual([6, 5])
    expect(lit()).toBe(0)
  })

  it('steps to the tile on either side with left and right, on into the next row and round at the ends', () => {
    expect(walk('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight')).toEqual([1, 2, 3, 4])
    expect(walk('ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft')).toEqual([3, 2, 1, 0, 10])
    expect(key('ArrowRight').defaultPrevented).toBe(true)
    expect(lit()).toBe(0)
  })

  it('keeps its column down and up, over a row too short to have it, across the groups and round at the ends', () => {
    walk('ArrowRight', 'ArrowRight', 'ArrowRight')
    expect(walk('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown')).toEqual([5, 9, 10, 3])
    expect(walk('ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp')).toEqual([10, 9, 5, 3])
    expect(key('ArrowDown').defaultPrevented).toBe(true)
  })

  it('walks in the column of the lit tile again after a step to the side', () => {
    walk('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown')
    expect(lit()).toBe(5)
    // From the short row a walk that kept the fourth column would light 9: after a step to the side it keeps none.
    expect(walk('ArrowLeft', 'ArrowDown')).toEqual([4, 6])
  })

  it('takes no page key: none is prevented and the lit tile stays', () => {
    walk('ArrowRight')
    expect(key('PageDown').defaultPrevented).toBe(false)
    expect(key('PageUp').defaultPrevented).toBe(false)
    expect(lit()).toBe(1)
  })
})
