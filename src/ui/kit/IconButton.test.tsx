// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IconButton } from './index'

/**
 * What an icon button shows a pointer at rest: its label with its key caps, or, with `help`, whatever it was
 * handed in the label's place. The name a screen reader hears is the label either way.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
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

const render = (node: ReactNode) => act(() => root.render(node))
const button = () => host.querySelector('button')!
const bubbles = () => [...document.querySelectorAll('[role="tooltip"]')]

/** Rests a mouse on the button for longer than the kit's pause. */
function rest(): void {
  const over = new MouseEvent('pointerover', { bubbles: true })
  Object.defineProperty(over, 'pointerType', { value: 'mouse' })
  act(() => void button().dispatchEvent(over))
  act(() => void vi.advanceTimersByTime(500))
}

/** The key caps the kit itself draws after the bubble's words. */
const kitCaps = (bubble: Element) => [...bubble.querySelectorAll(':scope > .k-kbd')].map((cap) => cap.textContent)

describe('IconButton: what its tooltip shows', () => {
  it('shows its label and its key caps, and is not described by the words that name it', () => {
    render(<IconButton icon={<i />} label="Hand. Drag to move around" shortcut="H" />)
    rest()

    const [bubble] = bubbles()
    expect(bubbles()).toHaveLength(1)
    expect(bubble.querySelector(':scope > span')?.textContent).toBe('Hand. Drag to move around')
    expect(kitCaps(bubble)).toEqual(['H'])
    expect(button().getAttribute('aria-label')).toBe('Hand. Drag to move around')
    expect(button().getAttribute('aria-keyshortcuts')).toBe('H')
    expect(button().hasAttribute('aria-describedby')).toBe(false)
  })

  it('shows the help in the label\'s place, draws no key caps of its own, and keeps the label as the name', () => {
    render(<IconButton icon={<i />} label="Basic shapes. Click to add Box" shortcut="B" help={<b data-card="">A box of several lines</b>} />)
    rest()

    const [bubble] = bubbles()
    expect(bubbles()).toHaveLength(1)
    expect(bubble.querySelector(':scope > span > [data-card]')?.textContent).toBe('A box of several lines')
    expect(bubble.textContent).not.toContain('Basic shapes')
    expect(kitCaps(bubble)).toEqual([])
    expect(button().getAttribute('aria-label')).toBe('Basic shapes. Click to add Box')
    expect(button().getAttribute('aria-keyshortcuts')).toBe('B')
    expect(button().getAttribute('aria-describedby')).toBe(bubble.id)
  })
})
