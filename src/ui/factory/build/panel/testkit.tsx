import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { useDoc } from '../../../../store/docStore'

/**
 * For the tests of the fields and the sections of "In a run": a component in a real DOM (jsdom), and the
 * presses and the typing of a person. Not for the app's own code.
 */

const mounted: Array<{ root: Root; host: HTMLElement }> = []

/** Call before each test: React is told it is being tested, and jsdom gets the one thing the kit misses in it. */
export function prepare(): void {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // jsdom lays nothing out, so it has nothing to scroll: the kit's lists ask for it all the same.
  Element.prototype.scrollIntoView ??= () => {}
}

/** Puts a component on the page. Returns the element it is in. */
export function mount(node: ReactNode): HTMLElement {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(node))
  mounted.push({ root, host })
  return host
}

/** Draws the last mounted component again with other props. */
export function remount(node: ReactNode): void {
  const last = mounted[mounted.length - 1]
  act(() => last.root.render(node))
}

/** Call after each test: takes everything off the page again. */
export function unmountAll(): void {
  for (const { root, host } of mounted.splice(0)) {
    act(() => root.unmount())
    host.remove()
  }
  document.body.innerHTML = ''
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
}

const setValue = (el: HTMLInputElement | HTMLTextAreaElement, text: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, text)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Puts the keyboard in a field and types the text in place of what it holds. */
export function type(el: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  act(() => el.focus())
  act(() => setValue(el, text))
}

/** A key pressed and let go in the element that has the keyboard (or in `el`). */
export function key(el: Element, name: string, init: KeyboardEventInit = {}): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))
  })
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true, cancelable: true, ...init }))
  })
}

/** Types into a field and presses Enter. */
export function enter(el: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  type(el, text)
  key(el, 'Enter')
}

/** Takes the keyboard out of a field, as a click elsewhere does. */
export function leave(el: HTMLElement): void {
  act(() => el.blur())
}

export function click(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

/** Opens a kit select and chooses the entry with those words. */
export function choose(select: Element, words: string): void {
  click(select)
  const option = [...document.querySelectorAll('[role="option"]')].find((each) => each.textContent?.trim() === words)
  if (!option) throw new Error(`No entry "${words}" among: ${[...document.querySelectorAll('[role="option"]')].map((each) => each.textContent).join(' | ')}`)
  click(option)
}

/** The entries of a kit select, in their order. Leaves it closed. */
export function entries(select: Element): string[] {
  click(select)
  const said = [...document.querySelectorAll('[role="option"]')].map((each) => each.textContent?.trim() ?? '')
  click(select)
  return said
}

/** How many undo steps the document has. */
export function undoSteps(): number {
  return useDoc.getState().past.length
}
