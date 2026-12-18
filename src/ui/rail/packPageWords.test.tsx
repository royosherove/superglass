// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { PAGE_SAYS, packPage, setPage } from '../../api/packPage'
import { defaultShapeTheme } from '../../art/registry'
import { MORE, MORE_ROWS, SHAPE } from '../../factory/words/leanLines'
import { FULL_UI, SIMPLE_UI } from '../../factory/words/uiNames'
import { packFacts, setFacts } from '../../model/packFacts'
import { shapeGrouping } from '../../store/shapeGrouping'
import { BASIC_PLACE } from '../chrome/leanPlace'
import { moreRows } from '../lean/moreRows'
import { namesOf } from '../lean/shapeRows'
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

it("a pack's page says where its shapes are in each interface by that interface's name: under the pack's name in the list of the simple UI's button for shapes, and in the Library", () => {
  expect(shapeGrouping()).toBe('pack')
  for (const pack of packFacts()) {
    for (const plain of [true, false]) expect(namesOf('pack', plain, defaultShapeTheme()).find((name) => name.name === pack.name)?.kinds.length, pack.id).toBeGreaterThan(0)
    expect(packPage(pack), pack.id).toContain(`\n- In the ${SIMPLE_UI}: the button "${SHAPE}", under ${pack.name}.\n- In the ${FULL_UI}: the ${PAGE_SAYS.library}, under ${pack.name}.\n`)
  }
})

it("an icon set's page says where the set is chosen in each interface: a row of the simple UI's list More, and the Library's field", () => {
  expect(moreRows(BASIC_PLACE).last.map((row) => row.words)).toContain(MORE_ROWS.iconSet)
  for (const set of setFacts()) expect(setPage(set), set.id).toContain(`\n- In the app: "${MORE}", then "${MORE_ROWS.iconSet}" in the ${SIMPLE_UI}; the ${PAGE_SAYS.library}, "${PAGE_SAYS.iconSet}" in the ${FULL_UI}.\n`)
})

it("an icon set's page calls the Library's field that chooses the set by its label", () => {
  act(() => root.render(<ThemeSwitcher themeId="tiles" onDone={() => undefined} />))
  expect([...host.querySelectorAll('.rail-theme .k-field__label')].map((label) => label.textContent)).toEqual([PAGE_SAYS.iconSet])
})
