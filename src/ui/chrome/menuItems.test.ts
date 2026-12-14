import { describe, expect, it } from 'vitest'
import type { MenuActionItem, MenuItem } from '../kit'
import { saidReasons, toMenuItems } from './menuItems'
import type { MenuRow } from './menuModel'

function action(item: MenuItem | undefined): MenuActionItem {
  if (!item || (item.type !== undefined && item.type !== 'item')) throw new Error('Not an action item')
  return item
}

const ROWS: MenuRow[] = [
  { type: 'command', id: 'edit.undo', title: 'Undo', chord: 'Mod+Z', enabled: false },
  { type: 'command', id: 'view.grid', title: 'Show grid', chord: 'G', enabled: true, checked: true },
  { type: 'separator' },
  {
    type: 'submenu',
    title: 'Concepts',
    rows: [
      { type: 'command', id: 'insert.concept.step', title: 'Step', enabled: true, checked: false },
      // The same command a second time, as it may be at the top level and again inside a submenu.
      { type: 'command', id: 'view.grid', title: 'Show grid', enabled: true },
    ],
  },
  { type: 'note', title: 'No saved views yet' },
]

describe('toMenuItems', () => {
  it('carries title, chord, checked and the disabled state of each command', () => {
    const items = toMenuItems(ROWS, 'view', () => {})
    expect(action(items[0])).toMatchObject({ label: 'Undo', shortcut: 'Mod+Z', disabled: true })
    // No `checked` at all for a plain command: the kit then draws it as an ordinary item, not a check item.
    expect(action(items[0]).checked).toBeUndefined()
    expect(action(items[1])).toMatchObject({ label: 'Show grid', shortcut: 'G', disabled: false, checked: true })
  })

  it('maps separators, notes and submenus onto what the kit has for them', () => {
    const items = toMenuItems(ROWS, 'view', () => {})
    expect(items[2]).toEqual({ type: 'separator' })
    const submenu = action(items[3])
    expect(submenu.label).toBe('Concepts')
    expect(submenu.onSelect).toBeUndefined()
    expect(action(submenu.submenu?.[0])).toMatchObject({ label: 'Step', checked: false, disabled: false })
    // A note is a row that can be read but not chosen.
    expect(action(items[4])).toMatchObject({ label: 'No saved views yet', disabled: true })
    expect(action(items[4]).onSelect).toBeUndefined()
  })

  it('gives every item an id that is unique, even when a command appears twice', () => {
    const ids: string[] = []
    const collect = (items: MenuItem[]) => {
      for (const item of items) {
        if (item.type === 'separator' || item.type === 'label') continue
        ids.push(item.id)
        if (item.submenu) collect(item.submenu)
      }
    }
    collect(toMenuItems(ROWS, 'view', () => {}))
    expect(ids).toHaveLength(6)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('runs the row’s command, and nothing else, when the item is chosen', () => {
    const ran: string[] = []
    const items = toMenuItems(ROWS, 'view', (id) => ran.push(id))
    action(items[1]).onSelect?.()
    action(action(items[3]).submenu?.[0]).onSelect?.()
    expect(ran).toEqual(['view.grid', 'insert.concept.step'])
  })
})

describe('a row that says one reason only', () => {
  const row = (reason: string, enabled = false): MenuRow => ({ type: 'command', id: 'arrange.alignLeft', title: 'Align left', enabled, reason, saysOnly: (said) => said === 'Ungroup first' })

  it('prints that reason and no other', () => {
    expect(action(toMenuItems([row('Ungroup first')], 'arrange', () => {})[0]).description).toBe('Ungroup first')
    const other = action(toMenuItems([row('Select two shapes or more first')], 'arrange', () => {})[0])
    expect(other.description).toBeUndefined()
    expect(other).not.toHaveProperty('title')
    expect(other.disabled).toBe(true)
  })

  it('prints nothing while its command can run', () => {
    expect(action(toMenuItems([row('Ungroup first', true)], 'arrange', () => {})[0]).description).toBeUndefined()
  })
})

describe('saidReasons', () => {
  it('prints a reason under the first row of a run and lets the rows after it carry it, until a row with another reason or none', () => {
    const say = saidReasons()
    expect(say('Select a shape first')).toEqual({ description: 'Select a shape first' })
    expect(say('Select a shape first')).toEqual({ title: 'Select a shape first' })
    expect(say('Select a connector first')).toEqual({ description: 'Select a connector first' })
    expect(say(undefined)).toBeUndefined()
    expect(say('Select a connector first')).toEqual({ description: 'Select a connector first' })
  })

  it('starts anew for every list', () => {
    const first = saidReasons()
    first('Select a shape first')
    expect(saidReasons()('Select a shape first')).toEqual({ description: 'Select a shape first' })
  })
})
