// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { PAGE_SAYS } from '../../api/packPage'
import { ConceptLibrary } from './ConceptLibrary'

/**
 * The page of a pack's folder says where the pack's shapes are found in the app, in the app's own word. The
 * maker of the pages reads no part of the window (src/api), so its word is held here to the button that says
 * it on the screen.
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

it("a pack's page calls the Library by the first word of the button that opens it", () => {
  act(() => root.render(<ConceptLibrary armed={null} />))
  const says = host.querySelector('[data-rail="library"]')?.getAttribute('aria-label')
  expect(says?.split('.')[0]).toBe(PAGE_SAYS.library)
})
