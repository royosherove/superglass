// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { useUI } from '../../store/uiStore'
import { AppMenus } from '../chrome/AppMenus'
import { menusFor } from '../chrome/menuSpec'

/*
 * The marks the app's own menu bar wears for the ring of a tutorial (./places.ts finds a menu's button and its
 * rows by them, ./places.test.tsx): each menu's button names its menu, the one button the bar folds into names
 * them all, a row says which command it runs, and a row that opens a submenu says those of every row inside it.
 */

let host: HTMLDivElement
let root: Root

beforeAll(() => registerAllCommands())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView = () => {}
  useUI.setState({ appMode: 'basic', showUI: true })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<AppMenus />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const button = (menu: string): HTMLElement | null => host.querySelector<HTMLElement>(`.chrome-menus [data-menu="${menu}"]`)
const rowOf = (command: string): HTMLElement | null => document.querySelector<HTMLElement>(`[role="menu"] [data-menu-command~="${command}"]`)
const label = (el: Element | null): string | null => el?.querySelector('.k-menu__label')?.textContent ?? null

describe('the marks of the menu bar', () => {
  it('each menu’s button names its menu', () => {
    expect(menusFor('basic').map((spec) => button(spec.id)?.textContent)).toEqual(menusFor('basic').map((spec) => spec.label))
  })

  it('the one button the bar folds into names every menu of the bar', () => {
    const folded = host.querySelector('.chrome-menus-folded [data-menu]')

    expect(folded?.getAttribute('data-menu')?.split(' ')).toEqual(menusFor('basic').map((spec) => spec.id))
  })

  it('a row says which command it runs, and a row that opens a submenu those of the rows inside it', () => {
    act(() => button('edit')?.click())

    expect(label(rowOf('edit.undo'))).toBe('Undo')
    expect([label(rowOf('select.next')), rowOf('select.next')?.getAttribute('aria-haspopup')]).toEqual(['Select', 'menu'])
  })
})
