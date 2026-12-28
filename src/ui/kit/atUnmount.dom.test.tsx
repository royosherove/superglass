// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NumberField } from './NumberField'
import { Slider } from './Slider'

/** A control that is taken away while a drag or a held key of it goes on ends its undo step, and does so once. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const onChange = vi.fn()
const onChangeStart = vi.fn()
const onChangeEnd = vi.fn()

const CONTROLS: ReadonlyArray<readonly [string, string, ReactNode]> = [
  ['a slider', '[role="slider"]', <Slider key="s" aria-label="Colour" value={20} onChange={onChange} onChangeStart={onChangeStart} onChangeEnd={onChangeEnd} />],
  ['a number field', '.k-num__label', <NumberField key="n" label="W" aria-label="Width" value={20} onChange={onChange} onChangeStart={onChangeStart} onChangeEnd={onChangeEnd} />],
]

function pointer(on: Element, type: string, x: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0 })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  act(() => void on.dispatchEvent(event))
}
const heldKey = (on: Element): void => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })))

/** The part of the control that is dragged; jsdom has neither its size nor the capture of a pointer. */
function drawn(control: ReactNode, handle: string): Element {
  act(() => root.render(<StrictMode>{control}</StrictMode>))
  const on = host.querySelector(handle)!
  return Object.assign(on, { setPointerCapture: () => undefined, getBoundingClientRect: () => new DOMRect(0, 0, 108, 10) })
}
const takeAway = (): void => act(() => root.render(<StrictMode />))

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  vi.clearAllMocks()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe.each(CONTROLS)('%s that is taken away', (_, handle, control) => {
  it('ends the drag that goes on', () => {
    const on = drawn(control, handle)
    pointer(on, 'pointerdown', 20)
    pointer(on, 'pointermove', 60)
    expect(onChangeStart).toHaveBeenCalledTimes(1)
    expect(onChangeEnd).not.toHaveBeenCalled()
    takeAway()
    expect(onChangeEnd).toHaveBeenCalledTimes(1)
  })

  it('ends the held key that goes on', () => {
    drawn(control, handle)
    heldKey(host.querySelector('[role="slider"], input')!)
    expect(onChangeStart).toHaveBeenCalledTimes(1)
    takeAway()
    expect(onChangeEnd).toHaveBeenCalledTimes(1)
  })

  it('says nothing more of a drag that was let go', () => {
    const on = drawn(control, handle)
    pointer(on, 'pointerdown', 20)
    pointer(on, 'pointermove', 60)
    pointer(on, 'pointerup', 60)
    takeAway()
    expect(onChangeEnd).toHaveBeenCalledTimes(1)
  })

  it('says nothing where nothing was begun', () => {
    drawn(control, handle)
    takeAway()
    expect(onChangeEnd).not.toHaveBeenCalled()
  })
})
