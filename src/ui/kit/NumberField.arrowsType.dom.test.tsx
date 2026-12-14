// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NumberField } from './NumberField'

/**
 * The arrow keys of a number field: by default each press commits; with `arrowsType` a press changes the number
 * in the field as typing does, and Enter or leaving the field commits it once.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const onChange = vi.fn<(value: number) => void>()
const onChangeStart = vi.fn()

function draw(arrowsType?: boolean): HTMLInputElement {
  act(() => root.render(<NumberField aria-label="Size" value={15} min={6} max={200} step={1} precision={1} arrowsType={arrowsType} onChange={onChange} onChangeStart={onChangeStart} />))
  const field = host.querySelector('input')!
  act(() => field.focus())
  return field
}
const key = (field: HTMLInputElement, name: string, init: KeyboardEventInit = {}): void => {
  act(() => {
    field.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))
    field.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true, cancelable: true, ...init }))
  })
}

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  onChange.mockClear()
  onChangeStart.mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the arrow keys of a number field', () => {
  it('commit at each press where nothing else is said: as before', () => {
    const field = draw()
    key(field, 'ArrowUp')
    key(field, 'ArrowUp')
    expect([onChange.mock.calls, onChangeStart.mock.calls.length]).toEqual([[[16], [17]], 2])
  })

  it('with `arrowsType` change the number in the field and commit nothing; Enter commits what stands there, once', () => {
    const field = draw(true)
    for (const name of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown']) key(field, name)
    expect([field.value, onChange.mock.calls, onChangeStart.mock.calls.length]).toEqual(['17', [], 0])
    key(field, 'Enter')
    expect(onChange.mock.calls).toEqual([[17]])
  })

  it('with `arrowsType` leaving the field commits the stepped number once, and back at the number shown commits nothing', () => {
    const field = draw(true)
    key(field, 'ArrowUp', { shiftKey: true })
    expect(field.value).toBe('25')
    act(() => field.blur())
    expect(onChange.mock.calls).toEqual([[25]])
    onChange.mockClear()
    act(() => field.focus())
    key(field, 'ArrowUp')
    key(field, 'ArrowDown')
    act(() => field.blur())
    expect(onChange.mock.calls).toEqual([])
  })

  it('a number that its owner does not take leaves the field at the number that stands: it shows that number, an arrow key steps from it, and the same number typed again is offered again', () => {
    const field = draw(true)
    const typeIn = (text: string): void =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text)
        field.dispatchEvent(new Event('input', { bubbles: true }))
      })
    typeIn('120')
    key(field, 'Enter')
    expect([field.value, onChange.mock.calls]).toEqual(['15', [[120]]])
    key(field, 'ArrowUp')
    expect(field.value).toBe('16')
    key(field, 'Escape')
    typeIn('120')
    key(field, 'Enter')
    expect([field.value, onChange.mock.calls]).toEqual(['15', [[120], [120]]])
    typeIn('15')
    key(field, 'Enter')
    expect(onChange.mock.calls).toEqual([[120], [120]])
  })

  it('with `arrowsType` a step stays within the least and the most, steps on from what is typed, and Esc takes it back', () => {
    const field = draw(true)
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, '199.5')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    key(field, 'ArrowUp')
    expect(field.value).toBe('200')
    key(field, 'Escape')
    expect([field.value, onChange.mock.calls]).toEqual(['15', []])
  })
})
