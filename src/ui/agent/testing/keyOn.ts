import { act } from 'react'
import { vi } from 'vitest'

/** A key pressed with the keyboard on a thing of the chat's panel; answers whether the chat took it, and whether it went on to the window, where the app hears its keys. */
export function keyOn(on: HTMLElement, key: string, held: KeyboardEventInit = {}): { taken: boolean; reachedTheApp: boolean } {
  const app = vi.fn()
  window.addEventListener('keydown', app)
  act(() => on.focus())
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held })
  act(() => void on.dispatchEvent(event))
  window.removeEventListener('keydown', app)
  return { taken: event.defaultPrevented, reachedTheApp: app.mock.calls.length > 0 }
}
export const TAKEN = { taken: true, reachedTheApp: false }
export const LEFT = { taken: false, reachedTheApp: true }
