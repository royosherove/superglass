// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keyWord } from '../../commands/registry'
import { modClickLabel } from './layerMath'
import { LayersFooter } from './LayersFooter'

/** The foot of the Layers pane in a DOM without layout: what its hint says while the pointer rests on it. */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<LayersFooter />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('the foot of the Layers pane', () => {
  it('the hint beside the Focus switch says at a rest what a click with the key held does, what dimming works on and what its shortcut does', () => {
    vi.useFakeTimers()
    const over = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(over, 'pointerType', { value: 'mouse' })
    act(() => void host.querySelector('[data-layers="focus-hint"]')!.dispatchEvent(over))
    act(() => void vi.advanceTimersByTime(600))
    expect(document.querySelector('[role="tooltip"] > span')?.textContent).toBe(
      `${modClickLabel(keyWord('Mod'))} a layer to tick it. Dimming works on the ticked layers when any are ticked. This shortcut adds the active layer to the layers that stay bright, or takes it out`,
    )
  })
})
