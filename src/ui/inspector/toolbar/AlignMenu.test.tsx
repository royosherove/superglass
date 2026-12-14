// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { splitDefs } from '../../../commands/meta'
import { registerCommands } from '../../../commands/registry'
import { Toolbar } from '../../kit'
import { AlignMenu } from './parts'

/**
 * The words of the floating toolbar's "Align and space" menu. They are the commands' own titles, so the bar
 * cannot say one thing where the Arrange menu and the palette say another. This file registers commands, which
 * no other test of the toolbar does: it stays on its own so theirs keep running without any.
 */

let host: HTMLDivElement
let root: Root

/** Opens the menu and returns the text of its entries, in order. */
function entries(): string[] {
  const button = host.querySelector<HTMLButtonElement>('button[aria-label="Align and space"]')!
  act(() => button.click())
  const list = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((item) => item.textContent?.trim() ?? '')
  act(() => button.click())
  return list
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // A menu scrolls its first entry into view; a DOM without layout cannot scroll.
  Element.prototype.scrollIntoView ??= () => {}
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <Toolbar aria-label="Selection">
        <AlignMenu count={3} away="top" />
      </Toolbar>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the words of "Align and space" on the floating toolbar', () => {
  it('are the same as the commands have, with or without the commands', () => {
    const spacing = () => entries().filter((text) => text.startsWith('Space evenly'))
    // No command registered: the bar's own words, which are the titles the commands are registered with.
    expect(spacing()).toEqual(['Space evenly left to right', 'Space evenly top to bottom'])
    expect(entries()).toContain('Align left')

    // Registered: whatever the command is called is what the bar says.
    registerCommands([
      { id: 'arrange.distributeX', title: 'Space evenly, side to side (test)', group: 'Arrange', run: () => {} },
      { id: 'arrange.alignLeft', title: 'Align left edges (test)', group: 'Arrange', run: () => {} },
    ])
    expect(spacing()).toEqual(['Space evenly, side to side (test)', 'Space evenly top to bottom'])
    expect(entries()).toContain('Align left edges (test)')
    expect(entries()).not.toContain('Align left')
  })

  it('says why its rows rest: once in each of its three blocks, under the first row', () => {
    const resting = { group: 'Arrange' as const, run: () => {}, enabled: () => false, meta: { unavailable: () => 'Ungroup first (test)' } }
    const modes = ['alignLeft', 'alignCenterX', 'alignRight', 'alignTop', 'alignCenterZ', 'alignBottom', 'distributeX', 'distributeZ']
    registerCommands(splitDefs(modes.map((mode, index) => ({ ...resting, id: `arrange.${mode}`, title: `Row ${index + 1}` }))))
    const button = host.querySelector<HTMLButtonElement>('button[aria-label="Align and space"]')!
    act(() => button.click())
    const rows = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const said = rows.map((row) => row.textContent?.replace('Ungroup first (test)', ': why').trim())
    act(() => button.click())
    expect(rows.every((row) => row.getAttribute('aria-disabled') === 'true')).toBe(true)
    expect(said).toEqual(['Row 1: why', 'Row 2', 'Row 3', 'Row 4: why', 'Row 5', 'Row 6', 'Row 7: why', 'Row 8'])
  })

  it('says no reason under a row that can run', () => {
    registerCommands(splitDefs([{ id: 'arrange.alignTop', title: 'Align top (test)', group: 'Arrange', run: () => {}, meta: { unavailable: () => 'Not said (test)' } }]))
    expect(entries().some((text) => text.includes('Not said (test)'))).toBe(false)
  })
})
