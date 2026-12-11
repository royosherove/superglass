// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { PAGE_SAYS } from '../../api/packPage'
import { ConceptLibrary } from './ConceptLibrary'
import { ThemeSwitcher } from './ThemeSwitcher'

/**
 * The page of a pack's folder says where the pack's shapes are found in the app, and the page of an icon set
 * where the set is chosen, in the app's own words. The maker of the pages reads no part of the window
 * (src/api), so each word is held here to what says it on the screen.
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

it("an icon set's page calls the Library's field that chooses the set by its label", () => {
  act(() => root.render(<ThemeSwitcher themeId="tiles" onDone={() => undefined} />))
  expect([...host.querySelectorAll('.rail-theme .k-field__label')].map((label) => label.textContent)).toEqual([PAGE_SAYS.iconSet])
})
