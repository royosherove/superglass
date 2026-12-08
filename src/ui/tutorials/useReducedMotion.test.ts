// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useReducedMotion } from './useReducedMotion'

/* The one hook that asks whether the person wants less motion, on a stand-in for the machine's answer. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The hook's answer as a component that reads it is drawn, now and after every change. */
function drawn(): () => boolean {
  let answer = false
  const Reader = () => {
    answer = useReducedMotion()
    return null
  }
  const root = createRoot(document.createElement('div'))
  act(() => root.render(createElement(Reader)))
  return () => answer
}

/** A machine's answer to the one question about motion, which a test can change: what `matchMedia` hands out, with the listeners it was given. */
function machine(reduced: boolean): { set: (next: boolean) => void } {
  const listeners = new Set<() => void>()
  let matches = reduced
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    get matches() {
      return media === '(prefers-reduced-motion: reduce)' && matches
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }))
  return {
    set: (next) => {
      matches = next
      for (const listener of listeners) listener()
    },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('whether the person asked for less motion', () => {
  it('answers the machine’s setting', () => {
    machine(true)
    expect(drawn()()).toBe(true)
  })

  it('follows the setting while the page is open', () => {
    const setting = machine(false)
    const answer = drawn()
    expect(answer()).toBe(false)
    act(() => setting.set(true))
    expect(answer()).toBe(true)
  })

  it('answers no where the page cannot ask', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(drawn()()).toBe(false)
  })
})
