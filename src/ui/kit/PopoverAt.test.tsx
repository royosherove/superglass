// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ColorPanel, PopoverAt } from './index'

/**
 * `PopoverAt`: the kit's popover at a point of the window, and the colour palette (`ColorPanel`) inside it, in a
 * DOM without layout: what is on the page, where the keyboard is and what keys do. Where it stands beside the
 * window's edge and how it looks are checked in the running app.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (node: ReactNode) => act(() => root.render(node))
const panel = () => document.querySelector<HTMLElement>('[role="dialog"]')
const press = (el: Element, key: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
const AT = { x: 300, y: 200 }

describe('a popover at a point', () => {
  it('is not on the page while it has no point', () => {
    render(
      <PopoverAt position={null} onClose={() => {}} label="Canvas colour">
        <button>Paper</button>
      </PopoverAt>,
    )
    expect(panel()).toBeNull()
  })

  it('opens just under the point, named, with the class it was given', () => {
    render(
      <PopoverAt position={AT} onClose={() => {}} label="Canvas colour" className="k-colorpop">
        <button>Paper</button>
      </PopoverAt>,
    )
    expect(panel()?.getAttribute('aria-label')).toBe('Canvas colour')
    expect(panel()?.className).toBe('k-popover k-colorpop')
    expect([panel()?.style.left, panel()?.style.top]).toEqual(['300px', '206px'])
  })

  it('takes the keyboard into itself', () => {
    render(
      <PopoverAt position={AT} onClose={() => {}}>
        <button>Paper</button>
      </PopoverAt>,
    )
    expect(document.activeElement?.textContent).toBe('Paper')
  })

  it('asks to be closed on Escape, and hands the keyboard back to the page', () => {
    const onClose = vi.fn()
    render(
      <PopoverAt position={AT} onClose={onClose}>
        <button>Paper</button>
      </PopoverAt>,
    )
    press(document.activeElement!, 'Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(document.body)
  })

  it('asks to be closed by a press anywhere else, and not by one inside it', () => {
    const onClose = vi.fn()
    render(
      <PopoverAt position={AT} onClose={onClose}>
        <button>Paper</button>
      </PopoverAt>,
    )
    act(() => void panel()!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
    expect(onClose).not.toHaveBeenCalled()
    act(() => void document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('hands its content the way to close it', () => {
    const onClose = vi.fn()
    render(
      <PopoverAt position={AT} onClose={onClose}>
        {({ close }) => <button onClick={close}>Done</button>}
      </PopoverAt>,
    )
    act(() => document.querySelector<HTMLButtonElement>('button')!.click())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('is a new panel at another point, not the old one moved', () => {
    const at = (position: { x: number; y: number }) => (
      <PopoverAt position={position} onClose={() => {}}>
        <input aria-label="Hex colour" />
      </PopoverAt>
    )
    render(at(AT))
    const first = panel()
    render(at({ x: 500, y: 100 }))
    expect(panel()).not.toBe(first)
  })
})

describe('the colour palette in a popover at a point', () => {
  const SWATCHES = [
    { id: 'blueprint', name: 'Blueprint', color: '#0f2440' },
    { id: 'paper', name: 'Paper', color: '#f3f5f9' },
    { id: 'graphite', name: 'Graphite', color: '#1b1e24' },
  ]
  const swatch = (name: string) => document.querySelector<HTMLElement>(`[role="radio"][aria-label="${name}"]`)!

  function open(onChange: (value: string) => void, onClose: () => void = () => {}): void {
    render(
      <PopoverAt position={AT} onClose={onClose} label="Canvas colour" className="k-colorpop">
        {({ close }) => <ColorPanel value="#0f2440" onChange={onChange} label="Canvas colour" swatches={SWATCHES} allowAuto={false} close={close} />}
      </PopoverAt>,
    )
  }

  it('starts with the keyboard on the colour in force', () => {
    open(() => {})
    expect(document.activeElement).toBe(swatch('Blueprint'))
  })

  it('walks the swatches with the arrows; a click applies one and the palette stays', () => {
    const onChange = vi.fn()
    const onClose = vi.fn()
    open(onChange, onClose)
    press(swatch('Blueprint'), 'ArrowRight')
    expect(document.activeElement).toBe(swatch('Paper'))
    act(() => swatch('Paper').click())
    expect(onChange).toHaveBeenCalledWith('#f3f5f9')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('applies a swatch and closes on Enter', () => {
    const onChange = vi.fn()
    const onClose = vi.fn()
    open(onChange, onClose)
    press(swatch('Graphite'), 'Enter')
    expect(onChange).toHaveBeenCalledWith('#1b1e24')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
