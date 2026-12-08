// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MenuBar, MenuButton } from './index'
import type { MenuItem } from './index'

/**
 * Which menu of a bar a moving pointer opens. A row of the open menu may be wider than its title, so the straight
 * way from the title to that row crosses the next title: the bar must not take that for a wish to change menus.
 * No layout here: the titles and the open menu stand where the app's own bar has them in a window of 1280 x 720.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView = () => {}
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

interface Point {
  x: number
  y: number
}

const ROWS: MenuItem[] = [
  { id: 'undo', label: 'Undo' },
  { id: 'redo', label: 'Redo' },
]
const TITLES = { Edit: new DOMRect(78, 5, 45, 34), Insert: new DOMRect(123, 5, 55, 34), View: new DOMRect(178, 5, 50, 34) }
const EDIT_MENU = new DOMRect(81, 40, 256, 590)
const ON_EDIT: Point = { x: 101, y: 22 }
/** The first row of Edit's menu, "Undo": its middle and its right end. No row lies nearer the bar. */
const UNDO = { middle: { x: 209, y: 57 }, rightEnd: { x: 311, y: 57 } }

const titles = () => [...host.querySelectorAll<HTMLButtonElement>('[role="menubar"] > button')]
const openTitle = () => titles().find((title) => title.getAttribute('aria-expanded') === 'true')?.textContent ?? null
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

function mouse(type: string, on: Element, at: Point, relatedTarget: Element | null = null): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: at.x, clientY: at.y, relatedTarget })
  Object.defineProperty(event, 'pointerType', { value: 'mouse' })
  act(() => void on.dispatchEvent(event))
}

/** What a browser finds under the pointer: a title of the bar, or the page beside it. */
function under(at: Point): Element {
  const inside = (box: DOMRect) => at.x >= box.left && at.x < box.right && at.y >= box.top && at.y < box.bottom
  return titles().find((title) => inside(title.getBoundingClientRect())) ?? document.body
}

let pointerOn: Element

/** One sample of a moving pointer, with the events a browser sends as it passes from one thing to the next. */
function moveTo(at: Point): void {
  const next = under(at)
  if (next !== pointerOn) {
    mouse('pointerout', pointerOn, at, next)
    mouse('pointerover', next, at, pointerOn)
    pointerOn = next
  }
  mouse('pointermove', pointerOn, at)
}

/** A straight move in so many samples; `whole` gives every sample in whole pixels, as a mouse on a plain screen does. */
function straight(from: Point, to: Point, samples: number, whole = false): void {
  for (let i = 1; i <= samples; i++) {
    const x = from.x + ((to.x - from.x) * i) / samples
    const y = from.y + ((to.y - from.y) * i) / samples
    moveTo(whole ? { x: Math.round(x), y: Math.round(y) } : { x, y })
  }
}

/** The bar with Edit's menu opened by a press on the middle of "Edit". */
function barWithEditOpen(): void {
  act(() =>
    root.render(
      <MenuBar>
        <MenuButton label="Edit" items={ROWS} />
        <MenuButton label="Insert" items={ROWS} />
        <MenuButton label="View" items={ROWS} />
      </MenuBar>,
    ),
  )
  for (const title of titles()) title.getBoundingClientRect = () => TITLES[title.textContent as keyof typeof TITLES]
  pointerOn = document.body
  moveTo(ON_EDIT)
  mouse('pointerdown', pointerOn, ON_EDIT)
  document.getElementById(`${titles()[0].id}-menu`)!.getBoundingClientRect = () => EDIT_MENU
}

describe('a menu bar under a moving pointer', () => {
  beforeEach(barWithEditOpen)

  it('opens the next title’s menu at once for a pointer that moves along the bar, as it always did', () => {
    straight(ON_EDIT, { x: 150, y: 22 }, 12)
    expect(openTitle()).toBe('Insert')
    straight({ x: 150, y: 22 }, { x: 200, y: 20 }, 12)
    expect(openTitle()).toBe('View')
  })

  // The owner's own case: a ring 254 px wide round "Undo" asks for the pointer, and the straight way to its middle
  // and to its right end crosses "Insert". As many samples as a move of 100, 300 and 800 ms has frames.
  for (const [name, to] of Object.entries(UNDO)) {
    for (const samples of [6, 19, 50]) {
      for (const whole of [false, true]) {
        it(`keeps the open menu for a pointer on its straight way from the title to the ${name} of the first row (${samples} samples${whole ? ', whole pixels' : ''})`, () => {
          straight(ON_EDIT, to, samples, whole)
          expect(openTitle()).toBe('Edit')
          wait(1000)
          expect(openTitle()).toBe('Edit')
        })
      }
    }
  }

  it('opens the title such a pointer comes to rest on, after a moment too short to be seen as a wait', () => {
    straight(ON_EDIT, { x: 150, y: 30 }, 12)
    expect(openTitle()).toBe('Edit')
    wait(149)
    expect(openTitle()).toBe('Insert')
  })

  it('opens the title at once when the pointer turns along the bar on it', () => {
    straight(ON_EDIT, { x: 140, y: 30 }, 10)
    expect(openTitle()).toBe('Edit')
    straight({ x: 140, y: 30 }, { x: 170, y: 22 }, 8)
    expect(openTitle()).toBe('Insert')
  })

  it('opens nothing after the menu was closed while the pointer stood on the next title', () => {
    straight(ON_EDIT, { x: 150, y: 30 }, 12)
    act(() => void document.querySelector('[role="menu"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    wait(1000)
    expect(openTitle()).toBeNull()
  })

  it('opens at once the title a pointer comes onto from the open menu under the bar', () => {
    straight(ON_EDIT, UNDO.middle, 19)
    straight(UNDO.middle, { x: 150, y: 30 }, 6)
    expect(openTitle()).toBe('Insert')
  })
})
