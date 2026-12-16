// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Box } from '../kit/headDrag'
import { STEP } from './Picker'
import { useChipDrag } from './useChipDrag'

/** The stage begins 100 px in and 50 px down on the page; the chip may stand in a box of 600 by 400 px, 8 px inside it. */
const FRAME = { corner: { x: 100, y: 50 }, box: { x: 8, y: 8, width: 600, height: 400 } }
/** The chip on the page: 200 by 30 px, in the bottom right corner of that box. */
const CHIP = { left: 508, top: 428, width: 200, height: 30, right: 708, bottom: 458, x: 508, y: 428, toJSON: () => ({}) }
const STOOD = { x: CHIP.left - FRAME.corner.x, y: CHIP.top - FRAME.corner.y }

vi.mock('./windowFrame', () => ({ stageFrame: () => FRAME }))

let host: HTMLDivElement
let root: Root
let told: ReturnType<typeof vi.fn<(at: Box) => void>>
let pressed: string[]

function Chip() {
  const drag = useChipDrag(told)
  return (
    <div data-testid="chip" data-held={drag.held ? '' : undefined} style={drag.held ? { left: drag.held.x, top: drag.held.y } : undefined} onPointerDown={drag.onPointerDown}>
      <button data-testid="show" onClick={() => pressed.push('show')}>
        Show phases
      </button>
      <button data-testid="arrow" className={STEP} onClick={() => pressed.push('arrow')}>
        ›
      </button>
    </div>
  )
}

const find = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
/** A pointer's event, as the browser hands one: jsdom has no PointerEvent of its own. */
const pointer = (type: string, x: number, y: number, more: object = {}) =>
  Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...more }), { pointerId: 7 })
const press = (on: Element, x: number, y: number, more?: object) => act(() => void on.dispatchEvent(pointer('pointerdown', x, y, more)))
const moveTo = (x: number, y: number) => act(() => void window.dispatchEvent(pointer('pointermove', x, y)))
const lift = (x: number, y: number) => act(() => void window.dispatchEvent(pointer('pointerup', x, y)))
const click = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const escape = () => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  act(() => void document.body.dispatchEvent(event))
  return event
}

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(CHIP)
  told = vi.fn()
  pressed = []
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<Chip />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  // A release that no click followed still waits to take one: let it end with its test.
  vi.runAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the chip taken by the pointer', () => {
  it('a press that moves less than 6 px stays a press: nothing is held, nothing is told, and the button under it is pressed', () => {
    press(find('show'), 520, 440)
    moveTo(524, 444)
    expect(find('chip').hasAttribute('data-held')).toBe(false)
    lift(524, 444)
    click(find('show'))
    expect(pressed).toEqual(['show'])
    expect(told).not.toHaveBeenCalled()
  })

  it('a press on a button becomes a drag after 6 px: the chip takes the pointer and follows it, is told once where it was let go, and that release presses nothing; the next press is a press again', () => {
    const capture = (find('chip').setPointerCapture = vi.fn())
    press(find('show'), 520, 440)
    moveTo(520, 434)
    expect(capture).toHaveBeenCalledExactlyOnceWith(7)
    expect(find('chip').hasAttribute('data-held')).toBe(true)
    moveTo(320, 240)
    expect(find('chip').style.left).toBe(`${STOOD.x - 200}px`)
    expect(find('chip').style.top).toBe(`${STOOD.y - 200}px`)
    expect(told).not.toHaveBeenCalled()
    lift(320, 240)
    click(find('show'))
    expect(pressed).toEqual([])
    expect(told).toHaveBeenCalledExactlyOnceWith({ x: STOOD.x - 200, y: STOOD.y - 200, width: CHIP.width, height: CHIP.height })
    expect(find('chip').hasAttribute('data-held')).toBe(false)
    // Let go, the pointer is no longer the chip's, and a press presses again.
    moveTo(100, 100)
    expect(told).toHaveBeenCalledTimes(1)
    act(() => void vi.runAllTimers())
    click(find('show'))
    expect(pressed).toEqual(['show'])
  })

  it('a release with no click after it takes no later press: the next press by a key presses', () => {
    press(find('chip'), 520, 440)
    moveTo(420, 340)
    lift(420, 340)
    act(() => void vi.runAllTimers())
    click(find('show'))
    expect(pressed).toEqual(['show'])
  })

  it('the chip stays whole inside the frame it may stand in, however far the pointer goes', () => {
    press(find('chip'), 520, 440)
    moveTo(-2000, -2000)
    expect(find('chip').style.left).toBe(`${FRAME.box.x}px`)
    expect(find('chip').style.top).toBe(`${FRAME.box.y}px`)
    moveTo(4000, 4000)
    lift(4000, 4000)
    expect(told).toHaveBeenCalledExactlyOnceWith({ ...STOOD, width: CHIP.width, height: CHIP.height })
  })

  it('a press on an arrow of the picker never becomes a drag, and neither does a press by another button of the mouse', () => {
    press(find('arrow'), 690, 440)
    moveTo(400, 200)
    expect(find('chip').hasAttribute('data-held')).toBe(false)
    lift(400, 200)
    click(find('arrow'))
    press(find('show'), 520, 440, { button: 2 })
    moveTo(400, 200)
    expect(find('chip').hasAttribute('data-held')).toBe(false)
    lift(400, 200)
    expect(pressed).toEqual(['arrow'])
    expect(told).not.toHaveBeenCalled()
  })

  it('Escape in the middle of a drag puts the chip back and is the drag’s alone; the pointer then moves nothing, and its release presses nothing and tells nothing', () => {
    press(find('show'), 520, 440)
    expect(escape().defaultPrevented).toBe(false)
    moveTo(320, 240)
    const taken = escape()
    expect(taken.defaultPrevented).toBe(true)
    expect(find('chip').hasAttribute('data-held')).toBe(false)
    moveTo(300, 200)
    expect(find('chip').hasAttribute('data-held')).toBe(false)
    lift(300, 200)
    click(find('show'))
    expect(pressed).toEqual([])
    expect(told).not.toHaveBeenCalled()
    expect(escape().defaultPrevented).toBe(false)
  })

  it('a pointer that is lost puts the chip back and tells nothing', () => {
    press(find('show'), 520, 440)
    moveTo(320, 240)
    act(() => void window.dispatchEvent(pointer('pointercancel', 320, 240)))
    expect(find('chip').hasAttribute('data-held')).toBe(false)
    expect(told).not.toHaveBeenCalled()
  })

  it('the sheet says the hand: open over the chip, closed while it is held; a finger’s drag does not scroll the page; no glide is written', () => {
    const sheet = readFileSync('src/ui/phases/phases.css', 'utf8')
    const rule = (selector: string): string => {
      const at = sheet.indexOf(`\n${selector} {`)
      expect(at, `the sheet has a rule for ${selector}`).toBeGreaterThan(-1)
      return sheet.slice(at, sheet.indexOf('}', at))
    }
    expect(rule('.ph-away')).toContain('cursor: grab;')
    expect(rule('.ph-away')).toContain('touch-action: none;')
    expect(rule('.ph-away')).not.toContain('transition')
    expect(rule('.ph-away[data-held],\n.ph-away[data-held] *')).toContain('cursor: grabbing;')
  })
})
