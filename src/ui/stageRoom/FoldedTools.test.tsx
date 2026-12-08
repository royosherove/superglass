// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MenuItem } from '../kit'
import { FOLDED_TOOLS, FoldedTools } from './FoldedTools'

const chosen: string[] = []
const asked = vi.hoisted(() => ({ target: { type: 'node', id: 'a' } as { type: string; id?: string } | null, built: [] as unknown[] }))

vi.mock('../../scene/overlay/menuTarget', () => ({ targetByKey: () => (asked.target ? { target: asked.target, at: { x: 10, y: 20 } } : null) }))
vi.mock('../../scene/overlay/contextMenu', () => ({
  buildContextMenu: (target: unknown, at: unknown): MenuItem[] => {
    asked.built.push([target, at])
    return ['Options…', 'Delete'].map((label) => ({ id: label, label, onSelect: () => void chosen.push(label) }))
  },
}))

let host: HTMLElement
let root: Root

const button = () => host.querySelector<HTMLButtonElement>('button')!
const rows = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // A menu opened from the keyboard scrolls its first entry into view; a DOM without layout cannot scroll.
  Element.prototype.scrollIntoView ??= () => {}
  chosen.length = 0
  asked.built.length = 0
  asked.target = { type: 'node', id: 'a' }
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<FoldedTools away="top" />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the tools of a selection folded to one button', () => {
  it('is one button, named for what it is, in the part of the bar its sheet shows folded', () => {
    expect(host.querySelectorAll('button')).toHaveLength(1)
    expect(button().getAttribute('aria-label')).toBe(FOLDED_TOOLS)
    expect(FOLDED_TOOLS).toBe('Tools for this selection')
    expect(button().closest('.seltool__folded')).not.toBeNull()
  })

  it('opens the selection’s own menu, the one a right click on it opens, built for the selection as it is at that moment', () => {
    expect(asked.built).toHaveLength(0)
    act(() => button().click())
    expect(asked.built).toEqual([[{ type: 'node', id: 'a' }, { x: 10, y: 20 }]])
    expect(rows().map((row) => row.textContent?.trim())).toEqual(['Options…', 'Delete'])
    act(() => rows()[1].click())
    expect(chosen).toEqual(['Delete'])
  })

  it('gives the keyboard back to the button when Escape closes the menu', () => {
    button().focus()
    act(() => button().click())
    expect(rows()).toHaveLength(2)
    act(() => void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(rows()).toHaveLength(0)
    expect(document.activeElement).toBe(button())
  })
})
