// @vitest-environment jsdom
import { act, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { useModEnter } from './useModEnter'

let host: HTMLDivElement
let root: Root
/** What ran, by the count that the render it came from had. */
let ran: number[]
/** Every Enter that a control of the dialog heard itself. */
let heard: number

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

function Body() {
  const inside = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(0)
  useModEnter(inside, () => ran.push(count))
  return (
    <div ref={inside}>
      <textarea aria-label="Field" onKeyDown={(e) => e.key === 'Enter' && heard++} />
      <button onClick={() => setCount(count + 1)}>More</button>
    </div>
  )
}

beforeEach(() => {
  ran = []
  heard = 0
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <>
        <div role="dialog">
          <Body />
        </div>
        <input aria-label="Outside" />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const field = (): HTMLElement => host.querySelector('textarea')!
const press = (on: Element, init: KeyboardEventInit): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init })
  act(() => void on.dispatchEvent(event))
  return event
}

describe('Mod+Enter in a dialog', () => {
  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
  ])('runs with %s from the field, before the field hears the key', (_mod, init) => {
    const event = press(field(), init)
    expect([ran, heard, event.defaultPrevented]).toEqual([[0], 0, true])
  })

  it('runs from any control of the dialog', () => {
    press(host.querySelector('button')!, { ctrlKey: true })
    expect(ran).toEqual([0])
  })

  it('runs what the latest render handed it', () => {
    act(() => host.querySelector('button')!.click())
    press(field(), { ctrlKey: true })
    expect(ran).toEqual([1])
  })

  it.each([
    ['Enter alone', field, {}],
    ['a key that is held', field, { ctrlKey: true, repeat: true }],
    ['a key of an input method that composes a word', field, { ctrlKey: true, isComposing: true }],
    ['another key with Ctrl', field, { ctrlKey: true, key: 'a' }],
    ['a press outside the dialog', (): HTMLElement => host.querySelector('input')!, { ctrlKey: true }],
  ])('runs nothing for %s', (_what, on, init) => {
    const event = press(on(), init)
    expect([ran, event.defaultPrevented]).toEqual([[], false])
  })

  it('hears nothing once the dialog is gone', () => {
    act(() => root.render(<input aria-label="Outside" />))
    press(document.body, { ctrlKey: true })
    expect(ran).toEqual([])
  })
})
