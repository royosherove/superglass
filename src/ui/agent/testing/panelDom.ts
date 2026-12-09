import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { vi } from 'vitest'

/**
 * What the chat's tests that draw the panel stand on (jsdom): a page that counts what is in it as on the screen,
 * and a place in that page to draw in. One place for the tests of this folder that need them.
 */

/**
 * jsdom lays nothing out: an element that is in the document counts as on the screen. (The chat puts the keyboard
 * only on what is on the screen: `focusTarget` of ../actions.) `vi.restoreAllMocks()` takes it away again.
 */
export function countWhatIsInThePageAsOnScreen(): void {
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return (this.isConnected ? [{}] : []) as unknown as DOMRectList
  })
}

/**
 * The same page while a tab is on its way to the front: nothing is on the screen until the function that this
 * gives back is called. (The side panel keeps a tab in the page, not shown, and draws it a moment after the tab
 * is brought forward.)
 */
export function nothingOnScreenYet(): () => void {
  let onScreen = false
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return (onScreen && this.isConnected ? [{}] : []) as unknown as DOMRectList
  })
  return () => {
    onScreen = true
  }
}

interface PlaceInPage {
  host: HTMLDivElement
  root: Root
}

/** A place in the page to draw in. */
export function placeInPage(): PlaceInPage {
  const host = document.createElement('div')
  document.body.append(host)
  return { host, root: createRoot(host) }
}

/** Takes what was drawn, and its place, out of the page. */
export function takeOutOfPage({ host, root }: PlaceInPage): void {
  act(() => root.unmount())
  host.remove()
}
