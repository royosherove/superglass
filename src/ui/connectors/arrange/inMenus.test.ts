import { describe, expect, it } from 'vitest'
import { menusFor } from '../../chrome/menuSpec'
import type { MenuEntry } from '../../chrome/menuSpec'
import { ARRANGE_DOWN_TITLE, ARRANGE_LAYER_DOWN_TITLE, ARRANGE_LAYER_RIGHT_TITLE, ARRANGE_RIGHT_TITLE } from './sentences'

describe('the sub-list "Arrange the shapes" of the menu Arrange', () => {
  it.each(['factory', 'basic'] as const)('in %s has the two rows that arrange everything, then the two of the layer in hand, which say why when greyed', (appMode) => {
    const arrange = menusFor(appMode).find((menu) => menu.id === 'arrange')!
    const list = arrange.entries.find((entry) => entry.type === 'submenu' && entry.label === 'Arrange the shapes')
    const rows = list?.type === 'submenu' ? list.entries.filter((entry): entry is Extract<MenuEntry, { type: 'command' }> => entry.type === 'command') : []
    // Each row: its command, the title it falls back on, its short label, and whether it says why when greyed.
    expect(rows.map((row) => [row.id, row.fallback, row.label, row.saysWhy ?? false])).toEqual([
      ['arrange.shapes.right', ARRANGE_RIGHT_TITLE, 'Left to right', false],
      ['arrange.shapes.down', ARRANGE_DOWN_TITLE, 'Top to bottom', false],
      ['arrange.layer.right', ARRANGE_LAYER_RIGHT_TITLE, 'This layer, left to right', true],
      ['arrange.layer.down', ARRANGE_LAYER_DOWN_TITLE, 'This layer, top to bottom', true],
    ])
    // Six rows is the most a sub-list holds.
    expect(list?.type === 'submenu' ? list.entries.length : 0).toBeLessThanOrEqual(6)
  })
})
