// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FloatWindow, MOVED_BY_ITS_HEAD, MOVED_BY_KEYS } from './FloatWindow'
import type { Point } from './headDrag'
import { KEYBOARD_ENTRY } from './keyboardEntry'

const SHEET = readFileSync('src/styles/kit.css', 'utf8')

/** The declarations of one rule of the kit's sheet. */
function rule(selector: string): string {
  const at = SHEET.indexOf(`\n${selector} {`)
  expect(at, `the sheet has a rule for ${selector}`).toBeGreaterThan(-1)
  return SHEET.slice(at, SHEET.indexOf('}', at))
}

let host: HTMLDivElement
let root: Root
const show = (window: ReactNode) => act(() => root.render(window))
const group = () => host.querySelector<HTMLElement>('[role="group"]')!
const body = () => group().querySelector<HTMLElement>('.k-window__body')!

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('FloatWindow', () => {
  it('is a named group: its name at the head’s left, what the head holds, then the x as the head’s last thing', () => {
    show(
      <FloatWindow title="Phases" head={<strong>Pilot</strong>} closeLabel="Hide the phases’ window" onClose={() => {}} data-testid="window">
        <p>body</p>
      </FloatWindow>,
    )
    expect(group().getAttribute('aria-label')).toBe('Phases')
    expect(group().dataset.testid).toBe('window')
    const head = group().querySelector('.k-window__head')!
    expect([...head.children].map((part) => part.textContent || part.getAttribute('aria-label'))).toEqual(['Phases', 'Pilot', 'Hide the phases’ window'])
    expect(head.lastElementChild?.matches('button.k-iconbtn')).toBe(true)
    expect(body().textContent).toBe('body')
    // The keyboard that comes to the stage's bars lands in the body, on what the window holds: not on the x.
    expect(body().matches(KEYBOARD_ENTRY)).toBe(true)
    expect(head.matches(KEYBOARD_ENTRY) || group().matches(KEYBOARD_ENTRY)).toBe(false)
  })

  it('the x is named by what it does and calls onClose; Escape on the window does not', () => {
    const onClose = vi.fn()
    show(
      <FloatWindow title="Watch" closeLabel="Hide the watch window" onClose={onClose}>
        <button type="button">inside</button>
      </FloatWindow>,
    )
    act(() => void body().querySelector('button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(onClose).not.toHaveBeenCalled()
    act(() => group().querySelector<HTMLElement>('[aria-label="Hide the watch window"]')!.click())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a body handed a most is no taller than it and scrolls past it, under a head that stays', () => {
    // The watch window's use: six tenths of a stage 600 px high, less a head of 40.
    const most = 600 * 0.6 - 40
    show(
      <FloatWindow title="Watch" closeLabel="Hide" onClose={() => {}} bodyMost={most}>
        <ul>
          {Array.from({ length: 40 }, (_, row) => (
            <li key={row}>value {row}</li>
          ))}
        </ul>
      </FloatWindow>,
    )
    expect(body().style.maxHeight).toBe(`${most}px`)
    expect(body().querySelectorAll('li')).toHaveLength(40)
    // The scrolling is the sheet's one rule, and the body's, never the window's: the head and the x do not scroll away.
    expect(rule('.k-window__body')).toContain('overflow-y: auto')
    expect(rule('.k-window')).not.toContain('overflow')
    expect(rule('.k-window__head')).toContain('flex: none')
  })

  it('a body with no most takes the height of what it holds', () => {
    show(
      <FloatWindow title="Phases" closeLabel="Hide" onClose={() => {}}>
        <p>body</p>
      </FloatWindow>,
    )
    expect(body().style.maxHeight).toBe('')
  })

  it('a window that is not handed a place has no grip and its head takes no press for a move', () => {
    show(
      <FloatWindow title="Phases" closeLabel="Hide" onClose={() => {}}>
        <p>body</p>
      </FloatWindow>,
    )
    expect(group().querySelector('.k-window__grip')).toBeNull()
    expect(group().querySelector('.k-window__head')!.hasAttribute('data-moves')).toBe(false)
  })
})

/** The page of the cases below: the frame's corner at (100, 50); the window's seat 146 px right of it and 12 under, 640 x 108. */
const FRAME = { corner: { x: 100, y: 50 }, box: { x: 8, y: 8, width: 916, height: 398 } }
const HOME = { x: 146, y: 12 }
const SEAT = { x: 246, y: 62, left: 246, top: 62, width: 640, height: 108, right: 886, bottom: 170, toJSON: () => ({}) }

function Moved({ told, from = null }: { told: (at: Point | null) => void; from?: Point | null }) {
  const [at, setAt] = useState(from)
  const place = (to: Point | null) => {
    told(to)
    setAt(to)
  }
  return (
    <FloatWindow
      title="Phases"
      head={
        <>
          <span data-testid="name">Pilot</span>
          <button type="button" data-testid="held">
            a control
          </button>
        </>
      }
      closeLabel="Hide"
      onClose={() => {}}
      moveTitle="Move the phases’ window"
      at={at}
      onPlace={place}
      within={() => FRAME}
    >
      <button type="button">inside</button>
    </FloatWindow>
  )
}

describe('FloatWindow, moved by its head', () => {
  const head = () => group().querySelector<HTMLElement>('.k-window__head')!
  const grip = () => group().querySelector<HTMLElement>('.k-window__grip')!
  const name = () => group().querySelector<HTMLElement>('[data-testid="name"]')!
  /** A pointer's event, as the browser hands one: jsdom has no PointerEvent of its own. */
  const pointer = (type: string, x: number, y: number, kind = 'mouse') =>
    Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }), { pointerId: 7, pointerType: kind })
  const press = (on: Element, x: number, y: number, kind?: string) => act(() => void on.dispatchEvent(pointer('pointerdown', x, y, kind)))
  const moveTo = (x: number, y: number, kind?: string) => act(() => void window.dispatchEvent(pointer('pointermove', x, y, kind)))
  const lift = (x: number, y: number, kind?: string) => act(() => void window.dispatchEvent(pointer('pointerup', x, y, kind)))
  const key = (on: Element, pressed: string, shiftKey = false) => {
    const event = new KeyboardEvent('keydown', { key: pressed, shiftKey, bubbles: true, cancelable: true })
    act(() => void on.dispatchEvent(event))
    return event
  }
  let told: ReturnType<typeof vi.fn<(at: Point | null) => void>>

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(SEAT)
    told = vi.fn()
  })
  afterEach(() => void vi.restoreAllMocks())

  it('a pointer takes the head: nothing moves before 4 px, then the window follows and takes the pointer; its place is told once, at the drop', () => {
    show(<Moved told={told} />)
    const capture = (head().setPointerCapture = vi.fn())
    press(name(), 300, 70)
    moveTo(302, 71)
    expect(group().style.transform).toBe('')
    expect(capture).not.toHaveBeenCalled()
    moveTo(400, 170)
    moveTo(420, 190)
    expect(group().style.transform).toBe('translate(120px, 120px)')
    expect(group().hasAttribute('data-moving')).toBe(true)
    expect(capture).toHaveBeenCalledExactlyOnceWith(7)
    expect(told).not.toHaveBeenCalled()
    lift(420, 190)
    expect(told).toHaveBeenCalledExactlyOnceWith({ x: HOME.x + 120, y: HOME.y + 120 })
    expect(group().hasAttribute('data-moved')).toBe(true)
    expect(group().hasAttribute('data-moving')).toBe(false)
    expect(group().style.transform).toBe('translate(120px, 120px)')
    // Let go, the pointer is no longer the window's.
    moveTo(600, 300)
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('a finger drags it as a mouse does, and the sheet keeps the browser from scrolling by that drag', () => {
    show(<Moved told={told} />)
    press(head(), 300, 70, 'touch')
    moveTo(360, 230, 'touch')
    lift(360, 230, 'touch')
    expect(told).toHaveBeenCalledExactlyOnceWith({ x: HOME.x + 60, y: HOME.y + 160 })
    expect(rule('.k-window__head[data-moves]')).toContain('touch-action: none')
  })

  it('it stays inside the frame it is handed, and a drop within 12 px of the first place is the first place again', () => {
    show(<Moved told={told} />)
    press(head(), 300, 70)
    moveTo(3000, 3000)
    lift(3000, 3000)
    expect(told).toHaveBeenLastCalledWith({ x: FRAME.box.x + FRAME.box.width - SEAT.width, y: FRAME.box.y + FRAME.box.height - SEAT.height })
    press(head(), 300, 70)
    moveTo(-3000, -3000)
    lift(-3000, -3000)
    expect(told).toHaveBeenLastCalledWith({ x: FRAME.box.x, y: FRAME.box.y })
    press(head(), 300, 70)
    moveTo(400, 300)
    moveTo(442, 78)
    lift(442, 78)
    expect(told).toHaveBeenLastCalledWith(null)
    expect(group().hasAttribute('data-moved')).toBe(false)
    expect(group().style.transform).toBe('')
  })

  it('a kept place past the frame is shown inside it and is not told again: a clamp writes nothing', () => {
    show(<Moved told={told} from={{ x: 5000, y: 5000 }} />)
    expect(group().style.transform).toBe(`translate(${284 - HOME.x}px, ${298 - HOME.y}px)`)
    expect(told).not.toHaveBeenCalled()
  })

  it('Escape in the middle of a drag puts the window back, tells nothing and goes no further', () => {
    show(<Moved told={told} from={{ x: 200, y: 200 }} />)
    const reached = vi.fn()
    document.body.addEventListener('keydown', reached)
    press(head(), 300, 70)
    moveTo(350, 120)
    expect(group().style.transform).toBe('translate(104px, 238px)')
    const escape = key(document.body, 'Escape')
    expect(group().style.transform).toBe('translate(54px, 188px)')
    expect([escape.defaultPrevented, reached.mock.calls.length]).toEqual([true, 0])
    lift(350, 120)
    expect(told).not.toHaveBeenCalled()
    // With no drag under way Escape is not the window's.
    expect(key(document.body, 'Escape').defaultPrevented).toBe(false)
    document.body.removeEventListener('keydown', reached)
  })

  it('a press on the x or on a control the head holds starts no drag', () => {
    show(<Moved told={told} />)
    for (const control of [group().querySelector('[aria-label="Hide"]')!, group().querySelector('[data-testid="held"]')!]) {
      press(control, 300, 70)
      moveTo(500, 300)
      lift(500, 300)
    }
    expect(group().style.transform).toBe('')
    expect(told).not.toHaveBeenCalled()
  })

  it('a press on the head leaves the keyboard where it was; a press on a control it holds is the control’s', () => {
    show(<Moved told={told} />)
    const down = (on: Element) => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      act(() => void on.dispatchEvent(event))
      return event.defaultPrevented
    }
    expect([down(name()), down(grip()), down(group().querySelector('[data-testid="held"]')!)]).toEqual([true, true, false])
  })

  it('a double press on the head is the first place again; on a control the head holds it is not', () => {
    show(<Moved told={told} from={{ x: 200, y: 200 }} />)
    const twice = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    twice(group().querySelector('[data-testid="held"]')!)
    expect(told).not.toHaveBeenCalled()
    twice(head())
    expect(told).toHaveBeenCalledExactlyOnceWith(null)
    expect(group().style.transform).toBe('')
  })

  it('says how it moves on the head whole, where a hand rests, with the keys in it; the x keeps the head’s words off itself', () => {
    show(<Moved told={told} />)
    const head = group().querySelector<HTMLElement>('.k-window__head')!
    expect(head.title).toBe(`Move the phases’ window: ${MOVED_BY_ITS_HEAD}`)
    expect(MOVED_BY_ITS_HEAD).toContain('arrow keys')
    expect(head.querySelector(':scope > .k-iconbtn')?.getAttribute('title')).toBe('')
  })

  it('by keys: the grip is a control named by what it does; the arrows move the window, the keys are said beside it, and the place is told once, as the grip gives the keyboard back', () => {
    show(<Moved told={told} />)
    expect(grip().getAttribute('aria-label')).toBe('Move the phases’ window')
    expect(grip().title).toBe(`Move the phases’ window: ${MOVED_BY_ITS_HEAD}`)
    expect(grip().matches('button[data-k-control]')).toBe(true)
    expect(group().querySelector('.k-window__keys')).toBeNull()
    act(() => grip().focus())
    expect(group().querySelector('.k-window__keys')!.textContent).toBe(MOVED_BY_KEYS)
    expect(MOVED_BY_KEYS).not.toMatch(/\bF\d/)
    const arrow = key(grip(), 'ArrowRight')
    key(grip(), 'ArrowRight')
    key(grip(), 'ArrowDown', true)
    expect(arrow.defaultPrevented).toBe(true)
    expect(group().style.transform).toBe('translate(32px, 64px)')
    expect(told).not.toHaveBeenCalled()
    act(() => grip().blur())
    expect(told).toHaveBeenCalledExactlyOnceWith({ x: HOME.x + 32, y: HOME.y + 64 })
    expect(group().querySelector('.k-window__keys')).toBeNull()
  })

  it('by keys: Enter puts the window back in its place at once; a grip that moved nothing tells nothing', () => {
    show(<Moved told={told} from={{ x: 200, y: 200 }} />)
    act(() => grip().focus())
    key(grip(), 'a')
    act(() => grip().blur())
    expect(told).not.toHaveBeenCalled()
    act(() => grip().focus())
    key(grip(), 'Enter')
    expect(told).toHaveBeenCalledExactlyOnceWith(null)
    expect(group().style.transform).toBe('')
  })
})
