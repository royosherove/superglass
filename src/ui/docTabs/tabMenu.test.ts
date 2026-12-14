// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, unregisterCommands } from '../../commands/registry'
import { MAX_TABS } from '../../docTabs/tabs'
import { WHY_NOT } from '../../docTabs/words'
import { shutdownPersistence } from '../../persistence'
import { diagram } from '../../persistence/testing/app'
import { useDocTabs } from './store'
import type { MenuActionItem } from '../kit'
import { docTabCommands, TABS } from './commands'
import { tabMenuItems } from './tabMenu'
import { freshPage, keyOf, open, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

const ids = docTabCommands().map((command) => command.id)
const beside = (name: string): void => {
  useDocTabs.setState({ next: 'tab' })
  open(diagram(name))
}
/** The menu's rows that can be chosen, by what each does. */
const rows = (name: string): Record<string, MenuActionItem> =>
  Object.fromEntries(tabMenuItems(keyOf(name)).flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [[item.id, item]])))
/** A row chosen, and the switches that it asks for made. */
const choose = async (name: string, command: string): Promise<void> => {
  rows(name)[command].onSelect?.()
  for (let turn = 0; turn < 12; turn++) await settled()
}

beforeEach(() => {
  freshPage()
  registerCommands(splitDefs(docTabCommands()))
  open(diagram('First'))
})

afterEach(() => {
  unregisterCommands(ids)
  shutdownPersistence()
})

describe('the menu of a tab', () => {
  it('holds “New tab” and “Duplicate tab”, under a rule “Pin tab”, and under a rule “Close”, “Close other tabs” and “Close tabs to the right”, each named by its command', () => {
    beside('Plan')
    expect(tabMenuItems(keyOf('First')).map((item) => (item.type === 'separator' ? '—' : item.type === 'label' ? item.label : `${item.label} (${item.command})`))).toEqual([
      'New tab (tabs.new)',
      'Duplicate tab (tabs.duplicate)',
      '—',
      'Pin tab (tabs.pin)',
      '—',
      'Close (tabs.close)',
      'Close other tabs (tabs.closeOthers)',
      'Close tabs to the right (tabs.closeRight)',
    ])
  })

  it('closes the tab it was opened on, which need not be in front, and the tab in front stays in front', async () => {
    for (const name of ['Plan', 'Costs']) beside(name)
    await choose('Plan', TABS.close)
    expect(tabNames()).toEqual(['First', 'Costs*'])
  })

  it('closes every other tab, and the tabs to the right, of the tab it was opened on', async () => {
    for (const name of ['Plan', 'Costs', 'Roadmap']) beside(name)
    await choose('Plan', TABS.closeRight)
    expect(tabNames()).toEqual(['First', 'Plan*'])
    for (const name of ['Costs', 'Roadmap']) beside(name)
    await choose('Costs', TABS.closeOthers)
    expect(tabNames()).toEqual(['Costs*'])
  })

  it('pins the tab it was opened on, which then reads “Unpin tab” and is let go by it; the other rows pass a pinned tab by', async () => {
    for (const name of ['Plan', 'Costs']) beside(name)
    await choose('Plan', TABS.pin)
    expect(tabNames()).toEqual(['Plan', 'First', 'Costs*'])
    expect(rows('Plan')[TABS.unpin].label).toBe('Unpin tab')
    expect(rows('Plan')[TABS.pin]).toBeUndefined()
    await choose('Costs', TABS.closeOthers)
    expect(tabNames()).toEqual(['Plan', 'Costs*'])
    expect(rows('Costs')[TABS.closeOthers]).toMatchObject({ disabled: true, description: WHY_NOT.othersPinned })
    await choose('Plan', TABS.unpin)
    expect(rows('Plan')[TABS.pin].label).toBe('Pin tab')
    expect(rows('Costs')[TABS.closeOthers].disabled).toBe(false)
  })

  it('makes a new tab beside the one in front', async () => {
    beside('Plan')
    await choose('First', TABS.new)
    expect(useDocTabs.getState().strip.tabs).toHaveLength(3)
  })

  it('greys a row that cannot run and says why: with one tab the three that close, on the last tab “Close tabs to the right”, with every tab taken “New tab” and “Duplicate tab”', () => {
    const greyed = (name: string): Record<string, string | undefined> =>
      Object.fromEntries(Object.entries(rows(name)).flatMap(([id, row]) => (row.disabled ? [[id, row.description]] : [])))
    expect(greyed('First')).toEqual({ [TABS.close]: WHY_NOT.oneTab, [TABS.closeOthers]: WHY_NOT.oneTab, [TABS.closeRight]: WHY_NOT.oneTab })
    beside('Plan')
    expect(greyed('First')).toEqual({})
    expect(greyed('Plan')).toEqual({ [TABS.closeRight]: WHY_NOT.noneToRight })
    for (let n = 3; n <= MAX_TABS; n++) beside(`Tab ${n}`)
    expect(greyed('First')).toEqual({ [TABS.new]: WHY_NOT.full, [TABS.duplicate]: WHY_NOT.full })
  })

  it('shows the key of “New tab” on every tab, and the key of “Close tab” on the row “Close” of the tab in front alone', () => {
    beside('Plan')
    const close = getCommand(TABS.close)?.keys?.[0]
    expect(close).toBe('Alt+Shift+W')
    expect(rows('First')[TABS.new].shortcut).toBe('Alt+Mod+T')
    expect(rows('Plan')[TABS.new].shortcut).toBe('Alt+Mod+T')
    expect(rows('Plan')[TABS.close].shortcut).toBe(close)
    expect(rows('First')[TABS.close].shortcut).toBeUndefined()
  })
})
